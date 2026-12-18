# Start here — EdgeCase AI

## 1. Open in Google Antigravity

Unzip the project, then open the `edgecase-ai` folder in Antigravity. Read `docs/ANTIGRAVITY_BRIEF.md` before asking the agent to change anything.

## 2. Install and run

```bash
npm install
cp server/.env.example server/.env
npm run dev
```

Open `http://localhost:5173`.

## 3. Connect AI analysis

1. Open [Google AI Studio API keys](https://aistudio.google.com/apikey).
2. Create an API key if your account is eligible for API access.
3. Put it in `server/.env` as `GEMINI_API_KEY=...`.
4. Keep the key private and restart the backend.

The configured model is `gemini-3.8-flash`. You can change `GEMINI_MODEL` if your account does not expose it. Gemini API eligibility, quotas, and billing depend on the Google account/project; do not assume unlimited free use.

## 4. Connect C++ execution

The example `.env` points to a community-hosted Judge0-compatible endpoint. It may have queue limits or availability changes. If it rejects requests, configure another Judge0-compatible instance and add any credentials its operator requires. Never run arbitrary C++ with Node's `child_process` in the web API.

## 5. Connect MongoDB

Create a MongoDB Atlas cluster, copy its connection string into `MONGODB_URI`, replace the username/password placeholders, and restart the backend. Without this, the browser's local storage keeps history on that device only.

## 6. Verify locally before deployment

```bash
npm run check
npm run build
npm start
```

Then open `http://localhost:4000/api/health`. Verify AI analysis, actual C++ execution, and MongoDB separately. A `true` health flag only means the related config/connection is present; still test a real request.

## 7. GitHub

Create a public repository named `edgecase-ai` in your GitHub account, then from this folder run:

```bash
git init
git add .
git commit -m "feat: build EdgeCase AI MVP"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/edgecase-ai.git
git push -u origin main
```

Replace `YOUR_GITHUB_USERNAME`. Confirm `.env` is not staged.

## 8. Deploy

Create a Render Blueprint from the GitHub repository; it will use `render.yaml`. Add the Gemini key and MongoDB URI as secret environment variables. Check the Judge0 service URL and terms before relying on it. Copy the final Render URL into `portfolio/index.html` and `README.md`.

## 9. Personal domain

Edit `portfolio/index.html` and deploy the `portfolio/` folder as a static website. The free `is-a.dev` service offers developer subdomains, but it requires a reviewed GitHub pull request and its own instructions explicitly say applicants should write their request themselves. Read the rules and verify with faculty whether a subdomain satisfies the personal-domain rubric. A paid `.dev`, `.tech`, or `.in` domain is another option if budget permits.

## 10. Record the walkthrough

Use `docs/DEMO_SCRIPT.md`. Show the real deployed app and only claim features that you personally verified.
