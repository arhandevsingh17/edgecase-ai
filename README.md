# EdgeCase AI

**Find the bugs before they find you.** EdgeCase AI is an AI-assisted C++17 code review and edge-case validation workspace. It helps developers inspect program logic, identify potential defects, reason about algorithmic complexity, generate adversarial test ideas, and validate code through an external compiler service.

> **Project status:** Academic MVP. The frontend is currently deployed on Vercel. The production backend/API deployment is still being prepared, so the public frontend URL should be treated as a frontend preview until the API is deployed and end-to-end checks pass. AI findings are advisory, and generated edge cases must be executed before treating them as verified results.

## Project links

- **Frontend preview:** https://edgecase-ai-arhan11.vercel.app
- **GitHub repository:** https://github.com/arhandevsingh17/edgecase-ai
- **Developer portfolio:** https://portfolio-ivory-five-89.vercel.app
- **Portfolio source:** https://github.com/arhandevsingh17/portfolio

## The problem

C++ solutions can compile and pass ordinary examples while still failing on empty inputs, negative values, duplicate values, boundary conditions, integer limits, or unusual input combinations. A compiler confirms whether code builds; it does not explain every logical risk or guarantee that meaningful edge cases have been considered.

## What EdgeCase AI does

- **AI code review:** Produces a structured review with a summary, potential bugs, severity, line references, explanations, and suggested fixes.
- **Edge-case generation:** Suggests adversarial inputs, explains why they matter, and describes expected behaviour.
- **Complexity review:** Estimates time and auxiliary-space complexity with an explanation.
- **C++17 execution:** Sends code and standard input to JDoodle by default, with optional support for a Judge0-compatible execution API.
- **Review history:** Persists review history in MongoDB when configured and falls back to browser storage when MongoDB is unavailable.

AI analysis and code execution are deliberately separate. The AI model is instructed not to claim that it compiled or ran a program. An edge-case suggestion is not marked as passed or failed until it is actually executed.

## Screenshots

Screenshots should be captured from the running application after the corresponding feature has been tested. Do not use mockups or placeholder images as evidence.

### Code workspace

![EdgeCase AI code workspace](docs/screenshots/workspace.png)

### AI analysis report

![EdgeCase AI analysis report](docs/screenshots/analysis-report.png)

### Edge-case testing and execution

![EdgeCase AI edge-case testing](docs/screenshots/edge-cases.png)

### Review history (optional)

![EdgeCase AI review history](docs/screenshots/history.png)

## Technology stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19, Vite 7 | Browser application and development server |
| Code editor | Monaco Editor | C++ source editing |
| UI icons | Lucide React | Interface icons |
| Backend | Node.js, Express 5 | REST API and server-side integrations |
| AI analysis | Google Gemini API | Structured static code review |
| C++ execution | JDoodle Compiler API | C++17 compilation and execution; default provider |
| Optional execution provider | Judge0-compatible API | Alternative C++17 execution provider |
| Database | MongoDB, Mongoose | Persistent analysis history |
| Hosting | Vercel | Frontend hosting; backend deployment is in progress |

## Architecture

### Local development

```text
Browser
  React + Vite + Monaco Editor (:5173)
          |
          | /api/* (Vite development proxy)
          v
  Node.js + Express API (:4000)
      |          |             |
      v          v             v
   Gemini     JDoodle       MongoDB
   analysis   C++17 run     history
```

### Target production deployment

```text
Browser
   |
   v
Vercel frontend deployment
   |
   | /api/* rewrite (configured after backend deployment)
   v
Vercel Express Function (backend deployment)
   |              |                |
   v              v                v
Gemini API     JDoodle API      MongoDB Atlas
```

The frontend and backend are intended to be deployed as separate Vercel projects from this repository. The backend must be adapted and verified for Vercel Functions before its production URL is published. Vercel's Express integration runs an Express application as a Function; Express static-file serving is not used for deploying the frontend assets. See the [Vercel Express deployment guide](https://vercel.com/docs/frameworks/backend/express) and [Vercel monorepo documentation](https://vercel.com/docs/monorepos).

## Repository structure

```text
edgecase-ai/
├── client/                 # React + Vite frontend
├── server/                 # Express API, services, models and tests
├── docs/
│   └── screenshots/        # Actual application screenshots for this README
├── portfolio/
│   └── README.md           # Portfolio, profile and project links
├── package.json            # npm workspaces and root scripts
└── README.md
```

## Getting started

### Requirements

- Node.js 20 or newer
- npm
- API credentials for the integrations you want to test (Gemini and JDoodle; MongoDB is optional for local development)

### Install

```bash
git clone https://github.com/arhandevsingh17/edgecase-ai.git
cd edgecase-ai
npm install
cp server/.env.example server/.env
```

Edit `server/.env` and add the credentials for the services you want to use. Keep this file private and never commit it.

### Run in development

```bash
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:4000

The Vite development server proxies `/api` requests to the local Express server.

### Build and run the production-like local version

```bash
npm run build
npm start
```

Open http://localhost:4000.

## Environment variables

Copy `server/.env.example` to `server/.env` and configure the required values.

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | For AI analysis | Google Gemini API key. Keep it server-side. |
| `GEMINI_MODEL` | No | Model identifier; defaults to `gemini-3.8-flash` in the current code. Use a model enabled for your Google AI Studio project. |
| `EXECUTION_PROVIDER` | No | `jdoodle` (default) or `judge0`. |
| `JDOODLE_CLIENT_ID` | For JDoodle execution | JDoodle API client ID. |
| `JDOODLE_CLIENT_SECRET` | For JDoodle execution | JDoodle API client secret. Keep it server-side. |
| `JDOODLE_VERSION_INDEX` | No | C++17 compiler version index; defaults to `3`. |
| `JUDGE0_API_URL` | Only when using Judge0 | Base URL of an authorised Judge0-compatible service. |
| `JUDGE0_AUTH_TOKEN` | Host-dependent | Optional Judge0 authentication token. |
| `JUDGE0_AUTH_USER` | Host-dependent | Optional Judge0 authentication user value. |
| `MONGODB_URI` | No for local fallback | MongoDB connection string. Browser storage is used when MongoDB is unavailable. |
| `PORT` | No | Local Express port; defaults to `4000`. |
| `NODE_ENV` | No | Runtime environment, such as `development` or `production`. |
| `CLIENT_ORIGIN` | Development only | Allowed frontend origin; defaults to `http://localhost:5173`. |
| `MAX_CODE_CHARS` | No | Maximum source-code length; defaults to `20000`. |

**Credential safety:** Never commit `server/.env`. Never expose Gemini, JDoodle, or Judge0 credentials through frontend code or `VITE_*` variables. Code submitted for analysis is sent to Google; code submitted for execution is sent to the configured execution provider. Do not submit secrets or code you are not authorised to share.

## AI analysis implementation

The backend calls the Gemini `generateContent` API. It requests a JSON response containing:

- A concise summary and overall risk level
- Potential bugs with severity, line number, explanation, and fix
- Suggested edge cases with input, rationale, and expected behaviour
- Time and space complexity estimates
- Optimisation suggestions
- Corrected code when a correction is justified
- A confidence level

The backend normalises and validates the returned structure before sending it to the frontend. The model is explicitly instructed to perform static analysis and not to claim that it compiled or executed the submitted program.

## C++ execution implementation

The execution service selects a provider using `EXECUTION_PROVIDER`.

- **JDoodle (default):** Sends C++17 source code and stdin to the JDoodle Compiler API and normalises the response into execution status, output, compiler/runtime errors, CPU time, and memory information.
- **Judge0 (optional):** Uses a configured Judge0-compatible API when `EXECUTION_PROVIDER=judge0`. The current adapter uses the C++17 language ID configured in the source.

Code execution is performed by an external sandbox service. The application does not execute submitted C++ directly inside the Node.js server with `child_process`.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Reports API and integration configuration status. |
| `POST` | `/api/analyze` | Performs Gemini-based C++ analysis. |
| `POST` | `/api/execute` | Compiles and executes C++17 through the configured provider. |
| `GET` | `/api/history?sessionId=...` | Retrieves saved history for a browser session when MongoDB is connected. |

Example analysis request:

```json
{
  "sessionId": "your-browser-session-id",
  "task": "Review this solution for correctness and edge cases.",
  "code": "#include <iostream>\\nint main(){ return 0; }"
}
```

## Deployment on Vercel

### Current status

- **Frontend:** Deployed on Vercel at https://edgecase-ai-arhan11.vercel.app.
- **Backend:** Not yet deployed to production. The Express API is being prepared for Vercel Functions.
- **Database and API providers:** MongoDB Atlas, Gemini, and JDoodle remain external services configured through server-side environment variables.

### Planned deployment layout

1. Keep the React + Vite frontend as a Vercel deployment.
2. Deploy the Express API as a separate Vercel backend project from the same GitHub repository after the serverless adaptation is complete.
3. Add the required server-side environment variables to the backend Vercel project.
4. Configure the frontend to route `/api/*` requests to the backend deployment.
5. Verify `/api/health`, AI analysis, C++ execution, and history against the deployed services before describing the application as fully live.

The Vercel backend URL and production API status will be added here after deployment and end-to-end verification. The deployment plan uses Vercel for both frontend and backend.

## Tests and checks

Run the project checks from the repository root:

```bash
npm test
npm run check
```

`npm run check` runs the backend syntax checks and automated tests, then builds the frontend. To test the Gemini integration against a configured API key:

```bash
npm run test:gemini --workspace server
```

Live integration checks require valid service credentials and available API quota. Passing automated tests does not, by itself, prove that the deployed third-party integrations are working.

## Startup and market context

EdgeCase AI explores a focused problem area: making C++ code review and edge-case validation more systematic for students and individual developers.

A relevant company in the broader AI-assisted C/C++ development space is [ByteAsk](https://www.ycombinator.com/companies/byteask). The Economic Times reported on **24 September 2026** that ByteAsk raised a **US$1 million pre-seed round** led by Y Combinator and Entrepreneur First, with angel-investor participation. ByteAsk is focused on AI coding agents for C and C++ development, including high-stakes engineering environments.

- [The Economic Times — AI coding startup ByteAsk raises $1 million (24 September 2026)](https://economictimes.indiatimes.com/tech/startups/ai-coding-startup-byteask-raises-1-million-from-yc-entrepreneur-first/articleshow/134443548.cms)
- [Y Combinator — ByteAsk company profile](https://www.ycombinator.com/companies/byteask)

This is market context only. EdgeCase AI is an independent academic MVP with a narrower learning-oriented workflow; it is not affiliated with ByteAsk, Y Combinator, or Entrepreneur First.

## Open-source ecosystem and licenses

| Project | How it is used | License | Links |
|---|---|---|---|
| Monaco Editor | Browser-based code editor | MIT | [GitHub](https://github.com/microsoft/monaco-editor) · [Documentation](https://microsoft.github.io/monaco-editor/) |
| Judge0 | Optional external code-execution provider | GNU GPL v3.0 | [GitHub](https://github.com/judge0/judge0) · [API documentation](https://ce.judge0.com/docs) |

EdgeCase AI uses Monaco as a package dependency and communicates with Judge0 through its API when that optional provider is configured; it does not copy or redistribute Judge0 source code. Review third-party licenses and service terms before modifying or redistributing any dependency or external project.

## Current limitations

- AI analysis can produce incorrect or incomplete findings; developers must verify suggestions.
- Generated edge cases are proposals, not proof of complete test coverage.
- C++ execution depends on valid credentials, quota, and availability from the configured external execution provider.
- MongoDB persistence is optional; browser storage is the fallback when MongoDB is not connected.
- The MVP does not provide user authentication. Browser session IDs are used for history separation and are not an authentication mechanism.
- The production backend deployment and end-to-end production verification are still pending.

## Future scope

- Multi-file and repository-aware code review
- Test harness generation and batch execution of generated edge cases
- Differential testing against reference implementations
- Sanitizer integration, including AddressSanitizer and UndefinedBehaviorSanitizer
- Authentication and private user workspaces
- GitHub pull-request review integration
- Compiler and AST diagnostics for stronger explainability
- Improved evaluation of AI findings and generated test cases

## License

The original project code is released under the MIT License. See [LICENSE](./LICENSE). Third-party dependencies and external services remain subject to their own licenses and terms.
