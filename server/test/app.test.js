import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { analyzeCpp } from '../src/services/gemini.js';
import { executeCpp as executeCppWithJudge0 } from '../src/services/judge0.js';
import { executeCppWithJdoodle } from '../src/services/jdoodle.js';
import { executeCpp as dispatchExecuteCpp, getExecutionHealth, getExecutionProvider } from '../src/services/executor.js';
import apiRouter from '../src/routes/api.js';

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

describe('gemini service', () => {
  it('returns 503 when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }),
      (err) => err.status === 503 && /GEMINI_API_KEY/.test(err.message)
    );
  });

  it('omits temperature and maxOutputTokens for gemini-3 models and normalizes malformed items', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    let capturedBody;
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  summary: 'Summary text',
                  overallRisk: 'HIGH',
                  bugs: [null, 'invalid', { title: 'Init zero', severity: 'HIGH', line: '5', explanation: 'Fails on negatives', fix: 'Use arr[0]' }],
                  edgeCases: [null, { name: 'All negative', input: [-5, -1], whyItMatters: 'Exposes zero init', expectedBehavior: '-1', risk: 'unknown' }],
                  complexity: { time: 'O(n)', space: 'O(1)', explanation: 'Single pass' },
                  optimizations: ['Use max_element', { nested: true }, '   '],
                  correctedCode: 42,
                  confidence: 'LOW'
                })
              }]
            }
          }]
        })
      };
    };

    const result = await analyzeCpp({ code: 'int main(){}', task: 'review' });
    assert.equal('temperature' in capturedBody.generationConfig, false);
    assert.equal('maxOutputTokens' in capturedBody.generationConfig, false);
    assert.equal(capturedBody.generationConfig.responseMimeType, 'application/json');
    assert.equal(result.overallRisk, 'high');
    assert.equal(result.confidence, 'low');
    assert.equal(result.bugs.length, 1);
    assert.equal(result.bugs[0].line, 5);
    assert.equal(result.edgeCases.length, 1);
    assert.equal(result.edgeCases[0].risk, 'medium');
    assert.deepEqual(result.optimizations, ['Use max_element']);
    assert.equal(result.correctedCode, '');
  });

  it('keeps temperature and maxOutputTokens for non-gemini-3 models', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-2.5-flash';
    let capturedBody;
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Ok' }) }] } }]
        })
      };
    };

    await analyzeCpp({ code: 'int main(){}' });
    assert.equal(capturedBody.generationConfig.temperature, 0.2);
    assert.equal(capturedBody.generationConfig.maxOutputTokens, 4500);
  });

  it('handles MAX_TOKENS truncation with 502', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"summary":"trun' }] } }]
      })
    });
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }),
      (err) => err.status === 502 && /truncated/i.test(err.message)
    );
  });

  it('handles malformed JSON output with 502', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'not valid json {' }] } }]
      })
    });
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }),
      (err) => err.status === 502 && /JSON/i.test(err.message)
    );
  });

  it('handles non-object JSON payload with 502', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '[1,2,3]' }] } }]
      })
    });
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }),
      (err) => err.status === 502 && /JSON object/i.test(err.message)
    );
  });

  it('handles safety-blocked empty response with 502', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] })
    });
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }),
      (err) => err.status === 502 && /SAFETY/.test(err.message)
    );
  });

  it('logs upstream status and provider message without leaking API key or source code', async () => {
    const secretKey = 'SECRET_TEST_KEY_12345';
    const sentinelCode = 'int UNIQUE_SOURCE_SENTINEL = 987654;';
    process.env.GEMINI_API_KEY = secretKey;
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    const captured = [];
    const origError = console.error;
    console.error = (...args) => captured.push(args.join(' '));
    try {
      globalThis.fetch = async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          error: { status: 'INVALID_ARGUMENT', message: `Bad key ${secretKey}` }
        })
      });
      await assert.rejects(
        () => analyzeCpp({ code: sentinelCode }),
        (err) => err.status === 502 && err.upstreamStatus === 400 && !err.message.includes(secretKey) && /INVALID_ARGUMENT/.test(err.message)
      );
      const logLine = captured.join('\n');
      assert.match(logLine, /http=400/);
      assert.match(logLine, /providerStatus=INVALID_ARGUMENT/);
      assert.match(logLine, /\[REDACTED\]/);
      assert.equal(logLine.includes(secretKey), false);
      assert.equal(logLine.includes(sentinelCode), false);
    } finally {
      console.error = origError;
    }
  });

  it('maps Gemini HTTP 429 to quota message without retrying', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return {
        ok: false,
        status: 429,
        json: async () => ({ error: { message: 'Quota exceeded' } })
      };
    };
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }, { sleepFn: async () => {} }),
      (err) => err.status === 429 && /quota/i.test(err.message)
    );
    assert.equal(calls, 1);
  });

  it('retries TimeoutError and recovers on a subsequent attempt', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    const delays = [];
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) {
        const err = new Error('timed out');
        err.name = 'TimeoutError';
        throw err;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Recovered after timeout' }) }] } }]
        })
      };
    };
    const res = await analyzeCpp(
      { code: 'int main(){}' },
      { sleepFn: async (ms) => delays.push(ms), randomFn: () => 0 }
    );
    assert.equal(calls, 2);
    assert.deepEqual(delays, [1000]);
    assert.equal(res.summary, 'Recovered after timeout');
  });

  it('exhausts retries on repeated TimeoutError and throws HTTP 504', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    const delays = [];
    globalThis.fetch = async () => {
      calls += 1;
      const err = new Error('timed out');
      err.name = 'TimeoutError';
      throw err;
    };
    await assert.rejects(
      () => analyzeCpp(
        { code: 'int main(){}' },
        { sleepFn: async (ms) => delays.push(ms), randomFn: () => 0 }
      ),
      (err) => err.status === 504 && /timed out/i.test(err.message)
    );
    assert.equal(calls, 3);
    assert.deepEqual(delays, [1000, 2000]);
  });

  it('stops retrying when the overall backend deadline budget is exhausted', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    let clock = 0;
    const delays = [];
    globalThis.fetch = async () => {
      calls += 1;
      clock += 2500;
      return {
        ok: false,
        status: 503,
        headers: new Headers(),
        json: async () => ({ error: { status: 'UNAVAILABLE', message: 'Busy' } })
      };
    };
    await assert.rejects(
      () => analyzeCpp(
        { code: 'int main(){}' },
        {
          deadlineMs: 3500,
          minAttemptBudgetMs: 2000,
          nowFn: () => clock,
          sleepFn: async (ms) => delays.push(ms),
          randomFn: () => 0
        }
      ),
      (err) => err.status === 504 && /timed out/i.test(err.message)
    );
    assert.equal(calls, 1);
    assert.equal(delays.length, 0);
  });

  it('retries transient network errors and recovers', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) throw new TypeError('fetch failed');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Recovered after network blip' }) }] } }]
        })
      };
    };
    const res = await analyzeCpp(
      { code: 'int main(){}' },
      { sleepFn: async () => {}, randomFn: () => 0 }
    );
    assert.equal(calls, 2);
    assert.equal(res.summary, 'Recovered after network blip');
  });

  it('aborts immediately without retrying when caller AbortSignal cancels', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    const controller = new AbortController();
    let calls = 0;
    const delays = [];
    globalThis.fetch = async (_url, opts) => {
      calls += 1;
      controller.abort('user-cancel');
      if (opts.signal?.aborted) {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }
      return { ok: false, status: 503, headers: new Headers(), json: async () => ({}) };
    };
    await assert.rejects(
      () => analyzeCpp(
        { code: 'int main(){}' },
        { signal: controller.signal, sleepFn: async (ms) => delays.push(ms) }
      ),
      (err) => err.name === 'AbortError' && err.status === 499
    );
    assert.equal(calls, 1);
    assert.equal(delays.length, 0);
  });

  it('retries once on HTTP 503 and succeeds on the second attempt', async () => {
    const secretKey = 'SECRET_RETRY_KEY';
    const sentinelCode = 'int RETRY_SOURCE_SENTINEL = 42;';
    process.env.GEMINI_API_KEY = secretKey;
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    let calls = 0;
    const delays = [];
    const warnings = [];
    const origWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
      globalThis.fetch = async () => {
        calls += 1;
        if (calls === 1) {
          return {
            ok: false,
            status: 503,
            headers: new Headers(),
            json: async () => ({ error: { status: 'UNAVAILABLE', message: 'High demand' } })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Recovered after 503', overallRisk: 'low' }) }] } }]
          })
        };
      };
      const result = await analyzeCpp(
        { code: sentinelCode },
        { sleepFn: async (ms) => delays.push(ms), randomFn: () => 0.4 }
      );
      assert.equal(calls, 2);
      assert.equal(delays.length, 1);
      assert.equal(delays[0], 1100); // 1000ms + floor(0.4 * 250)
      assert.equal(result.summary, 'Recovered after 503');
      const warnLog = warnings.join('\n');
      assert.match(warnLog, /\[gemini-retry\]/);
      assert.match(warnLog, /attempt=1\/3/);
      assert.equal(warnLog.includes(secretKey), false);
      assert.equal(warnLog.includes(sentinelCode), false);
    } finally {
      console.warn = origWarn;
    }
  });

  it('respects Retry-After header when retrying HTTP 503', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    const delays = [];
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 503,
          headers: new Headers({ 'Retry-After': '3' }),
          json: async () => ({ error: { status: 'UNAVAILABLE', message: 'Try later' } })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Ok after Retry-After' }) }] } }]
        })
      };
    };
    const result = await analyzeCpp(
      { code: 'int main(){}' },
      { sleepFn: async (ms) => delays.push(ms), randomFn: () => 0.5 }
    );
    assert.equal(calls, 2);
    assert.deepEqual(delays, [3000]);
    assert.equal(result.summary, 'Ok after Retry-After');
  });

  it('exhausts 3 total attempts on repeated HTTP 503 with exponential backoff and user-friendly message', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    const delays = [];
    globalThis.fetch = async () => {
      calls += 1;
      return {
        ok: false,
        status: 503,
        headers: new Headers(),
        json: async () => ({ error: { status: 'UNAVAILABLE', message: 'This model is currently experiencing high demand.' } })
      };
    };
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }, { sleepFn: async (ms) => delays.push(ms), randomFn: () => 0.2 }),
      (err) => err.status === 503 && err.message === 'Gemini is temporarily busy. Please try again shortly.'
    );
    assert.equal(calls, 3);
    assert.deepEqual(delays, [1050, 2050]);
  });

  it('does not retry HTTP 400 or HTTP 401 errors', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    for (const status of [400, 401]) {
      let calls = 0;
      const delays = [];
      globalThis.fetch = async () => {
        calls += 1;
        return {
          ok: false,
          status,
          headers: new Headers(),
          json: async () => ({ error: { status: status === 400 ? 'INVALID_ARGUMENT' : 'UNAUTHENTICATED', message: `Error ${status}` } })
        };
      };
      await assert.rejects(
        () => analyzeCpp({ code: 'int main(){}' }, { sleepFn: async (ms) => delays.push(ms) }),
        (err) => err.status === 502 && err.upstreamStatus === status
      );
      assert.equal(calls, 1, `HTTP ${status} must not be retried`);
      assert.equal(delays.length, 0, `HTTP ${status} must not sleep`);
    }
  });

  it('reproduces 35s/35s/clamped-90s deadline timeout sequence with safe timing logs', async () => {
    const secretKey = 'TIMING_SECRET_KEY';
    const sentinelCode = 'int TIMING_SENTINEL_CODE = 123;';
    process.env.GEMINI_API_KEY = secretKey;
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    let clock = 0;
    let calls = 0;
    const delays = [];
    const logs = [];
    const origLog = console.log;
    console.log = (...args) => logs.push(args.join(' '));
    try {
      globalThis.fetch = async () => {
        calls += 1;
        const step = calls < 3 ? 35000 : 16800;
        clock += step;
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      };
      await assert.rejects(
        () => analyzeCpp(
          { code: sentinelCode },
          {
            deadlineMs: 90000,
            attemptTimeoutMs: 35000,
            nowFn: () => clock,
            randomFn: () => 0.4,
            sleepFn: async (ms) => {
              delays.push(ms);
              clock += ms;
            }
          }
        ),
        (err) => err.status === 504 && err.message === 'AI analysis timed out. Please try again.'
      );
      assert.equal(calls, 3);
      assert.deepEqual(delays, [1100, 2100]);
      const combined = logs.join('\n');
      assert.match(combined, /\[gemini-attempt\].*attempt=1\/3.*elapsedMs=35000.*providerStatus=TIMEOUT.*reason=attempt_timeout_35000ms/);
      assert.match(combined, /\[gemini-attempt\].*attempt=2\/3.*elapsedMs=35000.*providerStatus=TIMEOUT.*reason=attempt_timeout_35000ms/);
      assert.match(combined, /\[gemini-attempt\].*attempt=3\/3.*elapsedMs=16800.*providerStatus=TIMEOUT.*reason=attempt_timeout_16800ms/);
      assert.equal(combined.includes(secretKey), false);
      assert.equal(combined.includes(sentinelCode), false);
    } finally {
      console.log = origLog;
    }
  });

  it('classifies body-read TimeoutError as HTTP 504 instead of empty response', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => {
          const err = new Error('The operation was aborted due to timeout');
          err.name = 'TimeoutError';
          throw err;
        }
      };
    };
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }, { sleepFn: async () => {} }),
      (err) => err.status === 504 && /timed out/i.test(err.message)
    );
    assert.equal(calls, 3);
  });

  it('terminates in-flight upstream fetch immediately when caller aborts', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    const controller = new AbortController();
    let upstreamAborted = false;
    globalThis.fetch = async (_url, opts) => new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        upstreamAborted = true;
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      }, { once: true });
      setTimeout(() => controller.abort('client-closed'), 20);
    });
    await assert.rejects(
      () => analyzeCpp({ code: 'int main(){}' }, { signal: controller.signal, sleepFn: async () => {} }),
      (err) => err.name === 'AbortError' && err.status === 499
    );
    assert.equal(upstreamAborted, true);
  });
});

describe('judge0 service', () => {
  it('validates missing and malformed JUDGE0_API_URL', async () => {
    delete process.env.JUDGE0_API_URL;
    await assert.rejects(
      () => executeCppWithJudge0({ code: 'int main(){}' }),
      (err) => err.status === 503
    );

    process.env.JUDGE0_API_URL = 'ftp://invalid.example';
    await assert.rejects(
      () => executeCppWithJudge0({ code: 'int main(){}' }),
      (err) => err.status === 503 && /http/i.test(err.message)
    );
  });

  it('returns auth hint on HTTP 401', async () => {
    process.env.JUDGE0_API_URL = 'https://judge0.example';
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
    await assert.rejects(
      () => executeCppWithJudge0({ code: 'int main(){}' }),
      (err) => err.status === 502 && /JUDGE0_AUTH_TOKEN/.test(err.message)
    );
  });

  it('returns accepted execution result', async () => {
    process.env.JUDGE0_API_URL = 'https://judge0.example';
    globalThis.fetch = async (url) => {
      if (url.includes('/submissions?')) return { ok: true, json: async () => ({ token: 'acc-1' }) };
      return {
        ok: true,
        json: async () => ({
          status: { id: 3, description: 'Accepted' },
          stdout: '42\n',
          stderr: '',
          compile_output: '',
          time: '0.01',
          memory: 3200,
          exit_code: 0
        })
      };
    };
    const res = await executeCppWithJudge0({ code: 'int main(){}', stdin: '' });
    assert.equal(res.statusId, 3);
    assert.equal(res.status, 'Accepted');
    assert.equal(res.stdout, '42\n');
    assert.equal(res.exitCode, 0);
  });

  it('returns compile error output', async () => {
    process.env.JUDGE0_API_URL = 'https://judge0.example';
    globalThis.fetch = async (url) => {
      if (url.includes('/submissions?')) return { ok: true, json: async () => ({ token: 'ce-1' }) };
      return {
        ok: true,
        json: async () => ({
          status: { id: 6, description: 'Compilation Error' },
          compile_output: 'error: expected ; before return'
        })
      };
    };
    const res = await executeCppWithJudge0({ code: 'int main(){return 0}', stdin: '' });
    assert.equal(res.statusId, 6);
    assert.match(res.compileOutput, /expected ;/);
  });

  it('returns runtime error output', async () => {
    process.env.JUDGE0_API_URL = 'https://judge0.example';
    globalThis.fetch = async (url) => {
      if (url.includes('/submissions?')) return { ok: true, json: async () => ({ token: 're-1' }) };
      return {
        ok: true,
        json: async () => ({
          status: { id: 11, description: 'Runtime Error (SIGSEGV)' },
          stderr: 'Segmentation fault',
          exit_code: 139
        })
      };
    };
    const res = await executeCppWithJudge0({ code: 'int main(){}', stdin: '' });
    assert.equal(res.statusId, 11);
    assert.equal(res.exitCode, 139);
    assert.match(res.stderr, /Segmentation fault/);
  });

  it('maps submission timeout to 504 and rejects malformed status payload with 502', async () => {
    process.env.JUDGE0_API_URL = 'https://judge0.example';
    globalThis.fetch = async () => {
      const err = new Error('timeout');
      err.name = 'TimeoutError';
      throw err;
    };
    await assert.rejects(
      () => executeCppWithJudge0({ code: 'int main(){}' }),
      (err) => err.status === 504 && /timed out/i.test(err.message)
    );

    globalThis.fetch = async (url) => {
      if (url.includes('/submissions?')) return { ok: true, json: async () => ({ token: 'bad-1' }) };
      return { ok: true, json: async () => ({}) };
    };
    await assert.rejects(
      () => executeCppWithJudge0({ code: 'int main(){}' }),
      (err) => err.status === 502 && /status payload/i.test(err.message)
    );
  });
});

describe('jdoodle service', () => {
  it('returns 503 when JDOODLE credentials are missing', async () => {
    delete process.env.JDOODLE_CLIENT_ID;
    delete process.env.JDOODLE_CLIENT_SECRET;
    await assert.rejects(
      () => executeCppWithJdoodle({ code: 'int main(){}' }),
      (err) => err.status === 503 && /JDOODLE_CLIENT_ID/.test(err.message)
    );
  });

  it('posts expected cpp17 versionIndex 3 payload and normalizes accepted output', async () => {
    process.env.JDOODLE_CLIENT_ID = 'id-test-123';
    process.env.JDOODLE_CLIENT_SECRET = 'secret-test-456';
    delete process.env.JDOODLE_VERSION_INDEX;

    let capturedUrl;
    let capturedBody;
    globalThis.fetch = async (url, opts) => {
      capturedUrl = url;
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          output: '10\n',
          statusCode: 200,
          memory: '2048',
          cpuTime: '0.02',
          isCompiled: true,
          isExecutionSuccess: true
        })
      };
    };

    const res = await executeCppWithJdoodle({ code: 'int main(){}', stdin: '3 7' });
    assert.equal(capturedUrl, 'https://api.jdoodle.com/v1/execute');
    assert.equal(capturedBody.language, 'cpp17');
    assert.equal(capturedBody.versionIndex, '3');
    assert.equal(capturedBody.script, 'int main(){}');
    assert.equal(capturedBody.stdin, '3 7');
    assert.equal(capturedBody.clientId, 'id-test-123');
    assert.equal(capturedBody.clientSecret, 'secret-test-456');
    assert.equal(res.statusId, 3);
    assert.equal(res.status, 'Accepted');
    assert.equal(res.stdout, '10\n');
    assert.equal(res.memory, 2048);
    assert.equal(res.time, '0.02');
    assert.equal(res.exitCode, 0);
    assert.equal(res.provider, 'jdoodle');
  });

  it('classifies compile errors from boolean flag and GCC output heuristic', async () => {
    process.env.JDOODLE_CLIENT_ID = 'id-test';
    process.env.JDOODLE_CLIENT_SECRET = 'secret-test';

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        output: "jdoodle.cpp:3:12: error: expected ';'",
        statusCode: 200,
        isCompiled: false
      })
    });
    const flagged = await executeCppWithJdoodle({ code: 'int main(){}' });
    assert.equal(flagged.statusId, 6);
    assert.equal(flagged.status, 'Compilation Error');
    assert.match(flagged.compileOutput, /expected ';'/);

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        output: "jdoodle.cpp:5:1: error: expected declaration\ncompilation terminated.",
        statusCode: 200
      })
    });
    const heuristic = await executeCppWithJdoodle({ code: 'int main(){' });
    assert.equal(heuristic.statusId, 6);
    assert.equal(heuristic.status, 'Compilation Error');
    assert.equal(heuristic.stdout, '');
  });

  it('classifies runtime errors and execution timeouts', async () => {
    process.env.JDOODLE_CLIENT_ID = 'id-test';
    process.env.JDOODLE_CLIENT_SECRET = 'secret-test';

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        output: 'Segmentation fault (core dumped)',
        statusCode: 200,
        isCompiled: true,
        isExecutionSuccess: false
      })
    });
    const rt = await executeCppWithJdoodle({ code: 'int main(){}' });
    assert.equal(rt.statusId, 11);
    assert.equal(rt.status, 'Runtime Error');
    assert.match(rt.stderr, /Segmentation fault/);

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        output: 'CPU time limit exceeded',
        statusCode: 200
      })
    });
    const tle = await executeCppWithJdoodle({ code: 'int main(){while(1){}}' });
    assert.equal(tle.statusId, 5);
    assert.equal(tle.status, 'Time Limit Exceeded');
  });

  it('handles quota exhaustion (429), auth errors with redaction, and request timeouts (504)', async () => {
    process.env.JDOODLE_CLIENT_ID = 'MY_JDOODLE_ID';
    process.env.JDOODLE_CLIENT_SECRET = 'MY_JDOODLE_SECRET';
    const captured = [];
    const origError = console.error;
    console.error = (...args) => captured.push(args.join(' '));
    try {
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ error: 'Daily limit reached', statusCode: 429 })
      });
      await assert.rejects(
        () => executeCppWithJdoodle({ code: 'int main(){}' }),
        (err) => err.status === 429 && /quota|limit/i.test(err.message)
      );

      globalThis.fetch = async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Unauthorized MY_JDOODLE_SECRET', statusCode: 401 })
      });
      await assert.rejects(
        () => executeCppWithJdoodle({ code: 'int main(){}' }),
        (err) => err.status === 502 && /credentials/i.test(err.message) && !err.message.includes('MY_JDOODLE_SECRET')
      );

      globalThis.fetch = async () => {
        const err = new Error('timeout');
        err.name = 'TimeoutError';
        throw err;
      };
      await assert.rejects(
        () => executeCppWithJdoodle({ code: 'int main(){}' }),
        (err) => err.status === 504 && /timed out/i.test(err.message)
      );

      assert.equal(captured.join('\n').includes('MY_JDOODLE_SECRET'), false);
    } finally {
      console.error = origError;
    }
  });
});

describe('execution provider routing', () => {
  it('defaults to jdoodle and switches cleanly to judge0', async () => {
    delete process.env.EXECUTION_PROVIDER;
    delete process.env.JDOODLE_CLIENT_ID;
    delete process.env.JDOODLE_CLIENT_SECRET;
    assert.equal(getExecutionProvider(), 'jdoodle');
    assert.deepEqual(getExecutionHealth(), { provider: 'jdoodle', configured: false });

    process.env.JDOODLE_CLIENT_ID = 'id';
    process.env.JDOODLE_CLIENT_SECRET = 'sec';
    assert.deepEqual(getExecutionHealth(), { provider: 'jdoodle', configured: true });

    process.env.EXECUTION_PROVIDER = 'judge0';
    delete process.env.JUDGE0_API_URL;
    assert.equal(getExecutionProvider(), 'judge0');
    assert.deepEqual(getExecutionHealth(), { provider: 'judge0', configured: false });

    process.env.JUDGE0_API_URL = 'https://judge0.example';
    assert.deepEqual(getExecutionHealth(), { provider: 'judge0', configured: true });

    globalThis.fetch = async (url) => {
      if (url.includes('/submissions?')) return { ok: true, json: async () => ({ token: 'tok-j0' }) };
      return { ok: true, json: async () => ({ status: { id: 3, description: 'Accepted' }, stdout: 'ok' }) };
    };
    const res = await dispatchExecuteCpp({ code: 'int main(){}' });
    assert.equal(res.provider, 'judge0');
    assert.equal(res.statusId, 3);
  });
});

describe('API route validation', () => {
  async function withTestServer(fn) {
    const app = express();
    app.use(express.json());
    app.use('/api', apiRouter);
    app.use((err, _req, res, _next) => {
      res.status(err.status || 500).json({ error: err.message });
    });
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    try {
      await fn(`http://127.0.0.1:${port}`);
    } finally {
      server.close();
    }
  }

  it('rejects empty code, oversized code, and non-string stdin', async () => {
    process.env.MAX_CODE_CHARS = '100';
    await withTestServer(async (base) => {
      const emptyAnalyze = await fetch(`${base}/api/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: '   ' })
      });
      assert.equal(emptyAnalyze.status, 400);

      const bigAnalyze = await fetch(`${base}/api/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'a'.repeat(101) })
      });
      assert.equal(bigAnalyze.status, 413);

      const emptyExec = await fetch(`${base}/api/execute`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: '' })
      });
      assert.equal(emptyExec.status, 400);

      const bigExec = await fetch(`${base}/api/execute`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'b'.repeat(101) })
      });
      assert.equal(bigExec.status, 413);

      const badStdin = await fetch(`${base}/api/execute`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'int main(){}', stdin: ['nope'] })
      });
      assert.equal(badStdin.status, 400);

      const history = await fetch(`${base}/api/history?sessionId=test-session-1234567890`);
      assert.equal(history.status, 200);
      const historyBody = await history.json();
      assert.equal(historyBody.storage, 'browser-fallback');
    });
  });

  it('reports health status accurately', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.EXECUTION_PROVIDER;
    delete process.env.JDOODLE_CLIENT_ID;
    delete process.env.JDOODLE_CLIENT_SECRET;
    process.env.JUDGE0_API_URL = 'https://judge0.example';
    await withTestServer(async (base) => {
      const res = await fetch(`${base}/api/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(body.aiConfigured, false);
      assert.equal(body.executionProvider, 'jdoodle');
      assert.equal(body.executionConfigured, false);
      assert.equal(body.databaseConfigured, false);
    });

    process.env.EXECUTION_PROVIDER = 'judge0';
    await withTestServer(async (base) => {
      const res = await fetch(`${base}/api/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.executionProvider, 'judge0');
      assert.equal(body.executionConfigured, true);
    });
  });
});
