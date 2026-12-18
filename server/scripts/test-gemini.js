import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeCpp } from '../src/services/gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../.env');
dotenv.config({ path: envPath });

const SAMPLE_CPP = `#include <iostream>
#include <vector>
using namespace std;

int maxElement(vector<int>& arr) {
    int maxi = 0;
    for (int x : arr) {
        if (x > maxi) maxi = x;
    }
    return maxi;
}

int main() {
    vector<int> arr = {-5, -2, -10};
    cout << maxElement(arr) << endl;
    return 0;
}`;

const apiKey = process.env.GEMINI_API_KEY || '';
const model = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();

console.log('[diagnostic] env file:', envPath);
console.log('[diagnostic] GEMINI_API_KEY configured:', Boolean(apiKey), apiKey ? `(length ${apiKey.length})` : '');
console.log('[diagnostic] GEMINI_MODEL:', model);

if (!apiKey) {
  console.error('[diagnostic] FAIL: GEMINI_API_KEY is missing in server/.env');
  process.exit(1);
}

const startedAt = Date.now();
try {
  const result = await analyzeCpp({
    code: SAMPLE_CPP,
    task: 'Identify correctness bugs, edge cases, and complexity.'
  });
  const elapsedMs = Date.now() - startedAt;
  console.log(`[diagnostic] OK (${elapsedMs}ms)`);
  console.log('[diagnostic] parsed keys:', Object.keys(result).join(', '));
  console.log('[diagnostic] overallRisk:', result.overallRisk, '| confidence:', result.confidence);
  console.log('[diagnostic] bugs:', result.bugs.length, '| edgeCases:', result.edgeCases.length, '| optimizations:', result.optimizations.length);
  console.log('[diagnostic] complexity:', result.complexity.time, '/', result.complexity.space);
  console.log('[diagnostic] has correctedCode:', Boolean(result.correctedCode));
  console.log('[diagnostic] summary:', result.summary);
} catch (error) {
  const elapsedMs = Date.now() - startedAt;
  const safeMessage = String(error.message || '').replaceAll(apiKey, '[REDACTED]');
  console.error(`[diagnostic] FAIL (${elapsedMs}ms) status=${error.status || 'unknown'}${error.upstreamStatus ? ` upstream=${error.upstreamStatus}` : ''}`);
  console.error('[diagnostic] error:', safeMessage);
  process.exit(1);
}
