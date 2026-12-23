// Deja la página andando desde que la compu prende, aunque nadie haya entrado a Windows. Lo corre la tarea de Windows «BetMind NBA servidor sin
// sesion» (windows/arranque.xml), que se pone con un doble clic en windows/que-vuelva-sola.cmd: al prender la compu y cada 5 minutos.
//   · Si ya contesta un servidor (casi siempre, el de la sesión), no hace nada ni deja rastro.
//   · Si no, levanta servidor/nba.mjs y lo cuida: si se cae, baja lo último de GitHub y lo vuelve a levantar.
//   · Cuando alguien entra a Windows, el de la sesión le pide el lugar y este termina: es el que puede pedirle actualizaciones a GitHub, porque la
//     llave de gh se guarda con la contraseña de la sesión.
//   · Recién puesta la tarea hace una prueba: arranca aparte una copia del servidor con datos de mentira y deja dicho cómo le fue.
// Es lo mismo que hace windows/mantener-nba.ps1 al entrar a la sesión. La clave se lee de la carpeta de datos y nunca se imprime.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bitacora } from './bitacora.mjs';
import { nuevaDe } from './mudanza.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..'), NBA = path.join(RAIZ, 'servidor', 'nba.mjs');
export const PEDIDO = 'arranque-prueba.json';      // lo deja vuelve-sola.mjs antes de poner la tarea; aquí se contesta
export const duerme = ms => new Promise(r => setTimeout(r, ms));
export const corre = (cmd, args, { ms = 60000, env = process.env, cwd = RAIZ } = {}) => new Promise(ok => execFile(cmd, args, { cwd, timeout: ms, windowsHide: true, env }, (e, o, er) => ok({ ok: !e, cod: e ? e.code : 0, out: String(o || '').trim(), err: String(er || (e && e.message) || '').trim() })));
// los datos de la compu: junto a la copia del repo o, si esta instalación todavía no se muda, donde quedaban antes
export function dondeDatos(raiz = RAIZ) {
  const n = nuevaDe(raiz), v = path.join(process.env.LOCALAPPDATA || '', 'BetMindNBA');
  return !fs.existsSync(path.join(n, 'clave.txt')) && process.env.LOCALAPPDATA && fs.existsSync(path.join(v, 'clave.txt')) ? v : n;
}
export function leeConfig(datos) {
  try { const c = JSON.parse(fs.readFileSync(path.join(datos, 'config.json'), 'utf8').replace(/^\uFEFF/, '')); if (+c.puerto) return c; } catch { }
  return { puerto: 8091, puertoHttps: 8443, url: null };
}
export const leeClave = datos => fs.readFileSync(path.join(datos, 'clave.txt'), 'utf8').replace(/^\uFEFF/, '').trim();
export const salud = url => new Promise(ok => {      // con http a secas: esto corre cada 5 minutos y así casi no pesa
  const r = http.get(url + '/api/salud', { timeout: 8000, agent: false }, x => { let t = ''; x.setEncoding('utf8'); x.on('data', d => { if (t.length < 1e4) t += d; }); x.on('end', () => { try { ok(x.statusCode === 200 && JSON.parse(t).servidor === 'betmind-nba'); } catch { ok(false); } }); x.on('error', () => ok(false)); });
  r.on('timeout', () => { r.destroy(); ok(false); }); r.on('error', () => ok(false));
});
// lo deja windows/parar.ps1 (lo usa el instalador): mientras trabaja, aquí no se levanta nada. Vale 10 minutos y el servidor lo quita al arrancar
export const PAUSA = 'en-pausa.txt';
export const pausa = (datos, ahora = Date.now()) => { try { return ahora - fs.statSync(path.join(datos, PAUSA)).mtimeMs < 10 * 6e4; } catch { return false; } };

// el cuidado: levanta el servidor y lo vuelve a levantar. -> 'hay' (ya había otro) o 'relevo' (le dejó el lugar al de la sesión)
export async function cuida({ hay, lanza, baja, anota, espera = duerme, ahora = Date.now }) {
  if (await hay()) return 'hay';
  for (let caidas = 0; ;) {
    const t0 = ahora(), cod = await lanza();
    anota(`el servidor terminó (código ${cod})`);
    if (cod === 7) { anota('le dejé el lugar al servidor de la sesión'); return 'relevo'; }
    if (cod === 0) { caidas = 0; await espera(2000); continue; }      // bajó una versión nueva y ya la probó: se arranca con ella
    caidas = ahora() - t0 < 60000 ? caidas + 1 : 1;
    const x = await baja(); if (x) anota('git pull: ' + x);
    await espera(Math.min(120, 15 * caidas) * 1000);
    if (await hay()) { anota('ya hay otro servidor: termino'); return 'hay'; }
  }
}

// la prueba de recién puesta la tarea: ¿aquí, sin la sesión de nadie, corre Node, se lee la clave, contesta git y arranca el servidor?
export async function prueba({ datos, anota, nba = NBA }) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bmnba-prueba-')), r = { clave: false, git: false, servidor: false, sesion: '' };
  try { r.clave = leeClave(datos).length >= 16; } catch { }
  r.git = (await corre('git', ['ls-remote', 'origin', 'HEAD'], { ms: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })).ok;
  const s = await corre(process.execPath, [nba, '--ensayo'], { env: { ...process.env, NBA_DATOS: d, NBA_CLAVE: crypto.randomBytes(24).toString('base64url'), NBA_PUERTO: '0', NBA_GIT: '0', NBA_GH: '' } });
  r.servidor = s.ok && /ensayo: todo bien/.test(s.out); if (!r.servidor) r.x = s.err.split('\n').filter(l => /error|falló/i.test(l)).pop() || 'el servidor no dijo que está bien';
  try { fs.rmSync(d, { recursive: true, force: true }); } catch { }
  if (process.platform === 'win32') { const t = await corre('tasklist', ['/FI', 'PID eq ' + process.pid, '/FO', 'CSV', '/NH'], { ms: 20000 }), m = /^"[^"]*","\d+","[^"]*","(\d+)"/m.exec(t.out); r.sesion = m ? m[1] : ''; }
  r.ok = r.clave && r.servidor;
  anota(`prueba: clave ${r.clave ? 'leída' : 'NO se pudo leer'}, git ${r.git ? 'contesta' : 'NO contesta'}, servidor ${r.servidor ? 'bien' : 'NO arrancó (' + r.x + ')'}, sesión de Windows ${r.sesion || '?'}`);
  return r;
}
// el pedido de prueba vale 5 minutos: más viejo es de otra vez que no llegó a correr
export function pedido(datos, ahora = Date.now()) {
  try { const p = JSON.parse(fs.readFileSync(path.join(datos, PEDIDO), 'utf8')); return p && !p.hecha && ahora - Date.parse(p.pedida) < 5 * 6e4 && ahora - Date.parse(p.pedida) > -6e4 ? p : null; } catch { return null; }
}

const principal = (() => { try { const a = fs.realpathSync(fileURLToPath(import.meta.url)), b = fs.realpathSync(process.argv[1]); return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; } catch { return false; } })();
if (principal) {
  const datos = dondeDatos(), traza = path.join(datos, 'arranque.log'), B = bitacora(path.join(RAIZ, '.registro'));
  const local = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19); };
  const anota = t => { try { fs.appendFileSync(traza, `${local()} [${process.pid}, sin sesión] ${t}\n`); } catch { } };
  const cae = x => { anota('ERROR: ' + String((x && x.message) || x).slice(0, 200)); process.exit(1); };
  process.on('uncaughtException', cae); process.on('unhandledRejection', cae);
  const cfg = leeConfig(datos), url = 'http://127.0.0.1:' + cfg.puerto, p = pedido(datos);
  if (!p && (pausa(datos) || await salud(url))) process.exit(0);      // lo de siempre: la página ya está arriba
  try { fs.mkdirSync(datos, { recursive: true }); if (fs.statSync(traza).size > 1048576) fs.renameSync(traza, traza + '.1'); } catch { }
  anota('arranque.mjs empieza en ' + RAIZ);
  const pf = process.env.ProgramFiles || 'C:\\Program Files', ghExe = path.join(pf, 'GitHub CLI', 'gh.exe');
  // al prender la compu, el PATH puede no traer lo que se instaló para un usuario: se añade lo que hace falta
  if (process.platform === 'win32') process.env.Path = [process.env.Path || process.env.PATH || '', path.join(pf, 'Git', 'cmd')].filter(Boolean).join(';');
  if (p) {
    const r = await prueba({ datos, anota });
    try { fs.writeFileSync(path.join(datos, PEDIDO), JSON.stringify({ ...p, ...r, hecha: new Date().toISOString() })); } catch (e) { anota('no pude dejar el resultado: ' + e.code); }
    B.anota('sola', { paso: 'prueba', ok: r.ok, git: r.git, sesion: r.sesion, x: r.x });
  }
  const lanza = async () => {
    const log = path.join(datos, 'servidor.log'), err = path.join(datos, 'servidor-errores.log');
    for (const f of [log, err]) try { if (fs.statSync(f).size) fs.renameSync(f, f + '.1'); } catch { }      // lo que dijo la vez pasada se queda al lado
    // sin la sesión, casi nunca se puede leer la llave de gh; si se puede, también desde aquí se le piden actualizaciones a GitHub
    const gh = fs.existsSync(ghExe) && (await corre(ghExe, ['auth', 'token'], { ms: 20000 })).ok ? ghExe : '';
    const env = { ...process.env, NBA_CLAVE: leeClave(datos), NBA_DATOS: datos, NBA_PUERTO: String(cfg.puerto), NBA_HOST: '127.0.0.1', NBA_HTTPS: '1', NBA_SIN_SESION: '1', NBA_GH: gh, GIT_TERMINAL_PROMPT: '0' };
    anota(`arranco ${process.execPath} ${NBA}${gh ? ' (con gh)' : ''}`);
    return new Promise(ok => {
      const a = fs.openSync(log, 'a'), b = fs.openSync(err, 'a'), h = spawn(process.execPath, [NBA], { cwd: RAIZ, env, stdio: ['ignore', a, b], windowsHide: true });
      const fin = c => { for (const f of [a, b]) try { fs.closeSync(f); } catch { } ok(c); };
      h.once('error', () => fin(-1)); h.once('exit', c => fin(c ?? -1));
    });
  };
  const baja = async () => { const r = await corre('git', ['-c', 'http.lowSpeedLimit=1000', '-c', 'http.lowSpeedTime=30', 'pull', '--ff-only', '-q'], { ms: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }); return r.ok ? '' : r.err.split('\n')[0].slice(0, 160); };
  await cuida({ hay: () => salud(url), lanza, baja, anota });
  process.exit(0);
}
