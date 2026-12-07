// Pulso · intermediário do Oura (Cloudflare Worker, plano grátis)
// - Repassa só leituras da API do Oura.
// - Faz o login (OAuth): o Oura devolve o código aqui, o Worker troca pelo acesso e guarda por até 10 min
//   numa "caixa" identificada por um código aleatório que só o app conhece; o app busca e a caixa é apagada.
// - O Client Secret fica como variável SECRETA do Worker (OURA_CLIENT_SECRET), nunca no app ou no GitHub.
// O app agora é servido por este mesmo Worker (pasta public/). O endereço antigo no GitHub Pages fica só durante a migração.
const OLD_APP_URL = 'https://leoantoniosaviano.github.io/pulsos/';
const ALLOWED_ORIGINS = ['https://leoantoniosaviano.github.io', 'https://pulsos.leoantoniosaviano.workers.dev'];
const HANDOFF_TTL = 600; // segundos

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
const SEC = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const reply = (body, status, cors, type = 'application/json') => new Response(body, { status, headers: { ...SEC, ...cors, 'Content-Type': type } });
const validState = s => typeof s === 'string' && /^[A-Za-z0-9_-]{24,64}\.[A-Za-z0-9_-]{4,200}(\.g)?$/.test(s);
// o Client ID (público) vem dentro do state, depois do ponto, em base64url
const cidFromState = s => { try { return atob(s.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { return ''; } };
const boxKey = (url, state) => new Request(url.origin + '/__handoff/' + state);

function page(title, msg, ok, appUrl) {
  return new Response(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;font:17px/1.5 system-ui,sans-serif;background:#0d0f10;color:#f1f1ee;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box;text-align:center}
.b{display:inline-block;margin-top:18px;background:#ff5a36;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:14px}h1{font-size:26px;margin:0 0 8px}p{color:#b8bdbf;max-width:340px}</style></head>
<body><div><h1>${ok ? '✓ ' : ''}${title}</h1><p>${msg}</p><a class="b" href="${appUrl}?oura=voltar">Voltar ao Pulso</a></div></body></html>`,
    { status: ok ? 200 : 400, headers: { ...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } });
}

async function exchange(env, form) {
  const r = await fetch('https://api.ouraring.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, tok: { access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in } } : { ok: false, err: j.error || 'oura', desc: j.error_description || '' };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsFor(origin);
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: cors['Access-Control-Allow-Origin'] ? 204 : 403, headers: { ...SEC, ...cors } });

    // 1) Leitura dos dados do Oura
    if (request.method === 'GET' && url.pathname.startsWith('/v2/usercollection/')) {
      if (!/^\/v2\/usercollection\/[a-z0-9_]+$/i.test(url.pathname)) return reply('{"error":"rota"}', 404, cors);
      const auth = request.headers.get('Authorization') || '';
      if (!/^Bearer [\w.\-~+/=]{10,}$/.test(auth)) return reply('{"error":"sem token"}', 401, cors);
      const r = await fetch('https://api.ouraring.com' + url.pathname + url.search, { headers: { Authorization: auth } });
      return new Response(r.body, { status: r.status, headers: { ...SEC, ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json' } });
    }

    // 2) Retorno do login do Oura (aberto no navegador do celular)
    if (request.method === 'GET' && url.pathname === '/oauth/callback') {
      const state = url.searchParams.get('state') || '', code = url.searchParams.get('code') || '';
      const app = state.endsWith('.g') ? OLD_APP_URL : url.origin + '/';
      if (url.searchParams.get('error')) return page('Autorização cancelada', 'O Oura não liberou o acesso. Volte ao Pulso e tente conectar de novo.', false, app);
      if (!validState(state) || !code) return page('Link inválido', 'Volte ao Pulso e toque em Conectar Oura de novo.', false, app);
      const clientId = env.OURA_CLIENT_ID || cidFromState(state);
      if (!env.OURA_CLIENT_SECRET) return page('Falta configurar o Cloudflare', 'Adicione OURA_CLIENT_SECRET nas variáveis secretas do Worker.', false, app);
      if (!/^[\w.-]{4,100}$/.test(clientId)) return page('Link inválido', 'Volte ao Pulso e toque em Conectar Oura de novo.', false, app);
      const res = await exchange(env, new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: url.origin + '/oauth/callback', client_id: clientId, client_secret: env.OURA_CLIENT_SECRET }));
      if (!res.ok) return page('O Oura recusou', 'Confira se o Redirect URI no Oura é ' + url.origin + '/oauth/callback e tente de novo.', false, app);
      await caches.default.put(boxKey(url, state), new Response(JSON.stringify(res.tok), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + HANDOFF_TTL } }));
      return page('Oura conectado', 'Pode voltar ao Pulso: ele termina a conexão sozinho.', true, app);
    }

    // 3) App busca o acesso deixado na "caixa" (uma vez só)
    if (request.method === 'POST' && url.pathname === '/oauth/claim') {
      if (!cors['Access-Control-Allow-Origin']) return reply('{"error":"origem"}', 403, cors);
      let b = {}; try { b = await request.json(); } catch (e) { return reply('{"error":"json"}', 400, cors); }
      if (!validState(b.state)) return reply('{"error":"state"}', 400, cors);
      const hit = await caches.default.match(boxKey(url, b.state));
      if (!hit) return reply('{"pending":true}', 404, cors);
      await caches.default.delete(boxKey(url, b.state));
      return reply(await hit.text(), 200, cors);
    }

    // 4) Renovação e revogação (só a partir do app)
    if (request.method === 'POST' && (url.pathname === '/oauth/token' || url.pathname === '/oauth/revoke')) {
      if (!cors['Access-Control-Allow-Origin']) return reply('{"error":"origem"}', 403, cors);
      let b = {}; try { b = await request.json(); } catch (e) { return reply('{"error":"json"}', 400, cors); }
      if (url.pathname === '/oauth/revoke') {
        if (typeof b.token === 'string' && b.token.length > 10) await fetch('https://api.ouraring.com/oauth/revoke?access_token=' + encodeURIComponent(b.token)).catch(() => {});
        return reply('{"ok":true}', 200, cors);
      }
      if (!env.OURA_CLIENT_SECRET) return reply('{"error":"faltou OURA_CLIENT_SECRET no Worker"}', 500, cors);
      const clientId = env.OURA_CLIENT_ID || String(b.client_id || '');
      if (!clientId) return reply('{"error":"client_id"}', 400, cors);
      const form = new URLSearchParams({ client_id: clientId, client_secret: env.OURA_CLIENT_SECRET });
      if (b.grant_type === 'refresh_token' && typeof b.refresh_token === 'string') { form.set('grant_type', 'refresh_token'); form.set('refresh_token', b.refresh_token); }
      else if (b.grant_type === 'authorization_code' && typeof b.code === 'string') { form.set('grant_type', 'authorization_code'); form.set('code', b.code); form.set('redirect_uri', OLD_APP_URL); }
      else return reply('{"error":"grant"}', 400, cors);
      const res = await exchange(env, form);
      return reply(JSON.stringify(res.ok ? res.tok : { error: res.err, error_description: res.desc }), res.ok ? 200 : 400, cors);
    }

    // 5) Arquivos do app (pasta public/)
    if (env.ASSETS && (request.method === 'GET' || request.method === 'HEAD')) {
      const r = await env.ASSETS.fetch(request);
      const h = new Headers(r.headers);
      h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'no-referrer'); h.set('X-Frame-Options', 'DENY');
      h.set('Permissions-Policy', 'geolocation=(), microphone=(), payment=()');
      h.set('Strict-Transport-Security', 'max-age=31536000');
      if (/\.(html)$|\/$/.test(url.pathname) || url.pathname.endsWith('sw.js')) h.set('Cache-Control', 'no-cache');
      return new Response(r.body, { status: r.status, headers: h });
    }
    return reply('{"error":"rota"}', 404, cors);
  }
};
