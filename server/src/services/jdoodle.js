const JDOODLE_EXECUTE_URL = 'https://api.jdoodle.com/v1/execute';
const DEFAULT_CPP17_VERSION_INDEX = '3'; // GCC 15.2.1 per current JDoodle reference

function redactSecrets(text, secrets) {
  let result = String(text || '');
  for (const secret of secrets) {
    if (secret) result = result.replaceAll(secret, '[REDACTED]');
  }
  return result;
}

function logJdoodleError({ upstreamStatus, errorCode, message, secrets }) {
  const parts = ['[jdoodle-error]'];
  if (upstreamStatus != null) parts.push(`http=${upstreamStatus}`);
  if (errorCode != null && errorCode !== '') parts.push(`code=${errorCode}`);
  parts.push(`message=${redactSecrets(message, secrets)}`);
  console.error(parts.join(' '));
}

function parseMemoryKb(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function parseCpuTime(value) {
  if (value === null || value === undefined || value === '') return null;
  return String(value).trim() || null;
}

function looksLikeCompileError(output) {
  return (
    /(?:^|\n)(?:jdoodle\.cpp|\/tmp\/[^\n:]+|source\.cpp):\d+:\d+:\s*(?:fatal\s+)?error:/i.test(output)
    || /compilation terminated\./i.test(output)
    || /collect2:\s*error:/i.test(output)
    || /undefined reference to\s+/i.test(output)
  );
}

function looksLikeTimeout(output) {
  return (
    /CPU time limit exceeded/i.test(output)
    || /Time limit exceeded/i.test(output)
    || /JDoodle\s*-\s*output\s*limit\s*reached/i.test(output)
    || /^Timeout\b/im.test(output)
  );
}

function looksLikeRuntimeError(output) {
  return (
    /\b(?:Segmentation fault|Floating point exception|core dumped|std::bad_alloc|terminate called after throwing)\b/i.test(output)
    || /(?:^|\n)\s*Aborted\s*(?:\(|$)/i.test(output)
  );
}

function normalizeJdoodleOutput(payload) {
  const rawOutput = typeof payload.output === 'string' ? payload.output : '';
  const time = parseCpuTime(payload.cpuTime);
  const memory = parseMemoryKb(payload.memory);

  if (payload.isCompiled === false) {
    return {
      status: 'Compilation Error',
      statusId: 6,
      stdout: '',
      stderr: '',
      compileOutput: rawOutput,
      message: '',
      time,
      memory,
      exitCode: null,
      provider: 'jdoodle'
    };
  }

  if (payload.isExecutionSuccess === false) {
    const timedOut = looksLikeTimeout(rawOutput);
    return {
      status: timedOut ? 'Time Limit Exceeded' : 'Runtime Error',
      statusId: timedOut ? 5 : 11,
      stdout: '',
      stderr: rawOutput,
      compileOutput: '',
      message: '',
      time,
      memory,
      exitCode: null,
      provider: 'jdoodle'
    };
  }

  if (payload.isCompiled === undefined && payload.isExecutionSuccess === undefined) {
    if (looksLikeCompileError(rawOutput)) {
      return {
        status: 'Compilation Error',
        statusId: 6,
        stdout: '',
        stderr: '',
        compileOutput: rawOutput,
        message: '',
        time,
        memory,
        exitCode: null,
        provider: 'jdoodle'
      };
    }

    if (looksLikeTimeout(rawOutput)) {
      return {
        status: 'Time Limit Exceeded',
        statusId: 5,
        stdout: '',
        stderr: rawOutput,
        compileOutput: '',
        message: '',
        time,
        memory,
        exitCode: null,
        provider: 'jdoodle'
      };
    }

    if (looksLikeRuntimeError(rawOutput)) {
      return {
        status: 'Runtime Error',
        statusId: 11,
        stdout: '',
        stderr: rawOutput,
        compileOutput: '',
        message: '',
        time,
        memory,
        exitCode: null,
        provider: 'jdoodle'
      };
    }
  }

  return {
    status: 'Accepted',
    statusId: 3,
    stdout: rawOutput,
    stderr: '',
    compileOutput: '',
    message: '',
    time,
    memory,
    exitCode: 0,
    provider: 'jdoodle'
  };
}

export async function executeCppWithJdoodle({ code, stdin = '' }) {
  const clientId = (process.env.JDOODLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.JDOODLE_CLIENT_SECRET || '').trim();
  const versionIndex = String(process.env.JDOODLE_VERSION_INDEX || DEFAULT_CPP17_VERSION_INDEX).trim();
  const secrets = [clientId, clientSecret];

  if (!clientId || !clientSecret) {
    const error = new Error('Code execution is not configured. Set JDOODLE_CLIENT_ID and JDOODLE_CLIENT_SECRET in server/.env.');
    error.status = 503;
    throw error;
  }

  let response;
  try {
    response = await fetch(JDOODLE_EXECUTE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId,
        clientSecret,
        script: code,
        language: 'cpp17',
        versionIndex,
        stdin
      }),
      signal: AbortSignal.timeout(20000)
    });
  } catch (fetchError) {
    const isTimeout = fetchError?.name === 'TimeoutError' || fetchError?.name === 'AbortError';
    const message = isTimeout
      ? 'JDoodle execution request timed out. Please try again.'
      : 'Could not reach the JDoodle execution API. Check network connectivity.';
    logJdoodleError({
      upstreamStatus: null,
      errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: fetchError?.message || message,
      secrets
    });
    const error = new Error(message);
    error.status = isTimeout ? 504 : 502;
    throw error;
  }

  const payload = await response.json().catch(() => ({}));
  const bodyStatus = Number(payload?.statusCode);
  const effectiveStatus = !response.ok
    ? response.status
    : (Number.isFinite(bodyStatus) && bodyStatus >= 400 ? bodyStatus : response.status);
  const apiErrorText = payload?.error ? redactSecrets(payload.error, secrets) : '';

  if (effectiveStatus >= 400 || apiErrorText) {
    const fallbackMessage = apiErrorText || `JDoodle API returned HTTP ${effectiveStatus}`;
    const isQuota = effectiveStatus === 429 || /limit|quota|credit|exhaust/i.test(fallbackMessage);
    const isAuth = effectiveStatus === 401 || effectiveStatus === 403;

    logJdoodleError({
      upstreamStatus: effectiveStatus,
      errorCode: payload?.errorCode || (isQuota ? 'QUOTA_EXCEEDED' : undefined),
      message: fallbackMessage,
      secrets
    });

    let userMessage = `JDoodle execution failed (HTTP ${effectiveStatus}): ${fallbackMessage}`;
    if (isQuota) {
      userMessage = `JDoodle execution quota or rate limit reached: ${fallbackMessage}`;
    } else if (isAuth) {
      userMessage = 'JDoodle rejected the configured credentials. Check JDOODLE_CLIENT_ID and JDOODLE_CLIENT_SECRET.';
    }

    const error = new Error(userMessage);
    error.status = isQuota ? 429 : 502;
    error.upstreamStatus = effectiveStatus;
    throw error;
  }

  if (typeof payload !== 'object' || payload === null || (!('output' in payload) && !('statusCode' in payload))) {
    logJdoodleError({
      upstreamStatus: response.status,
      errorCode: 'INVALID_RESPONSE',
      message: 'Unexpected response payload from JDoodle API',
      secrets
    });
    const error = new Error('JDoodle returned an unexpected response payload.');
    error.status = 502;
    throw error;
  }

  return normalizeJdoodleOutput(payload);
}
