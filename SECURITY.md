# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue for a vulnerability.

Include what you found, how to reproduce it, and what an attacker could do with it. You will get a reply within a few days, and a fix or a decision before anything is disclosed.

Only the latest version on `main` (the live deployment) is supported.

## In scope

- `POST /api/plan` and `GET /api/plan`: input validation, rate limits, body limits, the cross-site checks, and the streamed response.
- Prompt injection: event text or model output that makes an agent ignore its rules or leak its instructions.
- Anything that exposes the model API key, or lets another site spend the model quota.
- Cross-site scripting or content injection in the planner, the results or the exports (`.ics`, text, JSON).

## Out of scope

- Rate-limit bypasses that need many server instances: the limits are in memory and best-effort per instance, as documented in the README.
- The quality of a generated plan (a wrong but harmless suggestion is a bug, not a vulnerability).
- Findings that need a compromised browser, device or Groq/Gemini account.

## How the app is protected

The README's [Quality, safety and accessibility](README.md#quality-safety-and-accessibility) section describes each protection, and `tests/route.test.ts`, `tests/route-guards.test.ts` and `tests/normalize.test.ts` check them. In short: the API key stays on the server (`server-only` imports), every input and every model reply is validated before use, user text is fenced as data in the prompts, only same-origin JSON requests are accepted, bodies are capped while they stream in, runs are rate-limited and abort when the client leaves, and every response carries a Content Security Policy and the other security headers.
