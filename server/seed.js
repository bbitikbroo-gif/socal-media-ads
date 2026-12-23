import { put, get, list } from './db.js';

const A = (key, name, engine, purpose, permissions = ['read:project']) => ({ key, name, engine, purpose, permissions });
export const AGENTS = [
  A('orchestrator', 'Master Orchestrator Agent', 'rules', 'Plans and runs workflows, enforcing gate order.', ['read:project', 'run:workflow']),
  A('creative_director', 'Creative Director Agent', 'text', 'Creative concepts and art direction.'),
  A('image', 'Image Generation Agent', 'image', 'Text-to-image and image editing.', ['read:project', 'write:asset']),
  A('video', 'Video Production Agent', 'text', 'Storyboards and scene plans.', ['read:project', 'write:video']),
  A('motion', 'Motion Graphics Agent', 'text', 'Motion and transition direction.'),
  A('voice', 'Voice Production Agent', 'voice', 'Voiceover synthesis.', ['read:project', 'write:asset']),
  A('writer', 'Content Writing Agent', 'text', 'Headlines, body copy and calls to action.', ['read:project', 'write:project']),
  A('translator', 'Translation Agent', 'text', 'Localised drafts that need human review.', ['read:project', 'write:translation']),
  A('policy', 'Platform Policy Research Agent', 'rules', 'Retrieves official policy pages for human verification.', ['net:official-sources']),
  A('legal', 'Legal Eligibility Agent', 'rules', 'Checks recorded jurisdiction status.'),
  A('license', 'License Verification Agent', 'rules', 'Matches reviewer-verified licences and platform authorizations.'),
  A('rg', 'Responsible Gaming Agent', 'rules', 'Screens claims, age and safer-gambling requirements.'),
  A('landing', 'Landing Page Inspection Agent', 'rules', 'Audits destination pages.', ['read:project', 'net:public']),
  A('compliance', 'Creative Compliance Agent', 'rules', 'Screens creative against policy rules.'),
  A('review', 'Human Review Coordinator', 'rules', 'Queues items for human decision.', ['read:project', 'write:review']),
  A('rejection', 'Rejection Analysis Agent', 'rules', 'Maps rejection notices to policy areas.'),
  A('export', 'Export Management Agent', 'rules', 'Issues exports after gates pass.', ['read:project', 'write:export']),
  A('integration', 'Integration Management Agent', 'rules', 'Connection testing and model discovery.', ['read:integration']),
  A('security', 'Security Monitoring Agent', 'rules', 'Audit-chain and access monitoring.', ['read:audit']),
  A('analytics', 'Analytics Reporting Agent', 'rules', 'Reports from recorded application data only.'),
];

const n = (id, type, label, x, y = 0, config = {}) => ({ id, type, position: { x, y }, data: { label, config } });
const chain = (nodes) => ({ nodes, edges: nodes.slice(1).map((b, i) => ({ id: `e${i}`, source: nodes[i].id, target: b.id })) });
const line = (...steps) => chain(steps.map(([type, label, config], i) => n('n' + i, type, label, (i % 3) * 270, Math.floor(i / 3) * 150, config || {})));
const gen = (agent, label) => ['generate', label, { agent }];
const BRIEF = ['input', 'Project Brief'], J = ['jurisdiction', 'Jurisdiction Check'], L = ['license', 'License Verification'], P = ['platform_auth', 'Platform Authorization'], I = ['policy', 'Policy Inspection'], LP = ['landing', 'Landing Page Review'], H = ['approval', 'Human Approval'], E = ['export', 'Export'];

export const DEFAULT_GRAPH = line(BRIEF, J, L, P, gen('writer', 'Creative Generation'), I, LP, H, E);
export const TEMPLATES = [
  ['brand', 'Brand identity production', false, line(BRIEF, gen('creative_director', 'Brand Direction'), gen('writer', 'Brand Voice'), H, E)],
  ['image_ad', 'General product image advertising', false, line(BRIEF, gen('writer', 'Ad Copy'), I, H, E)],
  ['video_ad', 'General product video advertising', false, line(BRIEF, gen('video', 'Storyboard'), I, H, E)],
  ['localize', 'Multilingual content localization', false, line(BRIEF, gen('translator', 'Translate'), I, H, E)],
  ['awareness', 'Responsible gaming awareness', false, line(BRIEF, gen('writer', 'Awareness Copy'), I, H, E)],
  ['license_check', 'License verification', false, line(BRIEF, J, L, ['output', 'Verification Result'])],
  ['platform_check', 'Platform authorization review', false, line(BRIEF, J, L, P, ['output', 'Authorization Result'])],
  ['landing_audit', 'Landing page compliance audit', false, line(BRIEF, LP, ['output', 'Audit Result'])],
  ['rejection', 'Advertising rejection review', false, line(BRIEF, I, LP, H, ['output', 'Corrected Creative'])],
  ['approval', 'Creative approval workflow', false, line(BRIEF, I, H, E)],
  ['reporting', 'Campaign reporting', false, line(BRIEF, gen('analytics', 'Activity Report'), ['output', 'Report'])],
  ['secure_export', 'Secure asset export', false, line(BRIEF, I, H, E)],
  ['regulated', 'Regulated promotion (gambling)', true, DEFAULT_GRAPH],
].map(([key, name, regulated, graph]) => ({ key, name, regulated, graph }));

const POLICY = [
  ['facebook', 'Meta Advertising Standards (general)', 'https://transparency.meta.com/policies/ad-standards/'],
  ['instagram', 'Meta Advertising Standards (general)', 'https://transparency.meta.com/policies/ad-standards/'],
  ['youtube', 'YouTube advertising policies', 'https://support.google.com/youtube/answer/2801999'],
  ['google_ads', 'Google Ads advertising policies', 'https://support.google.com/adspolicy/answer/6008942'],
  ['tiktok', 'TikTok Ads policy (general)', 'https://ads.tiktok.com/help/article/tiktok-ads-policy-introduction'],
  ['other', 'Other authorized platform', ''],
];

export function seed() {
  for (const a of AGENTS) if (!get('agent', 'agent_' + a.key)) put('agent', { id: 'agent_' + a.key, ...a, enabled: true, provider: '', model: '', instructions: a.purpose + ' Never make guarantees, invent facts, testimonials or approvals.', inputFormat: 'project', outputFormat: a.engine === 'rules' ? 'report' : a.engine, monthlyCallLimit: 100, maxTokens: 1500, retries: 1, onError: 'stop' });
  for (const [platform, title, url] of POLICY) if (!get('policy', 'pol_' + platform)) put('policy', { id: 'pol_' + platform, platform, title, url, status: 'unverified', version: '', verifiedAt: null });
  if (!get('jurisdiction', 'jur_BD')) put('jurisdiction', { id: 'jur_BD', code: 'BD', name: 'Bangladesh', status: 'prohibited', minAge: 18, locked: true, basis: 'Gambling Prevention Act, 2026 (in force 1 July 2026) bans gambling advertising, sponsorship and affiliate promotion.', sourceUrl: 'https://www.tbsnews.net/bangladesh/bangladesh-enacts-new-anti-online-gambling-law-1477991', verifiedAt: '2026-12-22', blockedRegions: [] });
  if (!list('workflow').length) put('workflow', { id: 'wf_default', name: 'Verified advertising pipeline (default)', graph: DEFAULT_GRAPH, versions: [] });
}
