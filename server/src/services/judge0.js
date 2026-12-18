const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.JUDGE0_AUTH_TOKEN) headers['X-Auth-Token'] = process.env.JUDGE0_AUTH_TOKEN;
  if (process.env.JUDGE0_AUTH_USER) headers['X-Auth-User'] = process.env.JUDGE0_AUTH_USER;
  return headers;
}

function wrapFetchError(fetchError, context) {
  const isTimeout = fetchError?.name === 'TimeoutError' || fetchError?.name === 'AbortError';
  const error = new Error(isTimeout
    ? `Judge0 ${context} timed out. Please try again.`
    : `Could not reach the Judge0 execution service during ${context}. Check JUDGE0_API_URL and network connectivity.`);
  error.status = isTimeout ? 504 : 502;
  return error;
}

export async function executeCpp({ code, stdin = '' }) {
  const baseUrl = (process.env.JUDGE0_API_URL || '').trim().replace(/\/$/, '');
  if (!baseUrl) {
    const error = new Error('Code execution is not configured. Set JUDGE0_API_URL to a Judge0-compatible instance.');
    error.status = 503;
    throw error;
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    const error = new Error('JUDGE0_API_URL must start with http:// or https://.');
    error.status = 503;
    throw error;
  }

  const createUrl = `${baseUrl}/submissions?base64_encoded=false&wait=false`;
  let createResponse;
  try {
    createResponse = await fetch(createUrl, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        source_code: code,
        language_id: 54,
        stdin,
        cpu_time_limit: 4,
        cpu_extra_time: 1,
        wall_time_limit: 8,
        memory_limit: 128000,
        max_processes_and_or_threads: 30
      }),
      signal: AbortSignal.timeout(15000)
    });
  } catch (fetchError) {
    throw wrapFetchError(fetchError, 'submission');
  }

  const created = await createResponse.json().catch(() => ({}));
  if (!createResponse.ok || !created.token) {
    const detail = created?.error || created?.message || `HTTP ${createResponse.status}`;
    const authHint = (createResponse.status === 401 || createResponse.status === 403)
      ? ' This endpoint requires valid Judge0 credentials (JUDGE0_AUTH_TOKEN / JUDGE0_AUTH_USER) or a different authorised Judge0 instance.'
      : ' Check JUDGE0_API_URL and credentials.';
    const error = new Error(`Judge0 could not accept this submission: ${detail}.${authHint}`);
    error.status = createResponse.status === 401 || createResponse.status === 403 ? 502 : 503;
    throw error;
  }

  const resultUrl = `${baseUrl}/submissions/${encodeURIComponent(created.token)}?base64_encoded=false`;
  let result = null;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    await sleep(800);
    let pollResponse;
    try {
      pollResponse = await fetch(resultUrl, {
        headers: authHeaders(),
        signal: AbortSignal.timeout(10000)
      });
    } catch (fetchError) {
      throw wrapFetchError(fetchError, 'status polling');
    }
    result = await pollResponse.json().catch(() => ({}));
    if (!pollResponse.ok) {
      const error = new Error(result?.error || `Judge0 status request failed (HTTP ${pollResponse.status}).`);
      error.status = 502;
      throw error;
    }
    if (typeof result?.status?.id !== 'number') {
      const error = new Error('Judge0 returned an unexpected status payload.');
      error.status = 502;
      throw error;
    }
    if (result.status.id > 2) break;
  }

  if (!result || typeof result?.status?.id !== 'number' || result.status.id <= 2) {
    const error = new Error('The code runner is taking too long. Please try again.');
    error.status = 504;
    throw error;
  }

  return {
    status: result.status?.description || 'Unknown',
    statusId: result.status?.id ?? null,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    compileOutput: result.compile_output || '',
    message: result.message || '',
    time: result.time || null,
    memory: result.memory || null,
    exitCode: result.exit_code ?? null
  };
}
