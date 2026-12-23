// Cuántos minutos de GitHub van este mes. GitHub regala 2,000 al mes (plan gratis) para los repos privados y los vuelve a dar el día 1; los
// repos públicos, como BetMind NBA, no gastan. Se mide desde la compu con la misma sesión de gh que ya pide las actualizaciones: solo lee la
// lista de corridas de los repos privados del dueño y el resultado se queda en la compu.
// Cada corrida se redondea al minuto de arriba, como cobra GitHub. Medido el 23-dic-2026: sale 6% arriba de contar trabajo por trabajo
// (927 contra 877), porque aquí entra también la espera en fila.
export const TOPE = 2000;
const dia = t => new Date(t).toISOString().slice(0, 10);
export const minutos = (a, b) => Math.max(1, Math.ceil((Date.parse(b) - Date.parse(a)) / 6e4));

// api(ruta, filtro jq) -> JSON. viejo: la medición anterior (los días que ya cerraron no se vuelven a pedir)
export async function mide({ api, ahora = Date.now(), viejo = null }) {
  const hoy = dia(ahora), mes = hoy.slice(0, 7), ayer = dia(ahora - 864e5);
  const V = viejo && viejo.mes === mes && viejo.det ? viejo.det : {}, det = {};
  const repos = await api('user/repos?affiliation=owner&visibility=private&per_page=100', '[.[].full_name]');
  if (!Array.isArray(repos)) throw new Error('sin lista de repos');
  for (const r of repos) {
    const cuenta = await api(`repos/${r}/actions/runs?per_page=1&created=%3E%3D${mes}-01`, '.total_count');
    if (!cuenta) continue;
    det[r] = {};
    for (let d = mes + '-01'; d <= hoy; d = dia(Date.parse(d) + 864e5)) {
      if (V[r] && V[r][d] && V[r][d].fin) { det[r][d] = V[r][d]; continue; }
      const x = { min: 0, n: 0, por: {}, fin: d < ayer };          // de ayer para atrás ya no cambia
      for (let p = 1; p <= 10; p++) {
        const L = await api(`repos/${r}/actions/runs?per_page=100&page=${p}&created=${d}`, '[.workflow_runs[]|[.name,.run_started_at,.updated_at,.status,.conclusion]]');
        for (const [n, a, b, st, c] of L) { if (st !== 'completed' || c === 'skipped') continue; const m = minutos(a, b); x.min += m; x.n++; x.por[n] = (x.por[n] || 0) + m; }
        if (L.length < 100) break;
      }
      det[r][d] = x;
    }
  }
  return resume(det, mes, ahora);
}

export function resume(det, mes, ahora) {
  const dias = {}, repos = [], por = {};
  for (const [r, D] of Object.entries(det)) {
    let s = 0;
    for (const [d, x] of Object.entries(D)) { s += x.min; dias[d] = (dias[d] || 0) + x.min; for (const [n, m] of Object.entries(x.por)) por[n] = (por[n] || 0) + m; }
    repos.push({ n: r.split('/').pop(), min: s });
  }
  repos.sort((a, b) => b.min - a.min);
  const usados = repos.reduce((a, r) => a + r.min, 0);
  // a qué ritmo va: los últimos dos días completos y lo que va de hoy
  const hoy = dia(ahora), va = (ahora - Date.parse(hoy)) / 864e5, ult = [0, 1, 2].map(i => dia(ahora - i * 864e5)).filter(d => d.startsWith(mes));
  const ritmo = ult.reduce((a, d) => a + (dias[d] || 0), 0) / Math.max(0.5, ult.length - 1 + va);
  const finMes = Date.UTC(+mes.slice(0, 4), +mes.slice(5), 1), acaba = ritmo > 0 ? ahora + (TOPE - usados) / ritmo * 864e5 : Infinity;
  return { mes, t: new Date(ahora).toISOString(), usados, tope: TOPE, ritmo: Math.round(ritmo), acaba: usados >= TOPE ? new Date(ahora).toISOString() : acaba < finMes ? new Date(acaba).toISOString() : null,
    repos, dias, flujos: Object.entries(por).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, min]) => ({ n, min })), det };
}

// ¿hay que avisar? 1: a este ritmo no alcanza el mes; 2: ya va el 90%. Cada nivel, una sola vez al mes
export function nivel(g) { return !g ? 0 : g.usados >= 0.9 * g.tope ? 2 : g.acaba && g.usados >= 0.3 * g.tope ? 1 : 0; }
