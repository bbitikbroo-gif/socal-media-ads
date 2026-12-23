import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, screenText, STATUS } from '../server/compliance.js';
import { isPrivate, safeFetch } from '../server/net.js';
import { auditLanding } from '../server/auditor.js';

const at = Date.parse('2026-12-22');
const project = { name: 'Spring', brief: 'Sportsbook launch', category: 'gambling', country: 'XX', platforms: ['google_ads'], targetMinAge: 18, operatorName: 'Acme Ltd', licenseId: 'L1', landingUrl: 'https://a.example', copy: { headline: 'Bet with Acme', disclosure: '18+. Gamble responsibly.' } };
const facts = {
  at,
  jurisdictions: [{ code: 'XX', name: 'Testland', status: 'licensed', minAge: 18, sourceUrl: 'https://gov.example', verifiedAt: '2026-12-01' }, { code: 'BD', name: 'Bangladesh', status: 'prohibited' }],
  licenses: [{ id: 'L1', status: 'verified', operator: 'Acme Ltd', jurisdiction: 'XX', expires: '2027-12-01' }],
  authorizations: [{ status: 'verified', operator: 'Acme Ltd', jurisdiction: 'XX', platform: 'google_ads', expires: '2027-06-01' }],
  policies: [{ platform: 'google_ads', status: 'verified', verifiedAt: '2026-12-10' }],
  audits: [{ url: 'https://a.example', created: '2026-12-21', checks: [] }],
};
const run = (p = {}, f = {}) => evaluate({ ...facts, ...f, project: { ...project, ...p } });

test('fully verified gambling ad is only eligible for HUMAN review', () => assert.equal(run().status, STATUS.eligible));
test('prohibited jurisdiction overrides valid licence and authorization', () => assert.equal(run({ country: 'BD' }).status, STATUS.prohibited));
test('missing / expired licence requires authorization', () => {
  assert.equal(run({}, { licenses: [] }).status, STATUS.authorization);
  assert.equal(run({}, { licenses: [{ ...facts.licenses[0], expires: '2026-01-01' }] }).status, STATUS.authorization);
  assert.equal(run({}, { authorizations: [] }).status, STATUS.authorization);
});
test('stale or unverified policy and unknown country are Policy Unverified', () => {
  assert.equal(run({}, { policies: [] }).status, STATUS.unverified);
  assert.equal(run({}, { policies: [{ ...facts.policies[0], verifiedAt: '2026-01-01' }] }).status, STATUS.unverified);
  assert.equal(run({}, { jurisdictions: [] }).status, STATUS.unverified);
});
test('age targeting below legal age is prohibited', () => assert.equal(run({ targetMinAge: 16 }).status, STATUS.prohibited));
test('missing disclosures require correction', () => assert.equal(run({ copy: { headline: 'Bet with Acme' } }).status, STATUS.correction));
test('gambling disguised as a general project is blocked', () => assert.equal(run({ category: 'general', brief: 'Fun game', copy: { headline: 'Casino jackpot fun' } }).status, STATUS.prohibited));
test('awareness content cannot promote play', () => assert.equal(run({ category: 'responsible_gaming', operatorName: '', brief: 'x', copy: { headline: 'Join now for a bonus' } }).status, STATUS.prohibited));
test('harmful claims are detected in several languages; safe negations pass', () => {
  for (const t of ['Guaranteed winnings!', 'Win your money back', 'Double your money', 'For students', "Don't miss guaranteed wins", 'নিশ্চিত জয়', 'ganancias garantizadas', 'Use a VPN']) assert.ok(screenText(t).length, t);
  for (const t of ['Never chase your losses', 'There are no guaranteed winnings', 'Winnings are not guaranteed']) assert.equal(screenText(t).length, 0, t);
});
test('SSRF: private, loopback, metadata and mapped addresses are blocked', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.ok(isPrivate(ip), ip);
  assert.equal(isPrivate('8.8.8.8'), false);
  for (const u of ['http://127.0.0.1:3000/', 'http://localhost/', 'http://[::1]/', 'http://2130706433/', 'file:///etc/passwd']) await assert.rejects(safeFetch(u), u);
});
test('landing auditor reports evidence and detects cloaking', async () => {
  const good = '<meta name="viewport" content="width=device-width"><a href="/terms">Terms</a><a href="/privacy">Privacy</a> © Acme Ltd. Licensed by Testland authority number 5. Responsible gambling. 18+ cookie';
  const page = (text, url) => ({ status: 200, url, text });
  const ok = await auditLanding('https://a.example/', project, async (u) => page(good, u));
  assert.equal(ok.failed, 0);
  const cloaked = await auditLanding('https://a.example/', project, async (u, o) => page(o?.headers?.['user-agent']?.startsWith('AdsBot') ? 'gardening tips about tomatoes roses compost watering pruning seeds' : good.repeat(2) + ' casino betting jackpot slots roulette poker wager bonus deposit winners players odds sports football cricket tennis basketball racing rewards loyalty withdraw payment methods support livechat promotions tournament', u));
  assert.equal(cloaked.checks.find((c) => c.key === 'cloaking').result, 'fail');
});

test('white-hat pre-flight catches common cross-platform rejection triggers', async () => {
  const { screenText, preflight } = await import('../server/compliance.js');
  const hits = screenText('Are you struggling with money? See before and after photos. This miracle cure will lose 10kg in 7 days. Act now, only 3 left! Officially approved by Google.').map((f) => f.code);
  for (const code of ['PERSONAL_ATTR', 'BEFORE_AFTER', 'SENSATIONAL', 'HEALTH_CLAIM', 'URGENCY', 'FALSE_AUTHORITY']) assert.ok(hits.includes(code), code);
  const pf = preflight({ project: { name: 'x', category: 'general', platforms: ['facebook', 'tiktok'], copy: { headline: 'Are you tired?' } }, policies: [], jurisdictions: [], licenses: [], authorizations: [], audits: [], translations: [] });
  assert.equal(pf.platforms.length, 2);
  assert.ok(pf.platforms.every((x) => !x.ready), 'personal-attribute wording must block every platform');
  assert.ok(pf.checklist.some(([n, ok]) => !ok && n.includes('personal-attribute')));
  const clean = preflight({ project: { name: 'Green Tea', category: 'general', platforms: ['facebook'], copy: { headline: 'Fresh tea', body: 'Loose leaf tea from Sylhet.' } }, policies: [{ platform: 'facebook', status: 'verified', verifiedAt: new Date().toISOString() }], jurisdictions: [], licenses: [], authorizations: [], audits: [], translations: [] });
  assert.equal(clean.platforms[0].ready, true);
});
