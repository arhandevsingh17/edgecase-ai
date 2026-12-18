import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rateLimit } from 'express-rate-limit';
import apiRouter from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const port = Number(process.env.PORT || 4000);

app.set('trust proxy', 1);
if (process.env.NODE_ENV !== 'production') {
  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((item) => item.trim());
  app.use(cors({ origin: allowedOrigins }));
}
app.use(express.json({ limit: '100kb' }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }));
app.locals.mongoReady = false;

mongoose.connection.on('connected', () => {
  app.locals.mongoReady = true;
});
mongoose.connection.on('disconnected', () => {
  app.locals.mongoReady = false;
});
mongoose.connection.on('error', () => {
  app.locals.mongoReady = false;
});

app.use('/api', apiRouter);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

const clientDist = path.join(projectRoot, 'client', 'dist');
app.use(express.static(clientDist));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), (error) => error && next(error));
});

app.use((error, _req, res, _next) => {
  const status = Number(error.status) || 500;
  if (status >= 500) console.error('[api-error]', error.message);
  res.status(status).json({ error: status === 500 ? 'Unexpected server error. Check the server logs.' : error.message });
});

async function start() {
  if (process.env.MONGODB_URI) {
    try {
      await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 7000 });
      app.locals.mongoReady = true;
      console.log('[database] MongoDB connected');
    } catch (error) {
      console.warn('[database] MongoDB unavailable; history will rely on browser storage:', error.message);
    }
  } else {
    console.log('[database] MONGODB_URI not set; browser-storage fallback is active');
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[server] EdgeCase AI listening on port ${port}`);
  });
}

start();
