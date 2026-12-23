# ARe TITAN X — AI Creative & Advertising Compliance OS
**Create. Verify. Approve. Publish Responsibly.**

See `READINESS.md` for what is verified and what is still missing before production use.

## Run

```bash
cd titanx
npm install
npm run build
npm start          # http://localhost:3000
```

Node 20+. On first visit, create the owner account with the one-time code in `data/SETUP_CODE.txt`.

```bash
npm run typecheck
npm test                      # 29 rules, API, command, workflow and security tests
python3 tests/video_e2e.py    # command-to-video; also needs `pip install av pillow`
python3 tests/e2e.py          # browser walk-through; needs `pip install playwright && playwright install chromium`
```
The e2e script contacts example.com and Google's policy page, so it needs internet access.

## Command to video (free, local)
Open **Video & Motion** and type, for example, `/logo ARe Technology 6s` or `৬ সেকেন্ডের লোগো ভিডিও বানাও`, then `/export`.
This is motion graphics encoded in your browser, **not generative AI**. All commands, formats and limits are in `READINESS.md`.
`FREE ONLY` is the default and blocks paid provider calls; an operator can lift it with `TITANX_ALLOW_PAID=1`.

## First-time workflow
1. **Projects** → create a project (brief, category, copy, targeting).
2. **Image / Video studio** → build the creative, save, **Submit**.
3. **Approvals & Exports** → a reviewer approves that exact version.
4. Export from the studio, project page or a whiteboard Export node.

General (non-regulated) work can be exported once screening is clean. Gambling and responsible-gaming work
also needs human approval, from someone other than the submitter. So create a second user with the
`reviewer` role in **Super Admin**.

### Unlocking a regulated (gambling) project
All of these must be true, in a country where it is lawful:
1. Compliance Center → Jurisdictions: a reviewer records the country as lawful with a licence, with an official https source (re-check every 180 days).
2. Licences: add the operator licence, then verify it (registry URL, number, expiry).
3. Platform authorization: record and verify the written permission for each platform.
4. Policy profiles: Retrieve, read the full source, mark verified (lasts 90 days).
5. Landing Auditor: pass an audit of the exact destination URL (lasts 7 days).

**Bangladesh is locked as Prohibited** (Gambling Prevention Act, 2026). Have counsel confirm the legal position for every market, including this one.

## Roles
| Role | Can |
|---|---|
| owner / admin | everything (only owners manage owners) |
| creative | own or granted projects, studios, assets, workflows, AI, export |
| reviewer | all projects, compliance registers, approvals, audits, run, export |
| viewer | read granted projects |

## Environment variables
See `.env.example`. Start with `node --env-file=.env server/index.js`. In production set `TITANX_SECRET`,
terminate TLS in front of the app, and back up `TITANX_DATA`.

## Integrations
Save keys in **Integrations** (admin) and press **Test connection**. Keys are AES-256-GCM encrypted.

| Provider | What works today |
|---|---|
| (all paid generation) | blocked unless the operator sets `TITANX_ALLOW_PAID=1` |
| OpenAI | model discovery, text, image generate/edit, voiceover |
| Google Gemini | model discovery, text, image generate/edit |
| Anthropic | model discovery, text |
| ElevenLabs | connection test and voice list only |
| Supabase, Meta, Google | credential/token connection test only |
| MCP (HTTP) | `initialize` handshake only |
| Webhook | test ping; workflow Webhook node delivers the approved copy pack |
| Firebase, cloud storage, video generation | credentials stored only, no adapter |

For text agents: after connecting, open **AI Agents → Configure** and assign a model.
Every paid call needs a confirmation, counts against the daily limit and the agent's monthly budget, and is logged.

## Layout
```
server/  app.js (API, auth, RBAC) · core.js (gates, export) · compliance.js (rules)
         workflow.js (engine) · auditor.js · providers.js · net.js (SSRF guard) · db.js
src/     React + TypeScript + Tailwind + React Flow + Three.js
tests/   compliance, API, command and browser tests
samples/ verified 6 s output files
data/    created at runtime: SQLite database, media, exports, encryption key (not for git)
```
To add a provider, add an entry in `PROVIDERS` and a branch in `testConnection` / `generate*` in `server/providers.js`.
