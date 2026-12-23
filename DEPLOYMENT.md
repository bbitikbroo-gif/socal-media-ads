# ARe TITAN X — Deployment

## Requirements
- Node.js 20+, ~2 GB RAM
- Persistent disk for `TITANX_DATA` (SQLite + media). Back it up regularly.

## Environment
| Variable | Required | Purpose |
|---|---|---|
| `PORT` | no (default 3000) | HTTP port |
| `TITANX_DATA` | no (default `./data`) | Database + media directory |
| `TITANX_SECRET` | **yes in production** | Encrypts stored API keys. Generate: `openssl rand -hex 32` |

Copy `.env.example` to your environment and set `TITANX_SECRET`.

## Run
```bash
npm ci
npm run build
npm start
```
First run prints a one-time setup code (also in `$TITANX_DATA/SETUP_CODE.txt`). Use it to create the owner account, then delete the file.

## Docker
```bash
docker build -t titanx .
docker run -d -p 3000:3000 -e TITANX_SECRET=<secret> -v titanx-data:/data titanx
```

## Security checklist
- Set `TITANX_SECRET` (never commit it)
- Put the app behind HTTPS (reverse proxy)
- Back up `$TITANX_DATA` daily; the audit chain detects tampering
- Keep FREE ONLY on unless you approve paid provider calls
- Verify policy records every 90 days in Compliance Center

## Tests
```bash
npm test                    # unit + API (38+)
timeout 90 python3 tests/smoke.py        # 6s video export
timeout 90 python3 tests/e2e.py          # critical path 28/28
timeout 90 python3 tests/ultra_smoke.py  # Ultra Admin UI
```
