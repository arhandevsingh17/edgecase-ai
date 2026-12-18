# 5–7 minute evaluation video outline

Record only after the deployed product works. Replace all bracketed values with verified facts and your actual URLs.

## 0:00–0:40 — Introduction

"Hi, I'm [name]. This is EdgeCase AI, an AI-assisted C++ code review workspace. It helps developers inspect potential bugs, think about edge cases, understand complexity, and validate code using a separate compiler sandbox."

## 0:40–1:25 — Problem

"A program can compile and pass a normal example but still fail on negative numbers, empty inputs, duplicates, boundary values, or overflow. Students often test only the sample input, and a generic explanation does not necessarily show what inputs could break the solution."

## 1:25–2:15 — Startup inspiration

"My startup inspiration is ByteAsk, an AI coding-agent startup for C and C++. The Economic Times reported its $1 million pre-seed round on 24 September 2026, led by Y Combinator and Entrepreneur First. ByteAsk focuses on reliability and verification in professional engineering workflows. EdgeCase AI explores a narrower, learner-focused problem: individual C++ review and edge-case reasoning."

Show the source article and YC profile on screen. Do not describe ByteAsk's internal features as your own.

## 2:15–3:00 — Open-source ecosystem and architecture

"I used Monaco Editor as the browser code editor and integrated a Judge0-compatible service for sandboxed execution. The frontend is React, the API is Node and Express, Gemini provides structured analysis, and MongoDB stores review history when configured."

Show the repository and dependency/license notes.

## 3:00–5:40 — Live demo

1. Open the C++ workspace and show the sample `maxElement` function.
2. Explain why initializing the maximum to zero can fail for all-negative arrays.
3. Click Analyze with AI and show the issue, line reference, edge-case suggestions, and complexity report.
4. Open the Edge cases tab and load the negative-number input.
5. Click Run code and show the actual execution result from the configured runner.
6. Load the suggested correction, rerun the same input, and compare the result.
7. Open history and show the saved review.

Only claim that execution, AI, and database persistence worked if each was tested in the deployed version.

## 5:40–6:30 — Limitations and future scope

"AI findings are advisory, so the app separates static analysis from actual execution. Generated cases are suggestions until run. Next I would add automated execution of every generated test, compiler sanitizers, repository-level context, and GitHub pull-request integration."

## 6:30–7:00 — Close

Show the deployed application, GitHub repository, and personal portfolio domain. Thank the evaluator.
