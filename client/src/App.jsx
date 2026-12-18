import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  Activity, AlertCircle, ArrowDown, ArrowRight, ArrowUpRight, Braces, Check,
  ChevronDown, CircleHelp, Clock3, Code2, Copy, FileCode2, FlaskConical,
  Gauge, History, Layers3, LoaderCircle, Play, Plus, RefreshCw, Search,
  ShieldCheck, Sparkles, Terminal, WandSparkles, X, Zap
} from 'lucide-react';

const STARTER_CODE = `#include <bits/stdc++.h>
using namespace std;

int maxElement(vector<int>& arr) {
    int maxi = 0;

    for (int x : arr) {
        maxi = max(maxi, x);
    }

    return maxi;
}

int main() {
    vector<int> arr = {-5, -2, -10};
    cout << maxElement(arr) << endl;
    return 0;
}`;

const STARTER_STDIN = '';
const HISTORY_KEY = 'edgecase-ai-history-v1';
const SESSION_KEY = 'edgecase-ai-session-v1';
// Must exceed backend overall Gemini deadline (90s) with buffer for network overhead.
const ANALYZE_TIMEOUT_MS = 105000;

function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

function readLocalHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); }
  catch { return []; }
}

function riskTone(value) {
  if (value === 'high') return 'danger';
  if (value === 'medium') return 'warning';
  return 'success';
}

function App() {
  const [code, setCode] = useState(STARTER_CODE);
  const [stdin, setStdin] = useState(STARTER_STDIN);
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState('');
  const [output, setOutput] = useState(null);
  const [caseResults, setCaseResults] = useState({});
  const [busy, setBusy] = useState('');
  const [analyzeSlow, setAnalyzeSlow] = useState(false);
  const [runningCase, setRunningCase] = useState(null);
  const [activeView, setActiveView] = useState('workspace');
  const [sideTab, setSideTab] = useState('findings');
  const [outputOpen, setOutputOpen] = useState(true);
  const [history, setHistory] = useState(readLocalHistory);
  const [toast, setToast] = useState('');
  const [health, setHealth] = useState(undefined);
  const [sessionId] = useState(getSessionId);
  const toastTimerRef = useRef(null);
  const analyzeControllerRef = useRef(null);
  const analyzeInFlightRef = useRef(false);

  const apiStatus = useMemo(() => ({
    ai: health?.aiConfigured ?? false,
    runner: health?.executionConfigured ?? false,
    db: health?.databaseConfigured ?? false
  }), [health]);

  const badgeState = useMemo(() => {
    if (health === undefined) return { label: 'CHECKING ENGINE STATUS', tone: 'pending' };
    if (health === null) return { label: 'API UNAVAILABLE', tone: 'warning' };
    if (!health.aiConfigured) return { label: 'GEMINI KEY NOT SET', tone: 'warning' };
    return { label: 'ANALYSIS ENGINE READY', tone: 'ready' };
  }, [health]);

  const flash = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  useEffect(() => {
    if (busy !== 'analyze') {
      setAnalyzeSlow(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setAnalyzeSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, [busy]);

  useEffect(() => () => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    analyzeControllerRef.current?.abort('unmount');
  }, []);

  const refreshHistory = useCallback(async () => {
    const local = readLocalHistory();
    setHistory(local);
    try {
      const response = await fetch(`/api/history?sessionId=${encodeURIComponent(sessionId)}`);
      if (!response.ok) return;
      const payload = await response.json().catch(() => ({}));
      if (Array.isArray(payload.items) && payload.items.length) {
        const remote = payload.items.map((item) => ({
          id: item._id,
          createdAt: item.createdAt,
          code: item.sourceCode,
          analysis: item.result
        }));
        setHistory((current) => {
          const merged = [...remote, ...current.filter((entry) => !remote.some((item) => item.id === entry.id))].slice(0, 30);
          localStorage.setItem(HISTORY_KEY, JSON.stringify(merged));
          return merged;
        });
      }
    } catch { /* API may be offline while the browser history remains available. */ }
  }, [sessionId]);

  useEffect(() => {
    fetch('/api/health')
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json().catch(() => null);
      })
      .then((data) => setHealth(data && data.ok ? data : null))
      .catch(() => setHealth(null));
    refreshHistory();
  }, [refreshHistory]);

  const cancelAnalysis = () => {
    if (analyzeControllerRef.current) {
      analyzeControllerRef.current.abort('user-cancel');
    }
  };

  const analyze = async () => {
    if (!code.trim()) return flash('Add some C++ code before running an analysis.');
    if (analyzeInFlightRef.current) return;
    analyzeInFlightRef.current = true;
    const controller = new AbortController();
    analyzeControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort('timeout');
    }, ANALYZE_TIMEOUT_MS);

    setBusy('analyze');
    setAnalysisError('');
    setSideTab('findings');
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ code, sessionId, task: 'Review this solution for bugs, edge cases, and algorithmic complexity.' })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const fallback = response.status === 429
          ? 'Gemini API quota or rate limit exceeded. Please wait before trying again or check your quota.'
          : response.status === 503
            ? 'Gemini is temporarily busy. Please try again shortly.'
            : response.status === 504
              ? 'AI analysis timed out. Please try again.'
              : `Analysis failed (HTTP ${response.status}).`;
        throw new Error(payload.error || fallback);
      }
      if (!payload.analysis) throw new Error('Server returned an unexpected analysis payload.');
      setAnalysis(payload.analysis);
      setCaseResults({});
      const entry = { id: payload.savedId || crypto.randomUUID(), createdAt: new Date().toISOString(), code, analysis: payload.analysis };
      const updated = [entry, ...readLocalHistory().filter((item) => item.id !== entry.id)].slice(0, 30);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      setHistory(updated);
      flash('Analysis complete. Review each finding before applying changes.');
    } catch (error) {
      if (error?.name === 'AbortError' && !timedOut) {
        if (controller.signal.reason === 'user-cancel') {
          flash('Analysis canceled.');
        }
        return;
      }
      const message = timedOut
        ? 'Analysis request timed out before the server finished. Please try again.'
        : (error.message || 'Unable to reach the analysis server.');
      setAnalysisError(message);
      flash(message);
    } finally {
      window.clearTimeout(timeoutId);
      if (analyzeControllerRef.current === controller) {
        analyzeControllerRef.current = null;
      }
      analyzeInFlightRef.current = false;
      setBusy('');
    }
  };

  const executeWithStdin = async (inputText, caseIndex = null) => {
    if (!code.trim()) return flash('Add some C++ code before executing.');
    setBusy('run');
    setRunningCase(caseIndex);
    setOutputOpen(true);
    setOutput(null);
    if (caseIndex !== null) {
      setStdin(inputText);
      setCaseResults((prev) => ({ ...prev, [caseIndex]: { state: 'running', status: 'Running…' } }));
    }
    try {
      const response = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, stdin: inputText })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Execution failed (HTTP ${response.status}).`);
      setOutput(payload);
      if (caseIndex !== null) {
        const execOk = payload.statusId === 3;
        const snippet = [payload.stdout, payload.compileOutput, payload.stderr, payload.message].filter(Boolean).join('\n').trim().slice(0, 240);
        setCaseResults((prev) => ({
          ...prev,
          [caseIndex]: { state: execOk ? 'ran' : 'error', status: payload.status || 'Finished', output: snippet, time: payload.time }
        }));
      }
    } catch (error) {
      const errMessage = error.message || 'Unable to reach the execution server.';
      setOutput({ status: 'Unavailable', statusId: null, stdout: '', stderr: errMessage, compileOutput: '', time: null, memory: null });
      if (caseIndex !== null) {
        setCaseResults((prev) => ({
          ...prev,
          [caseIndex]: { state: 'error', status: 'Unavailable', output: errMessage.slice(0, 240), time: null }
        }));
      }
    } finally {
      setBusy('');
      setRunningCase(null);
    }
  };

  const runCode = () => executeWithStdin(stdin, null);

  const runEdgeCase = (item, index) => executeWithStdin(item.input || '', index);

  const loadHistoryItem = (entry) => {
    setCode(entry.code || STARTER_CODE);
    setAnalysis(entry.analysis || null);
    setAnalysisError('');
    setCaseResults({});
    setActiveView('workspace');
    setSideTab('findings');
    setOutput(null);
  };

  const resetWorkspace = () => {
    setCode(STARTER_CODE);
    setStdin('');
    setAnalysis(null);
    setAnalysisError('');
    setCaseResults({});
    setOutput(null);
    setActiveView('workspace');
  };

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(code); flash('Code copied to clipboard.'); }
    catch { flash('Clipboard access was blocked by the browser.'); }
  };

  const applyFix = () => {
    if (!analysis?.correctedCode) return;
    setCode(analysis.correctedCode);
    setCaseResults({});
    flash('Suggested code loaded into the editor. Review it before running.');
  };

  const handleCodeChange = (value) => {
    setCode(value || '');
    if (Object.keys(caseResults).length > 0) setCaseResults({});
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><Braces size={19} strokeWidth={2.5} /></div>
          <div><div className="brand-name">edgecase<span>.ai</span></div><div className="brand-caption">CODE RELIABILITY WORKSPACE</div></div>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>
        <button className={`nav-item ${activeView === 'workspace' ? 'active' : ''}`} aria-current={activeView === 'workspace' ? 'page' : undefined} onClick={() => setActiveView('workspace')}>
          <Code2 size={17} /> <span>Code workspace</span><span className="nav-shortcut">⌘ 1</span>
        </button>
        <button className={`nav-item ${activeView === 'history' ? 'active' : ''}`} aria-current={activeView === 'history' ? 'page' : undefined} onClick={() => { setActiveView('history'); refreshHistory(); }}>
          <History size={17} /> <span>Analysis history</span><span className="nav-count">{history.length}</span>
        </button>

        <div className="sidebar-divider" />
        <div className="sidebar-section-label">YOUR TOOLCHAIN</div>
        <div className="tool-status"><span className={`status-dot ${apiStatus.ai ? 'online' : 'offline'}`} /><div><div className="tool-name">Gemini analysis</div><div className="tool-note">{apiStatus.ai ? 'Connected' : 'API key not configured'}</div></div></div>
        <div className="tool-status"><span className={`status-dot ${apiStatus.runner ? 'online' : 'offline'}`} /><div><div className="tool-name">C++ execution</div><div className="tool-note">{apiStatus.runner ? 'Runner configured' : 'Runner not configured'}</div></div></div>
        <div className="tool-status"><span className={`status-dot ${apiStatus.db ? 'online' : 'offline'}`} /><div><div className="tool-name">MongoDB history</div><div className="tool-note">{apiStatus.db ? 'Connected' : 'Browser storage fallback'}</div></div></div>

        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <div className="tip-icon"><ShieldCheck size={17} /></div>
            <div className="tip-title">Verify, don't assume.</div>
            <p>AI reviews are suggestions. Always compile, test, and inspect the proposed fix.</p>
          </div>
          <div className="profile-row"><div className="avatar">EC</div><div><div className="profile-name">Developer workspace</div><div className="profile-plan">PERSONAL EDITION</div></div><button className="icon-button subtle" title="About EdgeCase AI" aria-label="About EdgeCase AI" onClick={() => flash('EdgeCase AI — AI-assisted C++ code review and test design.')}><CircleHelp size={16} /></button></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Projects</span><span className="crumb-slash">/</span><strong>{activeView === 'workspace' ? 'Untitled C++ review' : 'Analysis history'}</strong><span className="unsaved-pill"><span /> Local workspace</span></div>
          <div className="topbar-actions"><div className="language-pill"><span className="cpp-icon">C++</span> C++17 <ChevronDown size={13} /></div><button className="icon-button" title="Copy code" aria-label="Copy code" onClick={copyCode}><Copy size={16} /></button><button className="button button-ghost" onClick={resetWorkspace}><Plus size={15} /> New review</button><button className="button button-run" onClick={runCode} disabled={busy !== ''}><Play size={14} fill="currentColor" /> {busy === 'run' && runningCase === null ? 'Running…' : 'Run code'}</button></div>
        </header>

        {activeView === 'history' ? (
          <section className="history-page">
            <div className="page-eyebrow"><History size={14} /> WORKSPACE / HISTORY</div>
            <div className="history-heading"><div><h1>Analysis history</h1><p>Revisit previous reviews saved in this browser or MongoDB.</p></div><button className="button button-ghost" onClick={refreshHistory}><RefreshCw size={14} /> Refresh</button></div>
            {history.length === 0 ? <div className="empty-history"><div className="empty-icon"><Clock3 size={22} /></div><h3>No analyses yet</h3><p>Run your first AI review. It will appear here.</p><button className="button button-primary" onClick={() => setActiveView('workspace')}>Open workspace <ArrowRight size={15} /></button></div> : <div className="history-list">{history.map((entry) => <button className="history-card" key={entry.id} onClick={() => loadHistoryItem(entry)}><div className="history-card-icon"><FileCode2 size={18} /></div><div className="history-card-content"><strong>{(entry.analysis?.summary || 'C++ code review').slice(0, 100)}</strong><span>{new Date(entry.createdAt).toLocaleString()} · {(entry.code || '').split('\n').length} lines</span></div><span className={`risk-pill ${riskTone(entry.analysis?.overallRisk)}`}>{entry.analysis?.overallRisk || 'reviewed'} risk</span><ArrowUpRight size={16} className="history-arrow" /></button>)}</div>}
          </section>
        ) : (
          <div className="workspace-page">
            <div className="workspace-heading">
              <div><div className="page-eyebrow"><Activity size={14} /> CODE INTELLIGENCE / C++</div><h1>Find the bugs before <span>they find you.</span></h1><p>Review your logic, pressure-test edge cases, and validate your solution.</p></div>
              <div className={`heading-badge ${badgeState.tone === 'warning' ? 'warning' : ''}`}><span className="pulse-dot" /> {badgeState.label}</div>
            </div>

            <div className="workspace-grid">
              <section className="editor-column">
                <div className="panel editor-panel">
                  <div className="panel-header editor-header"><div className="panel-title"><div className="file-icon"><FileCode2 size={15} /></div><strong>solution.cpp</strong><span className="file-meta">C++ SOURCE</span></div><div className="editor-actions"><span className="editor-status"><span /> C++17</span><button className="icon-button" title="Copy code" aria-label="Copy code" onClick={copyCode}><Copy size={15} /></button></div></div>
                  <div className="editor-wrap"><Editor height="405px" language="cpp" theme="vs-dark" value={code} onChange={handleCodeChange} options={{ minimap: { enabled: false }, fontSize: 13, lineHeight: 22, fontFamily: 'DM Mono, monospace', padding: { top: 18, bottom: 14 }, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 4, wordWrap: 'on', smoothScrolling: true, cursorBlinking: 'smooth', renderLineHighlight: 'all', overviewRulerBorder: false, contextmenu: true, glyphMargin: false }} />
                  </div>
                  <div className="editor-footer"><div><span className="footer-indicator" /> {code.split('\n').length} lines <span className="footer-sep">·</span> {code.length.toLocaleString()} characters</div><div>UTF-8 <span className="footer-sep">·</span> LF</div></div>
                </div>

                <div className="panel stdin-panel">
                  <div className="panel-header stdin-header"><div className="panel-title"><Terminal size={15} /><label htmlFor="stdin-input"><strong>Standard input</strong></label><span className="file-meta">STDIN</span></div><span className="muted-label">Optional test input</span></div>
                  <textarea id="stdin-input" aria-label="Standard input for C++ program" value={stdin} onChange={(event) => setStdin(event.target.value)} placeholder="Enter input that your program reads (cin, scanf, etc.)…" spellCheck="false" />
                </div>

                {outputOpen && <div className="panel output-panel" aria-busy={busy === 'run'}>
                  <div className="panel-header output-header"><div className="panel-title"><Terminal size={15} /><strong>Execution output</strong>{output && <span className={`output-status ${output.statusId === 3 ? 'passed' : 'failed'}`}>{output.status}</span>}</div><button className="icon-button" title="Clear output" aria-label="Clear execution output" onClick={() => setOutput(null)}><X size={15} /></button></div>
                  {busy === 'run' ? <div className="output-loading" role="status" aria-live="polite"><LoaderCircle size={15} className="spin" /> {runningCase !== null ? `Executing edge case #${runningCase + 1} in sandbox…` : 'Compiling and running in sandbox…'}</div> : output ? <div className={`output-content ${output.statusId !== 3 ? 'is-error' : ''}`} role={output.statusId !== 3 ? 'alert' : 'status'}><pre>{[output.stdout, output.compileOutput, output.stderr, output.message].filter(Boolean).join('\n') || 'Program finished without output.'}</pre><div className="output-meta">{output.time ? `CPU ${output.time}s` : 'Execution result'}{output.memory ? ` · ${Math.round(output.memory / 1024)} MB` : ''}</div></div> : <div className="output-empty"><span className="output-prompt">$</span> Your program output will appear here after execution.</div>}
                </div>}

                <div className="editor-bottom-actions"><div className="execution-note"><ShieldCheck size={14} /> Code runs in an external sandbox. Never submit secrets.</div><button className="button button-primary analyze-button" onClick={analyze} disabled={busy !== ''}><Sparkles size={15} /> {busy === 'analyze' ? 'Analyzing code…' : 'Analyze with AI'} <ArrowRight size={15} /></button></div>
              </section>

              <aside className="insights-column" aria-busy={busy === 'analyze'}>
                <div className="insights-top"><div><div className="panel-kicker">AI CODE REVIEW</div><h2>Analysis report</h2></div><div className="ai-orb"><Sparkles size={16} /></div></div>
                <div className="insights-tabs" role="tablist" aria-label="Analysis report tabs"><button role="tab" aria-selected={sideTab === 'findings'} className={sideTab === 'findings' ? 'selected' : ''} onClick={() => setSideTab('findings')}><AlertCircle size={14} /> Findings {analysis?.bugs?.length > 0 && <span>{analysis.bugs.length}</span>}</button><button role="tab" aria-selected={sideTab === 'cases'} className={sideTab === 'cases' ? 'selected' : ''} onClick={() => setSideTab('cases')}><FlaskConical size={14} /> Edge cases {analysis?.edgeCases?.length > 0 && <span>{analysis.edgeCases.length}</span>}</button></div>

                {analysisError && (
                  <div className="analysis-error" role="alert">
                    <AlertCircle size={15} />
                    <div><strong>Analysis error</strong><span>{analysisError}</span></div>
                    <button className="icon-button subtle" aria-label="Dismiss analysis error" onClick={() => setAnalysisError('')}><X size={13} /></button>
                  </div>
                )}

                {busy === 'analyze' ? (
                  <div className="analysis-loading" role="status" aria-live="polite"><LoaderCircle size={24} className="spin" /><h3>{analyzeSlow ? 'Still reviewing your code…' : 'Reviewing your C++ code…'}</h3><p>{analyzeSlow ? 'This is taking slightly longer than usual. If Gemini is temporarily busy or slow, the server retries automatically.' : 'Checking logic, boundary conditions, and algorithmic complexity with Gemini.'}</p><button className="case-use" type="button" onClick={cancelAnalysis}>Cancel request</button></div>
                ) : !analysis ? <div className="analysis-empty"><div className="empty-orbit"><div className="orbit-core"><WandSparkles size={22} /></div><i /><b /></div><h3>Waiting for your code</h3><p>Run an AI review to uncover logic flaws, edge cases, and complexity bottlenecks.</p><div className="empty-checks"><div><Check size={13} /> Logic and correctness scan</div><div><Check size={13} /> Adversarial test-case ideas</div><div><Check size={13} /> Complexity breakdown</div></div><div className="empty-footnote"><Zap size={13} /> Powered by Gemini · Static analysis</div></div> : sideTab === 'findings' ? (
                  <div className="report-scroll">
                    <div className="risk-overview"><div><span className="overview-label">OVERALL RISK</span><div className="risk-line"><span className={`risk-dot ${riskTone(analysis.overallRisk)}`} /><strong>{analysis.overallRisk?.toUpperCase() || 'REVIEW'}</strong></div></div><div className="confidence"><span className="overview-label">CONFIDENCE</span><strong>{analysis.confidence || '—'}</strong></div></div>
                    <div className="summary-block"><div className="section-heading"><Sparkles size={14} /> EXECUTIVE SUMMARY</div><p>{analysis.summary}</p></div>
                    <div className="section-heading findings-heading"><AlertCircle size={14} /> POTENTIAL ISSUES <span className="count-chip">{analysis.bugs?.length || 0}</span></div>
                    {analysis.bugs?.length ? analysis.bugs.map((bug, index) => <div className="finding-card" key={`${bug.title}-${index}`}><div className="finding-top"><span className={`severity-tag ${riskTone(bug.severity)}`}>{bug.severity || 'review'}</span>{bug.line ? <span className="line-tag">LINE {bug.line}</span> : null}</div><h4>{bug.title}</h4><p>{bug.explanation}</p>{bug.fix && <div className="fix-note"><strong>Suggested fix</strong><span>{bug.fix}</span></div>}</div>) : <div className="no-findings"><Check size={15} /> No concrete bug was identified. Still test boundary conditions.</div>}
                    {analysis.correctedCode && <button className="button button-fix" onClick={applyFix}><WandSparkles size={14} /> Load suggested fix into editor</button>}
                    <div className="complexity-card"><div className="section-heading"><Gauge size={14} /> COMPLEXITY ESTIMATE</div><div className="complexity-values"><div><span>TIME</span><strong>{analysis.complexity?.time || '—'}</strong></div><div><span>SPACE</span><strong>{analysis.complexity?.space || '—'}</strong></div></div><p>{analysis.complexity?.explanation}</p></div>
                    {!!analysis.optimizations?.length && <div className="optimizations-block"><div className="section-heading"><Zap size={14} /> OPTIMIZATION IDEAS</div>{analysis.optimizations.map((item, index) => <div className="optimization-item" key={index}><ArrowRight size={13} /> {item}</div>)}</div>}
                  </div>
                ) : (
                  <div className="report-scroll cases-scroll">
                    <div className="cases-intro"><div className="section-heading"><FlaskConical size={14} /> GENERATED TEST IDEAS</div><p>These are AI-proposed cases, not verified results until executed. Run each case in the sandbox and compare actual output against expected behavior.</p></div>
                    {analysis.edgeCases?.length ? analysis.edgeCases.map((item, index) => {
                      const caseResult = caseResults[index];
                      return (
                        <div className="case-card" key={`${item.name}-${index}`}>
                          <div className="case-top"><strong><span className="case-index">0{index + 1}</span>{item.name}</strong><span className={`severity-tag ${riskTone(item.risk)}`}>{item.risk || 'review'}</span></div>
                          <div className="case-input-label">SUGGESTED INPUT</div>
                          <pre>{item.input || '(empty stdin)'}</pre>
                          <p>{item.whyItMatters}</p>
                          <div className="case-expected"><span>EXPECTED BEHAVIOR</span>{item.expectedBehavior}</div>
                          <div className="case-actions">
                            <button className="case-use" onClick={() => { setStdin(item.input || ''); flash('Test input copied to Standard input.'); }}><Copy size={12} /> Use as stdin</button>
                            <button className="case-run" disabled={busy !== ''} onClick={() => runEdgeCase(item, index)}>
                              {caseResult?.state === 'running' ? <LoaderCircle size={12} className="spin" /> : <Play size={11} fill="currentColor" />}
                              {caseResult?.state === 'running' ? 'Running…' : 'Run case'}
                            </button>
                          </div>
                          {caseResult && caseResult.state !== 'running' && (
                            <div className={`case-result ${caseResult.state === 'ran' ? 'ran' : 'error'}`} role={caseResult.state === 'error' ? 'alert' : 'status'}>
                              <div className="case-result-head"><span>{caseResult.status}</span>{caseResult.time ? <span>{caseResult.time}s</span> : null}</div>
                              {caseResult.output && <pre>{caseResult.output}</pre>}
                              <div className="case-result-note">Executed via sandbox. Compare output above against expected behavior.</div>
                            </div>
                          )}
                        </div>
                      );
                    }) : <div className="no-findings">No edge-case suggestions were returned.</div>}
                  </div>
                )}
                <div className="insights-footer"><div><span className="footer-live-dot" /> AI REVIEW IS ADVISORY</div><span>EDGECASE ENGINE 1.0</span></div>
              </aside>
            </div>

            <footer className="page-footer"><span>© 2026 EDGECASE AI</span><span>Built for developers who care about correctness.</span><a href="https://github.com/judge0/judge0" target="_blank" rel="noreferrer">Judge0 <ArrowUpRight size={11} /></a><a href="https://github.com/microsoft/monaco-editor" target="_blank" rel="noreferrer">Monaco Editor <ArrowUpRight size={11} /></a></footer>
          </div>
        )}
      </main>
      {toast && <div className="toast" role="status" aria-live="polite"><AlertCircle size={15} /> {toast}</div>}
    </div>
  );
}

export default App;
