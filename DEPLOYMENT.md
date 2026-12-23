# ARe TITAN X — Deployment

## Requirements
- Node.js 20+, ~2 GB RAM
- Persistent disk for `TITANX_DATA` (SQLite + media). Back it up regularly.
- Supabase project (optional, for cloud database and storage)

## Environment
| Variable | Required | Purpose |
|---|---|---|
| `PORT` | no (default 3000) | HTTP port |
| `TITANX_DATA` | no (default `./data`) | Database + media directory |
| `TITANX_SECRET` | **yes in production** | Encrypts stored API keys. Generate: `openssl rand -hex 32` |
| `VITE_SUPABASE_URL` | no | Supabase project URL (set from Supabase dashboard) |
| `VITE_SUPABASE_ANON_KEY` | no | Supabase anonymous key (set from Supabase dashboard) |
| `SUPABASE_SERVICE_ROLE_KEY` | no | Supabase service role key (server-side only, never expose to client) |

Copy `.env.example` to your environment and set `TITANX_SECRET`.

## Supabase Setup
A Supabase project has been provisioned (ref: `kritltyrvplhhnqcqshe`). To activate:

1. Get your `VITE_SUPABASE_ANON_KEY` from the Supabase dashboard → Settings → API
2. Add it to `.env` (frontend) and `SUPABASE_SERVICE_ROLE_KEY` to your server environment
3. The database schema migration `init_titanx_schema` has been applied to the Supabase project
4. Storage buckets `media` and `exports` are created with RLS policies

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
docker run -d -p 3000:3000 -e TITANX_SECRET=<secret> -e VITE_SUPABASE_URL=<url> -e VITE_SUPABASE_ANON_KEY=<key> -v titanx-data:/data titanx
```

## Security checklist
- Set `TITANX_SECRET` (never commit it)
- Put the app behind HTTPS (reverse proxy)
- Back up `$TITANX_DATA` daily; the audit chain detects tampering
- Keep FREE ONLY on unless you approve paid provider calls
- Verify policy records every 90 days in Compliance Center
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the client/browser

## Tests
```bash
npm test                    # unit + API (40+)
timeout 90 python3 tests/smoke.py        # 6s video export
timeout 90 python3 tests/e2e.py          # critical path 28/28
timeout 90 python3 tests/ultra_smoke.py  # Ultra Admin UI
```
