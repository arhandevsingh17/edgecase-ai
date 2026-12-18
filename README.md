# EdgeCase AI

**Find the bugs before they find you.** EdgeCase AI is an AI-assisted C++ code review workspace that helps developers inspect logic, think through edge cases, understand algorithmic complexity, and validate code with a sandboxed compiler service.

> Academic project / MVP. AI analysis is advisory, generated edge cases are suggestions until executed, and code execution depends on a configured JDoodle Compiler API account (or optional Judge0-compatible service). Do not submit secrets or private code you are not authorised to share.

## Product overview

A developer can paste or edit a C++17 program, request a structured AI review, inspect potential issues and complexity, load a suggested correction into the editor, enter standard input, and execute the program through an external Judge0-compatible sandbox.

### Problem statement

Learners and individual C++ developers frequently test only the obvious input. A solution may compile and pass a normal example while failing on empty inputs, negative values, duplicates, integer boundaries, or other edge conditions. Generic code explanations do not necessarily provide a disciplined validation workflow.

### Proposed solution

EdgeCase AI combines:

- **AI code review:** concrete potential bugs, severity, line references, explanations, and suggested fixes.
- **Edge-case design:** structured adversarial test-input ideas with rationale and expected behavior.
- **Complexity review:** time and auxiliary-space estimates with explanation.
- **Code execution:** C++17 compile/run through the JDoodle Compiler API (with optional Judge0-compatible provider support).
- **History:** saved reviews in MongoDB when configured, with a browser-local fallback for the MVP.

## Startup inspiration and funding reference

### ByteAsk

EdgeCase AI is inspired by the problem space addressed by **ByteAsk**, an AI coding-agent startup focused on C and C++ development. The Economic Times reported on **24 September 2026** that ByteAsk raised a **US$1 million pre-seed round** led by Y Combinator and Entrepreneur First, with angel participation. ByteAsk focuses on engineering workflows in which reliability, verification, performance, and context matter.

- [The Economic Times — ByteAsk raises $1 million from YC and Entrepreneur First (24 Sep 2026)](https://economictimes.indiatimes.com/tech/startups/ai-coding-startup-byteask-raises-1-million-from-yc-entrepreneur-first/articleshow/134443548.cms)
- [Y Combinator — ByteAsk company profile](https://www.ycombinator.com/companies/byteask)
- [Inc42 — Startups to watch, September 2026](https://inc42.com/startups/30-startups-to-watch-startups-that-caught-our-eye-in-september-2026/)

**Market and business-model context:** ByteAsk's initial customer focus is described as large firms working in areas such as trading, automotive, and embedded systems. Inc42 describes a model combining subscriptions and enterprise services. EdgeCase AI is not a clone of ByteAsk: it is scoped as an accessible, individual-developer and student workflow for code review, edge-case thinking, and learning-oriented explanations. The product, UX, data model, and implementation in this repository are original.

## Open-source ecosystem

| Project | Use in EdgeCase AI | License | Reference |
|---|---|---|---|
| Judge0 | External sandboxed compilation and execution API | GNU GPL v3.0 | [Repository](https://github.com/judge0/judge0) · [API docs](https://ce.judge0.com/docs) |
| Monaco Editor | Browser code-editing component | MIT | [Repository](https://github.com/microsoft/monaco-editor) · [Documentation](https://microsoft.github.io/monaco-editor/) |

This repository integrates Monaco as an npm dependency and talks to Judge0 over HTTP. It does not copy or redistribute Judge0 source code. If you fork, modify, self-host, or distribute Judge0 itself, review and comply with its GPL-3.0 terms. Preserve third-party notices when required.

## Screenshots

Add your own screenshots after running the application:

- `docs/screenshots/workspace.png`
- `docs/screenshots/analysis-report.png`
- `docs/screenshots/edge-cases.png`

Do not submit placeholder screenshots as proof of a working feature.

## Technology stack

- Frontend: React 19, Vite, Monaco Editor, Lucide React, custom CSS
- Backend: Node.js, Express 5
- AI: Google Gemini API (model configurable through `GEMINI_MODEL`)
- Execution: JDoodle Compiler API (`cpp17`, default `versionIndex: "3"` / GCC 15.2.1); optional Judge0-compatible API (`EXECUTION_PROVIDER=judge0`, C++17 language ID `54`)
- Database: MongoDB + Mongoose (optional in local development)
- Deployment: Render blueprint included; the Express service serves the built React app and API from one origin

## Architecture

```text
Browser (React + Monaco)
        |
        | /api/analyze
        | /api/execute
        | /api/history
        v
Node.js + Express API
   |             |              |
   |             |              +--> MongoDB Atlas (review history)
   |             +-----------------> JDoodle Compiler API (or optional Judge0)
   +-------------------------------> Gemini API (structured code review)
```

## Local installation

**Requirements:** Node.js 20 or newer and npm. Docker is not required for the application itself.

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/edgecase-ai.git
cd edgecase-ai
npm install
cp server/.env.example server/.env
```

Edit `server/.env` and add the credentials you have. Then start both frontend and backend:

```bash
npm run dev
```

Open `http://localhost:5173`.

For a production-like local run:

```bash
npm run build
npm start
```

Open `http://localhost:4000`.

## Environment variables

| Variable | Required? | Description |
|---|---|---|
| `GEMINI_API_KEY` | For real AI analysis | API key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.8-flash`; choose a currently enabled model in your account |
| `MONGODB_URI` | No for local fallback | MongoDB Atlas connection string |
| `EXECUTION_PROVIDER` | No | `jdoodle` (default) or `judge0` (optional) |
| `JDOODLE_CLIENT_ID` | For JDoodle execution | Client ID from [JDoodle REST API](https://www.jdoodle.com/docs/api/rest) |
| `JDOODLE_CLIENT_SECRET` | For JDoodle execution | Client secret from JDoodle (keep server-side only) |
| `JDOODLE_VERSION_INDEX` | No | C++17 compiler version index; defaults to `3` (GCC 15.2.1) |
| `JUDGE0_API_URL` | Only if `EXECUTION_PROVIDER=judge0` | Base URL of an authorised Judge0-compatible API instance |
| `JUDGE0_AUTH_TOKEN` | Judge0 host-dependent | Optional Judge0 `X-Auth-Token` credential |
| `JUDGE0_AUTH_USER` | Judge0 host-dependent | Optional Judge0 `X-Auth-User` credential |
| `PORT` | No | Express port; defaults to `4000` |
| `NODE_ENV` | No | `development` or `production` |
| `CLIENT_ORIGIN` | Development only | Allowed Vite origin; defaults to `http://localhost:5173` |
| `MAX_CODE_CHARS` | No | Maximum source size; defaults to `20000` |

**Credential safety:** Never commit `server/.env`. Never put Gemini, JDoodle, or Judge0 keys in `VITE_*` frontend variables. Requests for AI analysis send the code to Google; execution sends code and stdin to JDoodle (or the configured Judge0 host). Tell users this before they submit proprietary code.

## AI implementation details

`server/src/services/gemini.js` calls the Gemini `generateContent` REST API from the backend. It asks the model to return a JSON object containing a summary, potential bugs, edge cases, complexity, optimizations, corrected code, and confidence. The API parses and validates the response shape before returning it to the frontend.

The model is instructed not to claim it compiled or executed code. Static analysis and actual runtime execution are separate operations. Edge-case ideas are not marked as passing/failing until the user executes them.

## Code execution details

`server/src/services/executor.js` dispatches C++17 execution to the configured provider (`EXECUTION_PROVIDER`, defaulting to `jdoodle`):

- **JDoodle (default — `server/src/services/jdoodle.js`):** sends `POST https://api.jdoodle.com/v1/execute` with `script`, `language: "cpp17"`, `versionIndex: "3"` (GCC 15.2.1, overridable via `JDOODLE_VERSION_INDEX`), `stdin`, `clientId`, and `clientSecret`. Normalizes output, CPU time, memory (KB), compiler errors, runtime errors, timeouts, credential errors, and quota exhaustion (`429`) into the workspace's existing execution-result format.
- **Judge0 (optional — `server/src/services/judge0.js`):** used when `EXECUTION_PROVIDER=judge0`. Creates a C++17 submission using language ID `54`, polls the submission token, and normalizes the response.

**Do not replace external sandbox execution with `child_process.exec` on the web server**: running arbitrary source code in the API process is unsafe.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Service and integration status |
| POST | `/api/analyze` | Gemini C++ analysis |
| POST | `/api/execute` | C++17 compile/run via JDoodle (default) or optional Judge0 |
| GET | `/api/history?sessionId=...` | Retrieve this browser session's saved history |

Example analysis request:

```json
{
  "sessionId": "your-browser-session-id",
  "task": "Review this solution for correctness and edge cases.",
  "code": "#include <iostream>\\nint main(){ return 0; }"
}
```

## Deployment on Render

1. Push this repository to a public GitHub repository.
2. In Render, create a new Blueprint and select this repository. Render reads `render.yaml`.
3. Add `GEMINI_API_KEY` as a secret environment variable.
4. Add `MONGODB_URI` if persistent cross-device history is needed.
5. Add `JDOODLE_CLIENT_ID` and `JDOODLE_CLIENT_SECRET` as secret environment variables (or switch `EXECUTION_PROVIDER=judge0` and configure `JUDGE0_API_URL` and any required Judge0 credentials).
6. Wait for the build/deploy to finish, open `/api/health`, and test analysis and execution separately.
7. Replace the illustrative deployment URL below with the real service URL.

**Live application:** `https://YOUR-RENDER-SERVICE.onrender.com`

## Future scope

- Multi-file project review and repository-aware context
- Test harness generation and one-click execution of each generated case
- Differential testing against a reference implementation
- Sanitizer integration (AddressSanitizer and UndefinedBehaviorSanitizer)
- Authentication and private per-user workspaces
- Pull-request review integration for GitHub
- Better explainability through AST/compiler diagnostics and reproducible test fixtures

## Current limitations

- AI output can be incorrect; users must verify findings.
- The edge-case generator proposes cases; it does not automatically prove coverage.
- Code execution requires valid JDoodle API credentials (or a working optional Judge0-compatible endpoint).
- MongoDB persistence is optional; browser storage is used when it is not configured.
- The MVP has no login system. Session IDs are a lightweight history partition, not an authentication mechanism.

## License

This project's original code is released under the MIT License. See [LICENSE](./LICENSE). Third-party dependencies and integrated services remain under their own licenses and terms.
