import { get, put, encrypt, decrypt, now, list, settings, freeOnly, audit } from './db.js';
import { safeFetch } from './net.js';

// fields marked secret are encrypted and never returned to the browser.
export const PROVIDERS = {
  openai: { name: 'OpenAI', caps: ['text', 'image', 'voice'], fields: [['apiKey', 'API key', 1]], env: 'OPENAI_API_KEY' },
  gemini: { name: 'Google Gemini', caps: ['text', 'image'], fields: [['apiKey', 'API key', 1]], env: 'GEMINI_API_KEY' },
  anthropic: { name: 'Anthropic Claude', caps: ['text'], fields: [['apiKey', 'API key', 1]], env: 'ANTHROPIC_API_KEY' },
  elevenlabs: { name: 'ElevenLabs (voice)', caps: ['voice-list'], fields: [['apiKey', 'API key', 1]] },
  video: { name: 'Video generation provider', caps: [], fields: [['apiKey', 'API key', 1], ['baseUrl', 'Base URL']], stored: true },
  firebase: { name: 'Firebase', caps: [], fields: [['projectId', 'Project ID'], ['apiKey', 'Web API key', 1]], stored: true },
  supabase: { name: 'Supabase', caps: ['database'], fields: [['url', 'Project URL'], ['apiKey', 'Service key', 1]] },
  meta: { name: 'Meta Marketing API (authorized)', caps: ['verify-token'], fields: [['accessToken', 'Access token', 1]] },
  google: { name: 'Google APIs (authorized)', caps: ['verify-token'], fields: [['accessToken', 'OAuth access token', 1]] },
  storage: { name: 'Cloud object storage', caps: [], fields: [['endpoint', 'Endpoint URL'], ['bucket', 'Bucket'], ['accessKey', 'Access key', 1], ['secretKey', 'Secret key', 1]], stored: true },
  mcp: { name: 'MCP server', caps: ['mcp'], fields: [['url', 'HTTP endpoint URL'], ['token', 'Bearer token', 1]] },
  webhook: { name: 'Outbound webhook', caps: ['webhook'], fields: [['url', 'Webhook URL'], ['token', 'Bearer token', 1]] },
};

export function credentials(id) {
  const def = PROVIDERS[id];
  const rec = get('integration', 'int_' + id);
  if (rec) return Object.fromEntries(Object.entries(rec.values).map(([k, v]) => [k, def.fields.find((f) => f[0] === k)?.[2] ? decrypt(v) : v]));
  if (def.env && process.env[def.env]) return { apiKey: process.env[def.env] };
  return null;
}

export function saveCredentials(id, values) {
  const def = PROVIDERS[id];
  const prev = get('integration', 'int_' + id)?.values || {};
  const out = { ...prev };
  for (const [k, , secret] of def.fields) if (values[k]) out[k] = secret ? encrypt(String(values[k])) : String(values[k]);
  put('integration', { id: 'int_' + id, provider: id, values: out, status: 'untested', models: [] });
}

export function publicStatus() {
  return Object.entries(PROVIDERS).map(([id, def]) => {
    const rec = get('integration', 'int_' + id);
    const env = !rec && def.env && process.env[def.env];
    const state = env ? get('integration_env', 'env_' + id) : rec;
    return {
      id, name: def.name, caps: def.caps,
      fields: def.fields.map(([key, label, secret]) => ({ key, label, secret: !!secret, value: secret ? '' : rec?.values?.[key] || '', saved: !!rec?.values?.[key] })),
      configured: !!(rec || env), source: env ? 'environment' : rec ? 'vault' : null,
      status: !(rec || env) ? 'NOT CONNECTED' : state?.status === 'connected' ? 'CONNECTED' : def.stored ? 'STORED – NO ADAPTER' : state?.status === 'error' ? 'ERROR' : 'UNTESTED',
      models: state?.models || [], error: state?.error || '', testedAt: state?.testedAt || null,
    };
  });
}

async function call(url, opts, parse = true) {
  const r = await safeFetch(url, { timeout: 120000, maxBytes: 30_000_000, ...opts });
  if (r.status >= 400) {
    let msg = r.text.slice(0, 300);
    try { const j = JSON.parse(r.text); msg = j.error?.message || j.message || msg; } catch { /* not json */ }
    throw new Error(`Provider returned HTTP ${r.status}: ${msg}`);
  }
  return parse ? JSON.parse(r.text) : r.buffer;
}
const json = (headers, body) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const bearer = (t) => (t ? { authorization: `Bearer ${t}` } : {});

export async function testConnection(id) {
  const c = credentials(id);
  if (!c) throw new Error('NOT CONNECTED: no credentials saved');
  if (PROVIDERS[id].stored) throw new Error('Credentials are stored, but no live adapter is implemented for this service yet.');
  if (freeOnly() && ['webhook', 'mcp'].includes(id)) throw Object.assign(new Error('FREE ONLY mode: calls to a custom endpoint of unknown price are blocked.'), { status: 409 });
  let models = [];
  try {
    if (id === 'openai') models = (await call('https://api.openai.com/v1/models', { headers: bearer(c.apiKey) })).data.map((m) => m.id);
    else if (id === 'gemini') models = (await call('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': c.apiKey } })).models.map((m) => m.name.replace('models/', ''));
    else if (id === 'anthropic') models = (await call('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': c.apiKey, 'anthropic-version': '2023-06-01' } })).data.map((m) => m.id);
    else if (id === 'elevenlabs') models = (await call('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': c.apiKey } })).voices.map((v) => v.name);
    else if (id === 'supabase') await call(c.url.replace(/\/$/, '') + '/rest/v1/', { headers: { apikey: c.apiKey, ...bearer(c.apiKey) } });
    else if (id === 'meta') await call('https://graph.facebook.com/me', { headers: bearer(c.accessToken) });
    else if (id === 'google') await call('https://www.googleapis.com/oauth2/v3/userinfo', { headers: bearer(c.accessToken) });
    else if (id === 'mcp') await call(c.url, json({ accept: 'application/json, text/event-stream', ...bearer(c.token) }, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'titanx', version: '1' } } }), false);
    else if (id === 'webhook') await call(c.url, json(bearer(c.token), { event: 'titanx.connection_test', at: now() }), false);
    record(id, { status: 'connected', models: models.sort(), error: '', testedAt: now() });
  } catch (e) {
    record(id, { status: 'error', models: [], error: e.message, testedAt: now() });
    throw e;
  }
  return models;
}
function record(id, patch) {
  const rec = get('integration', 'int_' + id);
  if (rec) put('integration', { ...rec, ...patch });
  else put('integration_env', { id: 'env_' + id, ...patch });
}

export function availableModels(kind = 'text') {
  const filter = { text: /^(gpt-(?!image)(?!.*(tts|audio|realtime|transcribe|search))|o\d|claude|gemini(?!.*(image|tts|embedding|live|audio)))/, image: /(dall-e|gpt-image|gemini.*image)/, voice: /(tts)/ }[kind];
  return publicStatus().filter((p) => p.status === 'CONNECTED').flatMap((p) => p.models.filter((m) => filter.test(m) && !(p.id === 'gemini' && kind === 'voice')).map((m) => ({ provider: p.id, model: m })));
}

// Every paid call passes through here: emergency stop, explicit approval, daily limit, usage ledger.
export async function paid({ provider, model, kind, user, agentId, approved }, fn) {
  const s = settings();
  if (s.emergencyStop) throw new Error('Emergency stop is active');
  if (!approved) throw new Error('Paid API usage requires explicit human approval');
  if (!availableModels(kind).some((m) => m.provider === provider && m.model === model)) throw new Error(`NOT CONNECTED: ${kind} model ${provider || '?'} / ${model || '?'} is not available. Connect and test a provider in Integrations.`);
  // Provider prices are not known to this app, so every generation call fails closed.
  if (freeOnly()) { audit(user.email || user.id, 'paid.blocked', provider, `${kind} ${model}`); throw Object.assign(new Error('FREE ONLY mode: blocked. The price of this provider call is unknown, so it is treated as paid.'), { status: 409 }); }
  const today = now().slice(0, 10);
  if (list('usage').filter((u) => u.created.startsWith(today)).length >= s.dailyPaidCalls) throw new Error('Daily paid-call limit reached');
  const entry = put('usage', { provider, model, kind, userId: user.id, agentId: agentId || null, status: 'started', tokens: 0 });
  try {
    const { value, tokens = 0 } = await fn(credentials(provider));
    put('usage', { ...entry, status: 'ok', tokens });
    return value;
  } catch (e) { put('usage', { ...entry, status: 'error', error: e.message }); throw e; }
}

export const generateText = (opts, system, prompt, maxTokens = 1500) => paid({ ...opts, kind: 'text' }, async (c) => {
  const { provider, model } = opts;
  if (provider === 'openai') {
    const r = await call('https://api.openai.com/v1/chat/completions', json(bearer(c.apiKey), { model, max_completion_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }));
    return { value: r.choices[0].message.content, tokens: r.usage?.total_tokens };
  }
  if (provider === 'anthropic') {
    const r = await call('https://api.anthropic.com/v1/messages', json({ 'x-api-key': c.apiKey, 'anthropic-version': '2023-06-01' }, { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] }));
    return { value: r.content.map((b) => b.text || '').join(''), tokens: (r.usage?.input_tokens || 0) + (r.usage?.output_tokens || 0) };
  }
  const r = await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, json({ 'x-goog-api-key': c.apiKey }, { systemInstruction: { parts: [{ text: system }] }, contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens } }));
  return { value: r.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '', tokens: r.usageMetadata?.totalTokenCount };
});

export const generateImage = (opts, prompt, source) => paid({ ...opts, kind: 'image' }, async (c) => {
  const { provider, model } = opts;
  if (provider === 'openai') {
    let r;
    if (source) {
      const b = '----titanx' + Date.now();
      const field = (n, v) => `--${b}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`;
      const body = Buffer.concat([Buffer.from(field('model', model) + field('prompt', prompt) + `--${b}\r\nContent-Disposition: form-data; name="image"; filename="source.png"\r\nContent-Type: ${source.mime}\r\n\r\n`), source.buffer, Buffer.from(`\r\n--${b}--\r\n`)]);
      r = await call('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { ...bearer(c.apiKey), 'content-type': `multipart/form-data; boundary=${b}`, 'content-length': body.length }, body });
    } else r = await call('https://api.openai.com/v1/images/generations', json(bearer(c.apiKey), { model, prompt, n: 1, size: '1024x1024', ...(model.startsWith('dall') ? { response_format: 'b64_json' } : {}) }));
    return { value: Buffer.from(r.data[0].b64_json, 'base64'), tokens: r.usage?.total_tokens };
  }
  const parts = [{ text: prompt }, ...(source ? [{ inlineData: { mimeType: source.mime, data: source.buffer.toString('base64') } }] : [])];
  const r = await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, json({ 'x-goog-api-key': c.apiKey }, { contents: [{ parts }] }));
  const img = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!img) throw new Error('The model returned no image');
  return { value: Buffer.from(img.inlineData.data, 'base64'), tokens: r.usageMetadata?.totalTokenCount };
});

export const generateVoice = (opts, input, voice = 'alloy') => paid({ ...opts, provider: 'openai', kind: 'voice' }, async (c) => ({
  value: await call('https://api.openai.com/v1/audio/speech', json(bearer(c.apiKey), { model: opts.model, voice, input: input.slice(0, 4000) }), false),
}));
