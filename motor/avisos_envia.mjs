// Manda los avisos al celular (Web Push). Sin dependencias: solo el crypto de Node.
//   · Cada celular genera en su navegador su suscripcion y su par de llaves de firma, y Alex las guarda como secreto del repo
//     (AVISOS, AVISOS_2, AVISOS_3). Nunca estan en el repo, que es publico, ni se imprimen: aqui un celular se nombra solo por su huella.
//   · Solo se le escribe a los servicios de avisos de los navegadores (Google, Apple, Mozilla y Microsoft).
//   · Que se avisa lo decide motor/avisos.py. Esto solo cifra (RFC 8291, aes128gcm), firma (VAPID, RFC 8292) y manda.
//   · Corre al final, ya con la pagina publicada, y nunca tumba la actualizacion: si algo falla, lo dice y termina bien.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const b64u = b => Buffer.from(b).toString('base64url'), de = s => Buffer.from(String(s || ''), 'base64url');
export const SERVICIOS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(?:[a-z0-9-]+\.)*push\.apple\.com$/, /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/];
export const NOMBRES = ['AVISOS', 'AVISOS_2', 'AVISOS_3'];
export const MAX_TEXTO = 3000;
export const huella = e => crypto.createHash('sha256').update(String(e)).digest('base64url').slice(0, 10);

// una llave: "bmnba1." + base64url de {e: direccion del servicio, p: llave del celular, a: secreto del celular, d: llave privada de firma, q: su publica}
export function leeLlave(txt) {
  const m = /^bmnba1\.([A-Za-z0-9_-]{100,4000})$/.exec(String(txt || '').trim());
  if (!m) return null;
  let o; try { o = JSON.parse(de(m[1]).toString('utf8')); } catch { return null; }
  if (!o || typeof o !== 'object' || typeof o.e !== 'string' || o.e.length > 1500) return null;
  let u; try { u = new URL(o.e); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !SERVICIOS.some(r => r.test(u.hostname))) return null;
  const p = de(o.p), a = de(o.a), d = de(o.d), q = de(o.q);
  if (p.length !== 65 || p[0] !== 4 || a.length !== 16 || d.length !== 32 || q.length !== 65 || q[0] !== 4) return null;
  return { e: u.href, p, a, d, q, id: huella(o.e) };
}
export function leeLlaves(env = process.env) {
  const L = [], ya = new Set();
  for (const n of NOMBRES) for (const t of String(env[n] || '').split(/[\s,]+/).filter(Boolean)) {
    const k = leeLlave(t);
    if (!k) L.push({ llave: n, error: true }); else if (!ya.has(k.id)) { ya.add(k.id); L.push({ ...k, llave: n }); }
  }
  return L;
}

// la firma que pide el servicio de avisos: quien manda (sujeto), a que servicio (aud) y hasta cuando vale (12 horas)
export function vapid(k, aud, sujeto, ahora = Date.now()) {
  const llave = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: b64u(k.d), x: b64u(k.q.subarray(1, 33)), y: b64u(k.q.subarray(33, 65)) } });
  const t = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u(JSON.stringify({ aud, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: sujeto }));
  return `vapid t=${t}.${b64u(crypto.sign('sha256', Buffer.from(t), { key: llave, dsaEncoding: 'ieee-p1363' }))}, k=${b64u(k.q)}`;
}

const hk = (ikm, sal, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, sal, info, n));
// el mensaje cifrado para un celular: solo ese celular lo puede abrir (ni el servicio de avisos lo lee)
export function cifra(k, texto, { sal = null, efimera = null } = {}) {
  const dato = Buffer.from(String(texto), 'utf8');
  if (dato.length > MAX_TEXTO) throw new Error('aviso demasiado largo');
  const e = crypto.createECDH('prime256v1'); if (efimera) e.setPrivateKey(efimera); else e.generateKeys();
  const as = e.getPublicKey(), ikm = hk(e.computeSecret(k.p), k.a, Buffer.concat([Buffer.from('WebPush: info\0'), k.p, as]), 32);
  sal = sal || crypto.randomBytes(16);
  const c = crypto.createCipheriv('aes-128-gcm', hk(ikm, sal, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hk(ikm, sal, Buffer.from('Content-Encoding: nonce\0'), 12));
  const cab = Buffer.alloc(21); sal.copy(cab, 0); cab.writeUInt32BE(4096, 16); cab[20] = as.length;
  return Buffer.concat([cab, as, c.update(Buffer.concat([dato, Buffer.from([2])])), c.final(), c.getAuthTag()]);
}
// el lado del celular (solo para las pruebas): abre lo que cifra() cerro
export function descifra(cuerpo, receptor, auth) {
  const sal = cuerpo.subarray(0, 16), n = cuerpo[20], as = cuerpo.subarray(21, 21 + n), ct = cuerpo.subarray(21 + n), ua = receptor.getPublicKey();
  const ikm = hk(receptor.computeSecret(as), auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const d = crypto.createDecipheriv('aes-128-gcm', hk(ikm, sal, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hk(ikm, sal, Buffer.from('Content-Encoding: nonce\0'), 12));
  d.setAuthTag(ct.subarray(ct.length - 16));
  let t = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]), i = t.length - 1;
  while (i >= 0 && t[i] === 0) i--;
  if (i < 0 || t[i] !== 2) throw new Error('falta la marca de fin');
  return t.subarray(0, i).toString('utf8');
}

// un aviso = {t: titulo, c: cuerpo, tag, url, callado, urgente, ttl, solo: huella (si es para un solo celular)}
// El servicio contesta 201 si lo acepto; 404 o 410 si ese celular ya no existe.
export async function manda(k, a, { sujeto, pide = fetch, ahora = Date.now() } = {}) {
  let cuerpo;
  try { cuerpo = cifra(k, JSON.stringify({ t: String(a.t || 'BetMind NBA').slice(0, 120), c: String(a.c || '').slice(0, 900), tag: String(a.tag || 'betmind-nba').slice(0, 60), url: String(a.url || './').slice(0, 200), callado: !!a.callado })); }
  catch (e) { return { ok: false, cod: 0, error: String(e.message).slice(0, 40) }; }
  const u = new URL(k.e), ttl = Math.max(60, Math.min(24 * 3600, Math.round(+a.ttl || 6 * 3600)));
  const cab = { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: a.urgente ? 'high' : 'normal', authorization: vapid(k, u.origin, sujeto, ahora) };
  if (a.tag) cab.topic = crypto.createHash('sha256').update(String(a.tag)).digest('base64url').slice(0, 24);
  try {
    const r = await pide(u.href, { method: 'POST', headers: cab, body: cuerpo, signal: AbortSignal.timeout(15000), redirect: 'error' });
    return { ok: r.status >= 200 && r.status < 300, cod: r.status };
  } catch (e) { return { ok: false, cod: 0, error: String(e?.cause?.code || e?.name || 'error').slice(0, 40) }; }
}

export async function todo({ env = process.env, pide = fetch, ahora = Date.now(), dir = '.avisos', di = console.log } = {}) {
  let Q = null;
  try { Q = JSON.parse(Buffer.from(String(env.COLA || ''), 'base64').toString('utf8')); } catch { }
  if (!Q || !Array.isArray(Q.avisos) || !Q.avisos.length) { di('avisos: nada que mandar'); return { bien: 0, mal: 0 }; }
  if (!(ahora - Date.parse(Q.t) < 45 * 60000)) { di('avisos: la cola es vieja, no se manda'); return { bien: 0, mal: 0 }; }
  const L = leeLlaves(env).filter(k => !k.error);
  if (!L.length) { di('avisos: no hay celulares'); return { bien: 0, mal: 0 }; }
  const dueno = String(env.GITHUB_REPOSITORY_OWNER || '').toLowerCase(), sujeto = /^[a-z0-9-]+$/.test(dueno) ? `https://${dueno}.github.io` : 'https://github.com';
  const f = dir + '/estado.json';
  let E = {}; try { const x = JSON.parse(fs.readFileSync(f, 'utf8')); if (x && typeof x === 'object' && !Array.isArray(x)) E = x; } catch { }
  let bien = 0, mal = 0;
  for (const a of Q.avisos.slice(0, 12)) for (const k of L) {
    if (a.solo && a.solo !== k.id) continue;
    const r = await manda(k, a, { sujeto, pide, ahora }), t = new Date(ahora).toISOString().slice(0, 16) + 'Z';
    E[k.id] = { ...(E[k.id] || {}), cod: r.cod, t, ...(r.ok ? { ok: t } : {}) };
    if (r.ok) bien++; else mal++;
    di(`aviso «${String(a.tag || '').slice(0, 40)}» al celular ${k.id}: ${r.ok ? 'entregado al servicio' : 'fallo'} (${r.cod || r.error})`);
  }
  for (const id of Object.keys(E)) if (!L.some(k => k.id === id)) delete E[id];      // el celular que ya no esta en los secretos se olvida
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(E)); } catch { di('avisos: no se pudo guardar el estado'); }
  di(`avisos: ${bien} bien, ${mal} mal`);
  return { bien, mal };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  todo().catch(e => console.log('avisos: fallo', String(e?.name || 'error'))).finally(() => process.exit(0));
}
