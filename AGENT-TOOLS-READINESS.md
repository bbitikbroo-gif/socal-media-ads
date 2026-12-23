# ARe TITAN X — Agent & tool readiness (2026-12-22)

"LOCAL" means deterministic rules and templates on your own records. None of it is generative AI. No paid call, purchase, billing or publishing happened.

## Evidence from this pass

| Check | Result |
|---|---|
| `npm test` | 34/34 (includes 4 new tests in `tests/agents.test.js`) |
| `tests/agents_smoke.py` | PASS: 20 Run buttons, one run + download, draft SRT filename, no browser errors |
| `tests/e2e.py` | 28/28 |
| `tests/smoke.py` | PASS: VP8 1280x720, 6.00 s, 180 frames, 2,326,921 bytes |
| `tsc --noEmit`, `vite build` | clean |

Not repeated: studio_e2e, 15-template and 1080p/60 s suites (still pending from Phase 03).

## Agents (20)

Common to all: `POST /api/agents/:key/run`, implementation `server/agents.js`. Run needs `ai` or `review.decide` (owner, admin, creative, reviewer; viewer refused), project access is checked, disabled agents refuse, and every run is recorded. All 20 are exercised by `tests/agents.test.js`. That test checks they run and are labelled, not the quality of every output.

| ID | Agent key | Input | Output | Status |
|---|---|---|---|---|
| A01 | `orchestrator` | project | gate plan + next action (read only) | LOCAL |
| A02 | `creative_director` | keywords, project | 3 template concepts by keyword match | LOCAL, basic |
| A03 | `image` | project (optional) | image/licence inventory, editor guidance | LOCAL · generation NOT CONNECTED |
| A04 | `video` | project | 30 s storyboard from project copy (not saved) | LOCAL · native AI video NOT CONNECTED |
| A05 | `motion` | project + saved video | per-scene motion/transition suggestions, readability warnings | LOCAL, suggestions only |
| A06 | `voice` | project (optional) | audio inventory, recording script | LOCAL · TTS NOT CONNECTED |
| A07 | `writer` | project | copy skeleton from the brief, unreviewed | LOCAL, basic · AI writing NOT CONNECTED |
| A08 | `translator` | project | worksheet with status by language; creates no translation | LOCAL · machine translation NOT CONNECTED |
| A09 | `policy` | project platforms | checklist from stored policy records | LOCAL; no fetch in this run |
| A10 | `legal` | project | recorded jurisdiction facts | LOCAL; not legal advice |
| A11 | `license` | project | matching licences, authorizations, gaps | LOCAL; no registry lookup |
| A12 | `rg` | project + creative text | claim/age/notice keyword screen | LOCAL; text only |
| A13 | `landing` | project URL | existing safe audit; saved report | LOCAL checks + public page fetch |
| A14 | `compliance` | project | findings and per-creative export gate | LOCAL |
| A15 | `review` | project (optional) | pending queue; never decides | LOCAL |
| A16 | `rejection` | pasted notice / history | keyword mapping + recorded notices | LOCAL |
| A17 | `export` | project (optional) | gate readiness, export file presence | LOCAL; publishes nothing |
| A18 | `integration` | none | configured status (no connection test) | LOCAL · admin only |
| A19 | `security` | none | audit chain, DB integrity, sessions, failed logins | LOCAL · admin only; not a pentest |
| A20 | `analytics` | project (optional) | counts from records | LOCAL; no ad-platform data |

Extra limits: `writer`, `video`, `motion`, `creative_director` are refused (403) for gambling projects until eligibility is verified. `landing` also needs `audit.run`.

## Studios and primary tools (15 + assistant)

| Studio | Primary tools | Implementation | Input → output | Permission | Tests | Status |
|---|---|---|---|---|---|---|
| S01 Command Center | dashboard | GET /api/dashboard | records → real counts | signed in, scoped | e2e (load, no overflow) | WORKING |
| S02 Projects | create, edit, screen, submit, copy pack | /api/projects* | form → project, gate | project.write; export | e2e create/screen/copy pack; unit gates | WORKING |
| S03 Whiteboard | 13 templates, nodes, run, stop, save, export JSON | /api/workflows, /api/runs; server/workflow.js | graph → run log, review | workflow.write; run | agents.test: 13/13 templates reach success or approval; e2e | WORKING (general project tested) |
| S04 Image Studio | text/shape/image layers, plain-background removal, PNG, versions, submit | src/pages/ImageStudio.tsx, /api/creatives | assets → PNG | creative.write; export | e2e PNG 1200x628. Background removal: not retested | WORKING; AI generate NOT CONNECTED |
| S05 Video & Motion | commands, templates, storyboard, text animation, audio mixer, SRT/VTT, render | engine.ts, /api/commands | text/media → WebM/MP4 | creative.write; export | smoke 6 s PASS; e2e 6 s. Audio upload: verified in earlier phase only | WORKING; native AI video NOT CONNECTED |
| S06 Asset Library | upload, stock search/import, export history | /api/assets, /api/stock, /api/exports | file → stored asset | asset.write | e2e upload. Stock search: not retested (network) | WORKING |
| S07 Approvals & Exports | review queue, decide, download | /api/reviews*, /api/exports* | submission → decision | review.decide; independent reviewer for regulated | e2e approval; unit | WORKING |
| S08 Compliance Center | jurisdictions, licences, authorizations, policies, fetch | /api/compliance*, /api/policies* | evidence → verified record | compliance.write | e2e licence, policy fetch; unit | WORKING |
| S09 Landing Auditor | audit URL, JSON report | /api/audits; auditor.js | URL → checks | audit.run | e2e example.com | WORKING |
| S10 Rejection Analysis | analyse, appeal draft | /api/rejections* | notice → areas, appeal text | project.write | e2e analysis | WORKING (keyword rules) |
| S11 Multilingual | translations, sign-off, disclosure drafts, SRT | /api/translations* | typed text → record, SRT | project access; reviewer sign-off | e2e save/review; agents_smoke draft filename | WORKING manual; AI draft NOT CONNECTED. SRT uses fixed 4 s cues |
| S12 AI Agents | run, input, configure, history, output download | /api/agents* | project/text → report | run: ai or review.decide; configure: admin | agents.test; agents_smoke | WORKING local |
| S13 Integrations | store/test/remove keys, status | /api/integrations* | key → encrypted record | admin | e2e NOT CONNECTED; unit encryption | STATUS ONLY under FREE ONLY |
| S14 Templates | browse/use workflow and video templates | /api/video-templates, /api/workflows | template → workflow/video | workflow.write / creative.write | e2e; agents.test | WORKING |
| S15 Admin | users, settings, emergency stop, audit chain, backup export | /api/users, /api/admin* | admin actions | owner/admin | e2e audit chain; unit | WORKING |
| S16 Assistant / command console | status questions, slash commands | Assistant.tsx, CommandBar.tsx, /api/commands, /api/ai/assistant | text → reply or project | signed in; creative.write for commands | e2e blockers; commands.test | WORKING rules; AI chat NOT CONNECTED |

## Changed in this pass

- Every agent has a Run button and a free local tool with 102 skills across 20 agents (4–8 per agent), including a white-hat pre-flight skill. All skills audited 2026-12-22: every listed skill appears in its agent output, no empty sections, no errors.; before, text, image and voice agents could not run. Skills are listed on each agent card in the Agents page.
- Run history: non-admins no longer see security/integration output or other people's project-less results.
- Model calls need a provider, FREE ONLY off, per-call approval and the `ai` permission.
- Workflow `generate` nodes use local tools. They never write copy into a project; without human copy the run still fails with NOT CONNECTED. Admin-only agents are blocked inside workflows.
- Multilingual: no "Draft with model" under FREE ONLY; unsigned SRT files are named `-DRAFT-unreviewed`.

## Pending and blockers

| Item | Blocker |
|---|---|
| Native AI video, image, text, voice, translation | No authorized, verified free API access. Manual route: create it elsewhere under that service's terms, import it in Asset Library (video: Import video file), record the licence, submit for review. |
| Licence registry lookup | No connected registry API; a reviewer checks the evidence link. |
| Publishing, ad-platform statistics | No adapter or authorization; out of scope. |
| Policy records for general products | Stored links are gambling policies only; add the right official URL in Compliance. |
| SRT timing | Fixed 4 s cues; adjust in a subtitle editor. |
| Verification gaps | MP4 with audio, Safari, Firefox, real phones; audio upload, background removal and stock search not retested in this pass. |
