// Servidor de BetMind NBA para la compu de Alex. Igual que el de fútbol, pero aparte: ninguno puede tumbar al otro.
//   · Sirve la página (web/) con clave. Solo escucha en la propia compu; de afuera se llega por Tailscale Funnel (https).
//   · Avisos al celular con un toque: guarda aquí los celulares y les manda los avisos que arma el motor en GitHub
//     (datos/avisos/cola.json, que llega con el git pull) y los de en vivo, que arma él mismo.
//   · En vivo: mientras un partido con picks está en juego mira ESPN cada 30 s. Avisa en cuanto un pick ya entró o ya no puede
//     entrar, y al terminar el partido le pide a GitHub que actualice ya, para que el resultado quede anotado al momento.
//     La pestaña Vivo de la página también lee de aquí (/api/vivo): al celular le llegan solo los números de los jugadores con pick.
//   · «La tomé»: las apuestas que Alex marca se guardan aquí, para que salgan igual en todos sus celulares.
//   · Cada actualización que sube quien cuida la página se avisa al celular (lo primero de web/novedades.json), ya puesta.
//   · Una versión nueva del servidor se prueba aparte antes de ponerla («--ensayo»). Si no pasa, sigue la que está y se avisa.
//   · Mide cuántos minutos de GitHub van en el mes (gasto.mjs).
//   · Lleva una bitácora de lo que hace (bitacora.mjs) y revisa cada hora que su dirección de afuera conteste.
//   · Si su copia del repo se daña (un corte de luz a media descarga) o no se deja actualizar, la repara solo (copia.mjs).
//   · No calcula picks ni toca el registro: eso sigue en GitHub. Con la compu apagada no hay página; los picks se siguen anotando allá.
// Sin dependencias: Node 22. La clave, las llaves de los avisos, los celulares y las apuestas viven en la carpeta de datos de la
// compu (NBA_DATOS), nunca en el repo, que es público. Nada de eso se imprime: un celular se nombra solo por su huella.
// Uso: NBA_CLAVE=... NBA_DATOS=... node servidor/nba.mjs      (lo arranca windows/mantener-nba.ps1)
//      Sin que nadie entre a Windows lo arranca servidor/arranque.mjs (la tarea que pone windows/que-vuelva-sola.cmd), con NBA_SIN_SESION=1.
//      node servidor/nba.mjs --ensayo                         (lo corre el servidor que ya está para probar esta versión: no quitarlo nunca)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { archivo } from './almacen.mjs';
import { svg as qrSvg } from './qr.mjs';
import { manda as mandaPush, huella, SERVICIOS } from '../motor/avisos_envia.mjs';
import { carpetaDatos, borraVieja, nuevaDe } from './mudanza.mjs';
import { mide, nivel } from './gasto.mjs';
import { bitacora } from './bitacora.mjs';
import { candados, sana, repara, noAbre, ORIGEN } from './copia.mjs';

export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const b64u = b => Buffer.from(b).toString('base64url'), de = s => Buffer.from(String(s || ''), 'base64url');
const NOM = { pts: 'puntos', reb: 'rebotes', ast: 'asistencias', tpm: 'triples', rob: 'robos', tap: 'tapones', per: 'pérdidas', pra: 'pts + reb + ast', pr: 'pts + reb', pa: 'pts + ast', ra: 'reb + ast', rt: 'robos + tapones' };
const COMBO = { pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'], pa: ['pts', 'ast'], ra: ['reb', 'ast'], rt: ['rob', 'tap'] };
const val = (u, t) => COMBO[t] ? COMBO[t].reduce((a, k) => a + (u[k] || 0), 0) : (u[t] || 0);
const ROT = { dia: 'la del día', elite: 'la Élite', plan: 'un pick del plan', geminis: 'una de Géminis', apertura: 'una apertura' };   // las estrellas no se avisan en vivo: van en el cierre
const MAX_CELULARES = 6;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const PUBLICOS = new Set(['/sw.js', '/manifest.json', '/icono-180.png', '/icono-192.png', '/icono-512.png', '/icono-maskable-512.png', '/insignia-96.png']);   // lo que el celular pide sin sesión (el icono, el trabajador de avisos)
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://site.api.espn.com; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const SEG = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'x-robots-tag': 'noindex, nofollow', 'content-security-policy': CSP };

export const clavePick = x => x.fecha + '|' + x.clase + '|' + x.txt;
const num = v => Number.isInteger(+v) ? String(+v) : String(v);
const corto = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 12);

// ---- en vivo: lo que trae ESPN de un partido, por jugador
export function cajaDe(b) {
  const m = {};
  for (const t of (b && b.boxscore && b.boxscore.players) || []) for (const g of t.statistics || []) for (const a of g.athletes || []) {
    const s = a.stats || [], o = {}; (g.keys || []).forEach((k, i) => o[k] = s[i]);
    if (!a.athlete || !s.length) continue;
    m[a.athlete.id] = { min: +o.minutes || 0, pts: +o.points || 0, reb: +o.rebounds || 0, ast: +o.assists || 0, rob: +o.steals || 0, tap: +o.blocks || 0, per: +o.turnovers || 0, tpm: +String(o['threePointFieldGoalsMade-threePointFieldGoalsAttempted'] || '0').split('-')[0] || 0,
      faltas: +(o.fouls ?? s[(g.labels || g.names || []).indexOf('PF')]) || 0 };
  }
  return m;
}
export function momento(st) {
  const n = String((st && st.type && st.type.name) || ''), p = +(st && st.period) || 0, r = String((st && st.displayClock) || '');
  if (/HALFTIME/.test(n)) return 'medio tiempo';
  if (!p) return '';
  const q = p > 4 ? 'tiempo extra' : ['1er', '2º', '3er', '4º'][p - 1] + ' cuarto';
  return /END_PERIOD/.test(n) ? 'fin del ' + q : q + (r && r !== '0.0' ? ', ' + r : '');
}
// ¿ya se decidió antes de terminar? «N o más» y «más de» entran en cuanto se llega; «menos de» se cae en cuanto se pasa. -> true, false o null
export function decidido(x, j) {
  if (!x.quien || x.linea == null || !j) return null;
  const va = val(j, x.tipo);
  if (x.lado === 'llega') return va >= x.linea ? true : null;
  if (x.lado === 'mas') return va > x.linea ? true : null;
  if (x.lado === 'menos') return va > x.linea ? false : null;
  return null;
}
// otras: las demás clases que llevan la misma apuesta (la del día puede ser también una de Géminis): se avisa una vez, con los dos nombres
export function avisoVivo(x, j, cuando, entro, otras = []) {
  const pide = x.lado === 'llega' ? `pedía ${num(x.linea)} o más` : x.lado === 'mas' ? `pedía más de ${num(x.linea)}` : `pedía menos de ${num(x.linea)}: fallaba con ${Math.floor(+x.linea) + 1}`;
  return { t: (entro ? '✅ Ya entró ' : '❌ Ya no entra ') + [x.clase, ...otras].map(k => ROT[k]).join(' y '), c: `${String(x.txt).split(':')[0]} lleva ${val(j, x.tipo)} ${NOM[x.tipo] || x.tipo} (${pide})${cuando ? ' · ' + cuando : ''}.\nEl resultado oficial se anota al terminar el partido.`,
    tag: 'vivo-' + corto(clavePick(x)), url: './#vivo', urgente: true, ttl: 3600 };
}

// Lucky son varias ligadas: solo se avisa cuando se cae, con la primera que ya no puede entrar. L: todas sus patas
export function avisoLucky(x, j, cuando, L) {
  const a = avisoVivo(x, j, cuando, false), si = L.filter(y => y.estado === 'gano').length;
  return { ...a, t: '❌ Lucky se cayó', c: a.c.split('\n')[0] + `\n${si ? `Llevaba ${si} de ${L.length}` : `Era la primera de ${L.length} en decidirse`}. Lo que falta ya no cuenta.`, tag: 'lucky-' + x.fecha, url: './#mejor/lucky', urgente: false };
}

// ---- «La tomé»: se guarda lo mismo que guarda la página, limpio. Lo borrado deja su marca para que se borre en los demás celulares
export function limpiaMias(o) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for (const [k, v] of Object.entries(o).slice(0, 3000)) {
    if (!v || typeof v !== 'object' || typeof k !== 'string' || !k || k.length > 200) continue;
    const ts = String(v.ts || '').slice(0, 30);
    if (v.borrada) { out[k] = { borrada: true, ts }; continue; }
    if (!(+v.cuota > 1 && +v.cuota < 1000) || !v.casa) continue;
    out[k] = { casa: String(v.casa).slice(0, 30), cuota: +v.cuota, monto: Math.max(0, Math.min(1e7, Math.round(+v.monto || 0))), ts, txt: String(v.txt || '').slice(0, 140), fecha: String(v.fecha || '').slice(0, 10), clase: String(v.clase || '').slice(0, 12), juego: String(v.juego || '').slice(0, 24) };
  }
  return out;
}
export function juntaMias(a, b) {      // de cada apuesta se queda la versión más nueva
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (!out[k] || String(v.ts || '') > String(out[k].ts || '')) out[k] = v;
  return out;
}

const corre = (cmd, args, cwd, ms = 120000) => new Promise(ok => execFile(cmd, args, { cwd, timeout: ms, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, o, er) => ok({ ok: !e, out: String(o || '').trim(), err: String(er || (e && e.message) || '').trim().split('\n')[0].replace(/https?:\/\/[^\s@]*@/g, 'https://').slice(0, 160) })));

export function crea(op = {}) {
  const RAIZ = path.resolve(op.raiz || path.join(import.meta.dirname, '..')), WEB = path.join(RAIZ, 'web');
  const DATOS = path.resolve(op.datos || path.join(RAIZ, '.nba'));
  const CLAVE = String(op.clave || '');
  if (CLAVE.length < 16) throw new Error('Falta la clave (16 caracteres o más)');
  const HTTPS = !!op.https, PUERTO = op.puerto ?? 8091, HOST = op.host || '127.0.0.1';
  const ahora = op.ahora || (() => Date.now());
  const iso = (t = ahora()) => new Date(t).toISOString().slice(0, 19) + 'Z';
  const di = op.di || ((...a) => console.log(new Date().toISOString(), ...a));
  const pide = op.pide || fetch;                                                   // hacia los servicios de avisos de los navegadores
  const espn = op.espn || (async ruta => (await fetch(ESPN + ruta, { cache: 'no-store', signal: AbortSignal.timeout(12000) })).json());
  const git = op.git === undefined ? (args => corre('git', args, RAIZ)) : op.git;  // null = sin git: no baja del repo
  const gh = op.gh === undefined ? null : op.gh;                                    // función que le pide a GitHub actualizar, o null
  const ghApi = op.ghApi || null;                                                  // función que lee algo de GitHub (para medir los minutos), o null
  const ARRANQUE = ahora();
  const B = op.bitacora === null ? { anota() { }, late() { }, arranca() { }, resumen: () => null, falla: () => false } : bitacora(op.registro || path.join(RAIZ, '.registro'), { ahora, di });

  // ---- lo que vive en la compu
  const P = archivo(path.join(DATOS, 'push.json'), { privado: true, valido: d => !!d && typeof d.q === 'string' && typeof d.d === 'string' && Array.isArray(d.subs),
    vacio: () => { const j = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }); return { q: b64u(Buffer.concat([Buffer.from([4]), de(j.x), de(j.y)])), d: j.d, creado: iso(), subs: [] }; } });
  const nuevo = !fs.existsSync(path.join(DATOS, 'estado.json')) && !fs.existsSync(path.join(DATOS, 'estado.json.tmp'));
  const EST = archivo(path.join(DATOS, 'estado.json'), { vacio: () => ({ enviados: {}, vivo: {}, finales: {} }) });
  const GASTO = archivo(path.join(DATOS, 'gasto.json'));
  const MIAS = archivo(path.join(DATOS, 'mias.json'), { privado: true, vacio: () => ({ mias: {} }), valido: d => !!d && !!d.mias && typeof d.mias === 'object' });
  const E = () => { const e = EST.lee(); e.enviados ||= {}; e.vivo ||= {}; e.finales ||= {}; return e; };
  function guardaEstado() {
    const e = E(), viejo = iso(ahora() - 6 * 864e5);
    for (const g of ['enviados', 'vivo']) for (const [k, t] of Object.entries(e[g])) if (String(t) < viejo) delete e[g][k];
    for (const [k, v] of Object.entries(e.finales)) if (String(v.t) < viejo) delete e.finales[k];
    EST.guarda();
  }

  // ---- sesión: cookie firmada con la clave, 30 días (se renueva sola al usarla). Los scripts de la compu usan Authorization: Bearer <clave>
  const DIAS = 30, firma = t => crypto.createHmac('sha256', CLAVE).update('betmind-nba-sesion:' + t).digest('base64url');
  const mismo = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c[0]).map(([k, ...v]) => { let s = v.join('='); try { s = decodeURIComponent(s); } catch { } return [k, s]; }));
  const sello = req => { const [t, f] = String(cookies(req).bmnba || '').split('.'); return t && f && /^\d{10,16}$/.test(t) && mismo(f, firma(t)) && ahora() - +t < DIAS * 864e5 && +t < ahora() + 6e4 ? +t : 0; };
  function quien(req) {
    const a = String(req.headers.authorization || '');
    if (a.startsWith('Bearer ') && mismo(a.slice(7).trim(), CLAVE)) return 'compu';
    return sello(req) ? 'web' : null;
  }
  const galleta = (req, ts) => `bmnba=${ts}.${firma(ts)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DIAS * 86400}${HTTPS || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  // freno a quien adivina: 8 fallos cada 15 minutos por dirección. Detrás del túnel la dirección real es la última que agrega el túnel
  const intentos = new Map();
  const ip = req => String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop() || req.socket.remoteAddress || '?';
  const frenado = req => { const x = intentos.get(ip(req)); return !!x && x.n >= 8 && ahora() - x.t < 15 * 6e4; };
  const fallo = req => { if (intentos.size > 5000) intentos.clear(); const k = ip(req), x = intentos.get(k); intentos.set(k, x && ahora() - x.t < 15 * 6e4 ? { n: x.n + 1, t: x.t } : { n: 1, t: ahora() }); };
  // código para dar de alta un celular sin escribir la clave larga: 8 dígitos, 15 minutos, un solo uso, y muere al quinto intento fallido.
  // Lo puede pedir quien tiene la clave (el script de la compu) o un celular que ya entró: en iPhone, el icono guarda su propia entrada
  // y pide código aunque en Safari ya se haya entrado; así se saca del mismo celular, sin ir a la compu.
  let COD = null;
  function nuevoCodigo() { COD = { c: String(crypto.randomInt(0, 1e8)).padStart(8, '0'), hasta: ahora() + 15 * 6e4, fallos: 0 }; return COD.c; }
  function entra(texto) {
    const t = String(texto || '').trim(), d = t.replace(/[\s.-]/g, '');
    if (/^\d{8}$/.test(d)) {
      if (COD && ahora() < COD.hasta) { if (mismo(d, COD.c)) { COD = null; return true; } if (++COD.fallos >= 5) COD = null; }
      return false;
    }
    return t.length >= 16 && mismo(t, CLAVE);
  }

  // ---- respuestas
  function manda(req, res, codigo, cuerpo, tipo, extra = {}) {
    let b = Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(String(cuerpo));
    const h = { ...SEG, 'content-type': tipo, 'cache-control': 'no-store', ...extra };
    if (b.length > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) && /json|html|javascript|css|svg|text/.test(tipo)) { b = zlib.gzipSync(b); h['content-encoding'] = 'gzip'; h.vary = 'Accept-Encoding'; }
    h['content-length'] = b.length; res.writeHead(codigo, h); res.end(req.method === 'HEAD' ? undefined : b);
  }
  const json = (req, res, codigo, x) => manda(req, res, codigo, JSON.stringify(x), 'application/json; charset=utf-8');
  const va = (req, res, donde, extra = {}) => { res.writeHead(303, { ...SEG, location: donde, 'cache-control': 'no-store', ...extra }); res.end(); };
  const cuerpo = (req, max = 256 * 1024) => new Promise((ok, mal) => {
    const t = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > max) { mal(Object.assign(new Error('Demasiado grande'), { codigo: 413 })); req.destroy(); } else t.push(d); });
    req.on('end', () => ok(Buffer.concat(t).toString('utf8'))); req.on('error', mal);
  });
  const cuerpoJson = async req => { const s = await cuerpo(req); if (!s) return {}; try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch { throw Object.assign(new Error('JSON no válido'), { codigo: 400 }); } };

  const ENTRAR = (msg = '', cod = '') => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#070a11"><title>BetMind NBA</title><link rel="icon" type="image/png" href="/icono-192.png"><link rel="apple-touch-icon" href="/icono-180.png"><link rel="manifest" href="/manifest.json"><style>
body{margin:0;min-height:100svh;display:grid;place-items:center;background:radial-gradient(90% 420px at 85% -60px,#8f72ff38,transparent),radial-gradient(80% 380px at 0 120px,#3df0b01f,transparent),#070a11;color:#f2f6fc;font:16px/1.5 system-ui,sans-serif;padding:24px}
form{width:min(380px,100%);background:#0f1522;border:1px solid #263043;border-radius:24px;padding:28px;box-sizing:border-box}h1{font:800 24px/1 "Arial Narrow",sans-serif;letter-spacing:.12em;text-transform:uppercase;margin:0 0 6px}h1 span{color:#3df0b0}
p{color:#9ba7bb;font-size:14px;margin:0 0 16px}label{display:block;font-size:13px;color:#9ba7bb;margin:0 0 6px}input,button{font:inherit;width:100%;min-height:50px;border-radius:12px;border:1px solid #263043;background:#181e2a;color:inherit;padding:0 14px;box-sizing:border-box}
input.cod{font-size:24px;letter-spacing:.18em;text-align:center}button{margin-top:14px;border-radius:99px;background:#3df0b0;color:#04150e;font-weight:700;border-color:#3df0b0;cursor:pointer}.e{color:#ff7285}
details{margin-top:16px;font-size:14px;color:#9ba7bb}summary{cursor:pointer;padding:8px 0}small{display:block;margin-top:16px;color:#9ba7bb;font-size:12px}
.ico{display:none;border-left:3px solid #8f72ff;padding:2px 0 2px 12px;margin:0 0 16px;color:#c9d2e3}.ico b{color:#f2f6fc}@media (display-mode:standalone){.ico{display:block}}</style></head>
<body><form method="post" action="/entrar"><h1>Bet<span>Mind</span> NBA</h1><p>Privada, de uso personal.</p>${msg ? `<p class="e" role="alert">${msg}</p>` : ''}
<p class="ico"><b>El icono guarda su propia entrada.</b> Por eso pide un código la primera vez, aunque en el navegador ya hayas entrado. Ábrela en el navegador, ve a Historial, pestaña Avisos, y toca «Código para el icono».</p>
<label for="c">Código de 8 dígitos</label><input class="cod" id="c" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="11" placeholder="0000 0000" value="${cod}" autofocus>
<details><summary>Entrar con la clave larga</summary><input type="password" name="clave" autocomplete="current-password" aria-label="Clave larga"></details>
<button>Entrar</button><small>¿De dónde sale el código? Si ya entraste en otro celular o en el navegador: ahí, en Historial, pestaña Avisos, «Código para el icono». Si no, en tu compu: doble clic en «codigo», en la carpeta windows de BetMind NBA. Vale 15 minutos y una sola vez. Dinero simulado; solo mayores de 18.</small></form></body></html>`;

  // la versión de la página: cambia si cambia index.html o app.js. Una página abierta compara la suya con esta y se recarga sola
  let VP = { k: '', v: '' };
  function verPagina() {
    try {
      const L = ['index.html', 'app.js'].map(f => path.join(WEB, f)), k = L.map(f => { const s = fs.statSync(f); return s.mtimeMs + '-' + s.size; }).join('|');
      if (k !== VP.k) { const h = crypto.createHash('sha256'); for (const f of L) h.update(fs.readFileSync(f)); VP = { k, v: h.digest('hex').slice(0, 12) }; }
    } catch { }
    return VP.v;
  }
  // ---- la página: los archivos de web/ tal cual. Solo viajan si cambiaron (ETag)
  function estatico(req, res, p) {
    const no = () => json(req, res, 404, { error: 'No existe' });
    let rel; try { rel = decodeURIComponent(p); } catch { return no(); }
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel.includes('\0') || rel.includes('\\') || rel.split('/').some(s => s === '..' || s.startsWith('.'))) return no();
    const f = path.join(WEB, rel), tipo = TIPOS[path.extname(f).toLowerCase()];
    if (!tipo || !f.startsWith(WEB + path.sep)) return no();
    let st; try { st = fs.statSync(f); } catch { return no(); }
    if (!st.isFile()) return no();
    const etag = `"${Math.round(st.mtimeMs).toString(36)}-${st.size.toString(36)}${rel === '/index.html' ? '-' + verPagina() : ''}"`;
    if (String(req.headers['if-none-match'] || '').split(',').some(x => x.trim() === etag)) { res.writeHead(304, { ...SEG, etag, 'cache-control': 'private, no-cache' }); return res.end(); }
    let b; try { b = fs.readFileSync(f); } catch { return no(); }
    // la página sabe que la sirve la compu por esta marca (en la copia de GitHub no está): así prende los avisos con un toque y guarda aquí las apuestas
    if (rel === '/index.html') b = Buffer.from(b.toString('utf8').replace('<body', `<body data-compu="1" data-v="${verPagina()}"`));
    manda(req, res, 200, b, tipo, { etag, 'cache-control': 'private, no-cache' });
  }

  // ---- avisos: los celulares
  const valida = s => {      // lo que da el navegador del celular -> lo que se guarda, o un texto con el porqué no
    const e = s && s.endpoint, k = (s && s.keys) || {};
    if (typeof e !== 'string' || e.length > 1500) return 'Falta la dirección del servicio de avisos';
    let u; try { u = new URL(e); } catch { return 'La dirección del servicio de avisos no es válida'; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !SERVICIOS.some(r => r.test(u.hostname))) return 'Ese no es un servicio de avisos conocido';
    const p = de(k.p256dh), a = de(k.auth);
    if (p.length !== 65 || p[0] !== 4 || a.length !== 16) return 'Las llaves del celular no son válidas';
    return { e, p: b64u(p), a: b64u(a) };
  };
  const aparato = ua => /iPhone|iPad|iPod/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows|Macintosh|Linux/.test(ua) ? 'Computadora' : 'Celular';
  const resumen = () => P.lee().subs.map(s => ({ id: huella(s.e), n: s.n || '', desde: s.t, ok: s.ok || null, fallos: s.f || 0 }));
  const sujeto = () => P.lee().sujeto || op.sujeto || 'https://github.com';
  const callado = () => { const h = new Date(ahora() - 6 * 3600e3).getUTCHours(); return h >= 23 || h < 8; };      // de 11 p.m. a 8 a.m. de México, sin sonido
  // manda un aviso a todos los celulares (o a uno). El celular que el servicio ya no conoce (404 o 410) se quita solo.
  async function avisa(a, { solo = null } = {}) {
    const d = P.lee(), r = { bien: 0, mal: 0, fuera: 0 };
    for (const s of d.subs.slice()) {
      const id = huella(s.e); if (solo && solo !== id) continue;
      const x = await mandaPush({ e: s.e, p: de(s.p), a: de(s.a), d: de(d.d), q: de(d.q) }, a, { sujeto: sujeto(), pide, ahora: ahora() });
      if (x.ok) { r.bien++; s.ok = iso(); s.f = 0; }
      else if (x.cod === 404 || x.cod === 410) { r.fuera++; d.subs = d.subs.filter(y => y !== s); }
      else { r.mal++; s.f = (s.f || 0) + 1; s.cod = x.cod || 0; }
      di(`aviso «${String(a.tag || '').slice(0, 40)}» al celular ${id}: ${x.ok ? 'entregado al servicio' : 'falló'} (${x.cod || x.error})`);
    }
    if (d.subs.length || r.fuera) P.guarda();
    if (r.bien + r.mal + r.fuera) B.anota('aviso', { tag: String(a.tag || '').slice(0, 40), ...r });
    return r;
  }

  // ---- la cola que arma el motor en GitHub (datos/avisos/cola.json). Cada aviso se manda una sola vez y solo mientras sirve
  let ocupadoCola = false;
  async function revisaCola({ sinMandar = false } = {}) {
    if (ocupadoCola) return 0; ocupadoCola = true;
    let n = 0;
    try {
      let Q; try { Q = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'avisos', 'cola.json'), 'utf8')); } catch { return 0; }
      const e = E(), L = (Q && Array.isArray(Q.avisos) ? Q.avisos : []).filter(a => a && a.id && a.tag && !e.enviados[a.id + '|' + a.tag]);
      if (!L.length) return 0;
      const ultimo = {}; L.forEach((a, i) => ultimo[a.tag] = i);        // de varios con el mismo rótulo (el resultado del día que se va completando) solo sale el último
      for (const a of L) e.enviados[a.id + '|' + a.tag] = iso();         // se anotan antes de mandar: un fallo a medias no repite avisos
      guardaEstado();
      for (const [i, a] of L.entries()) {
        if (/^lucky-/.test(a.tag) && /^❌/.test(String(a.t)) && e.vivo['lucky|' + a.tag.slice(6)]) continue;      // que se cayó ya se avisó en vivo
        if (sinMandar || a.solo || ultimo[a.tag] !== i || !(Date.parse(a.hasta) > ahora()) || !P.lee().subs.length) continue;
        await avisa({ ...a, callado: callado() }); n++;
      }
    } catch (x) { di('la cola de avisos falló:', String(x && x.message).slice(0, 120)); }
    finally { ocupadoCola = false; }
    return n;
  }

  // ---- cada actualización se avisa una vez, cuando ya está puesta. Los datos de cada 20 minutos no cuentan: solo lo que se anota en web/novedades.json
  async function revisaNovedad({ sinMandar = false } = {}) {
    let N; try { N = JSON.parse(fs.readFileSync(path.join(WEB, 'novedades.json'), 'utf8')); } catch { return 0; }
    const e = E(), t = Array.isArray(N) && N[0]; if (!t || !t.id || e.novedad === t.id) return 0;
    const van = N.findIndex(n => n && n.id === e.novedad), otras = van > 1 ? van - 1 : 0;
    e.novedad = t.id; guardaEstado();                                 // se anota antes de mandar: un fallo a medias no la repite
    if (sinMandar || !P.lee().subs.length || !(ahora() - Date.parse(t.ts || t.fecha + 'T12:00:00Z') < 3 * 864e5)) return 0;
    const x = String(t.txt || ''), c = x.length > 480 ? x.slice(0, 480).replace(/\s+\S*$/, '') + '…' : x;
    await avisa({ t: 'Actualización · ' + t.t, c: c + (otras ? `\nY ${otras === 1 ? 'otra actualización' : otras + ' actualizaciones'} de antes: están en Historial.` : ''), tag: 'novedad-' + t.id, url: './#mejor', urgente: false, ttl: 86400, callado: callado() });
    return 1;
  }

  // ---- los minutos de GitHub del mes: se miden cada 3 horas y se quedan aquí
  const GH = { ocupado: false, error: '' };
  async function revisaGasto() {
    if (!ghApi || GH.ocupado) return null; GH.ocupado = true;
    try {
      const g = await mide({ api: ghApi, ahora: ahora(), viejo: GASTO.lee() }); GASTO.pon(g); GH.error = '';
      const e = E(), nv = nivel(g);
      if (nv > ((e.gasto && e.gasto.mes === g.mes && e.gasto.nivel) || 0)) {
        e.gasto = { mes: g.mes, nivel: nv }; guardaEstado();
        const f = t => new Date(Date.parse(t) - 6 * 36e5), dm = t => `${f(t).getUTCDate()} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][f(t).getUTCMonth()]}`;
        if (P.lee().subs.length) await avisa({ t: `GitHub: van unos ${g.usados.toLocaleString('en-US')} de ${g.tope.toLocaleString('en-US')} minutos`, c: (g.usados >= g.tope ? 'Ya se acabaron los de este mes: las actualizaciones de tus repos privados se detienen hasta el día 1.' : g.acaba ? `Al ritmo de los últimos 3 días se acaban el ${dm(g.acaba)}.` : 'Queda menos del 10% del mes.') + ` Lo que más gasta: ${g.repos[0].n}. BetMind NBA no gasta: su código es público.`, tag: 'gasto-' + g.mes + '-' + nv, url: './#historial', urgente: false, ttl: 86400, callado: callado() });
      }
      return g;
    } catch (x) { GH.error = String((x && x.message) || 'error').slice(0, 100); di('no se pudieron medir los minutos de GitHub:', GH.error); return null; }
    finally { GH.ocupado = false; }
  }
  const gasto = () => { const { det, ...g } = GASTO.lee(); return ghApi ? { ...(g.mes ? g : {}), error: GH.error || null } : null; };      // el detalle por día se queda en el archivo

  // ---- la copia del repo: se pregunta a GitHub si hay algo nuevo y solo entonces se baja
  const G = { rev: '', visto: 0, bajo: 0, error: '', programa: '', malo: '', maloPor: '' };
  const programa = async () => { const r = await git(['rev-parse', 'HEAD:servidor', 'HEAD:motor/avisos_envia.mjs']); return r.ok ? r.out : ''; };
  let bajando = false, seVa = false, alBajar = op.alReiniciar || (() => {});
  // la versión nueva del servidor se prueba aparte (otro proceso, datos de mentira, otro puerto) antes de ponerla: si trae una falla, sigue esta
  const ensaya = op.ensaya || (() => new Promise(ok => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bmnba-ensayo-'));
    execFile(process.execPath, [path.join(RAIZ, 'servidor', 'nba.mjs'), '--ensayo'], { cwd: RAIZ, timeout: 60000, killSignal: 'SIGKILL', windowsHide: true, env: { ...process.env, NBA_DATOS: d, NBA_CLAVE: crypto.randomBytes(24).toString('base64url'), NBA_PUERTO: '0', NBA_GIT: '0', NBA_GH: '' } }, (e, o, er) => {
      try { fs.rmSync(d, { recursive: true, force: true }); } catch { }
      const paso = !e && /ensayo: todo bien/.test(String(o));        // tiene que decirlo: si se corta o sale por otro lado, no cuenta
      ok({ ok: paso, error: !paso ? String(er || '').trim().split('\n').filter(l => /error|falló/i.test(l)).pop() || (e && e.killed ? 'no contestó en un minuto' : 'terminó sin decir que está bien' + (e ? ' (código ' + e.code + ')' : '')) : '' });
    });
  }));
  // de lo que acaba de cambiar en el programa, ¿hay algo que Windows no deje ni leer? (el antivirus). Lo demás sigue; se anota para arreglarlo
  async function bloqueados(antes) {
    const r = await git(['diff', '--name-only', '-z', antes, 'HEAD', '--', 'servidor', 'windows', 'web', ':!web/datos']); if (!r.ok) return;
    const L = r.out.split('\0').filter(f => f && noAbre(RAIZ, f)); if (L.length) { di('Windows tiene bloqueado:', L.join(', ')); B.anota('bloqueado', { f: L.join(', ') }); }
  }
  // en la bitácora, una falla larga es una sola línea al empezar y otra al volver, con lo que duró
  let sinDesde = 0, sinN = 0;
  const sinGit = x => { if (!sinDesde) sinDesde = ahora(); if (++sinN === 3) B.anota('sin-github', { x }); };
  const conGit = () => { if (sinN >= 3) B.anota('con-github', { min: Math.max(1, Math.round((ahora() - sinDesde) / 6e4)) }); sinDesde = sinN = 0; };
  // GitHub contesta y aun así la copia no se deja actualizar: a la tercera seguida se repara (se baja otra vez y se cambia una por otra), y si eso
  // tampoco sale se reintenta cada hora. Solo en la copia instalada (la que tiene sus datos al lado): en una carpeta de trabajo se perderían cambios
  const ruta = d => process.platform === 'win32' ? path.resolve(d).toLowerCase() : path.resolve(d), ESPEJO = op.espejo ?? ruta(DATOS) === ruta(nuevaDe(RAIZ));
  let trabas = 0;
  async function traba(x) {
    trabas++; di(`la copia no se dejó actualizar (${trabas}):`, x);
    if (!ESPEJO || (trabas !== 3 && trabas % 40)) return false;
    const r = await repara(RAIZ, git, { url: op.origen || '' });
    di(r.ok ? 'reparé la copia: quedó igual que GitHub' + (r.quedan.length ? ', menos ' + r.quedan.join(', ') : '') : 'no pude reparar la copia: ' + r.x);
    B.anota('repara', { ok: r.ok, x: r.ok ? '' : r.x, menos: r.ok ? r.quedan.join(', ') : '' });
    return r.ok;
  }
  async function baja() {
    if (!git || bajando) return false; bajando = true;
    try {
      const loc = await git(['rev-parse', '--verify', 'HEAD^{commit}']); let rem = await git(['ls-remote', 'origin', 'HEAD']);
      if (!rem.ok && !loc.ok) rem = await git(['-C', os.tmpdir(), 'ls-remote', op.origen || ORIGEN, 'HEAD']);      // con la copia dañada, git ni sabe a quién preguntarle
      if (!rem.ok) { G.error = (rem.err || 'git no respondió'); sinGit(G.error); return false; }
      G.visto = ahora(); G.error = ''; G.rev = loc.ok ? loc.out.slice(0, 7) : '';
      const sha = rem.out.split(/\s+/)[0];
      if (loc.ok && (!sha || sha === loc.out)) { conGit(); trabas = 0; return false; }
      const p = loc.ok ? await git(['pull', '--ff-only', '-q']) : { ok: false, err: loc.err || 'la copia está dañada' };
      if (!p.ok && !await traba(p.err || 'git pull falló')) { G.error = p.err || 'git pull falló'; sinGit(G.error); return false; }
      trabas = 0; G.bajo = ahora(); G.rev = sha.slice(0, 7); conGit(); B.anota('baja', { rev: G.rev });
      if (loc.ok) await bloqueados(loc.out);
      await revisaCola();
      const h = await programa();
      if (G.programa && h && h !== G.programa && h !== G.malo) {
        di('llegó un programa nuevo del servidor: lo pruebo antes de ponerlo');
        const r = await ensaya();
        B.anota('version', { ok: !!r.ok, rev: G.rev, x: r.ok ? '' : r.error });
        if (r.ok) { di('pasó la prueba: me reinicio con él'); seVa = true; alBajar(); return true; }      // la novedad la avisa él, ya puesto
        G.malo = h; G.maloPor = String(r.error || '').slice(0, 160); di('no pasó la prueba, sigo con el que ya estaba:', G.maloPor);
        if (P.lee().subs.length) await avisa({ t: 'Una actualización no se puso', c: 'La versión nueva del servidor falló su prueba en tu compu, así que sigue la de antes y la página no se cae.\nDile a quien cuida la página que lo arregle: al subir el arreglo, tu compu lo toma sola.', tag: 'mala-' + h.slice(0, 12), url: './#historial/avisos', urgente: false, ttl: 86400, callado: callado() });
        return true;
      }
      if (h && h === G.programa) G.malo = G.maloPor = '';
      if (!G.malo) await revisaNovedad();
      return true;
    } finally { bajando = false; }
  }

  // ---- en vivo
  const V = { visto: 0, partidos: 0, error: '', disparo: 0 };
  const leeJson = rel => { try { return JSON.parse(fs.readFileSync(path.join(WEB, rel), 'utf8')); } catch { return null; } };
  let pronto = 0;      // hasta cuándo se pregunta más seguido a GitHub (después de pedirle una actualización)
  async function dispara(motivo) {
    if (!gh || ahora() - V.disparo < 120000) return false;
    V.disparo = ahora();
    const r = await gh();
    di(`le pedí a GitHub actualizar (${motivo}):`, r && r.ok ? 'bien' : 'falló ' + String((r && r.err) || '').slice(0, 80));
    B.anota('pide', { por: motivo, ok: !!(r && r.ok), x: r && r.ok ? '' : String((r && r.err) || '').slice(0, 80) });
    pronto = ahora() + 8 * 6e4;
    return !!(r && r.ok);
  }
  let ocupadoVivo = false;
  async function vivo() {
    if (ocupadoVivo) return 'ocupado'; ocupadoVivo = true;
    try {
      const z = ahora(), todos = leeJson('datos/picks.json');
      const picks = (Array.isArray(todos) ? todos : []).filter(x => x && x.estado === 'pendiente' && x.partido && x.inicio && z > Date.parse(x.inicio) - 5 * 6e4 && z < Date.parse(x.inicio) + 6 * 3600e3);
      V.partidos = new Set(picks.map(x => x.partido)).size;
      if (!picks.length) return 'nada';
      const e = E(); let cambio = false;
      for (const f of new Set(picks.map(x => x.fecha))) {
        const sb = await espn('scoreboard?dates=' + String(f).replace(/-/g, '') + '&limit=50');
        for (const ev of (sb && sb.events) || []) {
          const mios = picks.filter(x => x.partido === ev.id && x.fecha === f); if (!mios.length) continue;
          const estado = ev.status && ev.status.type && ev.status.type.state;
          if (estado === 'in') {
            const quedan = mios.filter(x => (ROT[x.clase] || x.clase === 'lucky') && x.quien && !e.vivo[clavePick(x)]); if (!quedan.length) continue;
            const caja = cajaDe(await espn('summary?event=' + ev.id));
            const orden = [...Object.keys(ROT), 'lucky'], dichos = new Set();
            for (const x of quedan.sort((a, b) => orden.indexOf(a.clase) - orden.indexOf(b.clase))) {
              const j = caja[x.quien], d = decidido(x, j); if (d === null) continue;
              e.vivo[clavePick(x)] = iso(); cambio = true;
              if (x.clase === 'lucky') {
                const L = todos.filter(y => y.clase === 'lucky' && y.fecha === x.fecha), k = 'lucky|' + x.fecha;
                if (d || e.vivo[k] || L.some(y => y.estado === 'perdio')) continue;
                e.vivo[k] = iso(); if (P.lee().subs.length) await avisa({ ...avisoLucky(x, j, momento(ev.status), L), callado: callado() });
                continue;
              }
              if (dichos.has(x.txt)) continue; dichos.add(x.txt);      // la misma apuesta en dos clases: un solo aviso
              const otras = [...new Set(quedan.filter(y => y !== x && y.txt === x.txt && ROT[y.clase]).map(y => y.clase))];
              if (P.lee().subs.length) await avisa({ ...avisoVivo(x, j, momento(ev.status), d, otras), callado: callado() });
            }
          } else if (estado === 'post') {
            // terminó y sus picks siguen sin calificar: se le pide a GitHub que actualice ya (y otra vez a los 6 minutos si hiciera falta, hasta 3)
            const fin = e.finales[ev.id] || { n: 0, t: '' };
            if (gh && fin.n < 3 && (!fin.t || z - Date.parse(fin.t) > 6 * 6e4) && z - V.disparo >= 120000) { e.finales[ev.id] = { t: iso(), n: fin.n + 1 }; cambio = true; await dispara('terminó ' + String(ev.shortName || ev.id).slice(0, 20)); }
          }
        }
      }
      if (cambio) guardaEstado();
      V.visto = z; V.error = ''; return 'visto';
    } catch (x) { V.error = String((x && x.name) || 'error').slice(0, 40); return 'falla'; }
    finally { ocupadoVivo = false; }
  }

  // ---- lo que pide la pestaña Vivo. Esta compu lee ESPN una vez cada 20 segundos para todos los celulares, y a cada uno le manda el marcador y los números
  // de los jugadores con pick: 2 o 3 KB, en vez de los 48 KB por partido que pesa la hoja completa
  const PV = { f: '', t: 0, r: null, caja: {}, va: null };
  async function leeVivo(f) {
    const sb = await espn('scoreboard?dates=' + f.replace(/-/g, '') + '&limit=50'), todos = leeJson('datos/picks.json'), out = { t: iso(), sb: {}, caja: {} };
    const picks = (Array.isArray(todos) ? todos : []).filter(x => x && x.fecha === f && x.quien && x.partido);
    if (PV.f !== f) { PV.f = f; PV.caja = {}; }
    for (const ev of (sb && sb.events) || []) {
      const st = (ev.status && ev.status.type) || {}, C = (ev.competitions && ev.competitions[0] && ev.competitions[0].competitors) || [], pts = l => +(C.find(z => z.homeAway === l) || {}).score || 0;
      out.sb[ev.id] = { estado: String(st.state || ''), detalle: String(st.shortDetail || '').slice(0, 40), nombre: String(st.name || '').slice(0, 40), local: pts('home'), visita: pts('away') };
    }
    await Promise.all([...new Set(picks.map(x => x.partido))].filter(i => out.sb[i] && out.sb[i].estado !== 'pre').map(async i => {
      if (!(PV.caja[i] && PV.caja[i].fin)) {
        try {
          const caja = cajaDe(await espn('summary?event=' + i)), mios = new Set(picks.filter(x => x.partido === i).map(x => String(x.quien)));
          PV.caja[i] = { fin: out.sb[i].estado === 'post', jug: Object.fromEntries(Object.entries(caja).filter(([k]) => mios.has(k))) };
        } catch { }      // si la hoja de un partido no llega, se queda la que ya se tenía
      }
      if (PV.caja[i]) out.caja[i] = PV.caja[i];
    }));
    PV.r = out; PV.t = ahora(); return out;
  }
  async function paraVivo(f) {
    if (PV.r && PV.f === f && ahora() - PV.t < 20000) return PV.r;
    if (!PV.va || PV.va.f !== f) { const p = leeVivo(f); PV.va = { f, p }; p.catch(() => { }).finally(() => { if (PV.va && PV.va.p === p) PV.va = null; }); }      // dos celulares a la vez: una sola lectura
    return PV.va.p;
  }

  // ---- ¿contesta la dirección de afuera? Se le pregunta cada hora desde aquí mismo (pasa por Tailscale). Si contestaba y deja de hacerlo dos
  // veces seguidas, se avisa: los avisos salen por internet normal, así que llegan aunque el túnel esté caído
  const DIR = { ok: null, visto: 0, mal: 0, bien: 0, avisado: false };
  const miDir = op.direccion || (() => { try { const u = JSON.parse(fs.readFileSync(path.join(DATOS, 'config.json'), 'utf8').replace(/^\uFEFF/, '')).url; return /^https:\/\/[a-z0-9.-]+(:\d{2,5})?$/i.test(u || '') ? u : null; } catch { return null; } });
  async function revisaDireccion() {
    const u = miDir(); if (!u) return null;
    let ok = false; try { const r = await (op.toca || fetch)(u + '/api/salud', { cache: 'no-store', signal: AbortSignal.timeout(15000) }); ok = r.ok && (await r.json()).servidor === 'betmind-nba'; } catch { }
    DIR.visto = ahora(); DIR.mal = ok ? 0 : DIR.mal + 1;
    if (ok !== DIR.ok && (ok || DIR.mal === 2)) { if (!ok || DIR.ok === false) B.anota('direccion', { ok }); DIR.ok = ok; }
    if (ok) { DIR.bien = ahora(); DIR.avisado = false; }
    else if (DIR.mal >= 2 && DIR.bien && !DIR.avisado) {
      DIR.avisado = true;
      if (P.lee().subs.length) await avisa({ t: 'Tu página no abre desde fuera', c: 'La dirección de BetMind NBA no contesta: casi siempre es Tailscale, que se desconectó en tu compu. Los avisos y los datos siguen.\nEn la compu: abre Tailscale y conéctalo.', tag: 'direccion', url: './#historial/avisos', urgente: false, ttl: 6 * 3600, callado: callado() });
    }
    return ok;
  }

  // ¿la tarea que la levanta sin que nadie entre a Windows está puesta? (lo deja dicho servidor/vuelve-sola.mjs)
  const sola = () => { try { const s = JSON.parse(fs.readFileSync(path.join(DATOS, 'vuelve-sola.json'), 'utf8')); return { puesta: s.puesta, probada: !!s.probada && s.tailscale !== false }; } catch { return null; } };
  const estado = () => ({ servidor: 'betmind-nba', v: 2, desde: iso(ARRANQUE), pagina: verPagina(), sinSesion: !!op.sinSesion, sola: sola(), push: { llave: P.lee().q, celulares: resumen(), falla: P.falla() }, apuestas: { falla: MIAS.falla() },
    repo: { rev: G.rev, visto: G.visto ? iso(G.visto) : null, bajo: G.bajo ? iso(G.bajo) : null, error: G.error || null, baja: !!git, mala: G.malo ? G.maloPor || 'falló su prueba' : null },
    vivo: { partidos: V.partidos, visto: V.visto ? iso(V.visto) : null, error: V.error || null, github: !!gh }, direccion: DIR.visto ? { ok: DIR.ok !== false, visto: iso(DIR.visto) } : null });

  // ---- lo que pide la página
  let ultPrueba = 0;
  async function api(req, res, yo, seg, M) {
    if (seg[0] === 'yo' && seg.length === 1 && M === 'GET') return json(req, res, 200, estado());
    if (seg[0] === 'gasto' && seg.length === 1 && M === 'GET') return json(req, res, 200, gasto() || {});
    if (seg[0] === 'bitacora' && seg.length === 1 && M === 'GET') return json(req, res, 200, B.resumen(24) || {});
    if (seg[0] === 'vivo' && seg.length === 1 && M === 'GET') {
      const f = new URL(req.url, 'http://x').searchParams.get('f') || '', d = Date.parse(f + 'T12:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !(Math.abs(ahora() - d) < 4 * 864e5)) return json(req, res, 400, { error: 'Falta el día' });
      try { return json(req, res, 200, await paraVivo(f)); } catch { return json(req, res, 502, { error: 'ESPN no contestó' }); }
    }
    // al entrar a Windows, el servidor de la sesión le pide su lugar al que arrancó sin sesión (ese no puede pedirle actualizaciones a GitHub)
    if (seg[0] === 'relevo' && seg.length === 1 && M === 'POST') {
      if (yo !== 'compu') return json(req, res, 403, { error: 'Solo desde la compu, con la clave' });
      json(req, res, 200, { ok: true }); di('entró el servidor de la sesión: le dejo el lugar'); return (op.alRelevo || (() => { }))();
    }
    if (seg[0] === 'codigo' && seg.length === 1 && M === 'POST') {
      if (yo !== 'compu') {      // un celular que ya entró: solo el código, para entrar desde su icono
        if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return json(req, res, 415, { error: 'Se esperaba JSON' });
        await cuerpoJson(req); B.anota('codigo', { ap: aparato(String(req.headers['user-agent'] || '')) }); return json(req, res, 200, { codigo: nuevoCodigo(), minutos: 15 });
      }
      // con la dirección pública (la manda el script de la compu) se arma el enlace que abre el celular y su código QR, para no escribir nada
      let url = ''; try { url = String((await cuerpoJson(req)).url || ''); } catch { }
      const codigo = nuevoCodigo(), bien = /^https:\/\/[a-z0-9.-]+(:\d{2,5})?$/i.test(url), enlace = bien ? url + '/entrar?c=' + codigo : null;
      return json(req, res, 200, { codigo, minutos: 15, enlace, qr: enlace ? qrSvg(enlace) : null });
    }
    if (M !== 'GET' && !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return json(req, res, 415, { error: 'Se esperaba JSON' });
    if (seg[0] === 'push' && seg.length === 2 && M === 'POST') {
      const b = await cuerpoJson(req), d = P.lee();
      if (seg[1] === 'alta') {
        const v = valida(b.sub); if (typeof v === 'string') return json(req, res, 400, { error: v });
        const i = d.subs.findIndex(x => x.e === v.e);
        if (i < 0 && d.subs.length >= MAX_CELULARES) return json(req, res, 400, { error: `Ya hay ${MAX_CELULARES} celulares con avisos: quita uno primero` });
        const fila = { ...(i >= 0 ? d.subs[i] : { t: iso() }), ...v, n: aparato(String(req.headers['user-agent'] || '')), f: 0 };
        if (i >= 0) d.subs[i] = fila; else d.subs.push(fila);
        // quién manda los avisos (lo pide el servicio): la dirección https de esta web tal como la ve el celular, sin el puerto
        try { const o = new URL(String(req.headers.origin || '')); if (o.protocol === 'https:' && /^[a-z0-9.-]+$/i.test(o.hostname)) d.sujeto = 'https://' + o.hostname.toLowerCase(); } catch { }
        const guardado = P.guarda(), id = huella(v.e);
        // «otraVez»: la página vuelve a dar de alta sola un celular que ya tenía los avisos (la compu perdió su archivo): sin bienvenida
        const r = b.otraVez === 1 ? null : await avisa({ t: 'BetMind NBA · avisos activados', c: 'Este celular ya recibe los avisos desde tu compu: pick nuevo, resultado, alertas y en vivo.\nDe 11 de la noche a 8 de la mañana llegan sin sonido.', tag: 'hola', url: './#historial/avisos', urgente: true, ttl: 600 }, { solo: id });
        return json(req, res, 200, { ok: true, id, nuevo: i < 0, llego: r ? r.bien > 0 : null, guardado, celulares: resumen() });
      }
      if (seg[1] === 'baja') { const n = d.subs.length; d.subs = d.subs.filter(x => huella(x.e) !== String(b.id || '')); if (d.subs.length !== n) P.guarda(); return json(req, res, 200, { ok: true, quitados: n - d.subs.length, celulares: resumen() }); }
      if (seg[1] === 'prueba') {
        if (!d.subs.length) return json(req, res, 400, { error: 'No hay ningún celular con avisos' });
        if (ahora() - ultPrueba < 20000) return json(req, res, 429, { error: 'Espera unos segundos entre una prueba y otra' });
        ultPrueba = ahora();
        const r = await avisa({ t: 'BetMind NBA · aviso de prueba', c: 'Si lees esto, los avisos funcionan en este celular.', tag: 'prueba', url: './#historial/avisos', urgente: true, ttl: 300 }, b.id ? { solo: String(b.id) } : {});
        return json(req, res, 200, { ok: r.bien > 0, llegaron: r.bien, fallaron: r.mal, quitados: r.fuera, celulares: resumen() });
      }
    }
    if (seg[0] === 'mias' && seg.length === 1) {
      if (M === 'GET') return json(req, res, 200, { mias: MIAS.lee().mias });
      if (M === 'PUT') { const b = await cuerpoJson(req), m = juntaMias(MIAS.lee().mias, limpiaMias(b.mias)); MIAS.lee().mias = m; const guardado = MIAS.guarda(); return json(req, res, 200, { ok: true, guardado, mias: m }); }
    }
    return json(req, res, 404, { error: 'No existe' });
  }

  // que la página se abrió desde un celular (una línea cada 10 minutos por tipo de aparato): es la prueba de que la dirección sirve
  const vistas = {};
  function visita(req) { const ap = aparato(String(req.headers['user-agent'] || '')); if (ahora() - (vistas[ap] || 0) < 10 * 6e4) return; vistas[ap] = ahora(); B.anota('visita', { ap }); }
  async function atiende(req, res) {
    let p, U; try { U = new URL(req.url, 'http://x'); p = U.pathname; } catch { return json(req, res, 400, { error: 'Dirección no válida' }); }
    const M = req.method;
    if (!['GET', 'HEAD', 'POST', 'PUT'].includes(M)) return json(req, res, 405, { error: 'Método no permitido' });
    if (p === '/api/salud') return json(req, res, 200, { ok: true, servidor: 'betmind-nba' });
    if (PUBLICOS.has(p) && (M === 'GET' || M === 'HEAD')) return estatico(req, res, p);
    if (p === '/entrar') {
      // el enlace del código QR trae el código (?c=...): sale ya escrito y solo falta tocar «Entrar»
      const c8 = String(U.searchParams.get('c') || '').replace(/\D/g, '').slice(0, 8);
      if (M === 'GET' || M === 'HEAD') return quien(req) === 'web' ? va(req, res, '/') : manda(req, res, 200, ENTRAR('', c8.length === 8 ? c8.slice(0, 4) + ' ' + c8.slice(4) : ''), 'text/html; charset=utf-8');
      if (M !== 'POST') return json(req, res, 405, { error: 'Método no permitido' });
      if (frenado(req)) return manda(req, res, 429, ENTRAR('Demasiados intentos. Espera 15 minutos.'), 'text/html; charset=utf-8');
      let f; try { f = new URLSearchParams(await cuerpo(req, 4096)); } catch { return manda(req, res, 400, ENTRAR('No se pudo leer.'), 'text/html; charset=utf-8'); }
      const cod = String(f.get('codigo') || '').trim(), cla = String(f.get('clave') || '').trim();
      if (!entra(cla || cod)) { fallo(req); return manda(req, res, 401, ENTRAR(cla ? 'Clave incorrecta.' : 'Ese código no es válido o ya venció. Pide uno nuevo.'), 'text/html; charset=utf-8'); }
      return va(req, res, '/', { 'set-cookie': galleta(req, String(ahora())) });
    }
    if (p === '/salir') return va(req, res, '/entrar', { 'set-cookie': 'bmnba=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
    const yo = quien(req);
    if (!yo) return p.startsWith('/api/') || p.endsWith('.json') ? json(req, res, 401, { error: 'Falta la clave' }) : va(req, res, '/entrar');
    if (p.startsWith('/api/')) return api(req, res, yo, p.slice(5).split('/').filter(Boolean), M);
    if (M !== 'GET' && M !== 'HEAD') return json(req, res, 405, { error: 'Método no permitido' });
    // la sesión se renueva sola al abrir la página (una vez al día): mientras se use, no vuelve a pedir la clave
    if ((p === '/' || p === '/index.html') && yo === 'web' && ahora() - sello(req) > 864e5) res.setHeader('set-cookie', galleta(req, String(ahora())));
    if ((p === '/' || p === '/index.html') && yo === 'web' && M === 'GET') visita(req);
    return estatico(req, res, p);
  }

  const srv = http.createServer((req, res) => {
    atiende(req, res).catch(e => { try { if (!res.headersSent) json(req, res, e.codigo || 500, { error: e.codigo ? e.message : 'Error del servidor' }); else res.end(); } catch { } if (!e.codigo) di('error al atender', req.method, String(req.url).split('?')[0].slice(0, 80), String(e && e.message).slice(0, 120)); });
  });
  srv.requestTimeout = 30000; srv.headersTimeout = 15000;
  const relojes = [];
  return {
    srv, atiende, estado, avisa, revisaCola, revisaNovedad, revisaGasto, revisaDireccion, baja, vivo, dispara, nuevoCodigo, guardaEstado, datos: DATOS, bitacora: B,
    async arranca() {
      fs.mkdirSync(DATOS, { recursive: true });
      P.lee(); if (!fs.existsSync(P.ruta)) P.guarda();
      // recién instalado: lo que ya estaba en la cola no se manda (son avisos de antes de que hubiera celulares)
      if (nuevo) { await revisaCola({ sinMandar: true }); await revisaNovedad({ sinMandar: true }); guardaEstado(); }
      if (git && ESPEJO && !op.sinRelojes) {      // lo que pudo dejar un corte de luz: candados de git y archivos a medias
        const c = candados(RAIZ, { ahora }), s = await sana(RAIZ, git, { ahora });
        if (c || s.n) { di(`arreglé la copia: ${c} candados, ${s.n} archivos a medias`); B.anota('repara', { ok: s.ok, candados: c || '', medias: s.n || '' }); }
      }
      if (git) G.programa = await programa();
      await new Promise((ok, mal) => { srv.once('error', mal); srv.listen(PUERTO, HOST, () => { srv.off('error', mal); srv.on('error', e => di('el servidor avisó de un error:', String(e.code || e.message))); ok(); }); });
      try { fs.unlinkSync(path.join(DATOS, 'en-pausa.txt')); } catch { }      // la pausa del instalador ya cumplió (servidor/arranque.mjs)
      if (op.sinRelojes) return this;
      B.arranca({ node: process.version, ...(op.sinSesion ? { sesion: false } : {}), ...(gh ? {} : { gh: false }) });
      const cada = (ms, f) => relojes.push(setInterval(() => f().catch(x => di('un reloj falló:', String(x && x.message).slice(0, 100))), ms));
      // el repo: cada 90 s; cada 30 s en los minutos después de pedirle una actualización a GitHub
      let ult = 0; cada(30000, async () => { if (ahora() - ult >= (ahora() < pronto ? 30000 : 90000) - 500) { ult = ahora(); await baja(); } });
      cada(30000, async () => { await vivo(); });
      baja().then(async () => { if (seVa) return; await revisaCola(); if (!G.malo) await revisaNovedad(); }).catch(() => { });
      cada(3 * 3600e3, revisaGasto); relojes.push(setTimeout(() => revisaGasto().catch(() => { }), op.gastoEn ?? 60000));
      cada(864e5, async () => borraVieja(DATOS, { ahora, di })); borraVieja(DATOS, { ahora, di });
      cada(6e4, async () => B.late());
      cada(3600e3, async () => { const m = process.memoryUsage(); await revisaDireccion(); B.anota('hora', { mb: Math.round(m.rss / 1048576), celulares: P.lee().subs.length, rev: G.rev, dir: DIR.visto ? (DIR.ok !== false ? 'bien' : 'mal') : '' }); });
      relojes.push(setTimeout(() => revisaDireccion().catch(() => { }), op.direccionEn ?? 90000));
      cada(10 * 6e4, async () => { if (DIR.mal) await revisaDireccion(); });      // si falló, se vuelve a preguntar pronto
      return this;
    },
    para() { for (const r of relojes) { clearInterval(r); clearTimeout(r); } return new Promise(ok => { srv.close(() => ok()); srv.closeAllConnections && srv.closeAllConnections(); }); },
  };
}

// ---- arranque de verdad
// (en Windows la letra de la unidad puede venir en mayúscula o minúscula y la carpeta puede ser un enlace: se comparan las rutas ya resueltas)
const principal = (() => { try { const a = fs.realpathSync(fileURLToPath(import.meta.url)), b = fs.realpathSync(process.argv[1]); return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; } catch { return false; } })();
// el ensayo: esta versión arranca aparte, con datos de mentira y en un puerto libre, y se le pide lo esencial. Sale con 0 si todo contesta bien
if (principal && process.argv.includes('--ensayo')) {
  try {
    const clave = process.env.NBA_CLAVE, s = await crea({ raiz: path.resolve(import.meta.dirname, '..'), datos: process.env.NBA_DATOS, clave, puerto: 0, git: null, gh: null, sinRelojes: true, bitacora: null, di: () => { } }).arranca();
    const b = 'http://127.0.0.1:' + s.srv.address().port, yo = { authorization: 'Bearer ' + clave };
    const va = async (ruta, cab, bien) => { const r = await fetch(b + ruta, { headers: cab, redirect: 'manual', signal: AbortSignal.timeout(10000) }), t = await r.text(); let ok = false; try { ok = bien(r.status, t); } catch { } if (!ok) throw new Error(`falló ${ruta} (${r.status})`); };
    await va('/api/salud', {}, (c, t) => c === 200 && JSON.parse(t).servidor === 'betmind-nba');
    await va('/', {}, c => c === 303);
    await va('/entrar', {}, (c, t) => c === 200 && t.includes('<form'));
    await va('/', yo, (c, t) => c === 200 && t.includes('data-compu="1"'));
    await va('/app.js', yo, (c, t) => c === 200 && t.length > 1000);
    await va('/datos/hoy.json', yo, (c, t) => c === 200 && !!JSON.parse(t).generado);
    await va('/api/yo', yo, (c, t) => c === 200 && JSON.parse(t).servidor === 'betmind-nba');
    await s.para(); console.log('ensayo: todo bien'); process.exit(0);
  } catch (e) { console.error('ensayo falló:', String((e && e.message) || e).slice(0, 200)); process.exit(3); }
} else if (principal) {
  const env = process.env, raiz = path.resolve(import.meta.dirname, '..');
  const ghExe = env.NBA_GH || '', repoGh = env.NBA_REPO || 'alexperezone01-maker/BetMind-NBA';
  const di = (...a) => console.log(new Date().toISOString(), ...a);
  let s;
  try {
    s = crea({ raiz, datos: carpetaDatos(env.NBA_DATOS, raiz, { di }), clave: env.NBA_CLAVE, puerto: +env.NBA_PUERTO || 8091, host: env.NBA_HOST || '127.0.0.1', https: env.NBA_HTTPS === '1', sinSesion: env.NBA_SIN_SESION === '1',
      git: env.NBA_GIT === '0' ? null : undefined,
      gh: ghExe && /^[\w.-]+\/[\w.-]+$/.test(repoGh) ? () => corre(ghExe, ['workflow', 'run', 'actualizar.yml', '-R', repoGh], raiz, 60000) : null,
      ghApi: ghExe ? async (ruta, jq) => { const r = await corre(ghExe, ['api', ruta, '--jq', jq], raiz, 60000); if (!r.ok) throw new Error(r.err || 'gh no contestó'); return JSON.parse(r.out); } : null,
      alReiniciar: () => setTimeout(() => { s.bitacora.anota('para', { por: 'versión nueva' }); s.para().then(() => process.exit(0)); }, 800),
      alRelevo: () => setTimeout(() => { s.bitacora.anota('para', { por: 'le dejó el lugar al de la sesión' }); s.para().then(() => process.exit(7)); }, 300) });
  } catch (e) { console.error(String(e.message)); process.exit(1); }
  // El puerto ocupado por otro servidor nuestro: la compu prendió y alguien entró a Windows casi al mismo tiempo. El de la sesión le pide su lugar
  // al que arrancó solo, y el que arrancó solo se retira
  const deOtro = async () => {
    const b = `http://${env.NBA_HOST || '127.0.0.1'}:${+env.NBA_PUERTO || 8091}`, h = { authorization: 'Bearer ' + env.NBA_CLAVE, 'content-type': 'application/json' }, y = await (await fetch(b + '/api/yo', { headers: h, signal: AbortSignal.timeout(8000) })).json();
    if (y.servidor !== 'betmind-nba') return false;
    if (env.NBA_SIN_SESION === '1') { console.log(new Date().toISOString(), 'ya hay un servidor en ese puerto: no hago falta'); process.exit(7); }
    if (!y.sinSesion) return false;
    console.log(new Date().toISOString(), 'ahí está el que arrancó sin sesión: le pido el lugar');
    await fetch(b + '/api/relevo', { method: 'POST', headers: h, body: '{}', signal: AbortSignal.timeout(8000) }); await new Promise(r => setTimeout(r, 1500)); return true;
  };
  const prende = async (n = 0) => { try { return await s.arranca(); } catch (e) { if (e.code === 'EADDRINUSE' && n < 5 && await deOtro().catch(() => n < 4 && new Promise(r => setTimeout(() => r(true), 1000)))) return prende(n + 1); throw e; } };
  prende().then(() => console.log(new Date().toISOString(), `BetMind NBA en http://${env.NBA_HOST || '127.0.0.1'}:${+env.NBA_PUERTO || 8091} · datos en ${s.datos}${env.NBA_SIN_SESION === '1' ? ' · sin sesión de Windows' : ''}`))
    .catch(e => { console.error(new Date().toISOString(), 'no pudo arrancar:', String(e.code || e.message)); process.exit(1); });
  const fin = () => { s.bitacora.anota('para', { por: 'se lo pidieron' }); return s.para().then(() => process.exit(0)); };
  process.on('SIGINT', fin); process.on('SIGTERM', fin);
  // una falla que nadie atrapó: queda en la bitácora antes de caerse (mantener-nba.ps1 lo vuelve a levantar)
  const cae = que => x => { try { s.bitacora.anota('caida', { x: que + ': ' + String((x && x.message) || x).slice(0, 120) }); } catch { } console.error(new Date().toISOString(), que, x); process.exit(1); };
  process.on('uncaughtException', cae('error')); process.on('unhandledRejection', cae('promesa'));
}
