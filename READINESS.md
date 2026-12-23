# Readiness report — 22 December 2026 (Phase 03, finalized early)

Agent and tool status (later pass, same day): see [AGENT-TOOLS-READINESS.md](AGENT-TOOLS-READINESS.md). `npm test` is now 34/34.

**Verdict: a working private preview. The core command-to-video path passes on the current build. The full Phase 03 test suite has NOT completed a clean run. Not ready for production or for relying on it for legal compliance.**

## Current build: verified
| Check | Result |
|---|---|
| Smoke test `tests/smoke.py`: `/logo ARe Technology 6s 720p`, render, download, full decode | **PASS** (10 s): VP8 WebM, 1280×720, 6.00 s, 180 frames, 2,326,921 bytes, no browser errors |
| `npm test` (unit, API, security, commands, templates, FREE ONLY) | **30/30 pass** |

Sample from the smoke test: `samples/smoke-are-logo-6s-720p.webm`.

## Passed during Phase 03, not repeated on the final build
Browser code did not change afterwards; the server later changed how awareness-video commands are handled.

- `tests/video_e2e.py` 19/19 (includes H.264 MP4 at 1280×720 without audio) and `tests/e2e.py` 28/28.
- From partial `tests/studio_e2e.py` runs: 15 templates listed; 14 rendered at 5 s and decoded, and the awareness template was export-blocked; 15 s vertical intro (450 frames); 30 s video with three uploaded images; Bangla subtitles burned in; audio onset and picture cut on time (2.000 s / 3.000 s); 1080p at 24 fps; 60 s video (1800 frames, 51–86 s to render); music visualizer; pipeline run, cancel and retry; compliance block and second-reviewer approval.

## Failed or unfinished
- `studio_e2e.py` never passed end to end. One run stopped on an ignored single quoted line in `/gaming` (fixed, covered by unit tests). A later run timed out finding the command box after the 60 s render; **cause not diagnosed** (low memory on the 2 GB test machine is a guess). The final run was stopped before producing results.
- **Pending on the final build:** that whole suite, including the 15-template and 1080p/60 s runs, project persistence after reload, timeline drag-resize, the five themes, mobile/tablet overflow, and the whiteboard link.
- Sample frames and screenshots in `samples/phase03/` were not visually reviewed for design quality.

## What exists (see "Verified" above for what is tested)
- 15 editable templates; Bangla and English commands; concept and script built from templates (**not AI-written**).
- Ten-stage pipeline (Command → Export) with settings, status, session logs, retry and cancel.
- Workspace: template/agent selector, preview, inspector, timeline, floating console, five themes.
- 720p/1080p, 24/30 fps, 16:9, 9:16, 1:1, subtitles, uploaded images and audio.

## Commands
`/cinematic /logo3d /product /corporate /reels /shorts /tech /sports /motion /news /music /education /event /app /gaming`, plus `/logo /video /animate /storyboard /render /export /free-status`.
Options: `720p|1080p`, `24fps|30fps`, `subtitles`, `zoom in|zoom out|pan`, `9:16|1:1`.

## Output formats
- WebM: VP8 (VP9 fallback), Opus audio.
- MP4: H.264, only where the browser can encode it. **MP4 with audio is untested** (no AAC encoder in the test browser).
- New command videos default to 720p, so square is 720×720. Older videos keep their original size.

## Native AI video: NOT CONNECTED
No authorized, verified free video-generation connection exists in this app. Arena Video is a manual link plus local file import. Output here is motion graphics, not AI-generated footage.

## Safeguards
- FREE ONLY is on by default; paid provider calls are refused. Only the operator can change it (`TITANX_ALLOW_PAID=1`).
- Screening, jurisdiction, licence, platform authorization and human-approval checks remain. Responsible Gaming videos need approval from a second person. Nothing is published externally.

## Limitations
- Screening does not inspect images, footage or audio; a person must review them.
- Rendering is in the browser, so the server cannot prove an exported file matches the approved timeline.
- Needs WebCodecs over HTTPS or localhost. Safari, Firefox and real phones are untested.
- No live AI provider has been called. SQLite single server; no MFA or password reset.
- Legal review and an independent security review are needed before production.
