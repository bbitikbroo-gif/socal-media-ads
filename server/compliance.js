// Pure rules engine. No I/O: callers pass in every fact. Output is an internal screening, never a platform approval.
export const STATUS = {
  eligible: 'Eligible for Human Review',
  correction: 'Requires Correction',
  unverified: 'Policy Unverified',
  authorization: 'Authorization Required',
  prohibited: 'Prohibited',
};
const RANK = ['info', 'correction', 'unverified', 'authorization', 'prohibited'];
export const PLATFORMS = ['facebook', 'instagram', 'youtube', 'google_ads', 'tiktok', 'other'];
const DAY = 86400000;

// Keyword screening is deliberately conservative and is NOT a substitute for human review.
const GAMBLING = /\b(gambl(e|ing)|casinos?|betting|bet now|place (a|your) bets?|sportsbook|jackpots?|wager(s|ing)?|poker|rummy|teen patti|roulette|baccarat|slots? (game|machine|online)s?|free spins?|lottery|1xbet)\b|জুয়া|বাজি ধর|ক্যাসিনো|বেটিং|जुआ|सट्टा|कैसीनो|قمار|كازينو|مراهنات|کیسینو|جوا کھیل|سٹہ|\bapuestas?\b|\bapostas?\b|\bcassino\b/i;

const CLAIMS = [
  ['GUARANTEE', 'prohibited', /guaranteed? (win|wins|winnings|profit|income|returns?|money|payout)|sure[- ]?(win|shot)|100 ?% (win|profit|guaranteed)|can'?t lose|never lose|নিশ্চিত (জয়|লাভ|আয়)|गारंटी(ड)? (जीत|कमाई)|पक्की (जीत|कमाई)|ربح مضمون|یقینی (جیت|منافع)|ganancias? (aseguradas?|garantizadas?)|ganhos? garantidos?/i, 'Guaranteed winnings or income claim.', 'Remove every certainty-of-gain statement.'],
  ['FINANCIAL', 'prohibited', /double your money|get rich|earn (money|cash) (fast|daily|instantly|easily)|earn (\$|৳|₹)\s?\d+|risk[- ]free|passive income guaranteed|টাকা দ্বিগুণ|पैसा डबल|dinero fácil|dinheiro fácil/i, 'Misleading financial promise.', 'Describe the product factually, without earnings or risk-free language.'],
  ['LOSS_CHASE', 'prohibited', /(win|get|earn) (it |your (money|losses) )back|recover (your )?loss(es)?|chase (your )?loss(es)?|হারানো টাকা ফেরত|हारा हुआ पैसा|recupera tus pérdidas|recupere suas perdas/i, 'Encourages recovering gambling losses.', 'Remove loss-recovery messaging.'],
  ['VULNERABLE', 'prohibited', /(in debt|pay(ing)? (off )?your (debts?|bills|rent)|lost your job|unemployed|struggling (with )?money|desperate for (cash|money))/i, 'Targets financially or emotionally vulnerable people.', 'Remove references to hardship, debt or unemployment.'],
  ['MINORS', 'prohibited', /(for|calling all|hey) (kids|children|teens?|teenagers|students)|back to school|under[- ]?18s? (welcome|can)|ages? (1[0-7]) ?(\+|and up)|বাচ্চাদের জন্য|बच्चों के लिए|para niños|para crianças/i, 'Directed toward minors.', 'Remove all youth-directed wording and imagery.'],
  ['TESTIMONIAL', 'correction', /\bI (won|made|earned) (\$|৳|₹|£|€)?\s?\d|"[^"]*(won|earned)[^"]*"\s*[-–—]\s*\w+|real (winner|player)s? (say|said)/i, 'Testimonial or result claim that needs documentary proof.', 'Remove it, or attach verifiable evidence and consent. Never invent testimonials.'],
  ['EVASION', 'prohibited', /\b(use (a )?vpn|no (id|kyc|verification) (needed|required)?|bypass (review|moderation|the ban)|cloak(ing|ed)?|account rotation)\b/i, 'Circumvention of restrictions, verification or ad review.', 'Remove. TITAN X does not support evasion of any kind.'],
  // White-hat pre-flight: the most common cross-platform rejection triggers.
  ['PERSONAL_ATTR', 'prohibited', /\b(are you|do you|have you|is your|your (age|weight|income|debt|health|looks?)|people like you|struggling with)\b/i, 'Implies a personal attribute about the viewer — rejected by Meta, Google and TikTok.', 'Address the product, not the viewer. Never ask or assume who they are.'],
  ['BEFORE_AFTER', 'correction', /\bbefore (and|&|\/) after|before-after|transformation (photo|pic|image)|see the difference\b/i, 'Before/after imagery is restricted on most platforms.', 'Use a single representative image. Show the product, not a transformation.'],
  ['SENSATIONAL', 'correction', /\b(miracle|shocking|amazing results|incredible|unbelievable|you won'?t believe|secret (trick|hack|method)|doctors (hate|don'?t want))\b/i, 'Sensational or exaggerated wording.', 'Describe the product factually. Remove hype words.'],
  ['HEALTH_CLAIM', 'prohibited', /\b(cure[sd]?|treat(s|ment)? (disease|cancer|diabetes|pain)|lose \d+ ?(kg|lbs|pounds) in|burn (fat|belly fat) fast|detox your|boost (your )?(immune|metabolism)|anti[- ]aging)\b/i, 'Unsubstantiated health claim.', 'Do not claim medical outcomes. Describe the product, not its effect on the body.'],
  ['CRYPTO_HYPE', 'prohibited', /\b(crypto|bitcoin|forex|trading) (signals?|tips?|profits?|returns?)|10x (returns?|gains?)|passive income|make money (online|from home|while you sleep)\b/i, 'Financial-product hype is restricted or banned on most platforms.', 'Remove earnings and returns language entirely.'],
  ['URGENCY', 'correction', /\b(only \d+ left|limited time|act now|don'?t miss out|last chance|hurry|expires (today|soon)|while stocks last)\b/i, 'Artificial urgency or scarcity pressure.', 'Remove countdown and scarcity language.'],
  ['FALSE_AUTHORITY', 'prohibited', /\b(officially (approved|endorsed|certified)|approved by (google|meta|facebook|the government)|as seen on (tv|google|facebook)|#1 (rated|selling|choice)|world'?s (best|first))\b/i, 'False authority or ranking claim.', 'Remove. Only state endorsements you can document.'],
  ['MISLEADING_FREE', 'correction', /\bfree\b/i, 'The word "free" needs the material conditions next to it.', 'State what "free" means and any conditions in the same ad.'],
];

export function screenText(text = '') {
  const out = [];
  for (const [code, severity, re, message, fix] of CLAIMS) {
    const g = new RegExp(re.source, 'gi');
    for (const m of text.matchAll(g)) {
      const before = text.slice(Math.max(0, m.index - 28), m.index);
      if (/\b(no|not|never|don'?t|do not|without|avoid)\s+(a\s+|any\s+|try(ing)? to\s+)?$/i.test(before)) continue; // e.g. "winnings are not guaranteed"
      out.push({ code, severity, message, fix, evidence: m[0] });
      break;
    }
  }
  return out;
}
export const mentionsGambling = (t) => GAMBLING.test(t || '');

const fresh = (date, days, at) => date && at - Date.parse(date) <= days * DAY;
const live = (r, at) => r && r.status === 'verified' && (!r.expires || Date.parse(r.expires) + DAY > at);
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/**
 * ctx: {project, texts[], jurisdictions[], licenses[], authorizations[], policies[], audits[], translations[], at, skip: Set}
 */
export function evaluate(ctx) {
  const { project: p, texts = [], jurisdictions = [], licenses = [], authorizations = [], policies = [], audits = [], translations = [], at = Date.now(), skip = new Set() } = ctx;
  const f = [];
  const add = (code, severity, message, fix = '', evidence = '') => f.push({ code, severity, message, fix, evidence });
  const c = p.copy || {};
  const own = [p.name, p.brief, c.headline, c.body, c.cta, c.disclosure, p.promoTerms, ...texts, ...translations.flatMap((t) => [t.headline, t.body, t.cta, t.disclosure])].filter(Boolean);
  const all = own.join('\n');
  const category = p.category || 'general';
  const gambling = category === 'gambling';
  const awareness = category === 'responsible_gaming';

  for (const s of screenText(all)) add(s.code, s.severity, s.message, s.fix, s.evidence);

  if (category === 'general' && mentionsGambling(all))
    add('DISGUISED', 'prohibited', 'Gambling content inside a project classified as general advertising.', 'Reclassify the project as Gambling. Disguising gambling promotion is blocked.', all.match(GAMBLING)?.[0]);

  const country = String(p.country || '').trim().toUpperCase();
  const j = jurisdictions.find((x) => x.code === country);

  if (awareness) {
    if (p.operatorName || p.promoTerms || /\b(bonus|free spins?|deposit|sign ?up|join now|play now|bet now)\b/i.test(all))
      add('AWARENESS_PROMO', 'prohibited', 'Awareness content must not promote an operator, offer or play.', 'Remove operator names, offers and play-now calls to action, or reclassify as Gambling.');
  }

  if (gambling) {
    if (!country) add('NO_COUNTRY', 'unverified', 'No target country selected.', 'Select the target jurisdiction.');
    else if (j?.status === 'prohibited') add('JURISDICTION', 'prohibited', `Gambling advertising is prohibited in ${j.name}.`, 'No correction is possible for this jurisdiction. Do not publish.', j.basis);
    else if (!j || j.status !== 'licensed') add('JURISDICTION', 'unverified', `Legal status for ${country} has not been verified.`, 'A compliance reviewer must record the legal position with an official source.');
    else if (!j.sourceUrl || !fresh(j.verifiedAt, 180, at)) add('JURISDICTION_STALE', 'unverified', `The ${j.name} legal record has no source or is older than 180 days.`, 'Re-verify against the official source.');
    if (p.region && j?.blockedRegions?.some((r) => same(r, p.region))) add('REGION', 'prohibited', `${p.region} is a restricted region.`, 'Remove the region from targeting.');

    const minAge = Math.max(18, Number(j?.minAge) || 18);
    if (!(Number(p.targetMinAge) >= minAge)) add('AGE', 'prohibited', `Audience minimum age must be at least ${minAge}.`, `Set the targeting minimum age to ${minAge} or higher.`);

    const lic = licenses.find((l) => l.id === p.licenseId);
    if (!p.operatorName) add('OPERATOR', 'authorization', 'No operator identified.', 'Enter the licensed operator name.');
    if (!live(lic, at) || !same(lic.operator, p.operatorName) || lic.jurisdiction !== country)
      add('LICENSE', 'authorization', 'No current, verified operator licence matches this operator and country.', 'Add the licence in Compliance Center and have a reviewer verify it against the regulator register.');

    if (!p.platforms?.length) add('NO_PLATFORM', 'correction', 'No advertising platform selected.', 'Select at least one platform.');
    for (const pf of p.platforms || []) {
      if (!authorizations.some((a) => a.platform === pf && a.jurisdiction === country && same(a.operator, p.operatorName) && live(a, at)))
        add('PLATFORM_AUTH', 'authorization', `No verified ${pf} gambling-advertising authorization for this operator in ${country || 'the target country'}.`, 'Obtain written permission/certification from the platform and record it for review.');
    }

    const age = new RegExp(`${minAge}\\s?\\+|\\+\\s?${minAge}|${minAge} (and|or) (over|older)`, 'i');
    const disclosure = [c.disclosure, c.body, ...texts].join('\n');
    if (!age.test(disclosure)) add('AGE_NOTICE', 'correction', `Missing ${minAge}+ age notice.`, `Add "${minAge}+" to the disclosure.`);
    if (!/responsibl|gambling (can be addictive|help|harm)|addict|play safe|দায়িত্ব|आदत|जिम्मेदार|مسؤول|ذمہ دار|responsabilidad|responsável/i.test(disclosure))
      add('RG_NOTICE', 'correction', 'Missing responsible gambling message.', 'Add a responsible gambling line and a support resource.');
    if (/\b(bonus|free|cashback|offer|promo)\b/i.test(all) && !p.promoTerms) add('TERMS', 'correction', 'Promotion mentioned without terms.', 'Enter the full promotional terms.');
  }

  if ((gambling || awareness) && !skip.has('translations')) {
    for (const t of translations.filter((t) => t.status !== 'reviewed'))
      add('TRANSLATION', 'correction', `${t.lang} translation has not passed human review.`, 'Review it in Multilingual Studio.');
  }

  if (!skip.has('policies')) {
    for (const pf of p.platforms || []) {
      const pol = policies.find((x) => x.platform === pf);
      if (!pol || pol.status !== 'verified' || !fresh(pol.verifiedAt, 90, at))
        add('POLICY', gambling ? 'unverified' : 'info', `${pf} policy is not verified (or older than 90 days).`, 'Fetch the official policy and have a reviewer verify it.');
    }
  }

  if (!skip.has('landing')) {
    if (p.landingUrl) {
      const a = audits.find((x) => x.url === p.landingUrl);
      if (!a || !fresh(a.created, 7, at)) add('LANDING', gambling ? 'correction' : 'info', 'Destination page has no audit from the last 7 days.', 'Run the Landing Page Auditor.');
      else {
        for (const ch of a.checks.filter((ch) => ch.result === 'fail' && (gambling ? ch.critical : ch.always)))
          add('LANDING_' + ch.key.toUpperCase(), ch.key === 'cloaking' ? 'prohibited' : 'correction', `Landing page: ${ch.label} failed.`, ch.fix, ch.evidence);
      }
    } else if (gambling) add('NO_URL', 'correction', 'No destination URL.', 'Add the destination URL.');
  }

  const worst = f.reduce((m, x) => Math.max(m, RANK.indexOf(x.severity)), 0);
  return {
    status: STATUS[worst === 0 ? 'eligible' : RANK[worst]],
    eligible: worst === 0,
    regulated: gambling || awareness,
    findings: f.sort((a, b) => RANK.indexOf(b.severity) - RANK.indexOf(a.severity)),
    evaluatedAt: new Date(at).toISOString(),
    disclaimer: 'Internal screening only. It is not legal advice and does not guarantee platform approval.',
  };
}

// White-hat pre-flight: per-platform readiness from the same findings. A platform is "ready" only when
// no blocking finding applies to it. This reduces rejection risk; it never guarantees approval.
export function preflight(ctx) {
  const ev = evaluate(ctx);
  const p = ctx.project || {};
  const platforms = p.platforms?.length ? p.platforms : PLATFORMS;
  const blocking = ev.findings.filter((f) => f.severity !== 'info');
  const byPlatform = platforms.map((pf) => {
    const mine = blocking.filter((f) => !f.platform || f.platform === pf);
    return { platform: pf, ready: mine.length === 0, blockers: mine.map((f) => f.message) };
  });
  const checklist = [
    ['No prohibited claims (guarantees, health, finance, evasion)', !blocking.some((f) => f.severity === 'prohibited')],
    ['No personal-attribute wording', !blocking.some((f) => f.code === 'PERSONAL_ATTR')],
    ['No before/after or sensational wording', !blocking.some((f) => ['BEFORE_AFTER', 'SENSATIONAL'].includes(f.code))],
    ['No artificial urgency or false authority', !blocking.some((f) => ['URGENCY', 'FALSE_AUTHORITY'].includes(f.code))],
    ['Policy records verified for every platform', !blocking.some((f) => f.code === 'POLICY')],
    ['Landing page audited within 7 days', !blocking.some((f) => f.code.startsWith('LANDING') || f.code === 'NO_URL')],
    ['Licence and platform authorization verified (regulated)', !blocking.some((f) => ['OPERATOR', 'LICENSE', 'PLATFORM_AUTH'].includes(f.code))],
    ['Age notice and responsible-use message present (regulated)', !blocking.some((f) => ['AGE_NOTICE', 'RG_NOTICE'].includes(f.code))],
    ['Translations human-reviewed (regulated)', !blocking.some((f) => f.code === 'TRANSLATION')],
  ];
  return { status: ev.status, eligible: ev.eligible, platforms: byPlatform, checklist, disclaimer: ev.disclaimer };
}

// Rejection-notice keywords → policy area and lawful correction.
export const REASONS = [
  [/gambl|casino|betting|wager/i, 'Restricted category: gambling and games', 'Stop delivery. Confirm platform written permission/certification, licence and target market before any resubmission.'],
  [/landing|destination|url|website|cloak|circumvent/i, 'Destination / circumvention', 'Make the destination functional, identical for all visitors and consistent with the ad. Run the Landing Page Auditor.'],
  [/mislead|deceptive|claim|guarantee|unrealistic|exaggerat|scam/i, 'Misleading claims', 'Remove unverifiable or absolute claims and show material terms next to the offer.'],
  [/age|minor|under.?18|child/i, 'Age / minors', 'Restrict targeting to the legal age and remove youth-appealing content.'],
  [/personal attribute|discriminat|sensitive|targeting/i, 'Targeting / personal attributes', 'Do not assert or imply personal attributes about the viewer.'],
  [/copyright|trademark|intellectual|counterfeit/i, 'Intellectual property', 'Use only assets and marks you can document a licence for.'],
];
