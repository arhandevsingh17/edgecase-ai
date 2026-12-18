# EdgeCase AI

**Find the bugs before they find you.**

EdgeCase AI is an AI-assisted C++17 code review and edge-case validation workspace. It helps developers inspect program logic, identify potential defects, reason about algorithmic complexity, generate test ideas, and validate code through an external compiler service.

> **Project status:** Working MVP deployed on Vercel. The production frontend, Express API, Gemini analysis, and JDoodle C++ execution have been deployed and smoke-tested. AI findings are advisory; always compile, test, and inspect suggested fixes yourself.

## Live project

| Resource | Link |
|---|---|
| **Live application** | https://edgecase-ai-arhan11.vercel.app |
| **Backend API** | https://edgecase-ai-api.vercel.app |
| **API health** | https://edgecase-ai-api.vercel.app/api/health |
| **GitHub repository** | https://github.com/arhandevsingh17/edgecase-ai |
| **Developer portfolio** | https://portfolio-ivory-five-89.vercel.app |
| **Portfolio source** | https://github.com/arhandevsingh17/portfolio |

## The problem

C++ solutions can compile and pass ordinary examples while still failing on empty inputs, negative values, duplicate values, boundary conditions, integer limits, or unusual input combinations. A compiler confirms whether code builds; it does not explain every logical risk or guarantee that meaningful edge cases have been considered.

## What EdgeCase AI does

- **AI code review:** Produces a structured review with a summary, potential bugs, severity, line references, explanations, and suggested fixes.
- **Edge-case generation:** Suggests adversarial inputs, explains why they matter, and describes expected behaviour.
- **Complexity review:** Estimates time and auxiliary-space complexity with an explanation.
- **C++17 execution:** Sends code and standard input to JDoodle by default, with optional support for a Judge0-compatible execution API.
- **Review history:** Persists review history in MongoDB when configured and falls back to browser storage when MongoDB is unavailable.

AI analysis and code execution are deliberately separate. The AI model is instructed not to claim that it compiled or ran a program. An edge-case suggestion is not proof of correctness until it has actually been executed and checked.

## Application screenshot

![EdgeCase AI application screenshot](docs/screenshots/Screenshot.png)

## Analysis history screenshot

![EdgeCase AI Analysis history screenshot](docs/screenshots/History.png)




## Technology stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19, Vite 7 | Browser application and development server |
| Code editor | Monaco Editor | C++ source editing |
| UI icons | Lucide React | Interface icons |
| Backend | Node.js, Express 5 | REST API and server-side integrations |
| AI analysis | Google Gemini API | Structured static code review |
| C++ execution | JDoodle Compiler API | C++17 compilation and execution; production provider |
| Optional execution provider | Judge0-compatible API | Alternative C++17 execution provider |
| Database | MongoDB, Mongoose | Optional persistent analysis history |
| Hosting | Vercel | Separate frontend and backend deployments |

## Architecture

### Production deployment

The frontend and backend are deployed as separate Vercel projects from this GitHub repository. The root `vercel.json` rewrites frontend `/api/*` requests to the backend deployment.

```text
Browser
   |
   v
Vercel frontend
edgecase-ai-arhan11.vercel.app
   |
   | /api/* rewrite
   v
Vercel Express API
edgecase-ai-api.vercel.app
   |              |                |
   v              v                v
Gemini API     JDoodle API      MongoDB
AI analysis    C++17 runner     optional history
```

The backend exposes JSON endpoints and does not serve the frontend's static build. The frontend is hosted independently.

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
   analysis   C++17 run     optional history
```

## Repository structure

```text
edgecase-ai/
├── client/                 # React + Vite frontend
├── server/                 # Express API, services, models and tests
├── docs/
│   └── screenshots/        # Application screenshots used in documentation
├── portfolio/
│   └── README.md           # Portfolio, profile and project links
├── vercel.json              # Frontend API rewrite to the backend deployment
├── package.json             # npm workspaces and root scripts
└── README.md
```

## Getting started

### Requirements

- Node.js 20 or newer
- npm
- API credentials for the integrations you want to test (Gemini and JDoodle; MongoDB is optional)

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

### Run checks and build the frontend

```bash
npm test
npm run check
npm run build
```

The root `npm start` command starts the Express API only. To use the complete local application, run `npm run dev` so both the frontend and backend are running.

## Environment variables

Copy `server/.env.example` to `server/.env` and configure the required values.

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | For AI analysis | Google Gemini API key. Keep it server-side. |
| `GEMINI_MODEL` | No | Gemini model identifier. The production deployment currently uses `gemini-3.5-flash-lite`; choose a model enabled for your Google AI Studio project. |
| `EXECUTION_PROVIDER` | No | `jdoodle` (default) or `judge0`. |
| `JDOODLE_CLIENT_ID` | For JDoodle execution | JDoodle API client ID. |
| `JDOODLE_CLIENT_SECRET` | For JDoodle execution | JDoodle API client secret. Keep it server-side. |
| `JDOODLE_VERSION_INDEX` | No | C++17 compiler version index; defaults to `3`. |
| `JUDGE0_API_URL` | Only when using Judge0 | Base URL of an authorised Judge0-compatible service. |
| `JUDGE0_AUTH_TOKEN` | Host-dependent | Optional Judge0 authentication token. |
| `JUDGE0_AUTH_USER` | Host-dependent | Optional Judge0 authentication user value. |
| `MONGODB_URI` | No | MongoDB connection string. If not configured or unavailable, history uses browser storage. |
| `PORT` | No | Local Express port; defaults to `4000`. |
| `NODE_ENV` | No | Runtime environment, such as `development` or `production`. |
| `CLIENT_ORIGIN` | Development only | Allowed frontend origin; defaults to `http://localhost:5173`. |
| `MAX_CODE_CHARS` | No | Maximum source-code length; defaults to `20000`. |

**Credential safety:** Never commit `server/.env`. Never expose Gemini, JDoodle, or Judge0 credentials through frontend code or `VITE_*` variables. Code submitted for analysis is sent to Google; code submitted for execution is sent to the configured execution provider. Do not submit secrets or code you are not authorised to share.

## AI analysis implementation

The backend calls the Gemini `generateContent` API and requests a structured JSON response containing:

- A concise summary and overall risk level
- Potential bugs with severity, line number, explanation, and fix
- Suggested edge cases with input, rationale, and expected behaviour
- Time and space complexity estimates
- Optimisation suggestions
- Corrected code when a correction is justified
- A confidence level

The backend normalises and validates the returned structure before sending it to the frontend. The model is explicitly instructed to perform static analysis and not to claim that it compiled or executed the submitted program.

The production deployment currently uses `gemini-3.5-flash-lite`. Gemini availability and request limits depend on the Google AI Studio project and its quota.

## C++ execution implementation

The execution service selects a provider using `EXECUTION_PROVIDER`.

- **JDoodle (production default):** Sends C++17 source code and stdin to the JDoodle Compiler API and normalises the response into execution status, output, compiler/runtime errors, CPU time, and memory information.
- **Judge0 (optional):** Uses a configured Judge0-compatible API when `EXECUTION_PROVIDER=judge0`. The current adapter uses the C++17 language ID configured in the source.

Code execution is performed by an external sandbox service. The application does not execute submitted C++ directly inside the Node.js server with `child_process`.

## API endpoints

The production API base URL is https://edgecase-ai-api.vercel.app.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Returns JSON confirming the backend service is running. |
| `GET` | `/api/health` | Reports whether the AI key and execution provider are configured, and whether MongoDB is connected. |
| `POST` | `/api/analyze` | Performs Gemini-based C++ analysis. |
| `POST` | `/api/execute` | Compiles and executes C++17 through the configured provider. |
| `GET` | `/api/history?sessionId=...` | Retrieves saved history for a browser session when MongoDB is connected; otherwise returns the browser-fallback status. |

Example analysis request:

```json
{
  "sessionId": "your-browser-session-id",
  "task": "Review this solution for correctness and edge cases.",
  "code": "#include <iostream>\\nint main(){ return 0; }"
}
```

## Deployment on Vercel

### Production deployments

- **Frontend project:** `edgecase-ai`
  - URL: https://edgecase-ai-arhan11.vercel.app
  - Hosts the React + Vite client.
- **Backend project:** `edgecase-ai-api`
  - URL: https://edgecase-ai-api.vercel.app
  - Root directory: `server`
  - Hosts the Express API.
- **Routing:** The root `vercel.json` forwards frontend `/api/*` requests to the backend API.

Both projects are connected to the same GitHub repository and deploy from the `main` branch. Backend credentials and model configuration are stored as server-side Vercel environment variables.

### Production smoke checks

The deployed application has been checked successfully for:

- Frontend access and API routing through the Vercel rewrite.
- Backend root and `/api/health` responses.
- Gemini analysis returning a structured review (successful production API response).
- C++17 execution returning the expected program output.

The production health response has reported AI and execution as configured. MongoDB is currently not connected, so analysis history uses the browser-storage fallback.

A successful health response confirms configuration, not Gemini quota or provider availability. Live AI analysis and execution also depend on the third-party services' uptime, credentials, and quotas.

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

## Open-source ecosystem and licenses

| Project | How it is used | License | Links |
|---|---|---|---|
| Monaco Editor | Browser-based code editor | MIT | [GitHub](https://github.com/microsoft/monaco-editor) · [Documentation](https://microsoft.github.io/monaco-editor/) |
| Judge0 | Optional external code-execution provider | GNU GPL v3.0 | [GitHub](https://github.com/judge0/judge0) · [API documentation](https://ce.judge0.com/docs) |

EdgeCase AI uses Monaco as a package dependency and communicates with Judge0 through its API when that optional provider is configured; it does not copy or redistribute Judge0 source code. Review third-party licenses and service terms before modifying or redistributing any dependency or external project.

## Current limitations

- AI analysis can produce incorrect or incomplete findings; developers must verify suggestions.
- Generated edge cases are proposals, not proof of complete test coverage.
- AI analysis depends on Gemini availability, rate limits, and quota.
- C++ execution depends on valid credentials, quota, and availability from the configured external execution provider.
- MongoDB persistence is not currently enabled in production; browser storage is used for review history.
- The MVP does not provide user authentication. Browser session IDs are used for history separation and are not an authentication mechanism.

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
