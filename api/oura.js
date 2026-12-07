// Pulso · intermediário do Oura na Vercel (plano grátis). Só repassa leituras; não guarda nada.
const ALLOWED = [/^https:\/\/leoantoniosaviano\.github\.io$/, /^https:\/\/[a-z0-9-]+\.vercel\.app$/];
export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED.some(re => re.test(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).send('Método não permitido');
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).send('Sem token');
  const { p, ...rest } = req.query;
  const path = Array.isArray(p) ? p.join('/') : String(p || '');
  if (!/^[a-z0-9_\/-]+$/i.test(path)) return res.status(404).send('Rota não permitida');
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(rest)) (Array.isArray(v) ? v : [v]).forEach(x => qs.append(k, x));
  const r = await fetch(`https://api.ouraring.com/v2/usercollection/${path}${qs.toString() ? '?' + qs : ''}`, { headers: { Authorization: auth } });
  res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.status(r.status).send(Buffer.from(await r.arrayBuffer()));
}
