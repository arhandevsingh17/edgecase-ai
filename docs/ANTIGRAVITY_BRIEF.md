# Antigravity continuation brief

Use this repository as the source of truth. Do not replace the stack or redesign the app from scratch.

## Product goal

EdgeCase AI is a C++17 code-review workspace for students and individual developers. It should help users inspect correctness, generate useful edge-case ideas, understand complexity, and validate code in a separate sandbox.

## Current implementation

- React + Vite + Monaco frontend in `client/`
- Express API in `server/`
- Gemini structured analysis in `server/src/services/gemini.js`
- Judge0-compatible C++17 execution in `server/src/services/judge0.js`
- Optional MongoDB history via `server/src/models/Analysis.js`
- Browser local-storage fallback for history
- Single-origin Render deployment using `render.yaml`

## Non-negotiable constraints

1. Keep API keys on the backend. Never add secrets to client code or commit `.env` files.
2. Never execute arbitrary C++ through Node `child_process` in the API server. Use an isolated Judge0-compatible service only.
3. The AI must not claim it compiled or ran code. Keep static analysis and execution clearly separate.
4. Edge cases are suggestions until the user actually runs them.
5. Do not invent test results, benchmark results, users, metrics, funding details, or screenshots.
6. Preserve and document third-party licenses. Judge0 is GPL-3.0; Monaco Editor is MIT.
7. Keep the product distinct from ByteAsk: learner-focused individual C++ review, edge-case explanations, and complexity education, not enterprise codebase agents.
8. Run `npm run check` after changes and fix all errors before calling the work complete.

## Next best improvements

1. Validate the `/api/health`, `/api/analyze`, and `/api/execute` flows end-to-end when real credentials are supplied.
2. Add tests for malformed AI output, empty code, code-length limits, Judge0 timeout, compile errors, runtime errors, and accepted execution.
3. Add one-click execution for suggested test inputs and track pass/fail only after actual execution.
4. Add accessible loading, error, and empty states. Keep responsive layout intact.
5. Add screenshots only from the actual running application.
6. Complete portfolio and deployment configuration without putting credentials in source control.

## How to work

Inspect the current files first. Make small, reviewable changes. After each logical change, run `npm run check`. Explain which files changed and why, and identify any feature that remains unverified because credentials or hosted services are missing.
