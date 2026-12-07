// Pulso · intermediário do Oura (Cloudflare Worker, plano grátis)
// Só repassa leituras da API do Oura e libera o acesso para o app. Não guarda nada.
const ALLOWED_ORIGIN = 'https://leoantoniosaviano.github.io';
const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
};
export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (request.method !== 'GET' || !url.pathname.startsWith('/v2/usercollection/')) {
      return new Response('Pulso: rota não permitida', { status: 404, headers: cors });
    }
    const auth = request.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return new Response('Sem token', { status: 401, headers: cors });
    const r = await fetch('https://api.ouraring.com' + url.pathname + url.search, { headers: { Authorization: auth } });
    const h = new Headers(cors);
    h.set('Content-Type', r.headers.get('Content-Type') || 'application/json');
    h.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers: h });
  }
};
