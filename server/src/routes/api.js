import { Router } from 'express';
import mongoose from 'mongoose';
import Analysis from '../models/Analysis.js';
import { analyzeCpp } from '../services/gemini.js';
import { executeCpp, getExecutionHealth } from '../services/executor.js';

const router = Router();

function getMaxCodeChars() {
  const parsed = Number(process.env.MAX_CODE_CHARS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 20000;
}

function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

router.get('/health', (req, res) => {
  const execution = getExecutionHealth();
  res.json({
    ok: true,
    service: 'edgecase-ai-api',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    executionConfigured: execution.configured,
    executionProvider: execution.provider,
    databaseConfigured: isMongoReady()
  });
});

router.post('/analyze', async (req, res, next) => {
  const controller = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', handleClose);
  try {
    const maxCodeChars = getMaxCodeChars();
    const { code, task, sessionId } = req.body || {};
    if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'Paste some C++ code first.' });
    if (code.length > maxCodeChars) return res.status(413).json({ error: `Code is too large. Maximum length is ${maxCodeChars} characters.` });
    const safeTask = typeof task === 'string' && task.trim() ? task.trim().slice(0, 500) : undefined;
    const result = await analyzeCpp({ code, task: safeTask }, { signal: controller.signal });

    let savedId = null;
    if (isMongoReady() && typeof sessionId === 'string' && sessionId.length >= 16 && sessionId.length <= 100) {
      try {
        const saved = await Analysis.create({ sessionId, sourceCode: code, result, language: 'cpp' });
        savedId = saved._id.toString();
      } catch (dbError) {
        console.warn('[database] Failed to persist analysis; returning result without savedId:', dbError.message);
      }
    }
    if (!res.writableEnded) {
      res.json({ analysis: result, savedId, provider: 'gemini' });
    }
  } catch (error) {
    if (error?.name === 'AbortError' || res.writableEnded) return;
    next(error);
  } finally {
    res.off('close', handleClose);
  }
});

router.post('/execute', async (req, res, next) => {
  try {
    const maxCodeChars = getMaxCodeChars();
    const { code, stdin } = req.body || {};
    if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'Paste some C++ code first.' });
    if (code.length > maxCodeChars) return res.status(413).json({ error: `Code is too large. Maximum length is ${maxCodeChars} characters.` });
    if (typeof stdin !== 'undefined' && typeof stdin !== 'string') return res.status(400).json({ error: 'Input must be plain text.' });
    const result = await executeCpp({ code, stdin: stdin || '' });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.get('/history', async (req, res, next) => {
  try {
    const { sessionId } = req.query;
    if (!isMongoReady() || typeof sessionId !== 'string' || sessionId.length < 16 || sessionId.length > 100) {
      return res.json({ items: [], storage: 'browser-fallback' });
    }
    const items = await Analysis.find({ sessionId }).sort({ createdAt: -1 }).limit(25).select('sourceCode result createdAt').lean();
    res.json({ items, storage: 'mongodb' });
  } catch (error) {
    next(error);
  }
});

export default router;
