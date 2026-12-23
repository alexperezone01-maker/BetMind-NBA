// Los datos de la compu (la clave, los celulares, las apuestas, lo ya avisado) van junto a la copia del repo y en su mismo disco:
// D:\BetMind-NBA-datos. Hasta el 23-dic-2026 quedaban en C (%LOCALAPPDATA%\BetMindNBA). La primera vez se copian, se comprueba que
// quedaron iguales y desde ahí se usa la carpeta nueva. Lo mismo hace windows/comun.ps1, por si un script corre antes que el servidor.
// Si algo falla se sigue con la carpeta de antes: aquí nunca se pierde nada.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const MUDA = ['config.json', 'push.json', 'push.json.tmp', 'mias.json', 'mias.json.tmp', 'estado.json', 'estado.json.tmp', 'clave.txt'];      // la clave al final: si ya está en la nueva, lo demás también
const PRIVADOS = /^(clave|push|mias)\./, REGISTROS = ['arranque.log', 'arranque.log.1', 'reinicios.log', 'servidor.log', 'servidor.log.1', 'servidor-errores.log', 'servidor-errores.log.1', 'alta.html', 'SE MUDO.txt'];
const DIAS_RESPALDO = 3, esVieja = d => path.basename(path.resolve(d)).toLowerCase() === 'betmindnba';
export const nuevaDe = raiz => path.resolve(raiz) + '-datos';
const soloYo = a => { if (process.platform === 'win32') try { execFileSync('icacls', [a, '/inheritance:r', '/grant:r', `${os.userInfo().username}:(M)`], { stdio: 'ignore', timeout: 8000, windowsHide: true }); } catch { } };

// dada: la carpeta con la que arrancó el servidor. -> la carpeta que se usa
export function carpetaDatos(dada, raiz, { di = () => { }, ahora = Date.now } = {}) {
  if (!dada || !esVieja(dada)) return dada;
  const nueva = nuevaDe(raiz);
  try {
    fs.mkdirSync(nueva, { recursive: true });
    let n = 0;
    for (const f of MUDA) {
      const a = path.join(dada, f), b = path.join(nueva, f);
      if (!fs.existsSync(a) || (fs.existsSync(b) && fs.statSync(b).mtimeMs >= fs.statSync(a).mtimeMs)) continue;      // manda lo más reciente: ya mudado, siempre es lo de la nueva
      const x = fs.readFileSync(a); fs.writeFileSync(b, x, { mode: 0o600 });
      if (!fs.readFileSync(b).equals(x)) throw new Error('la copia de ' + f + ' no quedó igual');
      if (PRIVADOS.test(f)) soloYo(b);
      n++;
    }
    if (!fs.existsSync(path.join(nueva, 'clave.txt'))) throw new Error('no llegó la clave');
    if (n) {
      fs.writeFileSync(path.join(nueva, 'mudanza.json'), JSON.stringify({ de: path.resolve(dada), t: new Date(ahora()).toISOString() }));
      try { fs.writeFileSync(path.join(dada, 'SE MUDO.txt'), `Los datos de BetMind NBA ya no viven aquí: se mudaron a ${nueva}\r\nEsta copia de respaldo se borra sola en unos días.\r\n`); } catch { }
      di(`los datos se mudaron a ${nueva} (${n} archivos)`);
    }
    return nueva;
  } catch (e) { di('no se pudieron mudar los datos (sigo con la carpeta de antes):', String(e.code || e.message).slice(0, 100)); return dada; }
}

// A los 3 días de la mudanza se borra la copia vieja. Solo cuando ya arrancó con la carpeta nueva (si no, el script que lo cuida todavía escribe
// sus registros en la de antes) y solo lo que se comprueba que está en la nueva.
export function borraVieja(datos, { ahora = Date.now, di = () => { } } = {}) {
  let m; try { m = JSON.parse(fs.readFileSync(path.join(datos, 'mudanza.json'), 'utf8')); } catch { return false; }
  if (!m || !m.de || !esVieja(m.de) || path.resolve(m.de) === path.resolve(datos) || !(ahora() - Date.parse(m.t) > DIAS_RESPALDO * 864e5)) return false;
  let quedan = 0;
  for (const f of [...MUDA, ...REGISTROS]) {
    const a = path.join(m.de, f); if (!fs.existsSync(a)) continue;
    if (MUDA.includes(f) && !fs.existsSync(path.join(datos, f.replace(/\.tmp$/, '')))) { quedan++; continue; }
    try { fs.unlinkSync(a); } catch { quedan++; }
  }
  try { if (!quedan) { fs.rmdirSync(m.de); } } catch { }           // si queda algo que no es nuestro, la carpeta se queda
  if (!quedan) { try { fs.unlinkSync(path.join(datos, 'mudanza.json')); } catch { } di('se borró la copia vieja de los datos'); }
  return !quedan;
}
