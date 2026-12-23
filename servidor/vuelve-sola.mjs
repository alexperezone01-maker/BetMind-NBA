// Doble clic en windows/que-vuelva-sola.cmd: deja puesta la tarea de Windows que levanta la página cuando la compu prende, aunque nadie entre a la
// sesión (windows/arranque.xml la describe y servidor/arranque.mjs es lo que corre). Con --quitar la borra.
// Windows pide permiso con su ventana de siempre, y lo único que se corre con ese permiso es schtasks, su propia herramienta para las tareas.
// Al terminar se comprueba que la tarea corrió de verdad sin usar la sesión, y se deja dicho en la bitácora.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bitacora } from './bitacora.mjs';
import { corre, dondeDatos, duerme, leeConfig, PEDIDO } from './arranque.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
export const TAREA = 'BetMind NBA servidor sin sesion', PUESTA = 'vuelve-sola.json';
const sis = f => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', f), SCHTASKS = sis('schtasks.exe');
const xmlSeguro = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// la tarea de esta compu: el molde con su usuario, su Node y su carpeta. Windows la quiere en UTF-16
export const arma = (molde, { usuario, node, repo }) => molde.replace('encoding="UTF-8"', 'encoding="UTF-16"').replace('{usuario}', xmlSeguro(usuario)).replace('{node}', xmlSeguro(node)).replace(/\{repo\}/g, xmlSeguro(repo));
export const linea = args => args.map(a => /\s/.test(a) ? `"${a}"` : a).join(' ');

// abre la ventana de permiso de Windows y corre schtasks con ese permiso. 99 = no se dio
export const pidiendo = args => corre(sis('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-Command', `try { $p = Start-Process -FilePath '${SCHTASKS}' -ArgumentList '${linea(args).replace(/'/g, "''")}' -Verb RunAs -Wait -PassThru -ErrorAction Stop; exit $p.ExitCode } catch { exit 99 }`], { ms: 10 * 6e4 });
async function conPermiso(args) {
  if (/S-1-16-12288|S-1-16-16384/.test((await corre(sis('whoami.exe'), ['/groups', '/fo', 'csv', '/nh'])).out)) return corre(SCHTASKS, args);      // ya se abrió como administrador
  return pidiendo(args);
}
const ultimo = async () => { const m = (await corre(SCHTASKS, ['/Query', '/TN', TAREA, '/FO', 'CSV', '/V', '/NH'])).out.split('\n')[0].match(/"([^"]*)"/g); return m && m[6] ? m[6].replace(/"/g, '') : ''; };

export async function pon({ di, B, datos }) {
  const ok = t => di('\x1b[32m   ' + t + '\x1b[0m'), ojo = t => di('\x1b[33m   ' + t + '\x1b[0m');
  const usuario = (/S-1-\d+-[\d-]+/.exec((await corre(sis('whoami.exe'), ['/user', '/fo', 'csv', '/nh'])).out) || [])[0];
  if (!usuario) { ojo('No pude saber cuál es tu usuario de Windows. No se cambió nada.'); B.anota('sola', { paso: 'puesta', ok: false, x: 'sin usuario' }); return false; }
  const f = path.join(datos, 'arranque-tarea.xml'), pr = path.join(datos, PEDIDO);
  fs.writeFileSync(f, '\ufeff' + arma(fs.readFileSync(path.join(RAIZ, 'windows', 'arranque.xml'), 'utf8'), { usuario, node: process.execPath, repo: RAIZ }), 'utf16le');
  fs.writeFileSync(pr, JSON.stringify({ pedida: new Date().toISOString() }));
  di('\n1. Windows te va a pedir permiso para el Programador de tareas. Toca «Sí».');
  const r = await conPermiso(['/Create', '/TN', TAREA, '/XML', f, '/F']);
  if (!r.ok) {
    if (r.cod === 99) ojo('No se dio el permiso. No se cambió nada: vuelve a darle doble clic y toca «Sí».\n   Si la ventana del permiso no salió: clic derecho sobre este archivo y «Ejecutar como administrador».');
    else ojo(`Windows (o tu antivirus) no dejó poner la tarea. Todo sigue como estaba. Código ${r.cod}.`);
    B.anota('sola', { paso: 'puesta', ok: false, x: r.cod === 99 ? 'sin permiso' : 'código ' + r.cod + ' ' + r.err.split('\n')[0] }); return false;
  }
  ok('Quedó puesta.');
  di('\n2. La pruebo: tarda unos segundos...');
  let p = null; for (let i = 0; i < 60 && !(p && p.hecha); i++) { await duerme(1500); try { p = JSON.parse(fs.readFileSync(pr, 'utf8')); } catch { } }
  const bien = !!(p && p.hecha && p.ok);
  if (bien) ok('Funciona: arrancó sin usar tu sesión y el servidor contestó.' + (p.git ? '' : ' GitHub no contestó en ese momento; lo vuelve a intentar solo.'));
  else ojo(p && p.hecha ? `La tarea corrió, pero algo falló: ${p.clave ? '' : 'no pudo leer la clave. '}${p.x || ''}` : 'La tarea quedó puesta, pero no llegó a contestar. Puede ser el antivirus.');
  // Tailscale se desconecta si nadie ha entrado a Windows, salvo que se le diga que no
  const c = leeConfig(datos), ts = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe'); let conecta = null;
  if (c.url && fs.existsSync(ts)) {
    di('\n3. Tailscale, el que le da su dirección a la página');
    const a = await corre(ts, ['set', '--unattended=true'], { ms: 30000 }); let q = null; try { q = JSON.parse((await corre(ts, ['debug', 'prefs'], { ms: 20000 })).out).ForceDaemon; } catch { }
    conecta = typeof q === 'boolean' ? q : a.ok;
    if (conecta) ok('Se queda conectado aunque nadie entre.'); else ojo('No se dejó cambiar. Hazlo tú: icono de Tailscale junto al reloj, Preferences, y activa «Run unattended».');
  }
  fs.writeFileSync(path.join(datos, PUESTA), JSON.stringify({ puesta: new Date().toISOString(), probada: bien, tailscale: conecta }));
  B.anota('sola', { paso: 'puesta', ok: bien, tailscale: conecta, x: bien ? '' : p && p.hecha ? p.x : 'no contestó; último resultado ' + await ultimo() });
  di(bien && conecta !== false ? '\nListo. Si la compu prende y nadie entra a Windows, la página vuelve sola en unos minutos.' : '\nQuedó a medias. Lo de siempre sigue igual: la página arranca cuando entras a Windows.');
  return bien;
}
export async function quita({ di, B, datos }) {
  const r = await conPermiso(['/Delete', '/TN', TAREA, '/F']);
  if (r.ok) { for (const f of [PUESTA, PEDIDO, 'arranque-tarea.xml']) try { fs.rmSync(path.join(datos, f), { force: true }); } catch { } di('Quitada: la página vuelve a arrancar solo cuando entras a Windows.'); }
  else di(r.cod === 99 ? 'Sin permiso no se pudo quitar. Vuelve a intentarlo y toca «Sí».' : 'No se pudo quitar (código ' + r.cod + '). Puede que ya no estuviera.');
  B.anota('sola', { paso: 'quitada', ok: r.ok }); return r.ok;
}

const principal = (() => { try { const a = fs.realpathSync(fileURLToPath(import.meta.url)), b = fs.realpathSync(process.argv[1]); return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; } catch { return false; } })();
if (principal) {
  const datos = dondeDatos(), op = { di: t => console.log(t), B: bitacora(path.join(RAIZ, '.registro')), datos };
  if (process.platform !== 'win32') { console.log('Esto es para Windows.'); process.exit(1); }
  if (!fs.existsSync(path.join(datos, 'clave.txt'))) { console.log('Todavía no está instalada la página en esta compu. Corre primero instalar.cmd.'); process.exit(1); }
  if (process.argv.includes('--quitar')) process.exit(await quita(op) ? 0 : 1);
  console.log('BetMind NBA: que la página vuelva sola\n\nHoy arranca cuando entras a Windows. Con esto también vuelve si la compu prende y nadie ha entrado.');
  process.exit(await pon(op) ? 0 : 1);
}
