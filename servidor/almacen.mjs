// Un archivo JSON de la compu, fuera del repo (llaves de los avisos, celulares, apuestas, lo ya avisado).
// En Windows no se cambia un archivo por otro: «rename» da EPERM si el destino no trae permiso de borrar (le pasó a la web de fútbol
// en D:\BetMind). Aquí se escribe primero una copia al lado y luego encima del principal. Al leer, si el principal quedó dañado
// (se fue la luz a media escritura) o la copia es más nueva, se toma la copia.
// Guardar nunca tumba lo que se estaba haciendo: si no se puede, se sigue con lo que hay en memoria y falla() lo dice.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function archivo(ruta, { privado = false, vacio = () => ({}), valido = d => !!d && typeof d === 'object' && !Array.isArray(d) } = {}) {
  const tmp = ruta + '.tmp', ya = new Set();
  let D = null, falla = null;
  // privado: en Windows solo tu usuario puede leerlo (con «modificar», para poder escribirle encima)
  const soloYo = a => {
    if (!privado || process.platform !== 'win32' || ya.has(a)) return;
    ya.add(a);
    try { execFileSync('icacls', [a, '/inheritance:r', '/grant:r', `${os.userInfo().username}:(M)`], { stdio: 'ignore', timeout: 8000, windowsHide: true }); } catch { }
  };
  const entero = a => { try { const d = JSON.parse(fs.readFileSync(a, 'utf8')); return valido(d) ? d : null; } catch { return null; } };
  const hora = a => { try { return fs.statSync(a).mtimeMs; } catch { return 0; } };
  return {
    ruta,
    existe: () => fs.existsSync(ruta) || fs.existsSync(tmp),
    lee() {
      if (!D) { const a = entero(ruta), b = entero(tmp); D = a && b ? (hora(tmp) > hora(ruta) ? b : a) : a || b || vacio(); }
      return D;
    },
    pon(d) { D = d; return this.guarda(); },
    guarda() {
      try {
        fs.mkdirSync(path.dirname(ruta), { recursive: true });
        const t = JSON.stringify(this.lee());
        fs.writeFileSync(tmp, t, { mode: 0o600 }); soloYo(tmp);
        fs.writeFileSync(ruta, t, { mode: 0o600 }); soloYo(ruta);
        falla = null; return true;
      } catch (e) { falla = String(e.code || e.name || 'error').slice(0, 20); return false; }
    },
    falla: () => falla,
  };
}
