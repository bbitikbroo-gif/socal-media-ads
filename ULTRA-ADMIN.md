# ULTRA 2.0 — Super Admin Panel (Final, 2026-12-23)

Premium dark admin panel integrated with ARe TITAN X. Nav: **Ultra Admin 2.0** (owner/admin only). Design: bg #070B16, sidebar #0B1220, cards #111B2E, blue #3B82F6, purple #8B5CF6, cyan #06B6D4.

## Real data (database-connected)

| Module | Features |
|---|---|
| Executive Dashboard | 15 stat cards, 14-day SVG growth charts, byRole/byKind/byStatus breakdowns, recent audit |
| User Management | Search, role/status filter, sort, **pagination (25/page)**, suspend/restore, role change, reset sessions, permanent delete (force option), confirmation modal + audit log |
| Content Management | Creatives + assets tables, search/filter/sort/pagination, delete creative/asset, edit asset name |
| Moderation Queue | Pending + decided reviews, **approve/reject from Ultra** with separation of duties |
| Reports | Rejection notices with policy areas, appeal status |
| Announcements | Publish/delete announcements; banner shows to all signed-in users |
| Audit Logs | Append-only hash-chained, searchable, filterable, paginated, JSON export |
| Security Center | Audit chain, DB integrity, failed logins (24h), sessions, emergency stop, FREE ONLY, key source |
| System Monitoring | Uptime, memory, heap, DB integrity, records, storage, integrations |
| Platform Settings | Platform name, daily paid-call limit, emergency stop, maintenance mode — persistent + validated |

## NOT CONNECTED (defined integration layers, no fake data)

- **Finance & Monetization**: needs payment provider, revenue/payout tables, commission rules
- **Livestream Control**: needs RTMP/WebRTC ingest, WebSocket realtime, stream records
- **Social Graph**: needs public app with follows/likes/comments/views pipeline

## Security

- Security headers: nosniff, SAMEORIGIN, no-referrer, CSP (self-only)
- Bearer token auth (no cookies → no CSRF surface), parameterized SQL, React-escaped output
- Rate limiting on login/setup/commands/ultra routes
- Owner role only changeable by owner; self-delete/suspend blocked
- Every privileged action audit-logged with hash-chain verification
- Session TTL configurable via `TITANX_SESSION_TTL_HOURS` (default 12h)
- Encryption key from `TITANX_SECRET` env or local key file

## Tests

- tests/ultra.test.js: 5 tests (permissions + real data, user actions + audit, stubs, delete/announcements/reports/headers, asset PUT + moderation route)
- tests/ultra_smoke.py: browser smoke PASS
- npm test: **40/40** · e2e 28/28 · video smoke PASS · tsc clean · vite build clean

## Deployment

See DEPLOYMENT.md (env vars, Docker, systemd, nginx, security checklist).

## Launch

```bash
cd /home/user/titanx
npm ci && npm run build
export TITANX_SECRET=$(openssl rand -hex 32)   # required in production
npm start
```
First boot prints a one-time setup code (also in `$TITANX_DATA/SETUP_CODE.txt`). Use it to create the owner account, then delete the file.
