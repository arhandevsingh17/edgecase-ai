import { executeCppWithJdoodle } from './jdoodle.js';
import { executeCpp as executeCppWithJudge0 } from './judge0.js';

export function getExecutionProvider() {
  const configured = (process.env.EXECUTION_PROVIDER || 'jdoodle').trim().toLowerCase();
  return configured === 'judge0' ? 'judge0' : 'jdoodle';
}

export function getExecutionHealth() {
  const provider = getExecutionProvider();
  if (provider === 'judge0') {
    return {
      provider: 'judge0',
      configured: Boolean((process.env.JUDGE0_API_URL || '').trim())
    };
  }
  return {
    provider: 'jdoodle',
    configured: Boolean(
      (process.env.JDOODLE_CLIENT_ID || '').trim()
      && (process.env.JDOODLE_CLIENT_SECRET || '').trim()
    )
  };
}

export async function executeCpp({ code, stdin = '' }) {
  const provider = getExecutionProvider();
  if (provider === 'judge0') {
    const result = await executeCppWithJudge0({ code, stdin });
    return { ...result, provider: 'judge0' };
  }
  return executeCppWithJdoodle({ code, stdin });
}
