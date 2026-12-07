// Pulso · intermediário do Oura (Cloudflare Worker, plano grátis)
// - Repassa só leituras da API do Oura e faz a troca/renovação do login (OAuth).
// - O Client Secret fica como variável SECRETA do Worker (OURA_CLIENT_SECRET), nunca no app ou no GitHub.
// - Não guarda nem registra tokens ou dados.
const ALLOWED_ORIGINS = ['https://leoantoniosaviano.github.io'];
const REDIRECT_URI = 'https://leoantoniosaviano.github.io/pulsos/';

function corsFor(origin) {
  if (!ALLOWED_ORIGINS.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
const SEC = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};
function reply(body, status, cors, type = 'application/json') {
  return new Response(body, { status, headers: { ...SEC, ...cors, 'Content-Type': type } });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsFor(origin);
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: cors['Access-Control-Allow-Origin'] ? 204 : 403, headers: { ...SEC, ...cors } });

    // Leitura dos dados do Oura
    if (request.method === 'GET' && url.pathname.startsWith('/v2/usercollection/')) {
      if (!/^\/v2\/usercollection\/[a-z0-9_]+$/i.test(url.pathname)) return reply('{"error":"rota"}', 404, cors);
      const auth = request.headers.get('Authorization') || '';
      if (!/^Bearer [\w.\-~+/=]{10,}$/.test(auth)) return reply('{"error":"sem token"}', 401, cors);
      const r = await fetch('https://api.ouraring.com' + url.pathname + url.search, { headers: { Authorization: auth } });
      return new Response(r.body, { status: r.status, headers: { ...SEC, ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json' } });
    }

    // Login e renovação: só a partir do app (navegador com origem permitida)
    if (request.method === 'POST' && (url.pathname === '/oauth/token' || url.pathname === '/oauth/revoke')) {
      if (!cors['Access-Control-Allow-Origin']) return reply('{"error":"origem"}', 403, cors);
      let b = {};
      try { b = await request.json(); } catch (e) { return reply('{"error":"json"}', 400, cors); }

      if (url.pathname === '/oauth/revoke') {
        if (typeof b.token === 'string' && b.token.length > 10) {
          await fetch('https://api.ouraring.com/oauth/revoke?access_token=' + encodeURIComponent(b.token)).catch(() => {});
        }
        return reply('{"ok":true}', 200, cors);
      }

      if (!env.OURA_CLIENT_SECRET) return reply('{"error":"faltou OURA_CLIENT_SECRET no Worker"}', 500, cors);
      const clientId = env.OURA_CLIENT_ID || String(b.client_id || '');
      if (!clientId || (env.OURA_CLIENT_ID && b.client_id && b.client_id !== env.OURA_CLIENT_ID)) return reply('{"error":"client_id"}', 400, cors);

      const form = new URLSearchParams({ client_id: clientId, client_secret: env.OURA_CLIENT_SECRET });
      if (b.grant_type === 'authorization_code' && typeof b.code === 'string') {
        form.set('grant_type', 'authorization_code'); form.set('code', b.code); form.set('redirect_uri', REDIRECT_URI);
      } else if (b.grant_type === 'refresh_token' && typeof b.refresh_token === 'string') {
        form.set('grant_type', 'refresh_token'); form.set('refresh_token', b.refresh_token);
      } else return reply('{"error":"grant"}', 400, cors);

      const r = await fetch('https://api.ouraring.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      const j = await r.json().catch(() => ({}));
      const out = r.ok ? { access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in, token_type: j.token_type } : { error: j.error || 'oura', error_description: j.error_description || '' };
      return reply(JSON.stringify(out), r.ok ? 200 : 400, cors);
    }

    return reply('{"error":"rota"}', 404, cors);
  }
};
