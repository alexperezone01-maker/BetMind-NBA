// La copia del repo que vive en la compu (D:\BetMind-NBA): que siempre termine igual que GitHub. Casi siempre basta un «git pull», pero hay cosas
// que lo dejan fallando para siempre, y con él la página con datos viejos: un corte de luz a media descarga (candados de git, el índice o un archivo
// a medias) y un archivo nuestro que el antivirus tiene bloqueado y que además cambió en GitHub. Aquí se arregla solo:
//   · candados(): quita los candados que dejó un git que ya no existe.
//   · sana():     al arrancar, un archivo reciente que quedó vacío o con huecos se vuelve a sacar de la copia de git.
//   · repara():   si GitHub contesta y aun así no se puede actualizar, se baja la copia otra vez en una carpeta aparte, se ponen los archivos uno por
//                 uno (el que Windows no suelta se queda como está) y al final se cambia una por la otra.
// Los datos de la compu (la clave, los celulares, las apuestas) viven en otra carpeta y aquí no se tocan.
import fs from 'node:fs';
import path from 'node:path';

export const ORIGEN = 'https://github.com/alexperezone01-maker/BetMind-NBA.git';
const TEXTO = /\.(m?js|jsonl?|html|css|svg|py|md|ps1|cmd|ya?ml|xml|txt)$/i, VACIO = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';      // el nombre que le da git a un archivo vacío
const lista = s => String(s || '').split('\0').filter(Boolean);
const quita = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });

// ¿está, pero Windows no deja ni leerlo? (casi siempre es el antivirus)
export const noAbre = (raiz, f) => { try { fs.closeSync(fs.openSync(path.join(raiz, f), 'r')); return false; } catch (e) { return e.code !== 'ENOENT'; } };

export function candados(raiz, { ahora = Date.now, edad = 5 * 6e4 } = {}) {
  let n = 0;
  const mira = (d, hondo) => {
    let L; try { L = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const x of L) {
      const p = path.join(d, x.name);
      if (x.isDirectory()) { if (hondo && x.name !== 'objects') mira(p, hondo - 1); }
      else if (x.name.endsWith('.lock')) try { if (ahora() - fs.statSync(p).mtimeMs > edad) { fs.unlinkSync(p); n++; } } catch { }
    }
  };
  mira(path.join(raiz, '.git'), 4);
  return n;
}

export async function sana(raiz, git, { ahora = Date.now, dias = 3 } = {}) {
  const l = await git(['ls-files', '-s', '-z']); if (!l.ok) return { ok: false, n: 0 };
  let n = 0, ok = true;
  for (const x of lista(l.out)) {
    const m = /^\d+ ([0-9a-f]{40,64}) \d\t([\s\S]+)$/.exec(x); if (!m || m[1] === VACIO || !TEXTO.test(m[2])) continue;
    const p = path.join(raiz, m[2]);
    try { if (ahora() - fs.statSync(p).mtimeMs > dias * 864e5) continue; const b = fs.readFileSync(p); if (b.length && !b.includes(0)) continue; } catch { continue; }      // no está o no se deja leer: no es un corte de luz
    try { fs.unlinkSync(p); } catch { }
    const r = await git(['checkout-index', '-q', '-f', '--', m[2]]);
    if (r.ok) n++; else ok = false;
  }
  return { ok, n };
}

export async function repara(raiz, git, { url = '' } = {}) {
  const G = path.join(raiz, '.git'), nueva = path.join(raiz, '.git-nueva'), vieja = path.join(raiz, '.git-vieja');
  try {
    quita(nueva); quita(vieja);
    const o = url || (await git(['config', '--get', 'remote.origin.url'])).out || ORIGEN;
    const c = await git(['clone', '-q', '--depth', '1', '--no-checkout', o, nueva]); if (!c.ok) return { ok: false, x: c.err || 'no se pudo bajar' };
    const n = a => git(['--git-dir=' + path.join(nueva, '.git'), '--work-tree=' + raiz, ...a]);
    const antes = lista((await git(['ls-files', '-z'])).out);                       // si la copia dañada ni eso contesta, no se quita nada
    if (!(await n(['read-tree', 'HEAD'])).ok) return { ok: false, x: 'lo que bajó no se dejó leer' };
    await n(['update-index', '-q', '--refresh']);                                   // compara lo que hay contra lo que bajó: lo que ya está igual no se vuelve a escribir
    await n(['checkout-index', '-q', '-f', '-a']);                                  // si uno no se deja, sigue con los demás
    const hay = new Set(lista((await n(['ls-files', '-z'])).out));
    for (const f of antes) if (!hay.has(f)) try { fs.rmSync(path.join(raiz, f), { force: true }); } catch { }
    await n(['update-index', '-q', '--refresh']);
    const quedan = lista((await n(['diff-files', '--name-only', '-z'])).out);
    // se vale que falte uno que Windows no suelta (o que el antivirus quitó en cuanto se escribió); si otro quedó distinto, algo más anda mal
    const raro = quedan.filter(f => fs.existsSync(path.join(raiz, f)) && !noAbre(raiz, f)); if (raro.length) return { ok: false, x: 'no se pudo escribir ' + raro[0] };
    const rev = (await n(['rev-parse', 'HEAD'])).out;
    if (fs.existsSync(G)) fs.renameSync(G, vieja);
    try { fs.renameSync(path.join(nueva, '.git'), G); } catch (e) { if (fs.existsSync(vieja)) fs.renameSync(vieja, G); throw e; }
    try { quita(nueva); quita(vieja); } catch { }                                   // si algo queda, se quita la próxima vez
    return { ok: true, rev, quedan };
  } catch (e) { return { ok: false, x: String(e.code || e.message).slice(0, 100) }; }
}
