import { safeFetch, htmlToText } from './net.js';
import { screenText, mentionsGambling } from './compliance.js';

const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const REVIEWER = 'AdsBot-Google (+http://www.google.com/adsbot.html)';

export async function auditLanding(url, project = null, fetcher = safeFetch) {
  const checks = [];
  const add = (key, label, result, evidence, fix, critical = true, always = false) => checks.push({ key, label, result, evidence, fix, critical, always });
  const first = await fetcher(url, { headers: { 'user-agent': BROWSER } });
  const html = first.text, text = htmlToText(html);
  add('reachable', 'Page reachable', first.status < 400 ? 'pass' : 'fail', `HTTP ${first.status}`, 'Fix the destination URL.', true, true);
  add('https', 'Secure HTTPS', first.url.startsWith('https:') ? 'pass' : 'fail', first.url, 'Serve the page over HTTPS.', true, true);

  const hrefs = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], label: htmlToText(m[2]) }));
  const find = (re) => hrefs.find((h) => re.test(h.href) || re.test(h.label));
  const link = (key, label, re, fix, crit = true) => { const h = find(re); add(key, label, h ? 'pass' : 'fail', h ? `Link: ${h.label || h.href}` : 'No matching link found in the server HTML', fix, crit); };
  link('terms', 'Terms and conditions', /terms|conditions/i, 'Link the terms and conditions.');
  link('privacy', 'Privacy policy', /privacy/i, 'Link a privacy policy.');
  const has = (key, label, re, fix, crit = true) => { const m = text.match(re); add(key, label, m ? 'pass' : 'fail', m ? `"…${text.slice(Math.max(0, m.index - 40), m.index + 80)}…"` : 'Not found in page text', fix, crit); };
  has('identity', 'Business identity', /(©|copyright|registered (office|address|company)|company (number|no\.?)|\b(ltd|limited|llc|inc|plc|gmbh)\b)/i, 'State the legal business name and registration details.');
  has('license', 'Licensing information', /licen[cs](e|ed|ing)\b[^.]{0,80}(number|no\.?|#|by|authority|commission|regulat)/i, 'Show the regulator and licence number.');
  has('rg', 'Responsible gambling information', /responsible (gambling|gaming)|gambling help|gamcare|begambleaware|gamblers anonymous|1-800-gambler|self[- ]exclu/i, 'Add responsible gambling information and help resources.');
  has('age', 'Age eligibility notice', /\b(18|19|21)\s?\+|\b(18|19|21) (and|or) (over|older)|over (the age of )?(18|19|21)/i, 'Show the minimum age notice.');
  has('consent', 'Consent / cookie notice', /cookie|consent/i, 'Add consent controls where required by law.', false);

  const claims = screenText(text);
  add('claims', 'No prohibited claims', claims.length ? 'fail' : 'pass', claims.map((c) => `${c.code}: "${c.evidence}"`).join('; ') || 'No pattern matched', 'Remove the flagged claims.', true, true);

  const viewport = /<meta[^>]+name=["']viewport["'][^>]+width=device-width/i.test(html);
  add('mobile', 'Mobile viewport declared', viewport ? 'pass' : 'fail', viewport ? 'viewport meta present' : 'No device-width viewport meta. (Markup check only, not a rendered layout test.)', 'Add a responsive viewport and test on devices.', false);

  const targets = [...new Set(hrefs.map((h) => { try { const u = new URL(h.href, first.url); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } }).filter(Boolean))].slice(0, 12);
  const broken = (await Promise.all(targets.map(async (t) => {
    try { const r = await fetcher(t, { maxBytes: 4000, timeout: 8000 }); return [404, 410].includes(r.status) || r.status >= 500 ? `${t} (${r.status})` : null; }
    catch (e) { return `${t} (${e.message})`; }
  }))).filter(Boolean);
  add('links', 'No broken links', broken.length ? 'fail' : 'pass', broken.join('; ') || `${targets.length} link(s) sampled`, 'Repair broken links.', false, true);

  // Cloaking: compare what a mobile visitor and an ad-review crawler are served.
  try {
    const bot = await fetcher(url, { headers: { 'user-agent': REVIEWER } });
    const words = (s) => new Set(s.toLowerCase().match(/\p{L}{4,}/gu) || []);
    const a = words(text), b = words(htmlToText(bot.text));
    const inter = [...a].filter((w) => b.has(w)).length;
    const sim = inter / Math.max(1, new Set([...a, ...b]).size);
    const hostDiff = new URL(bot.url).hostname !== new URL(first.url).hostname;
    add('cloaking', 'Same content for reviewers and users', hostDiff || (sim < 0.6 && a.size > 30) ? 'fail' : 'pass', `Visitor→${new URL(first.url).hostname}, reviewer→${new URL(bot.url).hostname}, ${Math.round(sim * 100)}% text overlap`, 'Serve identical content to everyone. Cloaking is prohibited.', true, true);
  } catch (e) { add('cloaking', 'Same content for reviewers and users', 'warn', e.message, 'Re-run the audit.', false); }

  if (project) {
    const gamblingPage = mentionsGambling(text);
    if (project.category === 'general' && gamblingPage) add('consistency', 'Ad matches destination', 'fail', 'Destination contains gambling content but the ad is classified as general.', 'Classify correctly; disguised destinations are blocked.', true, true);
    else if (project.operatorName) {
      const ok = text.toLowerCase().includes(project.operatorName.toLowerCase());
      add('consistency', 'Ad matches destination', ok ? 'pass' : 'fail', ok ? 'Operator name found on page' : `"${project.operatorName}" not found on page`, 'The destination must identify the advertised operator.');
    } else add('consistency', 'Ad matches destination', 'warn', 'No operator/brand name to compare. Human check required.', 'Compare claims manually.', false);
  }
  return {
    url, finalUrl: first.url, checks,
    passed: checks.filter((c) => c.result === 'pass').length, failed: checks.filter((c) => c.result === 'fail').length,
    limitations: 'Server-rendered HTML only; JavaScript-injected content, geo-targeted variants and legal accuracy need human review.',
  };
}
