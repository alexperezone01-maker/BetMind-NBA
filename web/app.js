// BetMind NBA — la pagina solo muestra. Los calculos los hace el motor (carpeta motor/) y llegan en datos/*.json
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = x => x == null ? "—" : Math.round(x * 100) + "%";
const cu = x => x == null ? "—" : Number(x).toFixed(2);
const vent = x => x == null ? "—" : (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(1) + "%";
const clsV = x => x >= 0 ? "pos" : "neg";
const hora = iso => new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
const NOM = { pts: "puntos", reb: "rebotes", ast: "asistencias", tpm: "triples", rob: "robos", tap: "tapones", per: "pérdidas", pra: "pts + reb + ast", pr: "pts + reb", pa: "pts + ast", ra: "reb + ast", rt: "robos + tapones" };
const COMBO = { pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"], rt: ["rob", "tap"] };
const val = (u, t) => COMBO[t] ? COMBO[t].reduce((a, k) => a + (u[k] || 0), 0) : (u[t] || 0);
const guarda = { get(k, d) { try { return JSON.parse(localStorage.getItem("bmnba." + k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem("bmnba." + k, JSON.stringify(v)) } catch { } } };

const CASAS = ["Caliente", "Winpot", "Codere", "Betsson", "TeamMéxico", "Strendus", "Playdoit", "Betway", "Otra"];
let NOV = [], D = null, PICKS = [], EX = null, ENT = [], COR = [], NC = null, EU = null, SIM = null, AS = null;
const E = { tab: "mejor", partido: null, sub: "resumen", lado: "visita", jug: null, stat: {}, hist: "resumen", mas: false, q: "", liga: "nba" };
const TABS = [["mejor", "Mejor", "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"], ["partidos", "Partidos", "M4 6h16M4 12h16M4 18h16"], ["vivo", "Vivo", "M3 12h4l3-8 4 16 3-8h4"], ["jugadores", "Jugadores", "M12 12a4 4 0 100-8 4 4 0 000 8zm-7 8c0-3.3 3.1-6 7-6s7 2.7 7 6"], ["historial", "Historial", "M4 19V9m5 10V5m5 14v-7m5 7V8"]];

function camiseta(eq, t = 46) {
  const c = "#" + (eq.color || "33405f"), a = "#" + (eq.color2 || "ffffff");
  return `<svg width="${t}" height="${t}" viewBox="0 0 48 48" aria-hidden="true"><path d="M15 4h5c0 4 8 4 8 0h5l7 9-5 5v26H13V18l-5-5z" fill="${c}" stroke="${a}" stroke-width="1.6" stroke-linejoin="round"/><path d="M13 36h22" stroke="${a}" stroke-width="1.4" opacity=".7"/><text x="24" y="29" text-anchor="middle" font-family="Chakra Petch,sans-serif" font-weight="700" font-size="${(eq.abr || "").length > 3 ? 9 : 11}" fill="#fff" stroke="rgba(0,0,0,.45)" stroke-width=".6" paint-order="stroke">${esc(eq.abr)}</text></svg>`;
}
const partidoDe = id => D.partidos.find(p => p.id === id);
function jugadorDe(pid) { for (const p of D.partidos) { const j = p.jugadores.find(j => j.id === pid); if (j) return [p, j]; } return [null, null]; }

function barras(j, t, linea, llega) {
  const v = j.ult.map(u => val(u, t)), mx = Math.max(linea * 1.25, ...v, 1);
  const pasa = x => llega ? x >= linea : x > linea;
  const n = v.filter(pasa).length;
  return `<div class="sub">Últimos ${v.length}: entró en <b class="num" style="color:var(--texto)">${n} de ${v.length}</b>. Ojo: una racha sola dice poco; manda el porcentaje de arriba.</div>
  <div class="barras">${v.map(x => `<div class="${pasa(x) ? "si" : ""}" style="height:${Math.max(3, x / mx * 100)}%"><span>${x}</span></div>`).join("")}<s style="bottom:${linea / mx * 100}%"><em>${llega ? linea + "+" : linea}</em></s></div>`;
}
function calc(id, p, etiqueta) {
  const v = guarda.get("cuota." + id, "");
  const k = guarda.get("casa." + id, guarda.get("casa", "Caliente"));
  return `<div class="calc"><label for="c_${id}" style="font-size:13px;font-weight:700">¿Cuánto paga</label><select id="k_${id}" data-casa="${id}" aria-label="Tu casa">${CASAS.map(c => `<option${c === k ? " selected" : ""}>${c}</option>`).join("")}</select><span style="font-size:13px;font-weight:700">?</span><input id="c_${id}" inputmode="decimal" placeholder="1.50" value="${esc(v)}" data-calc="${id}" data-p="${p}"><output id="o_${id}">${veredicto(v, p)}</output></div>`;
}
function veredicto(v, p) {
  const c = parseFloat(String(v).replace(",", "."));
  const desde = (1.02 / p).toFixed(2), justa = (1 / p).toFixed(2);
  if (!c || c < 1.01) return `Empatas con <b class="num">${justa}</b>. Conviene desde <b class="num">${desde}</b>.`;
  const e = p * c - 1;
  return e >= 0.02 ? `<b class="pos">Conviene: ${vent(e)}</b> a la larga.` : e >= 0 ? `Paga lo justo (${vent(e)}). Conviene desde <b class="num">${desde}</b>.` : `<b class="neg">No conviene: ${vent(e)}</b>. Pide <b class="num">${desde}</b> o más.`;
}
// lo que cree el mercado ahora del pick, y si se enfrio (bajo 3 puntos o mas desde que se anoto). Misma regla que BetMind futbol.
const pAhora = x => x.cierreP != null ? Math.min(x.p, x.p + x.cierreP - x.casa) : x.p;
const porJugar = x => x.estado === "pendiente" && new Date(x.inicio) > new Date();
const frio = x => porJugar(x) && x.cierreP != null && x.casa - x.cierreP >= 0.0295;
// "menos de 1.5" se explica con el numero con el que falla
const fallaCon = x => x.lado === "menos" && x.linea != null ? `Falla con ${Math.floor(x.linea) + 1}` : "";
function conDinero(x) {
  if (!porJugar(x)) return "";
  const d = 1.02 / pAhora(x), casaTuya = !/DraftKings/.test(x.casaDe || "DraftKings");
  const o = x.otra || (casaTuya ? { casa: x.casaDe, cuota: x.cierre || x.cuota, visto: x.cierreVisto } : null), aviso = o && o.casa === "1xBet" ? ` <span class="sub">Compruébalo en tu app. 1xBet no tiene permiso vigente en la lista de la Segob.</span>` : "";
  if (o && o.cuota >= d) return `<b class="pos">Ya paga:</b> <b class="num">${cu(o.cuota)}</b> en ${esc(o.casa)}, leído a las ${hora(o.visto)}. Pide ${cu(Math.ceil(d * 100 - 1e-6) / 100)} o más.${aviso}`;
  return `${o ? `${esc(o.casa)} paga <b class="num">${cu(o.cuota)}</b> (${hora(o.visto)}). ` : ""}Solo valdría la pena si tu casa paga <b class="num">${cu(Math.ceil(d * 100 - 1e-6) / 100)}</b> o más. Con menos, es solo de práctica.`;
}
function novedad() {
  const n = NOV[0]; if (!n || guarda.get("nov", "") === n.id) return "";
  return `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>Novedad</span><button class="boton" data-nov="${esc(n.id)}">Entendido</button></div><b>${esc(n.t)}</b><p class="sub" style="margin:6px 0 0">${esc(n.txt)}</p></section>`;
}
function estadoPick(x) {
  return x.estado === "gano" ? `<span class="pildora ok">Entró</span>` : x.estado === "perdio" ? `<span class="pildora mal">Falló</span>` : x.estado === "nula" ? `<span class="pildora gris">Anulada</span>` : x.revisada ? `<span class="pildora prac">${esc(x.etiqueta || "Revisada")}</span>` : `<span class="pildora prov">Por jugarse</span>`;
}
function marcador(clase) {
  const r = PICKS.filter(x => x.clase === clase), t = r.filter(x => x.estado === "gano" || x.estado === "perdio"), g = t.filter(x => x.estado === "gano");
  const saldo = t.reduce((a, x) => a + (x.estado === "gano" ? (x.cuota - 1) : -1) * (x.monto || 100), 0);
  return { n: t.length, g: g.length, saldo, pend: r.length - t.length, esp: t.length ? t.reduce((a, x) => a + x.p, 0) / t.length : null };
}

// marcador completo: rendimiento por cada $100, cuota media y peor racha (las estrellas cuentan $100 parejo para poder compararlas)
function balance(clase) {
  const t = PICKS.filter(x => x.clase === clase && (x.estado === "gano" || x.estado === "perdio")).sort((a, b) => a.inicio < b.inicio ? -1 : 1);
  if (!t.length) return `<p class="sub">El rendimiento, la cuota media y la peor racha salen cuando termine el primero.</p>`;
  let r = 0, peor = 0, gan = 0;
  for (const x of t) { const g = x.estado === "gano"; r = g ? 0 : r + 1; peor = Math.max(peor, r); gan += g ? x.cuota - 1 : -1; }
  const cm = t.reduce((a, x) => a + x.cuota, 0) / t.length, pide = t.length / t.reduce((a, x) => a + x.cuota, 0), g = t.filter(x => x.estado === "gano").length;
  return `<div class="cifras">
      <div class="cifra"><b class="num ${clsV(gan)}">${vent(gan / t.length)}</b><span>rendimiento</span></div>
      <div class="cifra"><b class="num">${cu(cm)}</b><span>cuota media</span></div>
      <div class="cifra"><b class="num">${pct(g / t.length)}</b><span>acierto</span></div>
      <div class="cifra"><b class="num">${peor}</b><span>peor racha</span></div></div>
    <p class="sub">A esa cuota media hay que acertar cerca de ${pct(pide)} para no perder. ${t.length < 100 ? `Van ${t.length}: con menos de 100 todavía puede ser suerte.` : ""}</p>`;
}
// con y sin un compañero: solo informacion
const signo = d => (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d).toFixed(1);
function conSin(j, t) {
  if (!j.sin || !j.sin.length) return "";
  return `<div class="rueda"><div class="sub" style="margin-top:10px"><b style="color:var(--texto)">Con y sin sus compañeros</b> · promedio de ${NOM[t]} esta temporada</div>
    <table><thead><tr><th>Compañero</th><th>Con él</th><th>Sin él</th><th>Cambia</th><th>Min</th></tr></thead><tbody>${j.sin.map(c => { const a = val(c.con, t), b = val(c.sin, t);
      return `<tr><td>${esc(c.n)}</td><td class="num">${a.toFixed(1)} <span class="sub">(${c.con.n})</span></td><td class="num">${b.toFixed(1)} <span class="sub">(${c.sin.n})</span></td><td class="num">${signo(b - a)}</td><td class="num">${signo(c.sin.min - c.con.min)}</td></tr>`; }).join("")}</tbody></table>
    <div class="sub">Entre paréntesis, los partidos. Sirve para entender el juego; no es ventaja: la casa ya cuenta las bajas en su línea.</div></div>`;
}
function sinEl(p, b) {
  const js = p.jugadores.filter(j => j.lado === b.lado).map(j => ({ j, c: (j.sin || []).find(c => c.id === b.id) })).filter(x => x.c).sort((a, z) => z.j.min - a.j.min).slice(0, 8);
  if (!js.length) return `<p class="sub">Todavía no hay al menos 3 partidos con él y 3 sin él para comparar.</p>`;
  return `<div class="rueda"><table><thead><tr><th>Sin ${esc(b.n)}</th><th>Partidos</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th></tr></thead><tbody>${js.map(({ j, c }) => `<tr><td>${esc(j.n)}</td><td class="num">${c.sin.n}</td>${["min", "pts", "reb", "ast"].map(s => `<td class="num">${c.sin[s].toFixed(1)} <span class="sub">${signo(c.sin[s] - c.con[s])}</span></td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="sub">Promedio en los partidos sin él; al lado, cuánto cambia contra los que jugó. Es información, no una ventaja.</p></div>`;
}

// la revision de despues del partido: que paso y por que
function revTxt(x) {
  if (x.estado === "pendiente") return "";
  if (x.estado === "nula") return x.quien ? "No jugó: el pick no cuenta." : "Quedó exacto en la línea: no cuenta.";
  if (!x.quien) return x.real != null ? `Terminó ${esc(x.real)}.` : "";
  const pide = x.lado === "llega" ? `${x.linea} o más` : `${x.lado === "mas" ? "más" : "menos"} de ${x.linea}`;
  let t = `Hizo <b class="num">${x.real}</b> (pedía ${pide}).`;
  if (x.minReal != null) t += ` Jugó ${x.minReal} min${x.minE ? `; se esperaban ${Math.round(x.minE)}` : ""}.`;
  if (x.estado === "perdio") t += x.rev === "min" ? " Falló porque jugó bastante menos de lo esperado." : x.lado === "menos" ? " Tuvo sus minutos y se pasó." : " Tuvo sus minutos y no llegó.";
  return t + " El modelo ya cuenta este partido para lo que sigue.";
}
function cierreTxt(x) {
  if (x.cierre == null) return "";
  const fin = new Date(x.inicio) <= new Date(), d = x.cuota - x.cierre;
  const v = Math.abs(d) < 0.005 ? "igual" : d > 0 ? `<b class="pos">entraste a mejor precio</b>` : `<b class="neg">${fin ? "después pagó más" : "por ahora paga más"}</b>`;
  return `Entraste a <b class="num">${cu(x.cuota)}</b>, ${fin ? "cerró en" : "ahora paga"} <b class="num">${cu(x.cierre)}</b>: ${v}.`;
}
function tarjetaPick(x, clase) {
  const [p, j] = x.quien ? jugadorDe(x.quien) : [partidoDe(x.partido), null];
  const llega = x.lado === "llega";
  let extra = "";
  if (E.mas === clase) {
    extra = `<div style="margin-top:14px"><div class="sub">BetMind ${pct(x.p)} · la casa cree ${pct(x.casa)} · el modelo solo ${pct(x.modelo)}</div>
      <div class="barra2"><i style="width:${x.p * 100}%"></i><u style="left:${x.casa * 100}%" title="lo que cree la casa"></u></div>
      <div class="sub">La raya blanca es lo que cree la casa. BetMind se queda cerca de ella porque en el examen la casa predijo mejor que el modelo solo.</div>
      ${j && x.linea != null ? barras(j, x.tipo, x.linea, llega) : ""}${calc(clase + x.fecha, x.p)}</div>`;
  }
  return `<section class="tarjeta ${clase === "elite" ? "elite" : "dia"}">
    <div class="ceja"><span>${clase === "elite" ? "Élite · cuota alta" : "La del día"}${x.fecha !== D.fecha ? " · " + dia(x.inicio) : ""}</span>${estadoPick(x)}</div>
    <div class="pick">${esc(x.txt)}</div>
    <div class="sub">${esc(x.juego)} · ${hora(x.inicio)} · anotada ${hora(x.sello)} · precio de ${esc((x.casaDe || "DraftKings").replace(" (referencia)", ""))}${/DraftKings/.test(x.casaDe || "DraftKings") ? " (referencia, no es casa mexicana)" : ""}</div>
    ${fallaCon(x) ? `<div class="sub">${fallaCon(x)}.</div>` : ""}
    ${cierreTxt(x) ? `<div class="sub" style="margin-top:4px">${cierreTxt(x)}</div>` : ""}
    ${revTxt(x) ? `<div class="nota">${revTxt(x)}</div>` : ""}
    ${frio(x) ? `<div class="nota" style="border-color:var(--ambar)"><b style="color:var(--ambar)">Se enfrió.</b> El mercado le daba ${pct(x.casa)} cuando se anotó y ahora ${pct(x.cierreP)}. El pick no se cambia: queda así en el historial.</div>` : ""}
    ${conDinero(x) ? `<div class="nota">${conDinero(x)}</div>` : ""}
    <div class="cifras">
      <div class="cifra"><b class="num">${pct(x.p)}</b><span>acierto</span></div>
      <div class="cifra"><b class="num">${cu(x.cuota)}</b><span>cuota fija</span></div>
      <div class="cifra"><b class="num">${cu(1 / x.p)}</b><span>empatas con</span></div>
      <div class="cifra"><b class="num ${clsV(x.ventaja)}">${vent(x.ventaja)}</b><span>ventaja</span></div>
    </div>
    ${x.nota ? `<div class="nota">${esc(x.nota)}</div>` : ""}
    <div class="fila"><button class="boton" data-mas="${clase}">${E.mas === clase ? "Ver menos" : "Ver más"}</button>${p ? `<button class="boton" data-abrir="${p.id}" data-jug="${x.quien || ""}">Abrir el partido</button>` : ""}</div>${extra}
  </section>`;
}

function vistaMejor() {
  const hoy = PICKS.filter(x => x.fecha === D.fecha);
  const ultDia = PICKS.filter(x => x.clase === "dia").slice(-1)[0], sinLineas = !D.conteo.opciones;
  const cuando = D.partidos.length ? new Date(D.partidos[0].inicio).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }) : "";
  const dia = hoy.find(x => x.clase === "dia"), elite = hoy.find(x => x.clase === "elite"), plan = hoy.filter(x => x.clase === "plan");
  const md = marcador("dia"), mp = marcador("plan"), me = marcador("estrella");
  let h = novedad();
  const espera = sinLineas ? `Todavía no abren las líneas${cuando ? " del " + cuando : ""}. Sale sola en cuanto abran.` : `Revisé ${D.conteo.opciones.toLocaleString("es-MX")} opciones${cuando ? " del " + cuando : ""} y ninguna cumple todavía. Si una cumple antes del partido, se anota sola.`;
  h += dia ? tarjetaPick(dia, "dia") : ultDia ? tarjetaPick(ultDia, "dia") + `<p class="nota"><b>La siguiente.</b> ${espera}</p>` : `<section class="tarjeta dia"><div class="ceja"><span>La del día</span><span class="pildora gris">${sinLineas ? "Esperando líneas" : "Hoy no hay"}</span></div><div class="pick">${sinLineas ? "Todavía no abren las líneas" : "Ninguna opción cumple hoy"}</div><p class="sub">Revisé ${D.conteo.opciones.toLocaleString("es-MX")} opciones de ${D.partidos.length} partidos. Para ser la del día tiene que entrar entre 65% y 80%, pagar 1.40 o más y no costar más de 4% a la larga. Abajo está lo más cercano y el precio al que sí valdría.</p></section>`;
  h += `<div class="mini">
    <div class="cifra"><b class="num">${md.g} de ${md.n}</b><span>la del día · ${md.saldo >= 0 ? "+" : "−"}$${Math.abs(Math.round(md.saldo))}</span></div>
    <div class="cifra"><b class="num">${mp.g} de ${mp.n}</b><span>el plan · ${mp.saldo >= 0 ? "+" : "−"}$${Math.abs(Math.round(mp.saldo))}</span></div>
    <div class="cifra"><b class="num">${me.g} de ${me.n}</b><span>⭐ estrellas</span></div></div>`;
  h += elite ? tarjetaPick(elite, "elite") : `<section class="tarjeta elite"><div class="ceja"><span>Élite · cuota alta</span><span class="pildora gris">Hoy no hay</span></div><p class="sub" style="margin:8px 0 0">Ninguna opción de cuota 1.70 o más llega a 58% según el mercado. Cuenta el precio de tu casa cuando lo hay.</p></section>`;
  h += `<h2>El plan · jugadores</h2>`;
  h += plan.length ? `<div class="lista">${plan.map(x => `<button class="renglon" data-abrir="${x.partido}" data-jug="${x.quien || ""}"><span class="t">${esc(x.txt)}</span><span class="num">${cu(x.cuota)}</span><span class="d">${esc(x.juego)} · ${pct(x.p)} · ventaja ${vent(x.ventaja)} · $${x.monto} simulados ${estadoPick(x)}</span></button>`).join("")}</div>`
    : `<p class="vacio">Hoy no hay. El plan solo toma cuotas de 1.40 a 1.70 que paguen 2% o más sobre lo justo, y con el precio de la casa de referencia ninguna lo cumple. Puede cumplirlo tu casa: mira la lista de abajo.</p>`;
  const ap = hoy.filter(x => x.clase === "apertura");
  h += `<h2>Apertura · en observación</h2>` + (ap.length ? `<div class="lista">${ap.map(x => `<button class="renglon" data-abrir="${x.partido}" data-jug="${x.quien || ""}"><span class="t">${esc(x.txt)}</span><span class="num">${cu(x.cuota)}</span><span class="d">${esc(x.juego)} · abrió en ${cu(x.abre)} · el modelo ve ${Math.round(x.dif * 100)} puntos más que la apertura · sin dinero ${estadoPick(x)}</span></button>`).join("")}</div>`
    : `<p class="vacio">Todavía ninguna. Se anotan solas, sin dinero, cuando una línea acaba de abrir y el modelo ve de 10 a 20 puntos más que la apertura. Máximo 3 al día.</p>`);
  h += `<h2>Qué buscar en tu casa</h2><p class="sub">Las más probables de hoy. Si tu casa paga el precio de la derecha o más, ahí sí hay ventaja. Toca una para abrirla.</p><div class="lista">${D.cerca.map(c => `<button class="renglon" data-abrir="${c.partido}" data-jug="${c.quien || ""}"><span class="t">${esc(c.txt)}</span><span class="num pos">${cu(c.desde)}+</span><span class="d">${esc(c.juego)} · entra ${pct(c.p)}${fallaCon(c) ? " · " + fallaCon(c).toLowerCase() : ""} · ${/DraftKings/.test(c.casaDe || "DraftKings") ? "la referencia" : esc(c.casaDe)} paga ${cu(c.cuota)} (${vent(c.ventaja)})</span></button>`).join("") || `<p class="vacio">Sin opciones todavía.</p>`}</div>`;
  return h;
}

function tarjetaJuego(p) {
  const L = p.linea, m = p.modelo, st = D.estrellas[p.id];
  const fav = L.spread == null ? "" : L.spread < 0 ? `${p.local.abr} ${L.spread}` : L.spread > 0 ? `${p.visita.abr} ${-L.spread}` : "parejo";
  return `<button class="tarjeta" data-abrir="${p.id}" style="text-align:left;width:100%"><div class="juego">
    <div class="eq">${camiseta(p.visita)}<b>${esc(p.visita.corto)}</b><small>${esc(p.visita.record || "")} · visita</small></div>
    <div class="medio"><span class="num">${p.estado === "pre" ? hora(p.inicio) : esc(p.detalle || "")}</span><small>${fav}${L.total ? " · total " + L.total : ""}</small></div>
    <div class="eq">${camiseta(p.local)}<b>${esc(p.local.corto)}</b><small>${esc(p.local.record || "")} · local</small></div></div>
    ${st ? `<div class="estrella">⭐ ${esc(st.txt)} · <span class="num">${pct(st.p)}</span> · paga <span class="num">${cu(st.cuota)}</span></div>` : ""}</button>`;
}

function filaJug(j) {
  const ab = E.jug === j.id, t = E.stat[j.id] || (j.lineas[0] || {}).t || "pts";
  let dentro = "";
  if (ab) {
    const l = j.lineas.find(x => x.t === t);
    const hs = j.hitos.filter(x => x.t === t);
    dentro = `<div class="dentro">
      <div class="sub">Minutos esperados <b class="num" style="color:var(--texto)">${j.min}</b> · ${j.pj} partidos en la base${j.duda ? ` · <b class="neg">${esc(j.duda)}</b>` : ""}${j.fmin > 1.02 ? " · sube por bajas del equipo" : ""}</div>
      <div class="chips">${j.lineas.map(x => `<button class="chip" aria-pressed="${x.t === t}" data-stat="${x.t}" data-de="${j.id}">${NOM[x.t]} <b>${x.l}</b></button>`).join("") || `<span class="vacio">La casa no ha puesto líneas de este jugador.</span>`}</div>
      ${l ? `<div><div class="sub">Proyección del modelo: <b class="num" style="color:var(--texto)">${j.mu[t]}</b> ${NOM[t]} · línea de la casa ${l.l}${l.la != null && l.la !== l.l ? ` (abrió en ${l.la})` : ""}</div>
        <table><thead><tr><th>Opción</th><th>BetMind</th><th>Paga</th><th>Empatas</th><th>Ventaja</th></tr></thead><tbody>
        <tr><td>Más de ${l.l}</td><td class="num">${pct(l.p)}</td><td class="num">${cu(l.mas)}</td><td class="num">${cu(1 / l.p)}</td><td class="num ${clsV(l.vMas)}">${vent(l.vMas)}</td></tr>
        <tr><td>Menos de ${l.l}</td><td class="num">${pct(1 - l.p)}</td><td class="num">${cu(l.menos)}</td><td class="num">${cu(1 / (1 - l.p))}</td><td class="num ${clsV(l.vMenos)}">${vent(l.vMenos)}</td></tr>
        ${hs.filter(x => !x.raro).map(x => `<tr><td>${x.l}+ ${NOM[t]}${x.de === "1xBet" ? ' <span class="sub">· 1xBet</span>' : ""}</td><td class="num">${pct(x.p)}</td><td class="num">${cu(x.c)}</td><td class="num">${cu(1 / x.p)}</td><td class="num ${clsV(x.v)}">${vent(x.v)}</td></tr>`).join("")}
        </tbody></table>
        ${l.x1 ? `<div class="sub" style="margin:6px 0"><b style="color:var(--texto)">1xBet</b>${l.x1[0] !== l.l ? ` tiene otra línea (${l.x1[0]})` : ""}: más <b class="num ${l.x1[0] === l.l && l.x1[1] >= 1 / l.p ? "pos" : ""}">${cu(l.x1[1])}</b> · menos <b class="num ${l.x1[0] === l.l && l.x1[2] >= 1 / (1 - l.p) ? "pos" : ""}">${cu(l.x1[2])}</b>${l.x1[0] === l.l ? ". En verde si paga más que “Empatas”." : ". Con otra línea no se puede comparar directo."}</div>` : ""}
        ${barras(j, t, l.l, false)}${conSin(j, t)}${calc(j.id + t, l.p, "más")}<div class="sub" style="margin-top:6px">La calculadora es para “más de ${l.l}”. Para otra opción, compara lo que paga tu casa con la columna “Empatas”.</div></div>` : ""}
    </div>`;
  }
  return `<div class="jug"><button data-jug="${j.id}" aria-expanded="${ab}"><span class="n">${esc(j.n)}<small>${j.pos} · ${j.min} min${j.duda ? " · " + esc(j.duda) : ""}</small></span><span class="num">${j.mu.pts.toFixed(1)}</span><span class="num">${j.mu.reb.toFixed(1)}</span><span class="num">${j.mu.ast.toFixed(1)}</span><span class="num">${j.mu.tpm.toFixed(1)}</span></button>${dentro}</div>`;
}

function vistaPartido(p) {
  const m = p.modelo, L = p.linea;
  let h = `<button class="boton" data-volver="1" style="align-self:flex-start">← Partidos</button>
  <section class="tarjeta"><div class="juego">
    <div class="eq">${camiseta(p.visita, 58)}<b>${esc(p.visita.nombre)}</b><small>${esc(p.visita.record || "")}</small></div>
    <div class="medio"><span class="num">${p.estado === "pre" ? hora(p.inicio) : esc(p.detalle || "")}</span><small>${esc(p.sede || "")}</small></div>
    <div class="eq">${camiseta(p.local, 58)}<b>${esc(p.local.nombre)}</b><small>${esc(p.local.record || "")}</small></div></div></section>
  <div class="tabs">${[["resumen", "Resumen"], ["jugadores", "Jugadores"], ["bajas", `Bajas (${p.bajas.length})`]].map(([k, n]) => `<button data-sub="${k}" aria-pressed="${E.sub === k}">${n}</button>`).join("")}</div>`;
  if (E.sub === "resumen") {
    const d = x => x <= 1 ? "jugó ayer" : x + " días de descanso";
    h += `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>Lo que espera el modelo</span></div>
      <div class="cifras"><div class="cifra"><b class="num">${m.ptsVisita}</b><span>${esc(p.visita.abr)}</span></div><div class="cifra"><b class="num">${m.ptsLocal}</b><span>${esc(p.local.abr)}</span></div><div class="cifra"><b class="num">${m.total}</b><span>total · casa ${L.total ?? "—"}</span></div><div class="cifra"><b class="num">${m.ritmo}</b><span>posesiones</span></div></div>
      <p class="sub" style="margin-top:10px">${esc(p.visita.abr)}: ${d(p.descanso.visita)}. ${esc(p.local.abr)}: ${d(p.descanso.local)}. En partidos el modelo solo no le gana a la línea, así que BetMind pesa 90% la casa y 10% el modelo.</p></section>
      ${(p.casas || []).length ? `<section class="tarjeta rueda"><div class="ceja"><span>Ganador · quién paga más</span></div>
        <table><thead><tr><th>Casa</th><th>${esc(p.visita.abr)}</th><th>${esc(p.local.abr)}</th></tr></thead><tbody>${p.casas.map(k => { const mv = Math.max(...p.casas.map(z => z.visita)), ml = Math.max(...p.casas.map(z => z.local));
          return `<tr><td>${esc(k.casa)} <span class="sub">· ${esc(k.nota)}</span></td><td class="num ${k.visita === mv && p.casas.length > 1 ? "pos" : ""}">${cu(k.visita)}</td><td class="num ${k.local === ml && p.casas.length > 1 ? "pos" : ""}">${cu(k.local)}</td></tr>`; }).join("")}
          <tr><td><b>Precio justo</b> <span class="sub">· empatas con</span></td><td class="num">${cu(1 / (1 - p.pLocal.casa))}</td><td class="num">${cu(1 / p.pLocal.casa)}</td></tr></tbody></table>
        <p class="sub" style="margin-top:8px">Lo que cree cada fuente de que gane ${esc(p.local.corto)}: ${Object.entries(p.justo).map(([k, v]) => `${esc(k)} ${pct(v)}`).join(" · ")}. El precio justo es el punto medio de las ${Object.keys(p.justo).length}. Kalshi y Polymarket son mercados sin margen de casa: ahí no se apuesta, solo sirven de referencia.</p></section>` : ""}
      <section class="tarjeta rueda"><table><thead><tr><th>Opción</th><th>BetMind</th><th>Paga</th><th>Empatas</th><th>Ventaja</th></tr></thead><tbody>${p.mercados.map(x => `<tr><td>${esc(x.txt)}${x.casaDe ? ` <span class="sub">· ${esc(x.casaDe)}</span>` : ""}</td><td class="num">${pct(x.p)}</td><td class="num">${cu(x.cuota)}</td><td class="num">${cu(x.justa)}</td><td class="num ${clsV(x.ventaja)}">${vent(x.ventaja)}</td></tr>`).join("") || `<tr><td colspan="5">La casa todavía no publica línea.</td></tr>`}</tbody></table></section>`;
  } else if (E.sub === "jugadores") {
    const js = p.jugadores.filter(j => j.lado === E.lado);
    h += `<div class="tabs">${[["visita", p.visita.corto], ["local", p.local.corto]].map(([k, n]) => `<button data-lado="${k}" aria-pressed="${E.lado === k}">${esc(n)}</button>`).join("")}</div>
      <div class="cab"><span></span><span>PTS</span><span>REB</span><span>AST</span><span>3S</span></div><div class="lista">${js.map(filaJug).join("")}</div>
      <p class="sub">Los números son lo que el modelo espera hoy. Toca un jugador para ver sus líneas, lo que pagan y sus últimos 10.</p>`;
  } else {
    h += p.bajas.length ? `<div class="lista">${p.bajas.map(b => `<button class="renglon" data-baja="${b.id}" aria-expanded="${E.baja === b.id}"><span class="t">${esc(b.n)} <span class="sub">· ${esc(p[b.lado].abr)}</span></span><span class="pildora ${b.estado === "Out" ? "mal" : "prov"}">${b.estado === "Out" ? "Fuera" : "En duda"}</span><span class="d">Venía jugando ${b.min} min.${b.regreso ? " Regreso estimado " + esc(b.regreso) + "." : ""} ${esc(b.nota || "")} <b class="vio">${E.baja === b.id ? "Cerrar" : "Ver cómo juegan sin él"}</b></span></button>${E.baja === b.id ? sinEl(p, b) : ""}`).join("")}</div><p class="sub">Los que están “Fuera” ya se quitaron de la proyección y sus minutos se repartieron. Los “En duda” siguen contando y BetMind no anota picks de ellos.</p>` : `<p class="vacio">Sin bajas reportadas de jugadores de rotación.</p>`;
  }
  return h;
}

const dia = iso => new Date(iso).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
const dinero = x => (x < 0 ? "−$" : "+$") + Math.abs(x).toLocaleString("es-MX");
function picksLiga(ps, nota) {
  return ps.length ? `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>Picks de aprendizaje</span><span class="sub">no son La del día</span></div>
    <div class="lista">${ps.map(x => `<div class="renglon"><span class="t">${esc(x.txt)}</span>${estadoPick(x)}<span class="d">${esc(x.juego)} · ${dia(x.inicio)} ${hora(x.inicio)} · ${pct(x.p)} a cuota ${cu(x.cuota)}</span></div>`).join("")}</div><p class="sub">${nota}</p></section>` : "";
}
function vistaNcaa() {
  if (!NC) return `<p class="vacio">Todavía no hay datos de esta liga.</p>`;
  const con = NC.partidos.filter(p => p.mercados.length), x = NC.examen;
  return `<h2>Universitario de EE. UU. · ${NC.partidos.length} partidos, ${con.length} con cuotas</h2>
    <p class="sub">Solo partido: ganador, hándicap y total. Para esta liga no hay líneas de jugadores gratis. El modelo aprendió con ${NC.historia.partidos.toLocaleString("es-MX")} partidos desde ${esc(NC.historia.desde)}.</p>
    ${picksLiga(NC.picks, x.paso ? "Los 3 con mejor número del día, con cuota de DraftKings. Llevan marcador aparte." : "Son los últimos de esta liga por ahora: se anotaron antes de la nueva regla y se quedan para calificarse.")}
    ${x.paso ? "" : `<p class="nota">Sin picks nuevos aquí hasta que el modelo pase su examen: acertar más de 52.4% en ${x.pide || 100} partidos donde difiera 3 puntos o más de la línea. Lleva ${x.lados}.</p>`}
    <section class="tarjeta"><div class="ceja"><span>Examen propio</span></div><p class="sub">${x.n ? `En ${x.n} partidos con línea guardada: el modelo falla el margen por ${x.errModelo} puntos y la casa por ${x.errCasa}. Cuando el modelo difería 3 puntos o más de la línea acertó ${x.cubre} de ${x.lados} (hace falta 52.4%).` : "Empieza hoy: cada día se guarda la línea de cierre de cada partido y mañana se compara con el resultado. Hasta juntar unas semanas no se puede decir si el modelo le gana a la casa aquí."}</p></section>
    ${con.map(p => `<section class="tarjeta"><div class="ceja"><span>${esc(p.visita.corto)} @ ${esc(p.local.corto)}</span><span class="sub">${hora(p.inicio)}</span></div>
      <p class="sub">${esc(p.visita.rec)} contra ${esc(p.local.rec)} · la casa: ${esc(p.local.abr)} ${p.linea.sp > 0 ? "+" : ""}${p.linea.sp ?? "—"}, total ${p.linea.total ?? "—"} · el modelo: ${esc(p.local.abr)} ${p.modelo.margen > 0 ? "−" : "+"}${Math.abs(p.modelo.margen)}, total ${p.modelo.total}</p>
      <details><summary class="sub">Ver las ${p.mercados.length} opciones</summary><table><thead><tr><th>Opción</th><th>BetMind</th><th>Paga</th><th>Ventaja</th></tr></thead><tbody>${p.mercados.map(m => `<tr><td>${esc(m.txt)}</td><td class="num">${pct(m.p)}</td><td class="num">${cu(m.cuota)}</td><td class="num ${clsV(m.ventaja)}">${vent(m.ventaja)}</td></tr>`).join("")}</tbody></table></details></section>`).join("") || `<p class="vacio">Hoy no hay partidos con cuotas por jugarse.</p>`}`;
}
function vistaEuro() {
  if (!EU) return `<p class="vacio">Todavía no hay datos de esta liga.</p>`;
  return `<h2>Euroliga · próximos 7 días</h2>
    <p class="sub">Solo ganador del partido. El precio es de Kalshi, un mercado sin margen de casa: sirve de referencia para comparar con lo que pague tu casa. El modelo aprendió con ${EU.historia.partidos.toLocaleString("es-MX")} partidos desde ${esc(EU.historia.desde)}.</p>
    ${picksLiga(EU.picks, "El lado que prefiere el modelo frente al mercado. Son para aprender y llevan marcador aparte.")}
    ${EU.partidos.map(p => `<section class="tarjeta"><div class="ceja"><span>${esc(p.visita.corto)} @ ${esc(p.local.corto)}</span><span class="sub">${dia(p.inicio)} ${hora(p.inicio)}</span></div>
      <table><thead><tr><th>Gana</th><th>Modelo</th><th>Mercado</th><th>Empatas con</th></tr></thead><tbody>
      <tr><td>${esc(p.local.corto)}</td><td class="num">${pct(p.modelo.pLocal)}</td><td class="num">${p.mercado ? pct(p.mercado.p) : "—"}</td><td class="num">${p.mercado ? cu(1 / p.mercado.p) : "—"}</td></tr>
      <tr><td>${esc(p.visita.corto)}</td><td class="num">${pct(1 - p.modelo.pLocal)}</td><td class="num">${p.mercado ? pct(1 - p.mercado.p) : "—"}</td><td class="num">${p.mercado ? cu(1 / (1 - p.mercado.p)) : "—"}</td></tr></tbody></table>
      <p class="sub">El modelo espera ${esc(p.local.abr)} por ${p.modelo.margen > 0 ? "" : "−"}${Math.abs(p.modelo.margen)} y ${p.modelo.total} puntos en total.${p.mercado ? " Si tu casa paga más que “Empatas con”, el precio es bueno." : " Todavía sin precio de mercado."}</p></section>`).join("") || `<p class="vacio">No hay partidos en los próximos 7 días.</p>`}`;
}
function vistaPartidos() {
  if (E.partido && partidoDe(E.partido)) return vistaPartido(partidoDe(E.partido));
  const ligas = `<div class="tabs">${[["nba", "NBA"], ["ncaa", "Universitario"], ["euro", "Euroliga"]].map(([k, n]) => `<button data-liga="${k}" aria-pressed="${E.liga === k}">${n}</button>`).join("")}</div>`;
  if (E.liga === "ncaa") return ligas + vistaNcaa();
  if (E.liga === "euro") return ligas + vistaEuro();
  return ligas + ((D.apartados || []).length ? `<p class="nota"><b>${D.apartados.length === 1 ? "Un partido apartado" : D.apartados.length + " partidos apartados"} por un dato raro:</b> ${D.apartados.map(a => esc(a.juego) + " (" + esc(a.motivo) + ")").join("; ")}. Vuelve solo cuando el dato se arregle.</p>` : "") + `<h2>${new Date(D.fecha + "T12:00").toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })} · ${D.partidos.length === 1 ? "1 partido" : D.partidos.length + " partidos"}</h2>` + (D.partidos.map(tarjetaJuego).join("") || `<p class="vacio">Hoy no hay partidos.</p>`);
}

function vistaJugadores() {
  const q = E.q.trim().toLowerCase();
  const todos = D.partidos.flatMap(p => p.jugadores.map(j => ({ p, j }))).filter(x => !q || x.j.n.toLowerCase().includes(q) || x.p[x.j.lado].nombre.toLowerCase().includes(q)).sort((a, b) => b.j.mu.pts - a.j.mu.pts);
  return `<input class="buscar" id="buscar" type="search" placeholder="Busca jugador o equipo" value="${esc(E.q)}" aria-label="Buscar jugador o equipo">
    <div class="cab"><span></span><span>PTS</span><span>REB</span><span>AST</span><span>3S</span></div>
    <div class="lista" id="lj">${todos.slice(0, 60).map(x => `<div class="jug"><button data-abrir="${x.p.id}" data-jug="${x.j.id}"><span class="n">${esc(x.j.n)}<small>${esc(x.p[x.j.lado].abr)} · ${x.j.min} min · ${x.j.lineas.length} líneas</small></span><span class="num">${x.j.mu.pts.toFixed(1)}</span><span class="num">${x.j.mu.reb.toFixed(1)}</span><span class="num">${x.j.mu.ast.toFixed(1)}</span><span class="num">${x.j.mu.tpm.toFixed(1)}</span></button></div>`).join("") || `<p class="vacio">Nadie con ese nombre juega hoy.</p>`}</div>`;
}

function vistaHistorial() {
  let h = `<div class="tabs">${[["resumen", "Resumen"], ["modelo", "Modelo"], ["sim", "Simulación"], ["reglas", "Reglas"], ["cuidado", "Juego responsable"]].map(([k, n]) => `<button data-hist="${k}" aria-pressed="${E.hist === k}">${n}</button>`).join("")}</div>`;
  if (E.hist === "resumen") {
    const cl = [["dia", "La del día"], ["elite", "Élite"], ["plan", "El plan"], ["apertura", "Apertura · en observación"], ["estrella", "⭐ Estrellas"]];
    h += cl.map(([k, n]) => { const m = marcador(k), r = PICKS.filter(x => x.clase === k).slice().reverse();
      return `<h2>${n} · ${m.g} de ${m.n}${m.esp ? " · se esperaba " + pct(m.esp) : ""}${m.pend ? " · " + m.pend + " por jugarse" : ""}</h2>${balance(k)}<div class="lista">${r.map(x => `<div class="renglon"><span class="t">${esc(x.txt)}</span>${estadoPick(x)}<span class="d">${x.fecha} · ${esc(x.juego)} · ${pct(x.p)} a cuota ${cu(x.cuota)}${x.real != null ? " · hizo " + x.real : ""}${x.cierre != null && Math.abs(x.cierre - x.cuota) >= 0.005 ? " · cerró en " + cu(x.cierre) : ""}</span></div>`).join("") || `<p class="vacio">Todavía ninguna.</p>`}</div>`; }).join("");
    const cc = PICKS.filter(x => x.cierre != null && new Date(x.inicio) <= new Date()), mejor = cc.filter(x => x.cuota > x.cierre + 0.004).length, peor = cc.filter(x => x.cuota < x.cierre - 0.004).length;
    const fall = PICKS.filter(x => x.estado === "perdio" && x.quien), pm = fall.filter(x => x.rev === "min").length;
    h += `<h2>Lo aprendido</h2><p class="sub">${fall.length ? `De ${fall.length} fallos de jugadores, ${pm} fueron por jugar bastante menos de lo esperado y ${fall.length - pm} con sus minutos.` : "Se llena con el primer partido terminado."} Cada partido que termina entra al modelo en la siguiente actualización; sus ajustes finos se vuelven a entrenar cada lunes.</p>`;
    h += `<h2>Contra el cierre</h2><p class="sub">${cc.length ? `De ${cc.length} picks ya jugados, en <b class="pos">${mejor}</b> entramos a mejor precio que el del cierre, en <b class="neg">${peor}</b> a peor y en ${cc.length - mejor - peor} igual. Ganarle al cierre seguido es la mejor señal de que hay ventaja de verdad.` : "Se empieza a medir con los picks de hoy: se compara el precio al que entramos contra el último precio antes de empezar el partido."}</p>`;
    const hoyC = COR.filter(c => c.t.slice(0, 10) === new Date().toISOString().slice(0, 10)), prog = hoyC.filter(c => c.por === "schedule").length;
    h += `<h2>Puntualidad</h2><p class="sub">Hoy van ${hoyC.length} actualizaciones (${prog} por horario automático). Deberían ser 3 por hora entre 8 a.m. y 1 a.m.</p>`;
    h += NOV.length ? `<h2>Novedades</h2><div class="lista">${NOV.map(n => `<div class="renglon"><span class="t">${esc(n.t)}</span><span class="d">${esc(n.fecha)} · ${esc(n.txt)}</span></div>`).join("")}</div>` : "";
    h += `<p class="sub">Todo es dinero simulado. Cada pick se anota antes del partido con su hora y su cuota, y ya no se cambia.</p>`;
  } else if (E.hist === "modelo" && EX) {
    const q = EX.quien, v = EX.ventaja, J = EX.juegos;
    h += `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>El examen del modelo</span><span class="sub">${esc(EX.hecho)}</span></div>
      <p>Se ajustó con ${esc(EX.ajuste)} y se examinó con la ${esc(EX.prueba)}, que no había visto: <b>${EX.lineas.toLocaleString("es-MX")} líneas reales de jugadores</b> y ${EX.partidos} partidos.</p>
      <p><b>Resultado: la casa predice mejor que el modelo solo.</b> Por eso BetMind parte del número de la casa y el modelo solo lo mueve un poco (${Math.round(D.pesoModelo.jugadores * 100)}% en jugadores, ${Math.round(D.pesoModelo.partidos * 100)}% en partidos).</p>
      <table><thead><tr><th>Quién predice</th><th>Error (menos es mejor)</th></tr></thead><tbody><tr><td>La casa, sin su margen</td><td class="num">${q.casa}</td></tr><tr><td>BetMind (casa + 15% modelo)</td><td class="num pos">${q.mezcla15}</td></tr><tr><td>Echar una moneda</td><td class="num">${q.moneda}</td></tr><tr><td>El modelo solo</td><td class="num neg">${q.modelo}</td></tr></tbody></table></section>
    <section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>Entrenamiento automático</span><span class="sub">cada lunes</span></div>
      <p class="sub">El modelo se vuelve a entrenar solo. Aparta los últimos 21 días como juez; solo cambia si los números nuevos predicen mejor esos partidos que no vio.</p>
      ${ENT.length ? `<table><thead><tr><th>Fecha</th><th>Partidos</th><th>Error antes</th><th>Error nuevo</th><th>Resultado</th></tr></thead><tbody>${ENT.slice(-8).reverse().map(e => `<tr><td>${esc(e.fecha.slice(0, 10))}</td><td class="num">${e.partidos}</td><td class="num">${e.actual.jugadores}</td><td class="num">${e.nuevo.jugadores}</td><td>${e.cambio ? '<span class="pildora ok">Mejoró</span>' : '<span class="pildora gris">Se quedó igual</span>'}</td></tr>`).join("")}</tbody></table>
      <p class="sub">Peso del modelo frente a la casa: ${Math.round(ENT[ENT.length - 1].pesoModelo * 100)}%. Lo aprende solo con las líneas guardadas antes de cada partido: lleva ${ENT[ENT.length - 1].lineasPeso.toLocaleString("es-MX")} de las 1,500 que necesita para empezar a moverlo.</p>` : `<p class="vacio">Todavía no corre el primero.</p>`}</section>
    <section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>Si hubiéramos apostado</span></div>
      <table><thead><tr><th>Forma de apostar</th><th>Apuestas</th><th>Acierto</th><th>Rinde</th></tr></thead><tbody>
      <tr><td>Todo a “más de”, a ciegas</td><td class="num">${EX.ciegas.mas.n}</td><td class="num">${pct(EX.ciegas.mas.acierto)}</td><td class="num neg">${vent(EX.ciegas.mas.rinde)}</td></tr>
      <tr><td>Todo a “menos de”, a ciegas</td><td class="num">${EX.ciegas.menos.n}</td><td class="num">${pct(EX.ciegas.menos.acierto)}</td><td class="num neg">${vent(EX.ciegas.menos.rinde)}</td></tr>
      ${["0", "6", "15"].map(u => `<tr><td>Donde el modelo veía ${u}% o más</td><td class="num">${v[u].n}</td><td class="num">${pct(v[u].acierto)}</td><td class="num ${clsV(v[u].rinde)}">${vent(v[u].rinde)}</td></tr>`).join("")}
      <tr><td>Igual (6%+), solo “menos de”</td><td class="num">${EX.menos6.n}</td><td class="num">${pct(EX.menos6.acierto)}</td><td class="num ${clsV(EX.menos6.rinde)}">${vent(EX.menos6.rinde)}</td></tr>
      <tr><td>Igual (6%+), con la cuota de apertura</td><td class="num">${EX.apertura6.n}</td><td class="num">${pct(EX.apertura6.acierto)}</td><td class="num ${clsV(EX.apertura6.rinde)}">${vent(EX.apertura6.rinde)}</td></tr></tbody></table>
      <p class="sub">La casa se queda ${(EX.margenCasa * 100).toFixed(1)}% en cada línea de jugador. Lo que se ve: “más de” sale mucho más caro que “menos de”, y entrar temprano (cuota de apertura) fue lo único positivo, aunque con esta muestra todavía puede ser suerte.</p></section>
    <section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>Por tipo de línea</span></div>
      <table><thead><tr><th>Tipo</th><th>Líneas</th><th>“Más” entra</th><th>Modelo 6%+</th></tr></thead><tbody>${Object.entries(EX.porTipo).map(([t, r]) => `<tr><td>${NOM[t]}</td><td class="num">${r.n}</td><td class="num">${pct(r.mas)}</td><td class="num ${clsV(r.v6.rinde)}">${vent(r.v6.rinde)} <span class="sub">(${r.v6.n})</span></td></tr>`).join("")}</tbody></table>
      <p class="sub">Los positivos tienen pocas apuestas. Son pistas para seguir probando, no pruebas.</p></section>
    <section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>Partidos</span></div>
      <p>Error en el margen: modelo <b class="num">${J.errMargenModelo}</b> puntos, casa <b class="num">${J.errMargenCasa}</b>. En el total: modelo <b class="num">${J.errTotalModelo}</b>, casa <b class="num">${J.errTotalCasa}</b>. Acierta al ganador ${pct(J.favModelo)}; el favorito de la casa gana ${pct(J.favCasa)}.</p>
      <p>Cuando el modelo difería 2 puntos o más de la línea acertó ${J.dif2.handicap[0]} de ${J.dif2.handicap[1]} en hándicap y ${J.dif2.total[0]} de ${J.dif2.total[1]} en totales. Para ganar hace falta 52.4%. En hándicap y totales no hay ventaja propia.</p></section>`;
  } else if (E.hist === "sim") {
    const tablaE = es => `<table><thead><tr><th>Forma de apostar</th><th>Apuestas</th><th>Resultado</th><th>Rinde</th></tr></thead><tbody>${es.filter(e => e.n).map(e => `<tr><td>${esc(e.nombre)}${e.sobrevive ? ' <span class="pildora ok">Sobrevive</span>' : ""}</td><td class="num">${e.n.toLocaleString("es-MX")}</td><td class="num ${clsV(e.dinero)}">${dinero(e.dinero)}</td><td class="num ${clsV(e.roi)}">${vent(e.roi)}</td></tr>`).join("")}</tbody></table>`;
    if (AS) { const ciegas = AS.estrategias[0];
      h += `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>NBA · si hubiéramos apostado</span><span class="sub">${esc(AS.hecho.slice(0, 10))}</span></div>
      <p>El modelo volvió a recorrer <b>${AS.partidos.toLocaleString("es-MX")} partidos de ${AS.temporadas.length} temporadas</b>, viendo solo lo anterior a cada partido, y apostó $100 simulados a la cuota real de cierre.</p>
      <p><b>Resultado: en ganador, hándicap y total no hubo ganancia con ninguna forma de apostar.</b> ${AS.sobreviven.length ? "Sobrevivieron: " + esc(AS.sobreviven.join(", ")) + "." : "Ninguna dio positivo en las dos mitades de las temporadas."}</p>
      ${tablaE(AS.estrategias)}
      <p class="sub">“Sobrevive” solo la que gana en las dos mitades de las temporadas por separado. Apostar a ciegas pierde ${(Math.abs(ciegas.roi) * 100).toFixed(1)}%: eso es lo que cobra la casa.</p></section>
      <section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>Lo que aprendió el modelo</span></div><ul>
      <li><b>En partidos manda el mercado.</b> Mezclar el modelo con la casa no mejoró la predicción en ningún mercado, así que su peso en ganador, hándicap y total quedó en ${Math.round(Math.max(...AS.pesos.map(w => w.aceptado)) * 100)}%. Ahí la ventaja solo puede venir del precio: la casa que pague más que el precio justo.</li>
      <li><b>No favoritos caros, no.</b> Apostar al ganador a cuota 2.50 o más rindió ${vent(AS.estrategias.find(e => e.nombre.startsWith("No favoritos")).roi)}; los favoritos claros, ${vent(AS.estrategias.find(e => e.nombre.startsWith("Favoritos")).roi)}.</li>
      <li><b>“Menos” sale más barato que “más”.</b> En totales: ${vent(AS.estrategias.find(e => e.nombre.startsWith("Menos")).roi)} contra ${vent(AS.estrategias.find(e => e.nombre.startsWith("Más")).roi)}. Igual que en jugadores.</li>
      <li><b>Cuando el modelo contradice a la casa, casi siempre se equivoca el modelo.</b> Mientras más ventaja “veía”, más perdía en ganador.</li></ul></section>`; }
    if (SIM) h += `<section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>NBA · jugadores, ${SIM.temporadas.length} temporadas</span></div>
      <p>${SIM.apuestas.toLocaleString("es-MX")} pronósticos de jugadores simulados (puntos, rebotes, asistencias, triples, robos, tapones y combinados). De temporadas viejas no existen cuotas de jugadores gratis, así que aquí no se mide dinero: se mide si cuando el modelo dice 70% de verdad pasa 70%.</p>
      <table><thead><tr><th>Temporada</th><th>Pronósticos</th><th>Dijo</th><th>Pasó</th></tr></thead><tbody>${SIM.temporadas.map(t => `<tr><td>${esc(t.temporada)}</td><td class="num">${t.apuestas.toLocaleString("es-MX")}</td><td class="num">${(t.dijo * 100).toFixed(1)}%</td><td class="num">${(t.paso * 100).toFixed(1)}%</td></tr>`).join("")}</tbody></table>
      <table><thead><tr><th>Tipo</th><th>Decía 70%</th><th>Corregido</th><th>Corrección</th></tr></thead><tbody>${SIM.veredictos.map(v => `<tr><td>${esc(v.nombre)}</td><td class="num">70%</td><td class="num">${(v.ejemplo70 * 100).toFixed(1)}%</td><td>${v.aceptada ? '<span class="pildora ok">Aceptada</span>' : '<span class="pildora gris">Descartada</span>'}</td></tr>`).join("")}</tbody></table>
      <p class="sub">Cada corrección se aprendió con unas temporadas y tuvo que mejorar en las otras, y al revés. Las aceptadas ya se aplican a los picks de hoy. Ojo: esta temporada (${esc(SIM.limpia)}, que no se usó para aprender) el modelo viene confiado de más; cuando dice 74% pasa 70%. Por eso el peso del modelo sigue bajo.</p></section>`;
    if (EU) h += `<section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>Euroliga · ${EU.temporadas.length} temporadas</span></div>
      <table><thead><tr><th>Temporada</th><th>Partidos</th><th>Acierta ganador</th><th>Error (puntos)</th></tr></thead><tbody>${EU.temporadas.map(t => `<tr><td>${esc(t.temporada)}</td><td class="num">${t.partidos}</td><td class="num">${pct(t.acierto)}</td><td class="num">${t.errorPuntos}</td></tr>`).join("")}</tbody></table>
      ${EU.duelo ? `<p>Con dinero solo se puede simular donde hay precios reales guardados: <b>${EU.duelo.n} partidos</b>, del ${esc(EU.duelo.desde)} al ${esc(EU.duelo.hasta)}. De temporadas anteriores no hay cuotas gratis. En esos partidos el mercado acertó al ganador ${pct(EU.duelo.aciertaMercado)} y el modelo ${pct(EU.duelo.aciertaModelo)}.</p>${tablaE(EU.estrategias)}<p class="sub">Precios de Kalshi justo antes de cada partido, $100 por apuesta, sin contar su comisión. Es una muestra chica: sirve de pista, no de prueba.</p>` : `<p class="sub">Todavía no hay precios guardados para simular con dinero.</p>`}</section>`;
    if (!AS && !SIM && !EU) h += `<p class="vacio">Todavía no corre la simulación.</p>`;
  } else if (E.hist === "reglas") {
    const R = D.reglas;
    h += `<section class="tarjeta"><div class="ceja"><span>Las reglas</span></div><ul>
      <li><b>La del día.</b> Una sola. Entra entre ${pct(R.dia.pmin)} y ${pct(R.dia.pmax)}, paga ${cu(R.dia.cuota)} o más y no cuesta más de ${Math.abs(R.dia.ventaja * 100)}% a la larga. Si ninguna cumple, ese día no hay. La tarjeta dice desde qué cuota valdría la pena con dinero.</li>
      <li><b>Se enfrió.</b> Si el mercado baja 3 puntos o más un pick ya anotado, la tarjeta lo avisa. El pick no se cambia.</li>
      <li><b>El plan.</b> Jugadores. Cuota de ${cu(R.plan.cmin)} a ${cu(R.plan.cmax)} con ${R.plan.ventaja * 100}% de ventaja o más. $${R.plan.monto} simulados, máximo ${R.plan.max} al día.</li>
      <li><b>Élite.</b> Una al día a cuota ${cu(R.elite.cuota)} o más, con ${pct(R.elite.pmin)} o más según el mercado, no según el modelo. Cuenta el precio de tu casa cuando lo hay.</li>
      <li><b>Apertura (en observación).</b> Sin dinero. Línea recién abierta donde el modelo ve de ${Math.round(R.apertura.dif * 100)} a ${Math.round(R.apertura.difmax * 100)} puntos más que la apertura, jugadores de ${R.apertura.min}+ minutos, máximo ${R.apertura.max} al día. En 7,679 líneas de esta temporada el mercado se movió hacia el modelo 7 de cada 10 veces; falta ver si eso deja dinero.</li>
      <li><b>El ciclo.</b> Termina el partido, se califica el pick, el modelo suma ese partido y, cuando ya no queda nada del día, empieza a sacar los picks del día siguiente en cuanto abren las líneas. Todo solo.</li>
      <li><b>⭐ Estrellas.</b> La opción más probable de cada partido. Son para aprender y llevan su marcador aparte.</li>
      <li><b>Cuota fija.</b> Cada pick se anota antes del partido con su hora y su cuota. No se cambia ni se borra, aunque falle.</li>
      <li><b>Minutos seguros.</b> Solo jugadores con 24 o más minutos esperados, al menos 10 partidos en la base y sin estar en duda.</li>
      <li><b>Manda el mercado.</b> El porcentaje parte de lo que cree la casa sin su margen. En jugadores el modelo lo mueve ${Math.round(D.pesoModelo.jugadores * 100)}%; en partidos, ${Math.round(D.pesoModelo.partidos * 100)}%, porque la simulación de 6 temporadas mostró que ahí no aporta.</li>
      <li><b>Dinero simulado.</b> Nada es dinero real hasta que las pruebas digan que hay ventaja.</li></ul></section>
      <section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>De dónde salen los datos</span></div><p class="sub">Partidos, estadísticas de jugadores, lesionados y líneas: páginas públicas de ESPN, con las cuotas de DraftKings como casa de referencia. 1xBet (ganador y jugadores) llega por OddsPapi hasta 2 veces al día y su precio cuenta 3 horas; va “por comprobar” porque no tiene permiso vigente en la lista de la Segob. Caliente: solo ganador. Kalshi y Polymarket solo como referencia de precio justo. Uso personal, sin revender. La referencia es una casa de Estados Unidos: el precio que cuenta es el de tu casa, y para eso está la calculadora de cada opción.</p></section>`;
  } else {
    h += `<section class="tarjeta"><div class="ceja" style="color:var(--ambar)"><span>Juego responsable · solo mayores de 18</span></div>
      <p>Acertar mucho no es ganar dinero: la casa cobra su parte en cada cuota, y la mayoría de quien apuesta pierde a la larga. BetMind no garantiza ganancias.</p>
      <ul><li>Apuesta solo dinero que puedas perder completo.</li><li>Pon un tope diario antes de empezar y no lo subas para recuperar.</li><li>Si cuesta parar, usa la pausa o los límites de depósito de tu casa.</li></ul>
      <p>Si necesitas hablar con alguien: Línea de la Vida, 800 911 2000, gratis y las 24 horas.</p></section>`;
  }
  return h;
}

// ---------- en vivo: la pagina lee el marcador directo de ESPN cada 30 segundos ----------
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/";
const V = { sb: null, caja: {}, falla: false, visto: null, reloj: null };
async function vivoCarga() {
  try {
    const r = await fetch(ESPN + "scoreboard?dates=" + D.fecha.replace(/-/g, "") + "&limit=50", { cache: "no-store" });
    const d = await r.json(); V.sb = {};
    for (const ev of d.events || []) {
      const c = ev.competitions[0], t = Object.fromEntries(c.competitors.map(x => [x.homeAway, x]));
      V.sb[ev.id] = { estado: ev.status.type.state, detalle: ev.status.type.shortDetail, local: +t.home.score || 0, visita: +t.away.score || 0 };
    }
    const con = new Set(PICKS.filter(x => x.fecha === D.fecha && x.quien).map(x => x.partido));
    await Promise.all([...con].filter(id => V.sb[id] && V.sb[id].estado !== "pre" && !(V.caja[id] && V.caja[id].fin)).map(async id => {
      const b = await (await fetch(ESPN + "summary?event=" + id, { cache: "no-store" })).json(), m = { fin: V.sb[id].estado === "post" };
      for (const t of (b.boxscore || {}).players || []) for (const g of t.statistics || []) for (const a of g.athletes || []) {
        const o = {}; (g.keys || []).forEach((k, i) => o[k] = (a.stats || [])[i]);
        m[a.athlete.id] = { min: +o.minutes || 0, pts: +o.points || 0, reb: +o.rebounds || 0, ast: +o.assists || 0, rob: +o.steals || 0, tap: +o.blocks || 0, per: +o.turnovers || 0,
          tpm: +String(o["threePointFieldGoalsMade-threePointFieldGoalsAttempted"] || "0").split("-")[0] || 0, jugo: (a.stats || []).length > 0 };
      }
      V.caja[id] = m;
    }));
    V.falla = false; V.visto = new Date();
  } catch { V.falla = true; }
  if (E.tab === "vivo") pinta();
}
function vivoReloj() { clearInterval(V.reloj); if (E.tab === "vivo" && D) { vivoCarga(); V.reloj = setInterval(() => { if (!document.hidden) vivoCarga(); }, 30000); } }
function pickVivo(x) {
  const g = V.sb[x.partido]; if (!g) return "";
  let va = null, meta = x.linea, txt = "", bien = null;
  if (x.quien) {
    const j = (V.caja[x.partido] || {})[x.quien];
    if (g.estado === "pre") txt = "Aún no empieza";
    else if (!j || !j.jugo) txt = g.estado === "post" ? "No jugó: anulada" : "Todavía no entra a la cancha";
    else { va = val(j, x.tipo); const llego = x.lado === "llega" ? va >= meta : va > meta;
      if (x.lado === "menos") { bien = g.estado === "post" ? va < meta : va < meta ? null : false; txt = `Lleva ${va} (${j.min} min). ${va > meta ? "Ya se pasó: falló" : g.estado === "post" ? "Entró" : "Necesita quedarse abajo de " + meta}`; }
      else { bien = llego ? true : g.estado === "post" ? false : null; txt = `Lleva ${va} de ${x.lado === "llega" ? meta : Math.floor(meta) + 1} (${j.min} min). ${llego ? "Ya entró" : g.estado === "post" ? "Falló" : "Le faltan " + ((x.lado === "llega" ? meta : Math.floor(meta) + 1) - va)}`; }
    }
  } else {
    const rm = g.local - g.visita, tot = g.local + g.visita, L = x.linea || 0;
    const d = { ml_local: rm, ml_visita: -rm, sp_local: rm + L, sp_visita: -(rm + L), mas: tot - L, menos: L - tot }[x.lado];
    if (g.estado === "pre") txt = "Aún no empieza";
    else { bien = g.estado === "post" ? d > 0 : (x.lado === "mas" && d > 0) ? true : (x.lado === "menos" && d < 0) ? false : null; txt = x.lado === "mas" || x.lado === "menos" ? `Van ${tot} puntos` : (d > 0 ? "Va ganando la apuesta" : d < 0 ? "Va perdiendo la apuesta" : "Va empatada"); if (x.lado === "mas" || x.lado === "menos") va = tot; }
  }
  const ancho = va == null || !meta ? 0 : Math.min(100, va / (meta * 1.25) * 100);
  const et = { dia: "La del día", elite: "Élite", plan: "El plan", estrella: "⭐", apertura: "Apertura" }[x.clase];
  return `<div class="estrella"><b>${et}</b> · ${esc(x.txt)} · <span class="num">${cu(x.cuota)}</span>
    ${va != null ? `<div class="barra2"><i style="width:${ancho}%;${bien === false ? "background:var(--rojo)" : ""}"></i><u style="left:80%"></u></div>` : ""}
    <div class="sub ${bien === true ? "pos" : bien === false ? "neg" : ""}">${txt}</div></div>`;
}
function vistaVivo() {
  if (!V.sb) return V.falla ? `<p class="vacio">No pude leer el marcador en vivo desde aquí. En vivo funciona en la página de GitHub, no dentro de Claude.</p>` : `<p class="vacio">Leyendo el marcador…</p>`;
  const hoy = PICKS.filter(x => x.fecha === D.fecha), orden = { in: 0, pre: 1, post: 2 };
  const js = D.partidos.filter(p => V.sb[p.id]).sort((a, b) => orden[V.sb[a.id].estado] - orden[V.sb[b.id].estado]);
  return `<h2>En vivo · se actualiza cada 30 segundos</h2>` + (js.map(p => { const g = V.sb[p.id];
    return `<section class="tarjeta"><div class="juego">
      <div class="eq">${camiseta(p.visita)}<b>${esc(p.visita.corto)}</b></div>
      <div class="medio"><span class="num" style="font-size:24px">${g.estado === "pre" ? hora(p.inicio) : g.visita + " – " + g.local}</span><small>${g.estado === "in" ? `<span class="pildora mal">EN VIVO</span> ` : ""}${g.estado === "pre" ? "por empezar" : esc(g.detalle)}</small></div>
      <div class="eq">${camiseta(p.local)}<b>${esc(p.local.corto)}</b></div></div>
      ${hoy.filter(x => x.partido === p.id).map(pickVivo).join("") || `<div class="estrella sub">Sin picks en este partido.</div>`}</section>`; }).join("") || `<p class="vacio">Hoy no hay partidos.</p>`)
    + `<p class="sub">${V.falla ? "Se perdió la conexión con el marcador; reintento solo. " : ""}Último dato ${V.visto ? V.visto.toLocaleTimeString("es-MX") : "—"}. El resultado oficial del pick se anota cuando termina el partido.</p>`;
}

function pinta() {
  $("#menu").innerHTML = TABS.map(([k, n, d]) => `<button data-tab="${k}" ${E.tab === k ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>${n}</button>`).join("");
  if (!D) return;
  const viejo = (Date.now() - new Date(D.generado)) / 60000;
  $("#sello").innerHTML = `${viejo > 75 ? `<b class="neg">Datos en pausa desde ${hora(D.generado)}</b>` : "Actualizado " + hora(D.generado)}<br>${D.partidos.length} partidos · ${D.conteo.opciones.toLocaleString("es-MX")} opciones`;
  $("#vista").innerHTML = { mejor: vistaMejor, partidos: vistaPartidos, jugadores: vistaJugadores, vivo: vistaVivo, historial: vistaHistorial }[E.tab]();
}

document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.tab) { E.tab = d.tab; E.partido = null; try { location.hash = d.tab } catch { } }
  else if (d.abrir) { E.tab = "partidos"; E.partido = d.abrir; if (d.jug) { const [p, j] = jugadorDe(d.jug); if (j) { E.sub = "jugadores"; E.lado = j.lado; E.jug = j.id; } } else if (!b.classList.contains("boton")) E.sub = "resumen"; }
  else if (d.volver) E.partido = null;
  else if (d.sub) E.sub = d.sub;
  else if (d.lado) E.lado = d.lado;
  else if (d.baja) E.baja = E.baja === d.baja ? null : d.baja;
  else if (d.stat) E.stat[d.de] = d.stat;
  else if (d.jug) E.jug = E.jug === d.jug ? null : d.jug;
  else if (d.nov) guarda.set("nov", d.nov);
  else if (d.hist) E.hist = d.hist;
  else if (d.liga) E.liga = d.liga;
  else if (d.mas) E.mas = E.mas === d.mas ? false : d.mas;
  else return;
  pinta();
  if (d.tab || d.abrir || d.volver) scrollTo(0, 0);
  if (d.tab || d.abrir) vivoReloj();
  if (d.abrir && d.jug) setTimeout(() => { const el = document.querySelector(`.jug button[data-jug="${d.jug}"]`); el && el.scrollIntoView({ block: "center" }) }, 30);
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.calc) { guarda.set("cuota." + t.dataset.calc, t.value); $("#o_" + CSS.escape(t.dataset.calc)).innerHTML = veredicto(t.value, parseFloat(t.dataset.p)); }
  else if (t.id === "buscar") { E.q = t.value; const pos = t.selectionStart; pinta(); const n = $("#buscar"); n.focus(); n.setSelectionRange(pos, pos); }
});
document.addEventListener("change", e => { const t = e.target; if (t.dataset.casa) { guarda.set("casa." + t.dataset.casa, t.value); guarda.set("casa", t.value); } });
addEventListener("hashchange", () => { const h = location.hash.slice(1); if (TABS.some(t => t[0] === h) && h !== E.tab) { E.tab = h; E.partido = null; pinta(); vivoReloj(); } });

async function carga() {
  const t = "?t=" + Date.now(), j = async f => { try { const r = await fetch("datos/" + f + t); return r.ok ? await r.json() : null } catch { return null } };
  const [h, p, x, en] = await Promise.all([j("hoy.json"), j("picks.json"), j("examen.json"), j("entrenamiento.json")]);
  ENT = en || []; COR = (await j("corridas.json")) || [];
  [NC, EU, SIM, AS] = await Promise.all([j("ncaa.json"), j("euroliga.json"), j("simulacion.json"), j("apuestas_sim.json")]);
  try { const r = await fetch("novedades.json" + t); NOV = r.ok ? await r.json() : []; } catch { NOV = []; }
  if (!h) { $("#vista").innerHTML = `<p class="vacio">No pude leer los datos de hoy. Recarga la página; si sigue igual, avísale a Claude.</p>`; return; }
  const nuevo = !D || D.generado !== h.generado || JSON.stringify(PICKS) !== JSON.stringify(p || []);
  const primera = !D;
  D = h; PICKS = p || []; EX = x;
  if (primera) { const hs = location.hash.slice(1); if (TABS.some(t => t[0] === hs)) E.tab = hs; vivoReloj(); }
  if (nuevo && !(document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName))) pinta();
}
pinta(); carga();
setInterval(() => { if (!document.hidden) carga(); }, 5 * 60000);   // los datos del motor cambian cada hora; se revisa cada 5 minutos
