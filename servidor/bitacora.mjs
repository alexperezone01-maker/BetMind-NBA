// La bitácora de la compu: qué hizo el servidor, una línea por cosa, en .registro/AAAA-MM-DD.jsonl dentro de la copia del repo (git no la sube).
// Sirve para revisar la noche sin haber estado ahí: si la compu se durmió, si bajó cada versión, si los avisos salieron, si se abrió la página.
// Nunca guarda claves, direcciones, ni nada que sirva para llegar a un celular. Si no se puede escribir, el servidor sigue igual.
import fs from 'node:fs';
import path from 'node:path';

const DIAS = 30, MIN = 6e4;
export const diaMx = t => new Date(t - 6 * 36e5).toISOString().slice(0, 10);

export function bitacora(dir, { ahora = Date.now, di = () => { } } = {}) {
  const vivo = path.join(dir, 'vivo.json');
  let falla = false;
  const ruta = d => path.join(dir, d + '.jsonl'), hay = () => { if (!fs.existsSync(dir)) fs.mkdirSync(dir); };      // su carpeta de arriba (el repo) siempre existe
  const limpio = v => typeof v === 'string' ? v.replace(/https?:\/\/\S+/g, '(dirección)').replace(/[\w-]+(\.[\w-]+)*\.ts\.net\S*/gi, '(dirección)').replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '(dirección)').slice(0, 160) : v;
  function anota(e, datos = {}) {
    const t = ahora(), L = { t: new Date(t).toISOString().slice(0, 19) + 'Z', e };
    for (const [k, v] of Object.entries(datos)) if (v !== undefined && v !== null && v !== '') L[k] = limpio(v);
    try { hay(); fs.appendFileSync(ruta(diaMx(t)), JSON.stringify(L) + '\n'); falla = false; }
    catch (x) { if (!falla) di('no se pudo escribir la bitácora:', String(x.code || x.message).slice(0, 60)); falla = true; }
    return L;
  }
  // lo anotado desde una hora, en orden. Una línea cortada (se fue la luz a media escritura) se salta
  function lee(desde) {
    const L = [], fin = diaMx(ahora());
    for (let d = Date.parse(diaMx(desde) + 'T00:00:00Z'); new Date(d).toISOString().slice(0, 10) <= fin; d += 864e5) {
      let s; try { s = fs.readFileSync(ruta(new Date(d).toISOString().slice(0, 10)), 'utf8'); } catch { continue; }
      for (const l of s.split('\n')) { if (!l) continue; try { const o = JSON.parse(l); if (o && Date.parse(o.t) >= desde) L.push(o); } catch { } }
    }
    return L.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
  }
  function limpia() {
    const tope = diaMx(ahora() - DIAS * 864e5);
    try { for (const f of fs.readdirSync(dir)) if (/^\d{4}-\d\d-\d\d\.jsonl$/.test(f) && f.slice(0, 10) < tope) fs.unlinkSync(path.join(dir, f)); } catch { }
  }
  // cada minuto deja la hora: al volver a arrancar se sabe cuánto estuvo apagado, y un salto en el reloj dice que la compu se durmió
  let ult = 0;
  function arranca(datos) {
    let antes = 0; try { antes = Date.parse(JSON.parse(fs.readFileSync(vivo, 'utf8')).t) || 0; } catch { }
    const t = ahora(), fuera = antes && t > antes ? Math.round((t - antes) / MIN) : 0;
    anota('arranca', { ...datos, ...(fuera >= 3 ? { fuera } : {}) }); ult = t; late(); limpia();
  }
  function late() {
    const t = ahora();
    if (ult && t - ult > 4 * MIN) anota('dormida', { min: Math.round((t - ult) / MIN) - 1 });
    ult = t;
    try { hay(); fs.writeFileSync(vivo, JSON.stringify({ t: new Date(t).toISOString() })); } catch { }
  }
  // lo de las últimas horas, en números
  function resumen(horas = 24) {
    const t = ahora(), desde = t - horas * 36e5, L = lee(desde), n = (e, f = () => true) => L.filter(x => x.e === e && f(x)).length, suma = (e, k) => L.filter(x => x.e === e).reduce((a, x) => a + (+x[k] || 0), 0);
    const ini = (() => { try { return fs.readdirSync(dir).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort()[0]; } catch { return null; } })();
    let primera = null; if (ini) try { primera = JSON.parse(fs.readFileSync(path.join(dir, ini), 'utf8').split('\n')[0]).t; } catch { }
    const cubre = Math.min(horas * 60, primera ? Math.max(1, Math.round((t - Date.parse(primera)) / MIN)) : 1);      // recién puesta, todavía no hay 24 horas que contar
    const fuera = Math.min(cubre, suma('arranca', 'fuera') + suma('dormida', 'min')), vis = L.filter(x => x.e === 'visita');
    return { horas, minutos: cubre, fuera, arranques: n('arranca'), bajadas: n('baja'), pidio: { bien: n('pide', x => x.ok), mal: n('pide', x => !x.ok) }, avisos: { bien: suma('aviso', 'bien'), mal: suma('aviso', 'mal') },
      sinGithub: suma('con-github', 'min'), direccion: { mal: n('direccion', x => !x.ok) }, visitas: vis.length, ultVisita: vis.length ? vis[vis.length - 1].t : null, falla,
      ult: L.filter(x => x.e !== 'hora').slice(-14).reverse() };
  }
  return { dir, anota, lee, limpia, arranca, late, resumen, falla: () => falla };
}
