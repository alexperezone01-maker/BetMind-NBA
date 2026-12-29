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

const dLocal = d => { const x = new Date(d); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const fcorta = f => new Date(String(f).length === 10 ? f + "T12:00" : f).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
const aLas = t => { const h = hora(t); return (h.startsWith("1:") ? "a la " : "a las ") + h; };
// las cuotas minimas se redondean hacia arriba: si hacen falta 1.5157, con 1.51 no alcanza y hay que pedir 1.52
const punto = t => /\.$/.test(t) ? t : t + ".";      // «3:00 p.m.» ya trae el suyo
const sube = v => Math.ceil(v * 100 - 1e-6) / 100, empata = p => sube(1 / p), conviene = p => sube(1.02 / p);
const COMPU = !!document.body.dataset.compu;      // la sirve la compu de Alex (la copia de GitHub no trae la marca)
const plural = (n, uno, varios) => n === 1 ? "1 " + uno : n.toLocaleString("es-MX") + " " + varios;
const EST = { "Day-To-Day": "En duda", "Out": "Fuera" };
const nrm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const clave = x => x.fecha + "|" + x.clase + "|" + (x.patas ? "juntas" : x.txt);
const enJuego = x => String(x.txt).startsWith(x.juego) ? "" : esc(juegoN(x.juego)) + " · ";      // el total ya trae el partido en el nombre
const CLASE = { dia: "La del día", elite: "Élite", plan: "El plan", geminis: "Géminis", apertura: "Apertura", estrella: "⭐ Estrella", lucky: "Lucky" };
// la linea que tiene ahora la casa, vista desde el lado del pick (el handicap se guarda como el del local)
const movida = x => { const v = x.lado === "sp_visita" ? -x.lineaHoy : x.lineaHoy; return String(x.lado).startsWith("sp_") && v > 0 ? "+" + v : String(v).replace("-", "−"); };
// hacia donde se movio el mercado desde que se anoto: 1 a favor, -1 en contra, 0 igual
const rumbo = x => x.cierreP == null ? 0 : x.cierreP - x.casa >= 0.0049 ? 1 : x.cierreP - x.casa <= -0.0049 ? -1 : 0;
// Geminis: dos apuestas ligadas. Lo que cuenta es como quedan juntas (la misma cuenta que motor/geminis.py)
const MONTO_X2 = 100, MONTO_LUCKY = 20, montoDe = s => s.L[0].clase === "lucky" ? MONTO_LUCKY : MONTO_X2;
function x2(L) {
  const e = L.map(x => x.estado), paga = f => L.reduce((a, x) => a * (f(x) ? x.cuota : 1), 1);
  return e.includes("perdio") ? { e: "perdio", paga: 0 } : e.includes("pendiente") ? { e: "pendiente", paga: paga(x => x.estado !== "nula") } : e.includes("gano") ? { e: "gano", paga: paga(x => x.estado === "gano") } : { e: "nula", paga: 1 };
}
function series(clase = "geminis") {
  const S = {}; for (const x of PICKS) if (x.clase === clase) (S[x.fecha] || (S[x.fecha] = [])).push(x);
  return Object.keys(S).sort().map(f => { const L = S[f].sort((a, b) => (a.pata || 0) - (b.pata || 0)); return { fecha: f, L, ...x2(L) }; });
}
// la combinada vista como una sola apuesta, para «La tomé». Si se anula una pata la casa quita su cuota: la tuya baja en la misma proporción
function junta(s) {
  const v = s.L.filter(x => x.estado !== "nula"), t = f => s.L.reduce((a, x) => a * (f(x) ? x.cuota : 1), 1);
  return { patas: s.L, s, fecha: s.fecha, clase: s.L[0].clase, txt: s.L[0].clase === "lucky" ? `Lucky de ${s.L.length}: ${s.L.map(apellido).join(", ")}` : s.L.map(x => x.txt).join(" + "), juego: "", estado: s.e, inicio: s.L.map(x => x.inicio).sort()[0], p: v.reduce((a, x) => a * pAhora(x), 1), queda: t(x => x.estado !== "nula") / t(() => true) };
}
const dinX2 = s => s.e === "gano" ? montoDe(s) * (s.paga - 1) : s.e === "perdio" ? -montoDe(s) : 0;
const enLista = L => L.length < 2 ? L.join("") : L.slice(0, -1).join(", ") + (/^h?i(?!e)/i.test(L[L.length - 1]) ? " e " : " y ") + L[L.length - 1];
const apellido = x => { const n = String(x.txt).split(":")[0].split(" "); return n.length > 1 ? n.slice(1).join(" ") : n[0]; };      // «Quentin Grimes: más de…» -> Grimes
// tus apuestas: lo que de verdad tomaste, con tu casa y tu cuota. Viven solo en este celular.
const MIASX = () => guarda.get("mias", {});      // con las marcas de lo borrado
const MIAS = () => Object.fromEntries(Object.entries(MIASX()).filter(([, v]) => v && !v.borrada));
const tomada = x => MIAS()[clave(x)];
const laDe = k => PICKS.find(z => clave(z) === k) || (/\|juntas$/.test(k) ? series(k.split("|")[1]).map(junta).find(z => clave(z) === k) : undefined);      // de quien es una apuesta tuya
const miCuota = (m, x) => x && x.queda < 1 ? Math.max(1, m.cuota * x.queda) : m.cuota;
// la pagina la sirve la compu de Alex (servidor/nba.mjs): avisos con un toque y apuestas guardadas ahi. En la copia de GitHub es null
let SRV = null;
async function apiS(metodo, ruta, cuerpo) {
  const r = await fetch("api/" + ruta, { method: metodo, cache: "no-store", headers: cuerpo === undefined ? {} : { "content-type": "application/json" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  if (r.status === 401) { location.href = "entrar"; throw new Error("sin sesión"); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && j.error) || "error " + r.status);
  return j;
}
// manda las apuestas de este celular a la compu y se queda con la mezcla (de cada una, la version mas nueva)
let SUBE = "";       // "" = todo guardado; "red" = la compu no contesto (se reintenta solo); "disco" = contesto, pero no pudo escribir el archivo
function subeMias() {
  if (!SRV) return Promise.resolve();
  return apiS("PUT", "mias", { mias: MIASX() }).then(r => {
    const antes = JSON.stringify(MIASX()) + SUBE; SUBE = r && r.guardado === false ? "disco" : "";
    if (r && r.mias) guarda.set("mias", r.mias);
    if (D && JSON.stringify(MIASX()) + SUBE !== antes) pinta();
  }).catch(() => { if (SUBE !== "red") { SUBE = "red"; if (D) pinta(); } });
}
const sinGuardar = () => !SRV || !SUBE && !(SRV.apuestas && SRV.apuestas.falla) ? "" : SUBE === "red" ? "Tu última apuesta está en este celular, pero tu compu no contestó. Se vuelve a mandar sola."
  : "Tu compu no pudo guardar tus apuestas en su disco. Siguen en este celular: copia el respaldo en Historial y revisa que el disco D tenga espacio.";

const CASAS = ["Caliente", "1xBet", "Winpot", "bwin", "Betway", "Betsson", "Codere", "TeamMéxico", "Strendus", "Playdoit", "Otra"];
let FALLA = false, SINP = false, ULT = 0;
// avisos al celular. La pagina crea aqui la suscripcion de este celular y su par de llaves de firma: juntas son «la llave», que Alex
// guarda en GitHub como secreto. Desde ahi salen los avisos al terminar cada actualizacion. La pagina no manda la llave a ningun lado.
const AV = { soporta: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window, id: undefined, ocupado: false, error: "", copiada: false, ver: false };
let INST = null;     // el navegador ofrece instalarla como app (Android): se guarda su invitacion para el boton de la pestaña Avisos
addEventListener("beforeinstallprompt", e => { INST = e; if (D && E.tab === "historial" && E.hist === "avisos") pinta(); });
addEventListener("appinstalled", () => { INST = null; if (D) pinta(); });
let AVS = null;      // lo que GitHub dice tener (datos/avisos.json): la huella de cada celular y como le fue a su ultimo aviso
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const huella = async e => b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e))).slice(0, 10);
async function avisosMira() {
  if (!AV.soporta) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration(), sub = reg ? await reg.pushManager.getSubscription() : null;
    AV.id = sub ? await huella(sub.endpoint) : null;
    if (reg && (SRV || guarda.get("avisos", null))) reg.update().catch(() => { });
  } catch { AV.id = null; }
  if (SRV) compuOtraVez();
  if (D && (E.tab === "mejor" || E.hist === "avisos")) pinta();
}
async function avisosActiva() {
  AV.ocupado = true; AV.error = ""; AV.copiada = false; AV.ver = false; pinta();
  try {
    if (await Notification.requestPermission() !== "granted") throw 0;
    const reg = await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
    const vieja = await reg.pushManager.getSubscription(); if (vieja) await vieja.unsubscribe();
    const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    const q = await crypto.subtle.exportKey("raw", par.publicKey), d = (await crypto.subtle.exportKey("jwk", par.privateKey)).d;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: q }), k = sub.toJSON().keys, id = await huella(sub.endpoint);
    const antes = guarda.get("avisos", null); if (antes) guarda.set("avisos.antes", [...guarda.get("avisos.antes", []), antes.id].slice(-5));
    guarda.set("avisos", { id, t: new Date().toISOString(), llave: "bmnba1." + b64u(new TextEncoder().encode(JSON.stringify({ e: sub.endpoint, p: k.p256dh, a: k.auth, d, q: b64u(q) }))) });
    AV.id = id;
  } catch { AV.error = Notification.permission === "denied" ? "bloqueado" : "fallo"; }
  AV.ocupado = false; pinta();
}
async function avisosQuita() {
  try { const reg = await navigator.serviceWorker.getRegistration(), s = reg && await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch { }
  const a = guarda.get("avisos", null); if (a) guarda.set("avisos.antes", [...guarda.get("avisos.antes", []), a.id].slice(-5));
  guarda.set("avisos", null); AV.id = null; AV.error = ""; pinta();
}
const deB64 = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const llaveDe = sub => { try { return sub.options && sub.options.applicationServerKey ? b64u(sub.options.applicationServerKey) : null; } catch { return null; } };
const mioCompu = () => SRV && AV.id ? SRV.push.celulares.find(c => c.id === AV.id) : null;
async function compuActiva() {
  AV.ocupado = true; AV.error = ""; AV.nota = ""; pinta();
  try {
    if (await Notification.requestPermission() !== "granted") throw 0;
    const reg = await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
    const vieja = await reg.pushManager.getSubscription(); if (vieja) await vieja.unsubscribe();       // si era de la otra forma (la llave de GitHub), se cambia por la de la compu
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64(SRV.push.llave) });
    const r = await apiS("POST", "push/alta", { sub: sub.toJSON() });
    SRV.push.celulares = r.celulares; AV.id = r.id; guarda.set("avisos", null);
    AV.nota = r.guardado === false ? "Quedó activado, pero tu compu no pudo guardarlo en su disco: si se reinicia, tendrás que activarlo otra vez. Revisa que el disco D tenga espacio." : r.llego ? "Listo. Te acaba de llegar un aviso de bienvenida." : "Quedó dado de alta, pero el aviso de bienvenida no salió. Prueba con el botón de abajo.";
  } catch (e) { AV.error = Notification.permission === "denied" ? "bloqueado" : "fallo"; AV.nota = e && e.message && e !== 0 ? String(e.message) : ""; }
  AV.ocupado = false; pinta();
}
async function compuQuita() {
  const id = AV.id;
  try { const reg = await navigator.serviceWorker.getRegistration(), s = reg && await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch { }
  try { const r = await apiS("POST", "push/baja", { id }); SRV.push.celulares = r.celulares; } catch { }
  AV.id = null; AV.error = ""; AV.nota = ""; pinta();
}
async function compuPrueba() {
  AV.ocupado = true; AV.nota = ""; pinta();
  try { const r = await apiS("POST", "push/prueba", { id: AV.id }); SRV.push.celulares = r.celulares; AV.nota = r.ok ? "Enviado: debe llegarte en unos segundos." : "No salió. Si se repite, desactívalos y vuelve a activarlos."; }
  catch (e) { AV.nota = String(e.message || "No se pudo."); }
  AV.ocupado = false; pinta();
}
// la compu perdio este celular (se borro su archivo) pero el navegador sigue suscrito con su llave: se vuelve a dar de alta solo, sin saludo
async function compuOtraVez() {
  try {
    const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
    if (!sub || mioCompu() || llaveDe(sub) !== SRV.push.llave) return;
    const r = await apiS("POST", "push/alta", { sub: sub.toJSON(), otraVez: 1 }); SRV.push.celulares = r.celulares; if (D) pinta();
  } catch { }
}
// en iPhone el icono de la pantalla de inicio guarda su propia entrada: pide un codigo aunque en Safari ya se haya entrado. Se saca de aqui mismo
const COD = { c: "", hasta: 0, copiado: false, ocupado: false, error: "" }, enIcono = () => matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
async function daCodigo() {
  COD.ocupado = true; COD.error = ""; pinta();
  try { const r = await apiS("POST", "codigo", {}); COD.c = r.codigo; COD.hasta = Date.now() + r.minutos * 6e4; COD.copiado = false; } catch (e) { COD.error = String(e.message || "no se pudo"); }
  COD.ocupado = false; pinta();
}
function codigoIcono() {
  if (!SRV || enIcono()) return "";
  const vale = COD.c && Date.now() < COD.hasta;
  return `<h2>Código para el icono</h2><section class="tarjeta">${vale ? `<div class="num" style="font-size:30px;font-weight:700;letter-spacing:.12em;color:var(--menta)">${COD.c.slice(0, 4)} ${COD.c.slice(4)}</div>
      <p class="sub">Escríbelo en el icono antes de ${punto(aLas(COD.hasta).replace(/^a /, ""))} Sirve una sola vez.</p>
      <div class="fila"><button class="boton lleno" data-cod="copia">${COD.copiado ? "Copiado ✓" : "Copiar"}</button><button class="boton" data-cod="da">Dame otro</button></div>`
      : `<p>La primera vez que abres el icono (o entras desde otro celular) te pide un código. Sácalo aquí, sin ir a la compu.</p>${COD.error ? `<p class="neg">No se pudo: ${esc(COD.error)}</p>` : ""}
      <div class="fila"><button class="boton lleno" data-cod="da" ${COD.ocupado ? "disabled" : ""}>${COD.ocupado ? "Pidiendo…" : "Dame el código"}</button></div>`}</section>`;
}
// lo que hizo la compu en las ultimas 24 horas (servidor/bitacora.mjs)
let BIT = null;
const horas = m => m < 90 ? plural(Math.round(m), "minuto", "minutos") : (m / 60).toFixed(m % 60 < 3 || m % 60 > 57 ? 0 : 1) + " horas";
const CAUSA = { "versión nueva": "Se cerró para poner una versión nueva", "se lo pidieron": "Lo cerraron", "le dejó el lugar al de la sesión": "Le dejó el lugar al de tu sesión de Windows" };
function hizoCompu(x) {
  const q = { arranca: () => (x.sesion === false ? "Arrancó sola, sin que nadie entrara a Windows" : "Arrancó") + (x.fuera ? `: estuvo apagada ${horas(x.fuera)}` : ""), dormida: () => `La compu se durmió ${horas(x.min)}`, para: () => CAUSA[x.por] || "Se cerró", caida: () => "Se cayó por una falla y se volvió a levantar", baja: () => "Bajó datos nuevos",
    version: () => x.ok ? "Probó una versión nueva: pasó" : "Una versión nueva no pasó su prueba: sigue la de antes", "sin-github": () => "GitHub dejó de contestar", "con-github": () => `Volvió GitHub (faltó ${horas(x.min)})`,
    pide: () => `Pidió una actualización: ${esc(x.por)}${x.ok ? "" : " (no se pudo)"}`, aviso: () => `Mandó un aviso${x.bien ? "" : " y no salió"}`, visita: () => `Se abrió la página en ${x.ap === "Computadora" ? "una computadora" : "un " + esc(x.ap)}`, codigo: () => "Dio un código para entrar",
    direccion: () => x.ok ? "La dirección volvió a contestar" : "La dirección de afuera dejó de contestar",
    sola: () => ({ puesta: x.ok ? "Quedó puesto que la página vuelva sola" : "No se pudo dejar puesto que la página vuelva sola", prueba: x.ok ? "Probó arrancar sin tu sesión de Windows: bien" : "Probó arrancar sin tu sesión de Windows: falló", quitada: x.ok ? "Se quitó lo de volver sola" : "" })[x.paso] || "",
    repara: () => !x.ok ? "No pudo reparar su copia de la página; lo vuelve a intentar" : x.candados || x.medias ? "Arregló lo que dejó a medias un corte de luz" : "Su copia de la página no se dejaba actualizar: la bajó otra vez y quedó bien",
    bloqueado: () => `Windows bloqueó un archivo de la página (${esc(x.f)}); lo demás siguió` }[x.e];
  return q ? q() : "";
}
function vistaBitacora() {
  if (!BIT || !BIT.minutos) return "";
  const d = BIT.minutos >= 23.5 * 60, q = d ? "En las últimas 24 horas" : "Desde que se lleva la cuenta (" + horas(BIT.minutos) + ")", L = BIT.ult.filter(x => hizoCompu(x));
  return `<h2>Bitácora de tu compu</h2><section class="tarjeta"><p>${q}: ${BIT.fuera < 3 ? '<b class="pos">prendida todo el tiempo</b>' : `<b style="color:var(--ambar)">estuvo fuera ${horas(BIT.fuera)}</b>`}, ${plural(BIT.bajadas, "actualización de datos", "actualizaciones de datos")}, ${plural(BIT.avisos.bien, "aviso entregado", "avisos entregados")}${BIT.avisos.mal ? ` y <b class="neg">${BIT.avisos.mal} sin entregar</b>` : ""}.
      ${BIT.visitas ? `La página se abrió ${plural(BIT.visitas, "vez", "veces")}; la última, ${punto(cuando(BIT.ultVisita))}` : "Nadie ha abierto la página en ese rato."}${BIT.sinGithub ? ` GitHub no contestó ${horas(BIT.sinGithub)}.` : ""}${SRV && SRV.direccion ? SRV.direccion.ok ? ` La dirección de afuera contesta (${cuando(SRV.direccion.visto)}).` : ` <b class="neg">La dirección de afuera no contesta: revisa Tailscale en tu compu.</b>` : ""}</p>
    ${BIT.falla ? `<p class="neg">No se pudo escribir la bitácora en el disco.</p>` : ""}${L.length ? `<details class="orig"><summary>Lo último que hizo</summary><table><tbody>${L.map(x => `<tr><td>${hizoCompu(x)}</td><td class="num">${dLocal(x.t) === dLocal(Date.now()) ? "" : fcorta(x.t) + ", "}${hora(x.t)}</td></tr>`).join("")}</tbody></table></details>` : ""}</section>`;
}
function vistaAvisosCompu() {
  const mio = mioCompu(), L = SRV.push.celulares, otros = L.filter(c => !mio || c.id !== mio.id), R = SRV.repo || {}, VV = SRV.vivo || {};
  let h = `<h2>Avisos al celular</h2>`;
  if (!AV.soporta) h += `<section class="tarjeta"><b>Este navegador no puede recibir avisos de la página.</b>
      <p class="sub">En iPhone salen solo desde el icono de la pantalla de inicio:</p><ol class="lect"><li>En Safari toca Compartir y luego “Agregar a inicio”.</li><li>Abre el icono nuevo: te pide un código. Sácalo aquí abajo.</li><li>Ya adentro, en Historial, pestaña Avisos, toca “Activar avisos”.</li></ol>
      <p class="sub">En Android funciona en Chrome sin instalar nada.</p></section>`;
  else if (Notification.permission === "denied" || AV.error === "bloqueado") h += `<section class="tarjeta"><b class="neg">Los avisos de esta página están bloqueados en este celular.</b>
      <p class="sub">Permítelos en los ajustes del navegador (el candado junto a la dirección, y luego Notificaciones) y vuelve a esta pestaña.</p></section>`;
  else if (AV.id === undefined) h += `<p class="vacio">Revisando este celular…</p>`;
  else if (!mio) h += `<section class="tarjeta"><b>Entérate sin abrir la página.</b><p class="sub">Un toque y listo: los avisos salen de tu compu, sin llaves ni pasos en GitHub.</p>
      ${AV.error === "fallo" ? `<p class="neg">No se pudo activar${AV.nota ? ": " + esc(AV.nota) : ""}. Inténtalo otra vez.</p>` : ""}
      <div class="fila"><button class="boton lleno" data-compu="activa" ${AV.ocupado ? "disabled" : ""}>${AV.ocupado ? "Activando…" : "Activar avisos en este celular"}</button></div></section>`;
  else h += `<section class="tarjeta dia"><div class="ceja"><span>Este celular</span><span class="pildora ok">Conectado</span></div>
      <p>Recibe avisos desde tu compu.${mio.ok ? " El último salió " + cuando(mio.ok) : ""}${!mio.fallos ? "" : mio.ok ? (mio.fallos === 1 ? "; el siguiente no salió." : `; los ${mio.fallos} siguientes no salieron.`) : mio.fallos === 1 ? " El primero no salió." : ` Los primeros ${mio.fallos} no salieron.`}</p>
      ${AV.nota ? `<p class="sub" role="status">${esc(AV.nota)}</p>` : ""}
      <div class="fila"><button class="boton" data-compu="prueba" ${AV.ocupado ? "disabled" : ""}>${AV.ocupado ? "Enviando…" : "Mandar aviso de prueba"}</button><button class="enl" data-compu="quita">Desactivar en este celular</button></div></section>`;
  if (otros.length) h += `<p class="sub">Tu compu ${mio ? "también " : ""}le avisa a: ${otros.map(c => `${esc(c.n || "otro celular")} (desde ${fcorta(c.desde)})`).join(", ")}.</p>`;
  return h + codigoIcono() + `<h2>Qué avisa</h2><ul class="lect"><li><b>Pick nuevo:</b> la del día, Élite, el plan, Géminis, Lucky y Apertura, en cuanto se anotan.</li>
      <li><b>Lucky:</b> si se cae, cuando ya solo le falta una y, el día que toque, si entra.</li>
      <li><b>Una hora antes:</b> si el pick sigue en pie, si su jugador está en la lista de bajas y desde qué cuota conviene todavía.</li>
      <li><b>Ya no conviene:</b> si el precio de la del día, el plan, Élite o Géminis bajó y ya no vale la pena, y si después vuelve a convenir.</li>
      <li><b>Tu casa paga de más:</b> dos veces al día, cuando se lee el precio de 1xBet, si paga arriba de lo justo.</li>
      <li><b>Lectura de la noche:</b> al terminar el último partido, cómo le fue a los picks, cada cuánto pasa algo así y si la falla fue mala suerte o de la regla.</li>
      <li><b>Cada lunes</b> en la mañana: cómo fue tu semana y qué cambió el modelo.</li>
      <li><b>Actualización:</b> cada vez que se sube una mejora a la página, cuando ya está puesta en tu compu.</li>
      <li><b>En vivo:</b> en cuanto un pick ya entró o ya no puede entrar, sin esperar al final del partido.</li>
      <li><b>Resultado:</b> al terminar el partido tu compu pide la actualización y llega el resultado; al final, el cierre del día con las estrellas.</li>
      <li><b>Alertas</b> de un pick con dinero antes de su partido: si su jugador pasa a duda o a fuera, o si el mercado se enfría.</li></ul>
    <p class="sub">De 11 p.m. a 8 a.m. llegan sin sonido. Tocar el aviso abre la página. Si tu compu está apagada o dormida, no hay avisos hasta que vuelva.</p>
    <h2>Tu compu</h2>${SRV.push.falla ? `<p class="neg">No pudo guardar los celulares en su disco (${esc(SRV.push.falla)}). Si se reinicia, habrá que activarlos otra vez.</p>` : ""}${R.mala ? `<p class="nota" style="border-color:var(--ambar)"><b style="color:var(--ambar)">La última versión del servidor no pasó su prueba,</b> así que sigue la de antes. No tienes que hacer nada: el arreglo entra solo cuando se suba.</p>` : ""}${SRV.sinSesion ? `<p class="nota" style="border-color:var(--ambar)"><b style="color:var(--ambar)">Arrancó sin que nadie entrara a Windows.</b> La página y los avisos funcionan, pero los datos se actualizan más lento hasta que entres a tu sesión.</p>` : ""}<p class="sub">${R.error ? `<b class="neg">No pudo revisar GitHub (${esc(R.error)}).</b> ` : R.visto ? `Revisó GitHub ${cuando(R.visto)}${R.bajo ? " y bajó datos " + cuando(R.bajo) : ""} ` : "Todavía no revisa GitHub. "}${VV.partidos ? `Vigila en vivo ${plural(VV.partidos, "partido", "partidos")}${VV.error ? " (ESPN no contestó la última vez)" : ""}. ` : "Sin partidos en juego con picks. "}${VV.github ? "Al terminar cada partido pide sola la actualización." : SRV.sinSesion ? "" : "No puede pedirle actualizaciones a GitHub (falta gh)."}</p>
    ${SRV.sola && SRV.sola.probada ? `<p class="sub">Si la compu prende y nadie entra a Windows, la página vuelve sola.</p>` : SRV.sinSesion ? "" : `<p class="nota"><b>Si la compu se reinicia, la página espera a que entres a Windows.</b> Para que vuelva sola: en tu compu, doble clic en «que-vuelva-sola», en D:\\BetMind-NBA-reloj.</p>`}` + vistaBitacora()
    + (matchMedia("(display-mode: standalone)").matches || navigator.standalone ? "" : `<h2>Como app</h2><p class="sub">Ponla en tu pantalla de inicio y se abre como una app, con su icono${INST ? "." : ": en Android, en el menú del navegador elige “Agregar a pantalla principal”; en iPhone, en Safari toca Compartir y “Agregar a inicio”. La primera vez el icono te pide un código: está arriba."}</p>${INST ? `<div class="fila"><button class="boton" data-instala="1">Instalar BetMind NBA</button></div>` : ""}`);
}
const cuando = t => { const d = new Date(t), hoy = dLocal(d) === dLocal(Date.now()); return (hoy ? "hoy" : "el " + fcorta(d)) + " " + aLas(d); };
function vistaAvisos() {
  if (SRV) return vistaAvisosCompu();
  if (COMPU) return `<h2>Avisos al celular</h2><section class="tarjeta"><b>Tu compu no contestó.</b><p class="sub">Los avisos se prenden desde ella. Reintento solo en medio minuto.</p><div class="fila"><button class="boton" data-otra="1">Reintentar ahora</button></div></section>`;
  const a = guarda.get("avisos", null), L = (AVS && AVS.celulares) || [], mio = a && L.find(c => c.id === a.id), viva = a && AV.id === a.id;
  const rota = L.find(c => c.error), antes = guarda.get("avisos.antes", []), previo = L.find(c => c.id && antes.includes(c.id)), usados = L.filter(c => c.id).map(c => c.llave);
  const nombre = rota ? rota.llave : previo ? previo.llave : ["AVISOS", "AVISOS_2", "AVISOS_3"].find(n => !usados.includes(n)) || "AVISOS_3", cambia = !!(rota || previo);
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname), repo = m ? m[1] + "/" + location.pathname.split("/")[1] : "alexperezone01-maker/BetMind-NBA";
  const activar = (t = "Activar avisos en este celular") => `<div class="fila"><button class="boton lleno" data-avisos="activa" ${AV.ocupado ? "disabled" : ""}>${AV.ocupado ? "Activando…" : t}</button></div>`;
  let h = `<h2>Avisos al celular</h2>`;
  if (!AV.soporta) h += `<section class="tarjeta"><b>Este navegador no puede recibir avisos de la página.</b>
      <p class="sub">En iPhone hay que instalarla primero: ábrela en Safari, toca Compartir y luego “Agregar a inicio”. Después ábrela desde el icono nuevo y vuelve a esta pestaña.</p>
      <p class="sub">En Android funciona en Chrome sin instalar nada.</p></section>`;
  else if (Notification.permission === "denied" || AV.error === "bloqueado") h += `<section class="tarjeta"><b class="neg">Los avisos de esta página están bloqueados en este celular.</b>
      <p class="sub">Permítelos en los ajustes del navegador (el candado junto a la dirección, y luego Notificaciones) y vuelve a esta pestaña.</p></section>`;
  else if (AV.id === undefined) h += `<p class="vacio">Revisando este celular…</p>`;
  else if (!viva) h += `<section class="tarjeta">${a ? `<b class="neg">Este celular dejó de estar suscrito.</b><p class="sub">Pasa cuando se borran los datos del navegador. Actívalo de nuevo y cambia la llave en GitHub.</p>` : `<b>Entérate sin abrir la página.</b><p class="sub">Son dos pasos y se hacen una sola vez: activarlos aquí y guardar una llave en GitHub.</p>`}
      ${AV.error === "fallo" ? `<p class="neg">No se pudo activar. Revisa tu conexión e inténtalo otra vez.</p>` : ""}${activar(a ? "Activar de nuevo" : undefined)}</section>`;
  else if (!mio) h += `<section class="tarjeta"><div class="ceja"><span>Paso 2 de 2 · guardar la llave en GitHub</span></div>
      <p>Este celular ya está listo. Falta que GitHub tenga su llave para poder mandarle avisos.</p>
      ${rota ? `<p class="neg">La llave que está guardada como ${esc(rota.llave)} no se pudo leer. Cópiala completa y cámbiala.</p>` : ""}
      <ol class="lect"><li>Toca <b>Copiar la llave</b>.</li><li>Toca <b>Abrir GitHub</b>${cambia ? ` y en la lista toca el lápiz de <b>${nombre}</b>` : ""}.</li>
      <li>${cambia ? "Pega la llave y toca <b>Update secret</b>." : `En <b>Name</b> escribe <b>${nombre}</b>, en <b>Secret</b> pega la llave y toca <b>Add secret</b>.`}</li></ol>
      <div class="fila"><button class="boton lleno" data-avisos="copia">${AV.copiada ? "Llave copiada ✓" : "Copiar la llave"}</button><a class="boton" href="https://github.com/${esc(repo)}/settings/secrets/actions${cambia ? "" : "/new"}" target="_blank" rel="noopener">Abrir GitHub</a></div>
      ${AV.ver ? `<textarea class="llave" readonly rows="5" aria-label="La llave de este celular">${esc(a.llave)}</textarea><p class="sub">No se pudo copiar sola: mantén presionado el texto, elige “Seleccionar todo” y cópialo.</p>` : ""}
      <p class="sub">En la siguiente actualización (20 minutos como mucho) te llega un aviso de prueba y aquí dirá “Conectado”.</p>
      <p class="sub"><b>No pegues esa llave en ningún chat.</b> Se creó en este celular y solo sirve para mandarle avisos a él.</p>
      <div class="fila"><button class="enl" data-avisos="quita">Desactivar en este celular</button></div></section>`;
  else {
    const muerto = mio.cod === 404 || mio.cod === 410, fallo = mio.cod != null && !(mio.cod >= 200 && mio.cod < 300);
    h += `<section class="tarjeta ${muerto || (fallo && !mio.ok) ? "" : "dia"}"><div class="ceja"><span>Este celular</span><span class="pildora ${muerto ? "mal" : mio.ok ? "ok" : "prov"}">${muerto ? "Sin conexión" : mio.ok ? "Conectado" : "Casi listo"}</span></div>
      <p>${muerto ? "GitHub tiene la llave, pero el servicio de avisos dice que este celular ya no la usa. Actívalo de nuevo y cambia la llave."
        : mio.ok ? `Recibe avisos. El último salió ${cuando(mio.ok)}${fallo ? `; el intento de ${cuando(mio.t)} falló (código ${mio.cod || "sin respuesta"}).` : ""}`
        : fallo ? `GitHub ya tiene la llave, pero el aviso de prueba no salió (código ${mio.cod || "sin respuesta"}). Se intenta otra vez con el siguiente aviso.`
        : "GitHub ya tiene la llave. El aviso de prueba sale al terminar la siguiente actualización."}</p>
      ${muerto ? activar("Activar de nuevo") : `<p class="sub">Para mandarte uno de prueba: <a href="https://github.com/${esc(repo)}/actions/workflows/actualizar.yml" target="_blank" rel="noopener">abre la actualización en GitHub</a>, toca “Run workflow”, marca la casilla del aviso de prueba y córrela. Llega en un par de minutos.</p>`}<div class="fila"><button class="enl" data-avisos="quita">Desactivar en este celular</button></div></section>`;
  }
  const otros = L.filter(c => c.id && !(a && c.id === a.id));
  if (otros.length) h += `<p class="sub">GitHub tiene además ${otros.length === 1 ? "otro celular" : otros.length + " celulares más"}: ${otros.map(c => `${esc(c.llave)}${c.cod === 404 || c.cod === 410 ? " (ya no existe: borra ese secreto)" : c.ok ? " (último aviso " + cuando(c.ok) + ")" : ""}`).join(", ")}.</p>`;
  return h + `<h2>Qué avisa</h2><ul class="lect"><li><b>Pick nuevo:</b> la del día, Élite, el plan y Apertura, en cuanto se anotan.</li>
      <li><b>Resultado:</b> en cuanto termina el partido, y el cierre del día con las estrellas.</li>
      <li><b>Alertas</b> de un pick con dinero antes de su partido: si su jugador pasa a duda o a fuera, o si el mercado se enfría.</li></ul>
    <p class="sub">Salen al terminar cada actualización, cada 20 minutos. De 11 p.m. a 8 a.m. llegan sin sonido. Tocar el aviso abre la página.</p>`
    + (matchMedia("(display-mode: standalone)").matches || navigator.standalone ? "" : `<h2>Como app</h2><p class="sub">Ponla en tu pantalla de inicio y se abre como una app, con su icono${INST ? "." : ": en Android, en el menú del navegador elige “Agregar a pantalla principal”; en iPhone, en Safari toca Compartir y “Agregar a inicio”."}</p>${INST ? `<div class="fila"><button class="boton" data-instala="1">Instalar BetMind NBA</button></div>` : ""}`);
}

let NOV = [], D = null, PICKS = [], EX = null, ENT = [], COR = [], NC = null, EU = null, SIM = null, AS = null, TEM = null, SEM = [], NOC = [];
const E = { tab: "mejor", mj: "dia", partido: null, sub: "resumen", lado: "local", jug: null, stat: {}, hist: "resumen", mas: false, q: "", liga: "nba", tomando: null, hf: "todos", hn: {}, bc: "todas", orden: "rinde", ord: "pts", baja: null };
const TABS = [["mejor", "Mejor", "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"], ["partidos", "Partidos", "M4 6h16M4 12h16M4 18h16"], ["vivo", "Vivo", "M3 12h4l3-8 4 16 3-8h4"], ["jugadores", "Jugadores", "M12 12a4 4 0 100-8 4 4 0 000 8zm-7 8c0-3.3 3.1-6 7-6s7 2.7 7 6"], ["historial", "Historial", "M4 19V9m5 10V5m5 14v-7m5 7V8"]];

function camiseta(eq, t = 46) {      // playera de basquet, dibujada aqui: sin escudos ni archivos
  const c = "#" + (eq.color || "33405f"), a = "#" + (eq.color2 || "ffffff"), luz = h => { const n = parseInt(h.slice(1), 16) || 0; return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11; };
  const cu = "M16 4h4.5c.4 7 6.600 7 7 0H32c.4 7 2.800 11.500 7 13.500-1.200 8-1 17-.5 27h-29c.5-10 .7-19-.5-27 4.200-2 6.600-6.500 7-13.500z", letra = Math.abs(luz(c) - luz(a)) > 70 ? a : luz(c) > 150 ? "#111" : "#fff";
  return `<svg width="${t}" height="${t}" viewBox="0 0 48 48" aria-hidden="true"><path d="${cu}" fill="${c}"/><path d="M9 17.500c3.500 8 3.700 17 2.700 27H9.500c.5-10 .7-19-.5-27zM39 17.500c-3.500 8-3.700 17-2.700 27h2.200c-.5-10-.7-19 .5-27z" fill="${a}"/><path d="M27 4h5c.4 7 2.800 11.500 7 13.500-1.200 8-1 17-.5 27H29c3-14 1-28-2-40.500z" fill="#000" opacity=".16"/><path d="${cu}" fill="none" stroke="${a}" stroke-width="1.700" stroke-linejoin="round"/><path d="${cu}" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".6"/>${t >= 40 ? `<text x="24" y="31" text-anchor="middle" font-family="Saira Condensed,sans-serif" font-weight="800" font-size="${(eq.abr || "").length > 3 ? 9 : 11.5}" fill="${letra}">${esc(eq.abr)}</text>` : ""}</svg>`;
}
// los nombres que se dicen: «LAC @ IND» sale como «Pacers – Clippers», el de casa primero, igual que en futbol
const EQN = { ATL: "Hawks", BKN: "Nets", BOS: "Celtics", CHA: "Hornets", CHI: "Bulls", CLE: "Cavaliers", DAL: "Mavericks", DEN: "Nuggets", DET: "Pistons", GS: "Warriors", HOU: "Rockets", IND: "Pacers", LAC: "Clippers", LAL: "Lakers", MEM: "Grizzlies", MIA: "Heat", MIL: "Bucks", MIN: "Timberwolves", NO: "Pelicans", NY: "Knicks", OKC: "Thunder", ORL: "Magic", PHI: "76ers", PHX: "Suns", POR: "Trail Blazers", SA: "Spurs", SAC: "Kings", TOR: "Raptors", UTAH: "Jazz", WSH: "Wizards" };
const juegoN = j => { const m = /^(\S+) @ (\S+)$/.exec(j || ""); return m ? `${EQN[m[2]] || m[2]} – ${EQN[m[1]] || m[1]}` : String(j || ""); };
const realN = x => x.quien || !/^\d+-\d+$/.test(x.real) ? x.real : String(x.real).split("-").reverse().join("-");      // el marcador se guarda «visita-local»
const cuandoJ = i => (dLocal(i) === dLocal(Date.now()) ? "Hoy" : dia(i)) + ", " + hora(i);
const anillo = (p, t = 84) => `<span class="ani${p >= .7 ? "" : " m"}" style="--p:${(p * 100).toFixed(1)};--t:${t}px"><b class="num">${pct(p)}</b></span>`;
const circulo = (x, jugando) => x.estado === "gano" ? '<span class="cir si" role="img" aria-label="Entró">✓</span>' : x.estado === "perdio" ? '<span class="cir no" role="img" aria-label="Falló">✕</span>' : x.estado === "nula" ? '<span class="cir nu" role="img" aria-label="No cuenta">–</span>' : `<span class="cir${jugando ? " va" : ""}" role="img" aria-label="${jugando ? "En juego" : "Por jugarse"}"></span>`;
const falta = i => { const m = Math.round((new Date(i) - Date.now()) / 6e4); return m <= 0 ? "" : m < 60 ? `Empieza en ${m} min` : m < 1440 ? `Empieza en ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `Empieza el ${dia(i)}`; };
const enPil = x => porJugar(x) && fase(x) === "antes" ? `<span class="en" data-en="${esc(x.inicio)}">${falta(x.inicio)}</span>` : estadoPick(x);
setInterval(() => { for (const e of document.querySelectorAll("[data-en]")) e.textContent = falta(e.dataset.en) || "Ya empezó"; }, 20000);
// los dos equipos frente a frente, con la hora o el marcador en medio
function duelo(p, t = 62, pie) {
  const m = tanteo(p), e = x => `<div class="eq">${camiseta(x, t)}<b>${esc(x.corto)}</b><small>${esc(x.record || "")}</small></div>`;
  return `<div class="juego duelo">${e(p.local)}<div class="medio">${m.hay ? `<span class="num marca2">${m.l}<i>-</i>${m.v}</span><small>${esc(m.det)}</small>` : p.estado === "pre" && !p.caido && m.e === "pre" ? `<span class="num">${hora(p.inicio)}</span><small>${dLocal(p.inicio) === dLocal(Date.now()) ? "Hoy" : dia(p.inicio)}</small>` : medio(p, "")}${pie ? `<small>${pie}</small>` : ""}</div>${e(p.visita)}</div>`;
}
function ganaBarra(p) {      // quien gana el partido, segun el numero que usa la pagina
  const l = p.pLocal && p.pLocal.p; if (l == null) return "";
  return `<div class="gana"><div class="sub">${tanteo(p).e === "pre" ? "Quién gana el partido" : "Lo que se esperaba"}</div><div class="gb"><i style="flex:${l}"></i><i class="b" style="flex:${1 - l}"></i></div><div class="gt"><span><b class="num">${pct(l)}</b>${esc(p.local.corto)}</span><span><b class="num">${100 - Math.round(l * 100)}%</b>${esc(p.visita.corto)}</span></div></div>`;
}
// los ultimos 10 de un pick, a la vista
function ult10(x, p) {
  const j = p && x.quien ? p.jugadores.find(k => k.id === x.quien) : null; if (!j || x.linea == null || !j.ult || !j.ult.length) return "";
  return `<div class="u10">${diez(j, x.tipo, x.linea, x.lado, n => `<b class="num pos">${n} de ${j.ult.length}</b> Sus últimos partidos: verde si se cumplió`)}</div>`;
}
function diez(j, t, linea, lado, dice) {
  const v = j.ult.map(u => val(u, t)), mx = Math.max(linea * 1.25, ...v, 1), pasa = x => lado === "llega" ? x >= linea : lado === "menos" ? x < linea : x > linea;
  return `<div class="sub">${dice(v.filter(pasa).length)}</div><div class="barras"><s style="bottom:calc(18px + (100% - 18px)*${(linea / mx).toFixed(3)})"></s>${v.map(x => `<div class="${pasa(x) ? "si" : ""}"><i style="height:calc((100% - 18px)*${(x / mx).toFixed(3)})"></i><span>${x}</span></div>`).join("")}</div>`;
}
// cuanto lleva un pick mientras se juega: un cuadrito por cada punto, rebote o lo que pida
const UNO = { pts: "punto", reb: "rebote", ast: "asistencia", tpm: "triple", rob: "robo", tap: "tapón", per: "pérdida" };
function avance(x) {
  const v = V.sb && x.linea != null && vivoDe(x); if (!v || v.va == null) return "";
  const menos = x.lado === "menos", d = x.lado === "llega" ? Math.ceil(x.linea) : Math.floor(x.linea) + 1, va = v.va, fin = V.sb[x.partido].estado === "post", q = d - va, u = x.quien ? (va === 1 && UNO[x.tipo]) || NOM[x.tipo] || "" : "puntos";
  const cl = v.bien === true ? "ok" : v.bien === false ? "mal" : menos && q > Math.max(1, d * .25) ? "ok" : "me";
  const der = v.bien === true ? (menos ? "Entró" : "Ya entró") : v.bien === false ? (menos ? "Se pasó: falló" : `Falló: ${q === 1 ? "le faltó 1" : "le faltaron " + q}`) : fin ? "Por anotar" : `${q === 1 ? "Falta 1" : "Faltan " + q} para ${menos ? "perder" : "entrar"}`;
  const bar = d <= 15 ? `<div class="av ${cl}">${Array.from({ length: d }, (_, i) => `<i class="${i < va ? "x" : menos && i === d - 1 && v.bien == null ? "p" : ""}"></i>`).join("")}</div>` : `<div class="av una ${cl}"><i class="x" style="flex:${Math.min(va, d)}"></i><i style="flex:${Math.max(0, d - va)}"></i></div>`;
  return `<div class="avz">${bar}<div class="avt"><span>${va} ${u}</span><b class="${cl === "ok" ? "pos" : cl === "mal" ? "neg" : "oro"}">${der}</b></div>${v.nota ? `<div class="sub">${v.nota}</div>` : ""}</div>`;
}
const partidoDe = id => D.partidos.find(p => p.id === id);
function jugadorDe(pid) { for (const p of D.partidos) { const j = p.jugadores.find(j => j.id === pid); if (j) return [p, j]; } return [null, null]; }

function barras(j, t, linea, lado) {
  const llega = lado === "llega";
  return `<div class="u10">${diez(j, t, linea, lado, n => `En sus últimos ${j.ult.length} ${llega ? `llegó a ${linea}` : lado === "menos" ? `se quedó abajo de ${linea}` : `pasó de ${linea}`} en <b class="num" style="color:var(--texto)">${n}</b>. Ojo: una racha sola dice poco; manda el porcentaje.`)}</div>`;
}
function calc(id, p) {
  const v = guarda.get("cuota." + id, "");
  const k = guarda.get("casa." + id, guarda.get("casa", "Caliente"));
  return `<div class="calc"><label for="c_${id}" style="font-size:13px;font-weight:700">¿Cuánto paga</label><select id="k_${id}" data-casa="${id}" aria-label="Tu casa">${CASAS.map(c => `<option${c === k ? " selected" : ""}>${c}</option>`).join("")}</select><span style="font-size:13px;font-weight:700">?</span><input id="c_${id}" inputmode="decimal" placeholder="1.50" value="${esc(v)}" data-calc="${id}" data-p="${p}"><output id="o_${id}">${veredicto(v, p)}</output></div>`;
}
function veredicto(v, p) {
  const c = parseFloat(String(v).replace(",", "."));
  const desde = cu(conviene(p)), justa = cu(empata(p));
  if (!c || c < 1.01) return `Empatas con <b class="num">${justa}</b>. Conviene desde <b class="num">${desde}</b>.`;
  const e = p * c - 1;
  return e >= 0.02 ? `<b class="pos">Conviene: ${vent(e)}</b> a la larga.` : e >= 0 ? `Paga lo justo (${vent(e)}). Conviene desde <b class="num">${desde}</b>.` : `<b class="neg">No conviene: ${vent(e)}</b>. Pide <b class="num">${desde}</b> o más.`;
}
// lo que cree el mercado ahora del pick, y si se enfrio (bajo 3 puntos o mas desde que se anoto). Misma regla que BetMind futbol.
const pAhora = x => x.cierreP != null ? Math.min(x.p, x.p + x.cierreP - x.casa) : x.p;
const porJugar = x => x.estado === "pendiente" && new Date(x.inicio) > new Date();
const frio = x => porJugar(x) && x.cierreP != null && x.casa - x.cierreP >= 0.0295;
const friaTxt = x => frio(x) ? ` · <b style="color:var(--ambar)">se enfrió</b> (${pct(x.casa)} → ${pct(x.cierreP)})` : "";      // para los renglones
const frioNota = x => frio(x) ? `<div class="nota" style="border-color:var(--ambar)"><b style="color:var(--ambar)">Se enfrió.</b> El mercado le daba ${pct(x.casa)} cuando se anotó y ahora ${pct(x.cierreP)}${x.lineaHoy != null ? `, con la línea en ${movida(x)}` : ""}. El pick no se cambia: queda así en el historial.</div>` : "";
// «Ver otra»: la que hoy cumple lo de la del dia al precio de ahora, por si la anotada ya bajo. No cambia el pick anotado ni entra al historial.
const otraDia = x => { const L = (D.cerca || []).filter(c => c.txt !== x.txt && (!x.quien || c.quien !== x.quien) && new Date(c.inicio) > new Date()); return { si: L.filter(c => c.cuota >= conviene(c.p))[0], casi: L[0] }; };
function otraHtml(x) {
  if (!E.cambio || !porJugar(x)) return "";
  const { si, casi } = otraDia(x), c = si || casi, donde = c && `${esc(juegoN(c.juego))}, ${dia(c.inicio)} ${hora(c.inicio)}`;
  const pie = `<div class="sub" style="margin-top:6px">Con el precio de referencia que había ${aLas(D.generado)} · El pick anotado no se cambia y la otra no entra al historial.</div>`;
  if (si) return `<div class="nota"><b>Otra que sí conviene ahora: ${esc(si.txt)}</b><br>Paga <b class="num">${cu(si.cuota)}</b> · ${pct(si.p)} de acierto · vale desde <b class="num">${cu(conviene(si.p))}</b><br>${donde}${pie}</div>`;
  return `<div class="nota"><b>Ahora no hay otra que convenga.</b> ${casi ? `La más cercana es ${esc(casi.txt)} (${donde}): paga <b class="num">${cu(casi.cuota)}</b> y tendría que pagar <b class="num">${cu(conviene(casi.p))}</b>. ` : ""}Si tu casa no llega al precio, lo mejor es dejarla pasar.${pie}</div>`;
}
// "menos de 1.5" se explica con el numero con el que falla
const fallaCon = x => x.lado === "menos" && x.linea != null ? `Falla con ${Math.floor(x.linea) + 1}` : "";
const falla = x => fallaCon(x) ? " · " + fallaCon(x).toLowerCase() : "";
function conDinero(x) {
  if (!porJugar(x)) return "";
  const pide = conviene(pAhora(x)), mia = tomada(x), hoyP = x.p - pAhora(x) >= 0.01 ? ` con el ${pct(pAhora(x))} que le da ahora el mercado` : "";
  const v1 = x.otra && x.otra.visto, viejo1 = v1 && Date.now() - new Date(v1) > 30 * 60000;      // 1xBet se lee pocas veces al dia: se dice de cuando es su precio
  const filas = Object.entries(x.precios || {}).map(([c, q]) => ({ c, q, ref: /DraftKings/.test(c), hora: c === "1xBet" && v1 ? hora(v1) : "", viejo: c === "1xBet" && viejo1 }));
  if (mia) filas.push({ c: mia.casa, q: mia.cuota, tuya: true });
  const aviso = filas.some(f => f.c === "1xBet") ? ` <div class="sub">Comprueba el precio en tu app. 1xBet no tiene permiso vigente en la lista de la Segob.</div>` : "";
  if (filas.length >= 2) return `<b>Qué paga cada casa.</b> Vale la pena desde <b class="num">${cu(pide)}</b>${hoyP}.
    <table><tbody>${filas.sort((a, b) => b.q - a.q).map(f => `<tr><td>${esc(f.c)}${f.ref ? ' <span class="sub">· referencia, no es mexicana</span>' : f.tuya ? ' <span class="sub">· la tuya</span>' : f.hora ? ` <span class="sub">· precio de ${f.hora.startsWith("1:") ? "la" : "las"} ${f.hora}</span>` : ""}</td><td class="num ${f.q >= pide && !f.ref && !f.viejo ? "pos" : ""}">${cu(f.q)}</td><td>${f.ref ? "—" : f.viejo ? (f.q >= pide ? "Valía" : "No llegaba") : f.q >= pide ? '<b class="pos">Vale</b>' : "No llega"}</td></tr>`).join("")}</tbody></table>${aviso}`;
  if (x.lineaHoy != null) return `La casa de referencia ya movió la línea a <b class="num">${movida(x)}</b>. Si la tuya todavía tiene la de este pick, vale la pena desde <b class="num">${cu(pide)}</b>${hoyP}.`;
  const cayo = x.clase !== "geminis" && x.cierre != null && !precioViejo(x) && x.cierre * pAhora(x) < 1 && x.cuota - x.cierre >= 0.045 ? `<b style="color:var(--ambar)">Ya no conviene a ${cu(x.cierre)}.</b> ` : "";
  return cayo + `Solo valdría la pena si tu casa paga <b class="num">${cu(pide)}</b> o más${hoyP}. Con menos, es solo de práctica.`;
}
function lectHtml(x, siempre) {
  const le = x.estado === "pendiente" || siempre ? ((D.lecturas || {})[x.partido + "|" + x.txt] || x.lectura) : null;
  if (!le || !le.f || !le.f.length) return "";
  return `<ul class="lect">${le.f.map(t => `<li>${esc(t)}</li>`).join("")}</ul>${le.r ? `<div class="riesgo">${esc(le.r)}</div>` : ""}`;
}
function tomeNota(x) {
  const m = tomada(x); if (!m) return "";
  const mo = m.monto || 0, q = miCuota(m, x), menos = q < m.cuota ? ` Se anuló ${plural(x.patas.filter(z => z.estado === "nula").length, "pata", "patas")}: tu cuota baja a cerca de <b class="num">${cu(q)}</b>.` : "";
  let fin;
  if (x.estado === "gano") fin = ` <b class="pos">Ganaste ${mo ? "$" + Math.round((q - 1) * mo).toLocaleString("es-MX") : vent(q - 1) + " de lo apostado"}.</b>`;
  else if (x.estado === "perdio") fin = ` <b class="neg">Perdiste ${mo ? "$" + mo.toLocaleString("es-MX") : "lo apostado"}.</b>`;
  else if (x.estado === "nula") fin = " Anulada: te devuelven lo apostado.";
  else { const e = pAhora(x) * q - 1; fin = e >= 0.02 ? ` A ese precio <b class="pos">vale la pena: ${vent(e)}</b> a la larga.` : e >= 0 ? ` A ese precio queda justo: ${vent(e)} a la larga, menos del 2% que pide BetMind.` : ` A ese precio <b class="neg">cuesta ${vent(e)}</b> a la larga.`; }
  return `<div class="nota mia"><b>La tomaste</b> en ${esc(m.casa)} a <b class="num">${cu(m.cuota)}</b>${mo ? " con $" + mo.toLocaleString("es-MX") : ""}.${x.estado === "nula" ? "" : menos}${fin} <button class="enl" data-quita="${esc(clave(x))}">Quitar</button></div>`;
}
const tomeBoton = x => ((x.clase === "geminis" || x.clase === "lucky") && !x.patas) || tomada(x) || E.tomando === clave(x) ? "" : `<button class="boton" data-tome="${esc(clave(x))}">La tomé</button>`;
function tomeForm(x) {
  const k = clave(x); if (tomada(x) || E.tomando !== k) return "";
  const casa = guarda.get("casa", "Caliente");
  return `<div class="calc"><select class="mc" aria-label="Tu casa">${CASAS.map(c => `<option${c === casa ? " selected" : ""}>${c}</option>`).join("")}</select>
    <input class="mq" inputmode="decimal" placeholder="Cuota" aria-label="La cuota a la que la tomaste">
    <input class="mm" inputmode="numeric" placeholder="$ monto" aria-label="Cuánto apostaste (opcional)" value="${esc(guarda.get("monto", ""))}">
    <button class="boton lleno" data-guarda="${esc(k)}">Guardar</button><button class="boton" data-tome="">Cancelar</button>
    <output class="sub" style="flex-basis:100%">Anota tu casa y ${x.patas ? "lo que te pagan todas juntas" : "la cuota a la que entraste"}. El monto es opcional. ${SRV ? "Se guarda en tu compu." : "Se guarda solo en este celular."}</output></div>`;
}
function saldoMio() {
  let n = 0, g = 0, pend = 0, gan = 0, apo = 0, sc = 0, sinMonto = false;
  for (const [k, m] of Object.entries(MIAS())) {
    const x = laDe(k), e = x ? x.estado : "pendiente", mo = m.monto || 100;
    if (e === "gano" || e === "perdio") { n++; apo += mo; sc += m.cuota; if (!m.monto) sinMonto = true; if (e === "gano") { g++; gan += (miCuota(m, x) - 1) * mo; } else gan -= mo; }
    else if (e === "pendiente") pend++;
  }
  return { n, g, pend, gan, apo, cm: n ? sc / n : null, sinMonto };
}
function novedad() {
  const n = NOV[0]; if (!n || guarda.get("nov", "") === n.id) return "";
  return `<details class="nove"><summary><span>Novedad</span><b>${esc(n.t)}</b></summary><p class="sub">${esc(n.txt)}</p><button class="boton" data-nov="${esc(n.id)}">Entendido</button></details>`;
}
// en que va el partido de un pick sin calificar: lo mas avanzado que se sabe por el marcador en vivo o por los datos; si no, por la hora
function fase(x) {
  const e = [V.sb && V.sb[x.partido], partidoDe(x.partido)].map(g => (g && g.estado) || ""), pasa = Date.now() - new Date(x.inicio);
  return e.includes("post") ? "fin" : e.includes("in") ? "juego" : pasa < 0 ? "antes" : pasa > 4 * 36e5 ? "fin" : "juego";
}
function estadoPick(x) {
  if (x.estado === "pendiente" && !x.revisada) { const f = fase(x); if (f !== "antes") return f === "juego" ? `<span class="pildora prac">En juego</span>` : `<span class="pildora prov">Por anotar</span>`; }
  return x.estado === "gano" ? `<span class="pildora ok">Entró</span>` : x.estado === "perdio" ? `<span class="pildora mal">Falló</span>` : x.estado === "nula" ? `<span class="pildora gris">Anulada</span>` : x.revisada ? `<span class="pildora prac">${esc(x.etiqueta || "Revisada")}</span>` : `<span class="pildora prov">Por jugarse</span>`;
}
function marcador(clase) {
  const r = PICKS.filter(x => x.clase === clase), t = r.filter(x => x.estado === "gano" || x.estado === "perdio"), g = t.filter(x => x.estado === "gano");
  const saldo = t.reduce((a, x) => a + (x.estado === "gano" ? (x.cuota - 1) : -1) * (x.monto || 100), 0);
  return { n: t.length, g: g.length, saldo, pend: r.filter(x => x.estado === "pendiente").length, nulas: r.filter(x => x.estado === "nula").length, esp: t.length ? t.reduce((a, x) => a + x.p, 0) / t.length : null };
}

// marcador completo: rendimiento por cada $100, cuota media y peor racha (las estrellas cuentan $100 parejo para poder compararlas)
function balance(clase) {
  const t = PICKS.filter(x => x.clase === clase && (x.estado === "gano" || x.estado === "perdio")).sort((a, b) => a.inicio < b.inicio ? -1 : 1);
  if (!t.length) return `<p class="sub">El rendimiento, la cuota media y la peor racha salen cuando termine el primero.</p>`;
  let r = 0, peor = 0, gan = 0;
  for (const x of t) { const g = x.estado === "gano"; r = g ? 0 : r + 1; peor = Math.max(peor, r); gan += g ? x.cuota - 1 : -1; }
  const cm = t.reduce((a, x) => a + x.cuota, 0) / t.length, pide = t.length / t.reduce((a, x) => a + x.cuota, 0), g = t.filter(x => x.estado === "gano").length, esp = t.reduce((a, x) => a + x.p, 0) / t.length;
  return `<section class="tarjeta bal"><div class="hpk"><span class="ani${g / t.length >= pide ? "" : " m"}" style="--p:${g / t.length * 100};--t:84px"><b class="num">${pct(g / t.length)}</b></span><div><b class="bt">Entraron ${g} de ${t.length}</b><small>Se esperaba ${pct(esp)}</small><small>Rendimiento <b class="num ${t.length < 5 ? "" : clsV(gan)}">${vent(gan / t.length)}</b>${t.length < 5 ? " · muy pocos" : ""}</small></div></div>
    <div class="pts">${t.slice(-12).map(x => circulo(x)).join("")}</div>
    <p class="sub">Cuota media ${cu(cm)} · peor racha ${peor}. A esa cuota hay que acertar cerca de ${pct(pide)} para no perder. ${t.length < 100 ? `Van ${t.length}: con menos de 100 todavía puede ser suerte.` : ""}</p></section>`;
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
  if (x.motivo === "aplazado") return "El partido no se jugó ese día: el pick se anula y no cuenta.";
  if (x.estado === "nula") return x.quien ? "No jugó: el pick no cuenta." : "Quedó exacto en la línea: no cuenta.";
  if (!x.quien) return x.real != null ? `Terminó ${esc(realN(x))}.` : "";
  const pide = x.lado === "llega" ? `${x.linea} o más` : `${x.lado === "mas" ? "más" : "menos"} de ${x.linea}`;
  let t = `Hizo <b class="num">${x.real}</b> (pedía ${pide}).`;
  if (x.minReal != null) t += ` Jugó ${x.minReal} min${x.minE ? `; se esperaban ${Math.round(x.minE)}` : ""}.`;
  if (x.estado === "perdio") t += porMin(x) ? " Falló porque jugó bastante menos de lo esperado." : x.lado === "menos" ? " Tuvo sus minutos y se pasó." : " Tuvo sus minutos y no llegó.";
  if (x.corregido != null) t += ` Al día siguiente la NBA corrigió el dato a <b class="num">${x.corregido}</b>; el resultado se queda como estaba, porque las casas pagan con lo que decía la hoja al terminar.`;
  return t + " El modelo ya cuenta este partido para lo que sigue.";
}
// el ultimo precio visto ya no es de ahora: la casa quito la linea (o el jugador esta en duda) y no se ha vuelto a ver
const precioViejo = x => !!x.cierreVisto && Date.now() - new Date(x.cierreVisto) > 75 * 6e4;
function cierreTxt(x) {
  if (x.cierre == null) return "";
  const fin = new Date(x.inicio) <= new Date(), d = x.cuota - x.cierre, viejo = !fin && precioViejo(x);
  const v = Math.abs(d) < 0.025 ? "casi igual" : d > 0 ? `<b class="pos">entraste a mejor precio</b>` : `<b class="neg">${fin || viejo ? "después pagó más" : "por ahora paga más"}</b>`;
  // la casa movio la linea: el precio de la tuya se calcula con la de ahora
  if (x.lineaHoy != null) return `Entraste a <b class="num">${cu(x.cuota)}</b>. La casa ${fin ? "cerró con la línea en" : viejo ? aLas(x.cierreVisto) + " tenía la línea en" : "ya movió la línea a"} <b class="num">${movida(x)}</b>: la tuya ${fin || viejo ? "valía" : "hoy pagaría"} cerca de <b class="num">${cu(x.cierre)}</b>, ${v}.`;
  if (x.est) return `Entraste a <b class="num">${cu(x.cuota)}</b>. La casa ya no publica ese escalón; por su línea, ${fin || viejo ? "valía" : "hoy pagaría"} cerca de <b class="num">${cu(x.cierre)}</b>: ${v}.`;
  return `Entraste a <b class="num">${cu(x.cuota)}</b>, ${fin ? "cerró en" : viejo ? aLas(x.cierreVisto) + " pagaba" : "ahora paga"} <b class="num">${cu(x.cierre)}</b>: ${v}.${viejo ? " Desde entonces la casa no lo publica." : ""}`;
}
// lo mismo en corto, para los renglones
const precioTxt = x => x.lineaHoy != null ? ` · la línea ${porJugar(x) ? "va" : "cerró"} en ${movida(x)}` : x.cierre == null || x.est || Math.abs(x.cierre - x.cuota) < 0.005 ? "" : (!porJugar(x) ? " · cerró en " : precioViejo(x) ? ` · ${aLas(x.cierreVisto)} pagaba ` : " · ahora paga ") + cu(x.cierre);
const enVivo = L => L.some(x => x.estado === "pendiente" && fase(x) === "juego") ? `<button class="boton lleno" data-tab="vivo">Ver en vivo</button>` : "";
function tarjetaPick(x, clase) {
  const p = partidoDe(x.partido), elite = clase === "elite", ab = E.mas === clase, ya = x.estado === "gano" || x.estado === "perdio", nom = elite ? "Élite · cuota alta" : "La del día";      // su partido, no otro del mismo jugador
  if (ya && !ab) return `<section class="tarjeta chica ${elite ? "" : "dia "}${x.estado === "gano" ? "ok" : "mal"}">
    <div class="ceja"><span>${nom}</span>${estadoPick(x)}</div>
    <div class="pick" style="font-size:19px">${esc(x.txt)}</div>
    <div class="sub">${x.real != null ? `${x.quien ? "Hizo" : "Terminó"} <b style="color:var(--texto)">${esc(realN(x))}</b> · ` : ""}cuota ${cu(x.cuota)} · <b class="${x.estado === "gano" ? "pos" : "neg"}">${dinero(Math.round(x.estado === "gano" ? (x.cuota - 1) * (x.monto || 100) : -(x.monto || 100)))}</b> simulados</div>
    <div class="fila"><button class="boton" data-mas="${clase}">Ver detalle</button>${tomeBoton(x)}</div>${tomeForm(x)}</section>`;
  // lo que hay que saber antes de meterle dinero va a la vista: desde que cuota vale y cuanto paga ahora
  const pide = conviene(pAhora(x)), vale = porJugar(x) ? `<div class="vale"><span>Vale la pena desde <b class="num">${cu(pide)}</b></span>${x.cierre != null && x.lineaHoy == null && !precioViejo(x) ? `<span>Ahora paga <b class="num ${x.cierre >= pide ? "pos" : "neg"}">${cu(x.cierre)}</b></span>` : x.lineaHoy != null ? `<span>La línea va en <b class="num">${movida(x)}</b></span>` : ""}</div>` : "";
  const porque = !ab ? "" : `<div class="dentro2">${x.estado !== "pendiente" && x.lectura ? `<div class="sub"><b style="color:var(--texto)">Lo que se leía antes del partido</b></div>` : ""}${lectHtml(x, true)}
      ${cierreTxt(x) ? `<div class="sub" style="margin-top:8px">${cierreTxt(x)}</div>` : ""}${conDinero(x) ? `<div class="nota">${conDinero(x)}</div>` : ""}
      <div class="cifras"><div class="cifra"><b class="num">${pct(x.p)}</b><span>acierto</span></div><div class="cifra"><b class="num">${cu(x.cuota)}</b><span>cuota</span></div><div class="cifra"><b class="num">${cu(empata(x.p))}</b><span>empata en</span></div><div class="cifra"><b class="num ${clsV(x.ventaja)}">${vent(x.ventaja)}</b><span>ventaja</span></div></div>
      ${x.nota ? `<div class="nota">${esc(x.nota)}</div>` : ""}
      <div class="sub" style="margin-top:12px">BetMind ${pct(x.p)} · la casa cree ${pct(x.casa)} · el modelo solo ${pct(x.modelo)}</div><div class="barra2"><i style="width:${x.p * 100}%"></i><u style="left:${x.casa * 100}%" title="lo que cree la casa"></u></div>
      <div class="sub">La raya blanca es lo que cree la casa. BetMind se queda cerca de ella porque en el examen la casa predijo mejor que el modelo solo.</div>
      ${porJugar(x) ? calc(clase + x.fecha, pAhora(x)) : ""}
      <div class="sub pie">Anotada ${dLocal(x.sello) === dLocal(x.inicio) ? aLas(x.sello) : "el " + fcorta(x.sello) + " " + aLas(x.sello)} · precio de ${esc((x.casaDe || "DraftKings").replace(" (referencia)", ""))}${/DraftKings/.test(x.casaDe || "DraftKings") ? ", de referencia (no es casa mexicana)" : ""}</div></div>`;
  return `<section class="tarjeta ${elite ? "elite" : "dia"}">
    <div class="ceja"><span>${nom}</span>${ab && ya ? estadoPick(x) : enPil(x)}</div>
    ${p && !elite ? duelo(p) : ""}
    <div class="hpk"><div><div class="pick">${esc(x.txt)}</div><div class="cuo"><b class="num">${cu(x.cuota)}</b> cuota anotada</div>${fallaCon(x) ? `<div class="sub">${fallaCon(x)}</div>` : ""}${!p || elite ? `<div class="sub">${enJuego(x)}${cuandoJ(x.inicio)}</div>` : ""}</div>${anillo(x.p, elite ? 70 : 92)}</div>
    ${x.estado === "pendiente" ? avance(x) : ""}${revTxt(x) ? `<div class="nota">${revTxt(x)}</div>` : ""}${vale}${frioNota(x)}
    ${!elite || ab ? ult10(x, p) : ""}${p && !elite ? ganaBarra(p) : ""}
    ${tomeNota(x)}
    <div class="fila">${tomeBoton(x)}${enVivo([x])}${p ? `<button class="boton" data-abrir="${p.id}" data-jug="${x.quien || ""}">Abrir el partido</button>` : ""}${clase === "dia" && porJugar(x) ? `<button class="boton" data-cambio="1">${E.cambio ? "Cerrar" : "Ver otra"}</button>` : ""}</div>${tomeForm(x)}${clase === "dia" ? otraHtml(x) : ""}
    <button class="porque" data-mas="${clase}" aria-expanded="${ab}"><span>Por qué esta</span><i>${ab ? "Ver menos" : "Ver más"}</i></button>${porque}
  </section>`;
}

// el ultimo resultado de la del dia, cuando la nueva ya ocupa la tarjeta grande
// fallo por jugar bastante menos de lo esperado: a un «menos de» jugar poco le ayuda, ese no cuenta
const porMin = x => x.rev === "min" && x.lado !== "menos";
// la lectura de la noche (motor/noche.py): la escribe el motor en cuanto se califica el ultimo pick del dia
const VNOC = { ojo: ["Ojo", "prov"], rara: ["Noche rara", "prov"], "normal-mala": ["Mala, pero normal", "gris"], buena: ["Buena noche", "ok"], normal: ["Noche normal", "gris"] };
const tarjetaNoche = n => `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>Lectura de la noche · ${esc(n.dia || fcorta(n.fecha))}</span><span class="pildora ${(VNOC[n.ver] || VNOC.normal)[1]}">${(VNOC[n.ver] || VNOC.normal)[0]}</span></div><ul class="lect">${(n.txt || []).map(t => `<li>${esc(t)}</li>`).join("")}</ul></section>`;
// en la portada se queda la ultima tres dias: despues solo en Historial
const ultimaNoche = () => { const n = NOC[NOC.length - 1]; return n && n.hecho && Date.now() - new Date(n.hecho) < 3 * 864e5 ? tarjetaNoche(n) : ""; };
function laAnterior(x) {
  if (!x) return "";
  return `<div class="ant"><span class="sub">La anterior</span>${circulo(x)}<div><b>${esc(x.txt)}</b><small>${dia(x.inicio)} · ${enJuego(x)}cuota ${cu(x.cuota)}${hizo(x)}</small></div></div>`;
}
// ya empezaron todos los partidos de este dia: lo que no salio, ya no sale
const yaEmpezo = () => D.partidos.length > 0 && !D.partidos.some(p => !p.caido && p.estado === "pre" && new Date(p.inicio) > new Date());
// ---------- Apertura: su propia seccion ----------
const deA = (a, b) => pct(a) !== pct(b) ? `${pct(a)} → ${pct(b)}` : `${(a * 100).toFixed(1)}% → ${(b * 100).toFixed(1)}%`;      // si redondeados quedan iguales, con un decimal
const RUMBO = { 1: '<b class="pos">a favor</b>', "-1": '<b class="neg">en contra</b>' };
function filaApertura(x) {
  const fin = !porJugar(x), r = rumbo(x), pp = x.cierreP == null ? "" : r ? ` · el mercado ${fin ? "se movió" : "va"} ${RUMBO[r]} (${deA(x.casa, x.cierreP)})` : ` · el mercado ${fin ? "no se movió" : "sigue igual"}`;
  const [a, z] = partidoDe(x.partido) ? [`button class="hi" data-abrir="${x.partido}"`, "button"] : ['div class="hi"', "div"];      // el de otro dia ya no se puede abrir: aqui solo estan los partidos de este
  return `<${a}>${circulo(x, x.estado === "pendiente" && fase(x) !== "antes")}<span><b>${esc(x.txt)}</b><small>${enJuego(x)}${cuandoJ(x.inicio)}${falla(x)}${precioTxt(x)}${pp}${hizo(x)}</small></span><span class="num">${cu(x.cuota)}</span></${z}>`;
}
function cuentaApertura() {
  const L = PICKS.filter(x => x.clase === "apertura"), t = L.filter(x => x.estado === "gano" || x.estado === "perdio"), g = t.filter(x => x.estado === "gano"), c = L.filter(x => !porJugar(x) && x.estado !== "nula" && x.cierreP != null);
  return { L, n: t.length, g: g.length, gan: g.reduce((a, x) => a + x.cuota, 0) - t.length, favor: c.filter(x => rumbo(x) > 0).length, contra: c.filter(x => rumbo(x) < 0).length, t };
}
const META_AP = 100;
function vistaApertura() {
  const C = cuentaApertura(), R = D.reglas.apertura, hoy = C.L.filter(x => x.fecha === D.fecha), antes = C.L.filter(x => x.fecha < D.fecha).reverse(), ver = E.hn.ap || 10, mov = C.favor + C.contra, T = TEM && TEM.apertura;
  const lado = (k, n) => { const t = C.t.filter(x => x.lado === k), g = t.filter(x => x.estado === "gano"), v = g.reduce((a, x) => a + x.cuota, 0) - t.length, m = t.filter(x => rumbo(x)); return `<tr><td>${n}</td><td class="num">${t.length}</td><td class="num">${t.length ? pct(g.length / t.length) : "—"}</td><td class="num ${t.length ? clsV(v) : ""}">${t.length ? vent(v / t.length) : "—"}</td><td class="num">${m.length ? pct(m.filter(x => rumbo(x) > 0).length / m.length) : "—"}</td></tr>`; };
  const fila = (n, m) => m && m.n ? `<tr><td>${n}</td><td class="num">${m.n.toLocaleString("es-MX")}</td><td class="num">${pct(m.acierto)}</td><td class="num ${clsV(m.rinde)}">${vent(m.rinde)}</td><td class="num">${pct(m.favor)}</td></tr>` : "";
  return `<section class="tarjeta aper"><div class="ceja" style="color:var(--violeta)"><span>Apertura</span><span class="pildora prac">En observación</span></div>
      <p>Entra en cuanto la casa abre la línea de un jugador, si el modelo ve de ${Math.round(R.dif * 100)} a ${Math.round(R.difmax * 100)} puntos más que ella. La idea: que el mercado se mueva después hacia nosotros y ya tengamos el mejor precio.</p>
      <div class="cifras"><div class="cifra"><b class="num">${C.g} de ${C.n}</b><span>entraron</span></div><div class="cifra"><b class="num ${C.n ? clsV(C.gan) : ""}">${C.n ? vent(C.gan / C.n) : "—"}</b><span>rinde</span></div>
        <div class="cifra"><b class="num">${C.favor} de ${mov}</b><span>mercado a favor</span></div><div class="cifra"><b class="num ${C.n ? clsV(C.gan) : ""}">${C.n ? dinero(Math.round(C.gan * 100)) : "$0"}</b><span>con $100 c/u</span></div></div>
      <div class="barra2" style="margin-top:14px"><i style="width:${Math.min(100, C.n / META_AP * 100)}%"></i></div>
      <p class="sub">${C.n < META_AP ? `Van ${C.n} de ${META_AP} para decidir si entra con dinero.` : `Ya van ${C.n}: con ${META_AP} se decide si entra con dinero.`} El dinero de aquí es simulado y va aparte: no cuenta en el resto.</p></section>
    <h2>${D.partidos.length && dLocal(D.partidos[0].inicio) !== dLocal(Date.now()) ? "Las del " + fcorta(D.fecha) : "Las de hoy"}</h2>${hoy.length ? `<div class="lista his">${hoy.map(filaApertura).join("")}</div>` : `<p class="vacio">Todavía ninguna. Salen casi todas de noche, cuando la casa abre las líneas.</p>`}
    <p class="sub">Máximo ${R.max} al día: primero los “menos de”; de “más de” caben ${R.mas ?? R.max}. Solo jugadores de ${R.min}+ minutos y líneas que abrieron hace menos de ${R.ventana} minutos.</p>
    ${C.n ? `<h2>Cómo va cada lado</h2><div class="rueda"><table><thead><tr><th>Lado</th><th>Picks</th><th>Acierto</th><th>Rinde</th><th>A favor</th></tr></thead><tbody>${lado("menos", "Menos de")}${lado("mas", "Más de")}</tbody></table></div>` : ""}
    ${T && T.todas && T.todas.n ? `<h2>Lo que dijo la prueba</h2><section class="tarjeta rueda"><p>Con las líneas reales de esta temporada (del ${fcorta(TEM.desde)} al ${fcorta(TEM.hasta)}), entrando al precio con el que abrieron:</p>
      <table><thead><tr><th>Regla</th><th>Líneas</th><th>Acierto</th><th>Rinde</th><th>A favor</th></tr></thead><tbody>${fila("Como la de hoy", T.dia)}${fila("Todas", T.todas)}${fila("Solo “menos de”", T.menos)}${fila("Solo “más de”", T.mas)}</tbody></table>
      <p class="sub">Es la única pista que ha dejado dinero en las pruebas. Pero contra el precio de cierre, que es el juez más duro, todavía sale ${vent(T.dia && T.dia.n ? T.dia.cierre : T.todas.cierre)}: puede haber suerte. Y son precios de DraftKings, que no es tu casa: sirve si la tuya tarda en mover la línea.</p></section>` : ""}
    ${antes.length ? `<h2>Las anteriores</h2><div class="lista his">${antes.slice(0, ver).map(filaApertura).join("")}</div>${antes.length > ver ? `<button class="boton" data-hn="ap">Ver ${Math.min(20, antes.length - ver)} más (quedan ${antes.length - ver})</button>` : ""}` : ""}`;
}

// ---------- Geminis: su propia seccion ----------
const pilX2 = s => s.e === "gano" ? `<span class="pildora ok">${s.L.some(x => x.estado === "nula") ? "Entró la que quedaba" : "Entraron las dos"}</span>` : s.e === "perdio" ? `<span class="pildora mal">${s.L.filter(x => x.estado === "perdio").length > 1 ? "Fallaron las dos" : "Falló por una"}</span>` : s.e === "nula" ? `<span class="pildora gris">No cuenta</span>`
  : s.L.some(x => x.estado === "gano") ? `<span class="pildora prac">Falta una</span>` : s.L.some(x => fase(x) !== "antes") ? `<span class="pildora prac">En juego</span>` : `<span class="pildora prov">Por jugarse</span>`;
function cuentaGeminis() {
  const S = series(), t = S.filter(s => s.e === "gano" || s.e === "perdio"), g = t.filter(s => s.e === "gano"), patas = S.flatMap(s => s.L).filter(x => x.estado === "gano" || x.estado === "perdio");
  return { S, n: t.length, g: g.length, din: t.reduce((a, s) => a + dinX2(s), 0), una: t.filter(s => s.L.filter(x => x.estado === "perdio").length === 1 && s.L.some(x => x.estado === "gano")).length, patas: patas.length, pg: patas.filter(x => x.estado === "gano").length };
}
function tarjetaGeminis(s, chica) {
  const p = s.L.reduce((a, x) => a * x.p, 1), c = s.L.reduce((a, x) => a * x.cuota, 1), casa = (s.L[0].casaDe || "DraftKings"), J = junta(s), bot = enVivo(s.L) + tomeBoton(J), fin = s.e === "gano" || s.e === "perdio";
  return `${chica ? titulo("Géminis", "geminis") : ""}<section class="tarjeta gem"><div class="ceja"><span>${chica ? "Dos en una" : "Géminis · dos en una"}</span>${pilX2(s)}</div>
    <div class="hpk jun"><div><b class="num tot">${cu(c)}</b><div class="sub">las dos juntas: ${s.L.map(x => cu(x.cuota)).join(" por ")}</div></div><div class="ani2">${anillo(p, 72)}<small>de que entren las dos</small></div></div>
    <ol class="cad">${s.L.map((x, i) => `<li>${x.estado === "pendiente" ? `<span class="nod">${i + 1}</span>` : circulo(x)}<div><b>${esc(x.txt)}</b><small>${enJuego(x)}${cuandoJ(x.inicio)} · ${pct(x.p)}${falla(x)}${precioTxt(x)}${hizo(x)}</small>${x.estado === "pendiente" ? avance(x) : ""}${!chica && revTxt(x) ? `<div class="nota">${revTxt(x)}</div>` : ""}${!chica ? lectHtml(x) : ""}${frio(x) ? `<div class="sub"><b style="color:var(--ambar)">Se enfrió:</b> ${pct(x.casa)} → ${pct(x.cierreP)} según el mercado.</div>` : ""}
      ${!chica && partidoDe(x.partido) ? `<div class="fila"><button class="boton" data-abrir="${x.partido}" data-jug="${x.quien || ""}">Abrir el partido</button></div>` : ""}</div></li>`).join("")}</ol>
    <p class="sub">Tienen que entrar las dos. ${fin ? `<b class="${clsV(dinX2(s))}">${dinero(Math.round(dinX2(s)))}</b> simulados.` : `Empatas con <b class="num">${cu(empata(p))}</b>. Con $${MONTO_X2} simulados regresan $${Math.round(MONTO_X2 * s.paga)}.`} Precios de ${esc(casa)}${/DraftKings/.test(casa) ? " (referencia, no es casa mexicana)" : ""}.</p>${tomeNota(J)}${bot ? `<div class="fila">${bot}</div>` : ""}${tomeForm(J)}</section>`;
}
const titulo = (n, mj) => `<div class="tit"><h2>${n}</h2><button data-mj="${mj}" aria-label="Abrir ${n}">Ver todo</button></div>`;
function vistaGeminis() {
  const C = cuentaGeminis(), R = D.reglas.geminis || { junta: 2, pmin: .6, meta: .5 }, hoy = C.S.find(s => s.fecha === D.fecha), antes = C.S.filter(s => s.fecha < D.fecha).reverse(), ver = E.hn.gem || 10, T = TEM && TEM.geminis, W = D.espera || {};
  const media = C.S.length ? C.S.reduce((a, s) => a + s.L.reduce((b, x) => b * x.cuota, 1), 0) / C.S.length : R.junta;
  return (hoy ? tarjetaGeminis(hoy) : `<section class="tarjeta gem"><div class="ceja"><span>Géminis · dos en una</span><span class="pildora gris">${W.de && !W.listo ? "Esperando líneas" : "Hoy no hay"}</span></div><p class="sub">${W.de && !W.listo ? `Sale junto con la del día, cuando abran las líneas de jugadores: van ${W.con} de ${W.de} partidos.` : `Ninguna pareja cumple: dos de ${pct(R.pmin)} o más, de partidos distintos, que juntas paguen ${cu(R.junta)} o más.`}</p></section>`)
    + `<div class="cifras"><div class="cifra"><b class="num">${C.g} de ${C.n}</b><span>completas</span></div><div class="cifra"><b class="num ${C.n ? clsV(C.din) : ""}">${C.n ? dinero(Math.round(C.din)) : "$0"}</b><span>simulados</span></div><div class="cifra"><b class="num">${C.patas ? pct(C.pg / C.patas) : "—"}</b><span>cada una sola</span></div><div class="cifra"><b class="num">${C.una}</b><span>fallaron por una</span></div></div>
    <p class="sub">Para no perder hay que completar cerca de ${pct(1 / media)} de las veces. ${C.n < 100 ? `Van ${C.n}: con menos de 100 todavía puede ser suerte.` : ""}</p>
    <h2>Cómo funciona</h2><p class="sub">Una al día: las dos apuestas más probables de la noche, de partidos distintos y en la misma casa, que juntas pagan ${cu(R.junta)} o más. Cada una tiene ${pct(R.pmin)} o más. Si una se anula (no juega o se aplaza), sigue con la otra sola, como hace la casa. En tu web de fútbol va una hoy y otra mañana; aquí hay partidos de sobra, así que van las dos la misma noche.</p>
    ${T && T.dias ? `<h2>Lo que dijo la prueba</h2><p class="sub">En ${T.dias} noches de esta temporada se habrían completado ${T.g} (${pct(T.g / T.dias)}) a cuota media de ${cu(T.cuota)}: <b class="${clsV(T.rinde)}">${vent(T.rinde)}</b>. Por suerte puede salir arriba o abajo; según el mercado, lo normal es completar ${pct(T.dice)}. Por eso va solo con dinero simulado.</p>` : ""}
    ${antes.length ? `<h2>Las anteriores</h2><div class="lista">${antes.slice(0, ver).map(s => `<div class="renglon"><span class="t">${s.L.map(x => `${x.estado === "gano" ? "✅" : x.estado === "perdio" ? "❌" : x.estado === "nula" ? "➖" : "⏳"} ${esc(x.txt)}`).join("<br>")}</span>${pilX2(s)}<span class="d">${fcorta(s.fecha)} · juntas pagaban ${cu(s.L.reduce((a, x) => a * x.cuota, 1))}${s.e === "gano" || s.e === "perdio" ? ` · <b class="${clsV(dinX2(s))}">${dinero(Math.round(dinX2(s)))}</b>` : ""}</span></div>`).join("")}</div>${antes.length > ver ? `<button class="boton" data-hn="gem">Ver ${Math.min(20, antes.length - ver)} más (quedan ${antes.length - ver})</button>` : ""}` : ""}`;
}
// ---------- Lucky: una combinada por noche que paga 60 o mas (motor/lucky.py) ----------
const cuantas = (s, e) => s.L.filter(x => x.estado === e).length;
const pilLucky = s => s.e === "gano" ? `<span class="pildora ok">¡Entró!</span>` : s.e === "perdio" ? `<span class="pildora mal">Se cayó</span>` : s.e === "nula" ? `<span class="pildora gris">No cuenta</span>`
  : s.L.some(x => x.estado !== "pendiente" || fase(x) !== "antes") ? `<span class="pildora prac">Viva · van ${cuantas(s, "gano")} de ${s.L.length - cuantas(s, "nula")}</span>` : `<span class="pildora prov">Por jugarse</span>`;
function cuentaLucky() {
  const S = series("lucky"), t = S.filter(s => s.e === "gano" || s.e === "perdio"), P = S.flatMap(s => s.L).filter(x => x.estado === "gano" || x.estado === "perdio");
  return { S, n: t.length, g: t.filter(s => s.e === "gano").length, din: t.reduce((a, s) => a + dinX2(s), 0), patas: P.length, pg: P.filter(x => x.estado === "gano").length, mejor: t.map(s => [cuantas(s, "gano"), s.L.length - cuantas(s, "nula")]).sort((a, b) => a[1] - a[0] - (b[1] - b[0]) || b[1] - a[1])[0] };
}
const icoPata = x => x.estado === "gano" ? "✅" : x.estado === "perdio" ? "❌" : x.estado === "nula" ? "➖" : fase(x) === "antes" ? "⏳" : "🏀";
function pataLucky(x, i) {
  const [a, z] = partidoDe(x.partido) ? [`button class="pata" data-abrir="${x.partido}" data-jug="${x.quien || ""}"`, "button"] : ['div class="pata"', "div"], j = ((partidoDe(x.partido) || {}).jugadores || []).find(j => j.id === x.quien);
  return `<li>${x.estado === "pendiente" ? `<span class="nod">${i + 1}</span>` : circulo(x)}<${a}><b>${esc(x.txt)}</b><span class="num">${cu(x.cuota)}</span><small>${enJuego(x)}${cuandoJ(x.inicio)} · ${pct(x.p)}${falla(x)}${hizo(x)}${x.estado === "nula" ? " · no cuenta, las demás siguen" : x.estado === "pendiente" && fase(x) !== "antes" ? " · " + (fase(x) === "juego" ? "en juego" : "por anotar") : ""}${j && j.duda && porJugar(x) ? ` · <b class="neg">en duda</b>` : ""}${friaTxt(x)}</small></${z}>${x.estado === "pendiente" ? avance(x) : ""}</li>`;
}
function tarjetaLucky(s, chica) {
  const J = junta(s), p = s.L.reduce((a, x) => a * x.p, 1), c = s.L.reduce((a, x) => a * x.cuota, 1), nulas = cuantas(s, "nula"), paga = c * J.queda, uno = Math.round(1 / p), vivas = s.L.filter(x => x.estado === "pendiente"), casa = s.L[0].casaDe || "DraftKings", m = MONTO_LUCKY;
  const bot = (s.e === "pendiente" ? enVivo(s.L) : "") + tomeBoton(J);
  const como = s.e === "gano" ? `<b class="pos">Entraron todas: ${dinero(Math.round(dinX2(s)))} simulados.</b>` : s.e === "perdio" ? `${cuantas(s, "perdio") > 1 ? "Fallaron" : "Falló"} ${enLista(s.L.filter(x => x.estado === "perdio").map(x => esc(apellido(x))))}: ${cuantas(s, "gano")} de ${s.L.length - nulas} entraron${vivas.length ? ` y ${plural(vivas.length, "seguía", "seguían")} por jugarse` : ""}. <span style="white-space:nowrap">−$${m}</span> simulados.` : s.e === "nula" ? "Se anularon todas: no cuenta."
    : vivas.length < s.L.length ? `Ya entraron ${cuantas(s, "gano")} y ${plural(vivas.length, "falta", "faltan")}: ahora pasa <b class="num" style="color:var(--texto)">1 de cada ${Math.max(2, Math.round(1 / vivas.reduce((a, x) => a * pAhora(x), 1)))}</b> veces.` : `Tienen que entrar las ${s.L.length}. Pasa cerca de <b class="num" style="color:var(--texto)">1 de cada ${uno}</b> noches.`;
  return `${chica ? titulo("Lucky", "lucky") : ""}<section class="tarjeta luc"><div class="ceja"><span>${chica ? "Paga" : "Lucky · paga"} ${Math.round((D.reglas.lucky || {}).junta || 60)} o más</span>${pilLucky(s)}</div>
    <div class="paga"><b class="num"${s.e === "perdio" || s.e === "nula" ? ' style="color:var(--tenue)"' : ""}>${cu(paga)}</b><span class="sub">${plural(s.L.length, "apuesta", "apuestas")}, cada una de otro partido${nulas ? `<br>${plural(nulas, "se anuló", "se anularon")}: pagaba ${cu(c)}` : ""}</span></div><p class="sub" style="margin:0 0 8px">${como}</p>
    <ol class="cad">${s.L.map(pataLucky).join("")}</ol>
    ${chica ? "" : `<div class="cifras" style="grid-template-columns:repeat(3,1fr)"><div class="cifra"><b class="num">${(p * 100).toFixed(1)}%</b><span>de entrar</span></div><div class="cifra"><b class="num">${cu(empata(p))}</b><span>empatas con</span></div><div class="cifra"><b class="num ${s.e === "gano" || s.e === "perdio" ? clsV(dinX2(s)) : ""}">${s.e === "gano" || s.e === "perdio" ? dinero(Math.round(dinX2(s))) : "$" + Math.round(m * paga).toLocaleString("es-MX")}</b><span>${s.e === "gano" || s.e === "perdio" ? "simulados" : `si entra, con $${m}`}</span></div></div>
    ${s.e === "pendiente" ? `<div class="nota">Para que valga la pena con dinero tendría que pagar <b class="num">${cu(conviene(J.p))}</b> o más. Hay casas que suben lo que pagan las combinadas: cuenta ese extra antes de comparar.</div>` : ""}
    <p class="sub">Dinero simulado, con precios de ${esc(casa)}${/DraftKings/.test(casa) ? " (referencia, no es casa mexicana)" : ""}.</p>`}${tomeNota(J)}${bot ? `<div class="fila">${bot}</div>` : ""}${tomeForm(J)}</section>`;
}
function vistaLucky() {
  const C = cuentaLucky(), R = D.reglas.lucky || { junta: 60, cmin: 1.6, cmax: 2.6, min: 24, modelo: [.05], difmax: .15 }, hoy = C.S.find(s => s.fecha === D.fecha), antes = C.S.filter(s => s.fecha < D.fecha).reverse(), ver = E.hn.luc || 10, T = TEM && TEM.lucky, W = D.espera || {}, np = D.partidos.filter(p => !p.caido).length, acabo = yaEmpezo();
  const minimo = Math.ceil(Math.log(R.junta) / Math.log(R.cmax)), falta = np && np < minimo ? `Hoy no hay: con ${plural(np, "partido", "partidos")} no se llega a ${Math.round(R.junta)} sin meter apuestas demasiado difíciles. Hacen falta ${minimo} o más.` : acabo ? "Hoy no hubo: ninguna combinada cumplió antes de que empezaran los partidos." : W.de && !W.listo ? `Sale junto con la del día, cuando abran las líneas de jugadores: van ${W.con} de ${W.de} partidos.` : `Ninguna combinada cumple todavía. Si una cumple antes del partido, se anota sola.`;
  return (hoy ? tarjetaLucky(hoy) : `<section class="tarjeta luc"><div class="ceja"><span>Lucky · paga ${Math.round(R.junta)} o más</span><span class="pildora gris">${np && np < minimo ? "Hoy no hay" : acabo ? "No hubo" : W.de && !W.listo ? "Esperando líneas" : "Por ahora no hay"}</span></div><p class="sub">${falta}</p></section>`)
    + `<div class="cifras"><div class="cifra"><b class="num">${C.g} de ${C.n}</b><span>entraron</span></div><div class="cifra"><b class="num ${C.n ? clsV(C.din) : ""}">${C.n ? dinero(Math.round(C.din)) : "$0"}</b><span>simulados</span></div><div class="cifra"><b class="num">${C.patas ? pct(C.pg / C.patas) : "—"}</b><span>cada una sola</span></div><div class="cifra"><b class="num">${C.mejor ? C.mejor.join(" de ") : "—"}</b><span>la que más cerca</span></div></div>
    <p class="sub">Es de suerte: lo normal es que falle casi siempre y que pasen meses entre una y otra. Si un día le metes dinero, que sea poco y que no te duela perderlo.</p>
    <h2>Cómo se arma</h2><ul class="lect sub" style="margin-top:0"><li>Una por noche, cuando hay ${minimo} partidos o más. De todas las combinadas que pagan ${Math.round(R.junta)} o más, se queda la más probable.</li>
      <li>Una apuesta por partido, todas en la misma casa: “más de” o “menos de” de un jugador, a cuota de ${cu(R.cmin)} a ${cu(R.cmax)}. Con pocas y medianas la casa cobra menos que con muchas chiquitas.</li>
      <li>En cada una el modelo tiene que ver más que la casa, hasta ${Math.round(R.difmax * 100)} puntos. Con más diferencia, casi siempre es algo que el modelo no sabe.</li>
      <li>Si una se anula, sigue con las demás y paga menos, como hace la casa.</li></ul>
    ${T && T.noches ? `<h2>Lo que dijo la prueba</h2><p class="sub">Con esta regla, en ${T.noches} noches de esta temporada ${T.g === 1 ? "habría entrado una" : T.g ? `habrían entrado ${T.g}` : "no habría entrado ninguna"}; de sus ${T.patas} apuestas entraron ${T.pg} (${pct(T.pg / T.patas)}). Con una por noche no alcanza para saber si deja dinero, porque lo esperado es 1 de cada ${Math.round(1 / T.dice)}.</p>
      ${T.favor != null && T.contra != null ? `<p class="sub">Por eso se midieron también todas las combinadas de 5 que se podían armar. De cada $100 regresaron <b class="num ${clsV(T.favor - 1)}">$${Math.round(T.favor * 100)}</b> con el modelo a favor (${T.favorN} noches) y <b class="num ${clsV(T.contra - 1)}">$${Math.round(T.contra * 100)}</b> con el modelo en contra (${T.contraN}). Es buena señal, no una promesa: son pocas noches y puede haber suerte.</p>` : ""}` : ""}
    ${antes.length ? `<h2>Las anteriores</h2><div class="lista">${antes.slice(0, ver).map(s => `<details class="renglon" style="display:block"><summary style="display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:center;list-style:none;cursor:pointer"><span class="t">${fcorta(s.fecha)} · pagaba ${cu(s.L.reduce((a, x) => a * x.cuota, 1))}</span>${pilLucky(s)}<span class="d">${cuantas(s, "gano")} de ${s.L.length - cuantas(s, "nula")} entraron${s.e === "gano" || s.e === "perdio" ? ` · <b class="${clsV(dinX2(s))}">${dinero(Math.round(dinX2(s)))}</b>` : ""} · toca para verlas</span></summary><ol class="cad">${s.L.map(pataLucky).join("")}</ol></details>`).join("")}</div>${antes.length > ver ? `<button class="boton" data-hn="luc">Ver ${Math.min(20, antes.length - ver)} más (quedan ${antes.length - ver})</button>` : ""}` : ""}`;
}
const hizo = x => x.real == null ? "" : x.quien ? ` · hizo ${esc(x.real)}${x.minReal != null ? " en " + x.minReal + " min" : ""}` : ` · terminó ${esc(realN(x))}`;
const MJ = [["dia", "Hoy"], ["apertura", "Apertura"], ["geminis", "Géminis"], ["lucky", "Lucky"]];
function vistaMejor() {
  const sub = `<div class="tabs">${MJ.map(([k, n]) => `<button data-mj="${k}" aria-pressed="${E.mj === k}">${n}</button>`).join("")}</div>`;
  return sub + (E.mj === "apertura" ? vistaApertura() : E.mj === "geminis" ? vistaGeminis() : E.mj === "lucky" ? vistaLucky() : vistaHoy());
}
// arriba de todo: el tablero del dia. Lo que lleva dinero, un renglon cada cosa (Geminis y Lucky cuentan como una)
function tiraHoy(hoy) {
  const ico = e => e === "gano" ? "✅" : e === "perdio" ? "❌" : e === "nula" ? "➖" : "⏳", pick = x => apellido(x) + ": " + String(x.txt).split(": ").slice(1).join(": ");
  const U = hoy.filter(x => ["dia", "elite", "plan"].includes(x.clase)).sort((a, b) => Object.keys(CLASE).indexOf(a.clase) - Object.keys(CLASE).indexOf(b.clase)).map(x => ({ e: x.estado, n: CLASE[x.clase], t: pick(x), c: x.cuota, d: x.estado === "gano" ? (x.cuota - 1) * (x.monto || 0) : x.estado === "perdio" ? -(x.monto || 0) : 0 }));
  for (const [k, m] of [["geminis", 100], ["lucky", 20]]) { const s = series(k).find(s => s.fecha === D.fecha); if (s) U.push({ e: s.e, n: CLASE[k], mj: k, t: k === "lucky" ? `${s.L.filter(x => x.estado === "gano").length} de ${s.L.length} entraron` : s.L.map(apellido).join(" + "), c: s.L.reduce((a, x) => a * x.cuota, 1), d: s.e === "gano" ? m * (s.paga - 1) : s.e === "perdio" ? -m : 0 }); }
  if (!U.length) return "";
  const ya = U.filter(u => u.e === "gano" || u.e === "perdio"), g = ya.filter(u => u.e === "gano").length, din = Math.round(ya.reduce((a, u) => a + u.d, 0)), fal = U.filter(u => u.e === "pendiente").length;
  return `<section class="tablero"><div class="tb0"><b>${ya.length ? `Hoy · ${g} de ${ya.length} con dinero` : `Hoy · ${plural(U.length, "pick", "picks")} con dinero`}</b>${ya.length ? `<span class="num ${clsV(din)}">${dinero(din)}</span>` : ""}<small>${fal ? "faltan " + fal : "simulados"}</small></div>${U.map(u => `<div class="tb"><span>${ico(u.e)}</span><span class="tbn">${u.n}<small>${esc(u.t)}</small></span><span class="num">${cu(u.c)}</span><span class="num tbd ${u.d ? clsV(u.d) : ""}">${u.e === "gano" || u.e === "perdio" ? dinero(Math.round(u.d)) : "—"}</span></div>`).join("")}</section>`;
}
function vistaHoy() {
  const hoy = PICKS.filter(x => x.fecha === D.fecha), dias = PICKS.filter(x => x.clase === "dia"), ultDia = dias.slice(-1)[0], N = D.conteo.opciones;
  const deQue = D.partidos.length ? new Date(D.partidos[0].inicio).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }) : "";
  const ld = hoy.find(x => x.clase === "dia"), elite = hoy.find(x => x.clase === "elite"), plan = hoy.filter(x => x.clase === "plan");
  const md = marcador("dia"), mp = marcador("plan"), me = marcador("estrella"), mg = cuentaGeminis(), gem = mg.S.find(s => s.fecha === D.fecha);
  // W: en cuantos partidos ya abrieron las lineas de jugadores. La del dia se escoge entre todos, asi que espera a que abran
  const W = D.espera || { con: 0, de: 0, listo: true }, espera = W.de > 0 && !W.listo, van = `van ${W.con} de ${W.de} partidos`;
  const limite = W.limite ? punto(` Si alguno no abre, sale de todos modos ${dLocal(W.limite) === dLocal(Date.now()) ? "hoy" : "el " + fcorta(W.limite)} ${aLas(W.limite)}`) : "";
  const acabo = yaEmpezo(), sigue = !D.partidos.length ? "No hay partidos próximos." : acabo ? `Ya empezaron todos los partidos del ${deQue} y ninguna opción cumplió. La siguiente sale cuando terminen.` : espera ? `Se escoge entre todos los partidos del ${deQue}, así que espera a que la casa abra las líneas de jugadores: ${van}.${limite}` : `Revisé ${plural(N, "opción", "opciones")}${deQue ? " del " + deQue : ""} y ninguna cumple todavía. Si una cumple antes del partido, se anota sola.`;
  // la del dia por jugarse va grande y arriba de todo; el tablero sube cuando ya tiene resultado
  const grande = ld && ld.estado === "pendiente", tab = SINP ? "" : tiraHoy(hoy);
  let h = novedad() + (grande ? "" : tab);
  if (sinGuardar()) h += `<p class="nota" style="border-color:var(--ambar)"><b style="color:var(--ambar)">Falta guardar.</b> ${sinGuardar()}</p>`;
  h += SINP ? `<section class="tarjeta dia"><div class="ceja"><span>La del día</span><span class="pildora gris">Sin conexión</span></div><div class="pick">No pude leer los picks</div><p class="sub">Los partidos sí cargaron. Reintento solo en medio minuto; también puedes recargar la página.</p></section>`
    : ld ? tarjetaPick(ld, "dia") + laAnterior(dias.filter(x => x.fecha < D.fecha).slice(-1)[0])
    : ultDia ? tarjetaPick(ultDia, "dia") + `<p class="nota"><b>La siguiente.</b> ${sigue}</p>`
    : `<section class="tarjeta dia"><div class="ceja"><span>La del día</span><span class="pildora gris">${acabo ? "No hubo" : espera ? "Esperando líneas" : "Hoy no hay"}</span></div><div class="pick">${acabo ? "Ninguna opción cumplió" : espera ? "Todavía no abren todas las líneas" : "Ninguna opción cumple hoy"}</div><p class="sub">${sigue} Para ser la del día tiene que entrar entre 65% y 80%, pagar 1.40 o más y no costar más de 4% a la larga.${acabo ? "" : " Abajo está lo más cercano y el precio al que sí valdría."}</p></section>`;
  h += grande ? tab : "";
  h += SINP ? "" : ultimaNoche();
  h += `<div class="mini cuatro">
    <div class="cifra"><b class="num">${md.g} de ${md.n}</b><span>la del día<br><i class="nw ${clsV(md.saldo)}">${dinero(Math.round(md.saldo))}</i></span></div>
    <div class="cifra"><b class="num">${mp.g} de ${mp.n}</b><span>el plan<br><i class="nw ${clsV(mp.saldo)}">${dinero(Math.round(mp.saldo))}</i></span></div>
    <div class="cifra"><b class="num">${mg.g} de ${mg.n}</b><span>Géminis<br><i class="nw ${clsV(mg.din)}">${dinero(Math.round(mg.din))}</i></span></div>
    <div class="cifra"><b class="num">${me.g} de ${me.n}</b><span>⭐ estrellas</span></div></div>`;
  if ((SRV ? !mioCompu() && AV.id !== undefined : !COMPU && !guarda.get("avisos", null)) && !guarda.get("avisos.no", false)) h += `<div class="nota">🔔 Recibe un aviso en tu celular cuando salga la del día.<div class="fila" style="margin-top:6px"><button class="boton" data-ira="historial/avisos">Activar avisos</button><button class="enl" data-avisos="no">Ahora no</button></div></div>`;
  const sm = saldoMio();
  if (sm.n + sm.pend) h += `<p class="nota mia"><b>Tus apuestas:</b> ${sm.n ? `${sm.g} de ${sm.n} · <b class="${clsV(sm.gan)}">${dinero(Math.round(sm.gan))}</b>` : "ninguna terminada"}${sm.pend ? ` · ${plural(sm.pend, "pendiente", "pendientes")}` : ""}. El detalle está en Historial.</p>`;
  // mientras faltan lineas por abrir no se puede decir «hoy no hay»
  const pil = acabo ? "No hubo" : !N ? "Esperando líneas" : espera ? "Por ahora no hay" : "Hoy no hay", falta = acabo ? "" : !N ? "Todavía no abren las líneas. Si una opción cumple, se anota sola." : espera ? `Por ahora ninguna: ${van} con líneas de jugadores. Si una cumple, se anota sola.` : "";
  h += elite ? tarjetaPick(elite, "elite") : `<section class="tarjeta elite"><div class="ceja"><span>Élite · cuota alta</span><span class="pildora gris">${pil}</span></div><p class="sub" style="margin:8px 0 0">${falta ? falta + " Sale de Lucky: la más probable que pague 1.70 o más." : `Ninguna opción de cuota 1.70 o más ${acabo ? "tuvo" : "tiene"} al modelo a favor.`}</p></section>`;
  h += gem ? tarjetaGeminis(gem, true) : "";
  const luc = series("lucky").find(s => s.fecha === D.fecha); h += luc ? tarjetaLucky(luc, true) : "";
  h += vistaValor();
  h += `<h2>El plan · jugadores</h2>`;
  h += plan.length ? `<div class="lista">${plan.map(x => `<button class="renglon" data-abrir="${x.partido}"><span class="t">${esc(x.txt)}</span><span class="num">${cu(x.cuota)}</span><span class="d">${enJuego(x)}${dia(x.inicio)}, ${hora(x.inicio)} · ${pct(x.p)}${falla(x)} · ventaja ${vent(x.ventaja)} · $${x.monto} simulados${friaTxt(x) || precioTxt(x)} ${estadoPick(x)}</span></button>`).join("")}</div>`
    : `<p class="vacio">${falta ? falta + " El plan solo toma cuotas de 1.40 a 1.70 que paguen 2% o más sobre lo justo." : acabo ? "No hubo. El plan solo toma cuotas de 1.40 a 1.70 que paguen 2% o más sobre lo justo, y con el precio de la casa de referencia ninguna lo cumplió." : "Hoy no hay. El plan solo toma cuotas de 1.40 a 1.70 que paguen 2% o más sobre lo justo, y con el precio de la casa de referencia ninguna lo cumple. Puede cumplirlo tu casa: mira la lista de abajo."}</p>`;
  const ap = hoy.filter(x => x.clase === "apertura");
  h += `<h2>Apertura · en observación</h2>` + (ap.length && ap.every(x => x.estado !== "pendiente") && !E.apv ? `<div class="tb1"><span>${ap.map(x => x.estado === "gano" ? "✅" : x.estado === "perdio" ? "❌" : "➖").join(" ")}</span><b>${ap.filter(x => x.estado === "gano").length} de ${ap.filter(x => x.estado === "gano" || x.estado === "perdio").length} entraron</b><button class="enl" data-apv="1">Ver las ${ap.length}</button></div>` : ap.length ? `<div class="lista his">${ap.map(filaApertura).join("")}</div>`
    : acabo ? `<p class="vacio">No hubo ninguna.</p>` : `<p class="vacio">Todavía ninguna. Se anotan solas, sin dinero, cuando una línea acaba de abrir y el modelo ve de 10 a 20 puntos más que la apertura.</p>`) + `<div class="fila" style="margin-top:0"><button class="boton" data-mj="apertura">Abrir Apertura</button></div>`;
  if (plan.length || ap.length) h += `<p class="sub">Toca un pick para ver su lectura y anotar si lo tomaste.</p>`;
  // si una de estas ya es un pick de hoy, lleva el mismo porcentaje y el mismo «desde» que su tarjeta
  const deCasa = D.cerca.filter(c => new Date(c.inicio) > new Date()).map(c => { const x = hoy.filter(x => x.partido === c.partido && x.txt === c.txt).sort((a, b) => Object.keys(CLASE).indexOf(a.clase) - Object.keys(CLASE).indexOf(b.clase))[0], p = x ? pAhora(x) : c.p; return { ...c, p, desde: x ? conviene(p) : c.desde, ventaja: x ? p * c.cuota - 1 : c.ventaja, es: x ? { dia: " · es la del día", elite: " · es la Élite", plan: " · es del plan", geminis: " · es de Géminis", apertura: " · es de Apertura", estrella: " · es estrella" }[x.clase] || "" : "" }; });
  h += `<h2>Qué buscar en tu casa</h2>` + (acabo ? `<p class="vacio">Ya empezaron todos los partidos. Las opciones del siguiente día salen cuando terminen estos.</p>` : `<p class="sub">De las más probables, las mejor pagadas ${D.partidos.length && dLocal(D.partidos[0].inicio) !== dLocal(Date.now()) ? "del " + deQue : "de hoy"}. Si tu casa paga el precio de la derecha o más, ahí sí hay ventaja. Toca una para abrirla.</p><div class="lista his">${deCasa.map(c => `<button class="hi dos2" data-abrir="${c.partido}" data-jug="${c.quien || ""}"><span><b>${esc(c.txt)}</b><small>${enJuego(c)}entra ${pct(c.p)}${falla(c)} · ${/DraftKings/.test(c.casaDe || "DraftKings") ? "la referencia" : esc(c.casaDe)} paga ${cu(c.cuota)} (${vent(c.ventaja)})${c.es}</small></span><span class="num pos">${cu(c.desde)}+</span></button>`).join("") || `<p class="vacio">Sin opciones todavía.</p>`}</div>`);
  return h;
}

// tu casa paga de mas: lo que 1xBet pagaba arriba de lo justo cuando se leyo (dos veces al dia)
function vistaValor() {
  const V = D.valor; if (!V || !V.visto) return "";
  const L = (V.lista || []).filter(c => new Date(c.inicio) > new Date()), viejo = Date.now() - new Date(V.visto) > 30 * 6e4;
  return `<h2>Tu casa paga de más</h2>` + (L.length ? `<p class="sub">${viejo ? "Esto pagaba" : "Esto paga"} 1xBet ${aLas(V.visto)}, arriba de lo justo. ${viejo ? "Ya pudo cambiar: c" : "C"}ompruébalo en tu app y no entres por menos del precio de la derecha. 1xBet no tiene permiso vigente en la lista de la Segob.</p>
    <div class="lista">${L.map(c => `<button class="renglon" data-abrir="${c.partido}" data-jug="${c.quien || ""}"><span class="t">${esc(c.txt)}</span><span class="num pos">${cu(c.desde)}+</span><span class="d">${enJuego(c)}${hora(c.inicio)} · entra ${pct(c.p)}${falla(c)} · 1xBet ${viejo ? "pagaba" : "paga"} <b class="num pos">${cu(c.cuota)}</b> (${vent(c.ventaja)})</span></button>`).join("")}</div>`
    : `<p class="vacio">1xBet se leyó ${aLas(V.visto)}: de ${plural(V.miradas || 0, "opción", "opciones")}, ninguna ${(V.lista || []).length ? "por jugarse " : ""}pagaba de más.</p>`);
}

// ESPN dice en que va el partido en ingles: aqui se pasa al español
const CAIDO = /POSTPONED|CANCELED|CANCELLED|ABANDONED|FORFEIT/, CUARTO = ["", "1er cuarto", "2º cuarto", "3er cuarto", "4º cuarto"];
function detES(t) {
  t = String(t || "").trim(); let m;
  if (/^final\/\d*ot$/i.test(t)) return "Final, tiempo extra";
  if (/^halftime$/i.test(t)) return "Medio tiempo";
  if ((m = /^end of (\d)(st|nd|rd|th)$/i.exec(t))) return "Fin del " + (CUARTO[+m[1]] || "cuarto");
  if (/^end of \d*ot$/i.test(t)) return "Fin del tiempo extra";
  if ((m = /^([\d:.]+) - (\d)(st|nd|rd|th)$/i.exec(t))) return m[1] + " · " + (CUARTO[+m[2]] || "");
  if ((m = /^([\d:.]+) - \d*ot$/i.exec(t))) return m[1] + " · tiempo extra";
  return { postponed: "Aplazado", canceled: "Cancelado", cancelled: "Cancelado", delayed: "Retrasado", suspended: "Suspendido", abandoned: "Suspendido" }[t.toLowerCase()] || t;
}
const enQueVa = p => p.caido ? detES(p.detalle) === p.detalle ? "Aplazado" : detES(p.detalle) : p.estado === "pre" ? hora(p.inicio) : detES(p.detalle);
// el marcador mas avanzado que se conoce: el de la pestaña Vivo si se abrio, o el de los datos. Uno a medias solo se enseña si se acaba de leer: el de
// los datos puede tener 20 minutos, y el de Vivo se queda quieto en cuanto se sale de esa pestaña
const VA = { pre: 0, in: 1, post: 2 }, vivoFresco = () => !!V.leido && Date.now() - V.leido < 90000;
function tanteo(p) {
  const v = V.sb && V.sb[p.id], n = x => x == null || x === "" || isNaN(+x) ? null : +x;
  const m = v && !v.caido && v.estado !== "pre" && VA[v.estado] >= VA[p.estado] ? { e: v.estado, det: v.detalle, l: v.local, v: v.visita, viejo: !vivoFresco() } : { e: p.caido ? "pre" : p.estado, det: detES(p.detalle), l: n(p.local.pts), v: n(p.visita.pts), viejo: true };
  m.hay = m.l != null && m.v != null && m.l + m.v > 0 && (m.e === "post" || (m.e === "in" && !m.viejo)); return m;
}
// lo que va en medio de los dos equipos
function medio(p, abajo) {
  const m = tanteo(p);
  return m.hay ? `<span class="num marca2">${m.l}<i>-</i>${m.v}</span><small>${esc(m.det)}${abajo ? "<br>" + abajo : ""}</small>`
    : m.e === "in" ? `<span class="num">En juego</span><small>${V.falla ? "ESPN no contestó" : vivoFresco() ? "sin marcador por ahora" : "leyendo el marcador…"}</small>` : `<span class="num">${esc(enQueVa(p))}</span>${abajo ? `<small>${abajo}</small>` : ""}`;
}
// ya terminado: quien cubrio el handicap y si fueron mas o menos puntos que el total de la casa
function comoQuedo(p) {
  const m = tanteo(p), L = p.linea || {}; if (m.e !== "post" || !m.hay) return "";
  const h = L.spread == null ? null : m.l - m.v + L.spread, t = L.total ? m.l + m.v - L.total : null, sig = x => x > 0 ? "+" + x : x === 0 ? "0" : "−" + -x;
  return [h == null ? "" : h > 0 ? `cubrió ${p.local.abr} ${sig(L.spread)}` : h < 0 ? `cubrió ${p.visita.abr} ${sig(-L.spread)}` : "hándicap exacto", t == null ? "" : t > 0 ? `más de ${L.total}` : t < 0 ? `menos de ${L.total}` : `${L.total} exactos`].filter(Boolean).join("<br>");
}
// los picks de un partido, cada uno una vez, con las secciones en las que va
function unicos(L) {
  const o = x => Object.keys(CLASE).indexOf(x.clase), G = Object.values(L.reduce((g, x) => ((g[x.txt] = g[x.txt] || []).push(x), g), {})).map(z => z.sort((a, b) => o(a) - o(b)));
  return G.sort((a, b) => o(a[0]) - o(b[0]));
}
const CLC = { ...CLASE, estrella: "⭐" };
const secc = L => L.map(x => (L.length > 1 && x.clase === "estrella" ? "⭐ Estrella" : CLASE[x.clase] || esc(x.clase))).filter((n, i, a) => a.indexOf(n) === i).join(" · ");
function tarjetaJuego(p) {
  const L = p.linea || {}, t = tanteo(p), post = t.e === "post" && t.hay, vivo = t.e === "in" && t.hay;
  const mios = PICKS.filter(x => x.partido === p.id && x.fecha === D.fecha && x.clase !== "apertura"), an = mios.find(x => x.clase === "estrella"), st = an || D.estrellas[p.id];
  const fav = L.spread == null ? "" : L.spread < 0 ? `${p.local.corto} ${L.spread}` : L.spread > 0 ? `${p.visita.corto} ${-L.spread}` : "parejo", rec = p.local.record && p.visita.record ? `${esc(p.local.record)} contra ${esc(p.visita.record)}` : "";
  const abajo = [rec, comoQuedo(p).replace("<br>", ", ") || (t.e === "pre" ? [fav, L.total ? "total " + L.total : ""].filter(Boolean).join(" · ") : "")].filter(Boolean).join(" · ");
  const fila = (e, n, otro) => `<span class="fe${post && n < otro ? " p" : ""}">${camiseta(e, 28)}<b>${esc(e.corto)}</b></span>`, gr = unicos(mios.length && an ? mios : [...mios, ...(st && !an ? [{ ...st, clase: "estrella", suelta: true, estado: "pendiente", linea: st.linea }] : [])]);
  return `<button class="fj" data-abrir="${p.id}"><span class="fj1"><span>${fila(p.local, t.l, t.v)}${fila(p.visita, t.v, t.l)}</span><span class="fm">${post || vivo ? `<b class="num${post && t.l < t.v ? " p" : ""}">${t.l}</b><b class="num${post && t.v < t.l ? " p" : ""}">${t.v}</b>` : `<small>${t.e === "in" ? "En juego" : esc(enQueVa(p))}</small>`}</span></span>
    ${vivo || post ? `<small class="${vivo ? "pos" : ""}">${esc(t.det)}</small>` : ""}${abajo ? `<small>${abajo}</small>` : ""}
    ${gr.map(z => { const x = z[0]; return `<span class="fp"><span>${x.clase === "estrella" ? "⭐ " : `<b class="k-${x.clase}">${secc(z)}.</b> `}${esc(x.txt)} <b class="num">${cu(x.cuota)}</b>${falla(x)}${x.estado !== "pendiente" ? " " + estadoPick(x) : ""}</span><span class="num fpp">${pct(x.p)}</span></span>`; }).join("")}</button>`;
}

function filaJug(j) {
  const ab = E.jug === j.id, t = E.stat[j.id] || (j.lineas[0] || {}).t || "pts";
  let dentro = "";
  if (ab) {
    const l = j.lineas.find(x => x.t === t);
    const hs = j.hitos.filter(x => x.t === t);
    dentro = `<div class="dentro">
      <div class="sub">Minutos esperados <b class="num" style="color:var(--texto)">${j.min}</b> · ${j.pj} partidos en la base${j.duda ? ` · <b class="neg">${esc(EST[j.duda] || j.duda)}</b>` : ""}${j.fmin > 1.02 ? " · sube por bajas del equipo" : ""}</div>
      <div class="chips">${j.lineas.map(x => `<button class="chip" aria-pressed="${x.t === t}" data-stat="${x.t}" data-de="${j.id}">${NOM[x.t]} <b>${x.l}</b></button>`).join("") || `<span class="vacio">La casa no ha puesto líneas de este jugador.</span>`}</div>
      ${l ? `<div><div class="sub">Proyección del modelo: <b class="num" style="color:var(--texto)">${j.mu[t]}</b> ${NOM[t]} · línea de la casa ${l.l}${l.la != null && l.la !== l.l ? ` (abrió en ${l.la})` : ""}</div>
        <table><thead><tr><th>Opción</th><th>BetMind</th><th>Paga</th><th>Empatas</th><th>Ventaja</th></tr></thead><tbody>
        <tr><td>Más de ${l.l}</td><td class="num">${pct(l.p)}</td><td class="num">${cu(l.mas)}</td><td class="num">${cu(empata(l.p))}</td><td class="num ${clsV(l.vMas)}">${vent(l.vMas)}</td></tr>
        <tr><td>Menos de ${l.l}</td><td class="num">${pct(1 - l.p)}</td><td class="num">${cu(l.menos)}</td><td class="num">${cu(empata(1 - l.p))}</td><td class="num ${clsV(l.vMenos)}">${vent(l.vMenos)}</td></tr>
        ${hs.filter(x => !x.raro).map(x => `<tr><td>${x.l}+ ${NOM[t]}${x.de === "1xBet" ? ' <span class="sub">· 1xBet</span>' : ""}</td><td class="num">${pct(x.p)}</td><td class="num">${cu(x.c)}</td><td class="num">${cu(empata(x.p))}</td><td class="num ${clsV(x.v)}">${vent(x.v)}</td></tr>`).join("")}
        </tbody></table>
        ${l.x1 ? `<div class="sub" style="margin:6px 0"><b style="color:var(--texto)">1xBet</b>${l.x1[0] !== l.l ? ` tiene otra línea (${l.x1[0]})` : ""}: más <b class="num ${l.x1[0] === l.l && l.x1[1] >= 1 / l.p ? "pos" : ""}">${cu(l.x1[1])}</b> · menos <b class="num ${l.x1[0] === l.l && l.x1[2] >= 1 / (1 - l.p) ? "pos" : ""}">${cu(l.x1[2])}</b>${l.x1[0] === l.l ? ". En verde si paga más que “Empatas”." : ". Con otra línea no se puede comparar directo."}</div>` : ""}
        ${barras(j, t, l.l, "mas")}${conSin(j, t)}${calc(j.id + t + "|" + D.fecha + "|" + l.l, l.p)}<div class="sub" style="margin-top:6px">La calculadora es para “más de ${l.l}”. Para otra opción, compara lo que paga tu casa con la columna “Empatas”.</div></div>` : ""}
    </div>`;
  }
  return `<div class="jug"><button data-jug="${j.id}" aria-expanded="${ab}"><span class="n">${esc(j.n)}<small>${j.pos} · ${j.min} min${j.duda ? " · " + esc(EST[j.duda] || j.duda) : ""}</small></span><span class="num">${j.mu.pts.toFixed(1)}</span><span class="num">${j.mu.reb.toFixed(1)}</span><span class="num">${j.mu.ast.toFixed(1)}</span><span class="num">${j.mu.tpm.toFixed(1)}</span></button>${dentro}</div>`;
}

function picksPartido(p) {
  const ps = PICKS.filter(x => x.partido === p.id && x.fecha === D.fecha);
  if (!ps.length) return "";
  const G = unicos(ps);      // el mismo pick en dos secciones se ensena una vez
  return `<section class="tarjeta"><div class="ceja"><span>Picks de este partido</span></div>${G.map(([x, ...mas]) => `<div class="pk">
    <div class="pkt"><b>${esc(x.txt)}</b>${estadoPick(x)}</div>${x.estado === "pendiente" ? avance(x) : ""}
    <div class="sub">${CLASE[x.clase] || esc(x.clase)} · ${pct(x.p)} a cuota fija ${cu(x.cuota)}${x.clase === "apertura" ? " · sin dinero" : x.clase === "geminis" ? ` · la ${x.pata === 2 ? "segunda" : "primera"} de dos, con dinero simulado` : x.clase === "lucky" ? ` · una de las ${PICKS.filter(z => z.clase === "lucky" && z.fecha === x.fecha).length} de Lucky, con dinero simulado` : ""}${falla(x)}</div>${mas.map(y => `<div class="sub">También va en ${CLASE[y.clase] || esc(y.clase)} · ${pct(y.p)} a cuota fija ${cu(y.cuota)}</div>`).join("")}
    ${cierreTxt(x) && x.lineaHoy != null ? `<div class="sub">${cierreTxt(x)}</div>` : ""}${revTxt(x) ? `<div class="nota">${revTxt(x)}</div>` : ""}${lectHtml(x)}${x.clase === "apertura" || x.clase === "estrella" ? "" : frioNota(x)}${conDinero(x) ? `<div class="nota">${conDinero(x)}</div>` : ""}
    ${tomeNota(x)}${tomeBoton(x) ? `<div class="fila">${tomeBoton(x)}</div>` : ""}${tomeForm(x)}</div>`).join("")}</section>`;
}
// ¿lo que dice la pagina es lo que pasa? (motor/prueba_temporada.py, cada lunes)
function seCumple() {
  const L = (TEM && TEM.cumple) || []; if (L.length < 3) return "";
  const C = TEM.corrige, dc = C ? Math.round((C.ahora - C.antes) * 1000) / 10 : 0, n = L.reduce((a, x) => a + x.n, 0), peor = L.reduce((a, x) => Math.abs(x.paso - x.dice) > Math.abs(a.paso - a.dice) ? x : a), d = Math.round((peor.paso - peor.dice) * 1000) / 10, p1 = x => (x * 100).toFixed(1) + "%";
  return `<section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>¿Se cumplen los porcentajes?</span></div>
      <p><b>${Math.abs(d) < 3.5 ? "Sí." : d > 0 ? "Se quedan cortos." : "No del todo: dicen de más."}</b> Se revisaron ${n.toLocaleString("es-MX")} opciones de “N o más” de esta temporada (del ${fcorta(TEM.desde)} al ${fcorta(TEM.hasta)}), cada una con la línea de antes de su partido. ${d ? `La diferencia más grande es de ${Math.abs(d)} ${Math.abs(d) === 1 ? "punto" : "puntos"}, y entraron ${d > 0 ? "más" : "menos"} de lo que se decía.` : ""}</p>
      <table><thead><tr><th>Si la página dice</th><th>En promedio</th><th>Entró</th><th>Opciones</th></tr></thead><tbody>${L.map(x => `<tr><td>${Math.round(x.de * 100)} a ${Math.round(x.a * 100)}%</td><td class="num">${p1(x.dice)}</td><td class="num"><b>${p1(x.paso)}</b></td><td class="num">${x.n.toLocaleString("es-MX")}</td></tr>`).join("")}</tbody></table>
      ${dc ? `<p><b>Se corrige solo.</b> Las opciones por debajo de la línea de la casa ${dc > 0 ? "se quedaban cortas" : "decían de más"}: de las que decían ${p1(C.antes)} en promedio, entró el ${p1(C.paso)}. Ahora el modelo les ${dc > 0 ? "suma" : "quita"} ${Math.abs(dc)} ${Math.abs(dc) === 1 ? "punto" : "puntos"}, y cada lunes revisa si hace falta más o menos. Se mueve poco a poco, para no perseguir una racha. La prueba de verdad son los partidos que vienen, que todavía no ve.</p>` : ""}
      <p class="sub">Que se cumplan no quiere decir que dejen dinero: eso depende de lo que pague la casa. Por eso cada pick dice desde qué cuota conviene. Se vuelve a medir cada domingo en la noche.</p></section>`;
}
function quedoTxt(p) {
  const r = tanteo(p), m = p.modelo; if (r.e !== "post" || !r.hay) return "";
  const de = x => x > 0 ? p.local.corto : p.visita.corto, d = r.l - r.v, L = p.linea || {};
  const casa = L.spread ? `La casa daba favorito a ${esc(de(-L.spread))} por ${Math.abs(L.spread)}` : L.spread === 0 ? "La casa lo veía parejo" : "";
  return `<p style="margin:12px 0 0"><b>Ganó ${esc(de(d))} por ${Math.abs(d)}, con ${r.l + r.v} puntos entre los dos.</b> El modelo esperaba a ${esc(de(m.margen))} por ${Math.abs(m.margen)} y ${m.total} puntos.${casa ? " " + casa + (L.total ? ` y ${L.total} puntos.` : ".") : ""}</p>`;
}
function vistaPartido(p) {
  const m = p.modelo, L = p.linea, pm = Math.round(D.pesoModelo.partidos * 100);
  let h = `<button class="boton" data-volver="1" style="align-self:flex-start">← Partidos</button>
  <section class="tarjeta frente" style="--a:#${esc(p.local.color || "24304a")};--b:#${esc(p.visita.color || "24304a")}">${duelo(p, 74, esc(p.sede || ""))}</section>
  <div class="tabs">${[["resumen", "Resumen"], ["jugadores", "Jugadores"], ["bajas", `Bajas (${p.bajas.length})`]].map(([k, n]) => `<button data-sub="${k}" aria-pressed="${E.sub === k}">${n}</button>`).join("")}</div>`;
  if (E.sub === "resumen") {
    const d = x => x <= 1 ? "jugó ayer" : x >= 9 ? "más de una semana sin jugar" : plural(x - 1, "día", "días") + " de descanso";      // x: dias desde su ultimo partido
    h += picksPartido(p) + (ganaBarra(p) ? `<section class="tarjeta">${ganaBarra(p)}</section>` : "") + `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>${p.estado === "pre" ? "Lo que espera el modelo" : "Lo que esperaba el modelo"}</span></div>
      <div class="cifras"><div class="cifra"><b class="num">${m.ptsLocal}</b><span>${esc(p.local.corto)}</span></div><div class="cifra"><b class="num">${m.ptsVisita}</b><span>${esc(p.visita.corto)}</span></div><div class="cifra"><b class="num">${m.total}</b><span>total · casa ${L.total ?? "—"}</span></div><div class="cifra"><b class="num">${m.ritmo}</b><span>posesiones</span></div></div>
      ${quedoTxt(p)}<p class="sub" style="margin-top:10px">${p.foto ? punto("Calculado antes del partido, " + aLas(p.foto)) + " Ya no cambia. " : ""}${esc(p.local.corto)}: ${d(p.descanso.local)}. ${esc(p.visita.corto)}: ${d(p.descanso.visita)}. En partidos el modelo solo no le gana a la línea${pm ? `, así que BetMind pesa ${100 - pm}% la casa y ${pm}% el modelo` : ": BetMind usa el número de la casa y el modelo queda solo de referencia"}.</p></section>
      ${(p.casas || []).length ? `<section class="tarjeta rueda"><div class="ceja"><span>Ganador · quién paga más</span></div>
        <table><thead><tr><th>Casa</th><th>${esc(p.local.corto)}</th><th>${esc(p.visita.corto)}</th></tr></thead><tbody>${p.casas.map(k => { const mv = Math.max(...p.casas.map(z => z.visita)), ml = Math.max(...p.casas.map(z => z.local));
          return `<tr><td>${esc(k.casa)} <span class="sub">· ${esc(k.nota)}</span></td><td class="num ${k.local === ml && p.casas.length > 1 ? "pos" : ""}">${cu(k.local)}</td><td class="num ${k.visita === mv && p.casas.length > 1 ? "pos" : ""}">${cu(k.visita)}</td></tr>`; }).join("")}
          <tr><td><b>Precio justo</b> <span class="sub">· empatas con</span></td><td class="num">${cu(empata(p.pLocal.casa))}</td><td class="num">${cu(empata(1 - p.pLocal.casa))}</td></tr></tbody></table>
        <p class="sub" style="margin-top:8px">Lo que cree cada fuente de que gane ${esc(p.local.corto)}: ${Object.entries(p.justo).map(([k, v]) => `${esc(k)} ${pct(v)}`).join(" · ")}. ${Object.keys(p.justo).length > 1 ? `El precio justo es el punto medio de las ${Object.keys(p.justo).length}.` : "Con una sola fuente, el precio justo es el suyo sin el margen."} Kalshi y Polymarket son mercados sin margen de casa: ahí no se apuesta, solo sirven de referencia.</p></section>` : ""}
      <section class="tarjeta rueda"><table><thead><tr><th>Opción</th><th>BetMind</th><th>Paga</th><th>Empatas</th><th>Ventaja</th></tr></thead><tbody>${p.mercados.map(x => `<tr><td>${esc(x.txt)}${x.casaDe ? ` <span class="sub">· ${esc(x.casaDe)}</span>` : ""}</td><td class="num">${pct(x.p)}</td><td class="num">${cu(x.cuota)}</td><td class="num">${cu(x.justa)}</td><td class="num ${clsV(x.ventaja)}">${vent(x.ventaja)}</td></tr>`).join("") || `<tr><td colspan="5">La casa todavía no publica línea.</td></tr>`}</tbody></table></section>`;
  } else if (E.sub === "jugadores") {
    const js = p.jugadores.filter(j => j.lado === E.lado);
    h += `<div class="tabs">${[["local", p.local.corto], ["visita", p.visita.corto]].map(([k, n]) => `<button data-lado="${k}" aria-pressed="${E.lado === k}">${esc(n)}</button>`).join("")}</div>
      <div class="cab"><span></span><span>PTS</span><span>REB</span><span>AST</span><span>3S</span></div><div class="lista">${js.map(filaJug).join("")}</div>
      <p class="sub">Los números son lo que el modelo espera hoy. Toca un jugador para ver sus líneas, lo que pagan y sus últimos 10.</p>`;
  } else {
    h += p.bajas.length ? `<div class="lista">${p.bajas.map(b => `<div class="renglon"><span class="t">${esc(b.n)} <span class="sub">· ${esc(p[b.lado].abr)}</span></span><span class="pildora ${b.estado === "Out" ? "mal" : "prov"}">${b.estado === "Out" ? "Fuera" : "En duda"}</span>
      <div class="d">${b.es ? esc(b.es) + ". " : ""}Venía jugando ${b.min} min.${b.regreso ? " Regreso estimado: " + fcorta(b.regreso) + "." : ""}
      <button class="enl" data-baja="${b.id}" aria-expanded="${E.baja === b.id}">${E.baja === b.id ? "Cerrar" : "Ver cómo juegan sin él"}</button>${b.nota ? `<details class="orig"><summary>Nota original, en inglés</summary>${esc(b.nota)}</details>` : ""}</div></div>${E.baja === b.id ? sinEl(p, b) : ""}`).join("")}</div><p class="sub">Los que están “Fuera” ya se quitaron de la proyección y sus minutos se repartieron. Los “En duda” siguen contando y BetMind no anota picks de ellos.</p>` : `<p class="vacio">Sin bajas reportadas de jugadores de rotación.</p>`;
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
    ${EU.partidos.map(p => `<section class="tarjeta rueda"><div class="ceja"><span>${esc(p.visita.corto)} @ ${esc(p.local.corto)}</span><span class="sub">${dia(p.inicio)} ${hora(p.inicio)}</span></div>
      <table><thead><tr><th>Gana</th><th>Modelo</th><th>Mercado</th><th>Empatas con</th></tr></thead><tbody>
      <tr><td>${esc(p.local.corto)}</td><td class="num">${pct(p.modelo.pLocal)}</td><td class="num">${p.mercado ? pct(p.mercado.p) : "—"}</td><td class="num">${p.mercado ? cu(empata(p.mercado.p)) : "—"}</td></tr>
      <tr><td>${esc(p.visita.corto)}</td><td class="num">${pct(1 - p.modelo.pLocal)}</td><td class="num">${p.mercado ? pct(1 - p.mercado.p) : "—"}</td><td class="num">${p.mercado ? cu(empata(1 - p.mercado.p)) : "—"}</td></tr></tbody></table>
      <p class="sub">El modelo espera ${esc(p.local.abr)} por ${p.modelo.margen > 0 ? "" : "−"}${Math.abs(p.modelo.margen)} y ${p.modelo.total} puntos en total.${p.mercado ? " Si tu casa paga más que “Empatas con”, el precio es bueno." : " Todavía sin precio de mercado."}</p></section>`).join("") || `<p class="vacio">No hay partidos en los próximos 7 días.</p>`}`;
}
// Ya resueltos: los dias anteriores, plegados, con cada partido y como le fue a sus picks (el mismo pick en dos secciones cuenta una vez)
function resueltos() {
  const F = {}; for (const x of PICKS) if (x.fecha < D.fecha && x.estado !== "pendiente") { const d = F[x.fecha] || (F[x.fecha] = {}), g = d[x.partido] || (d[x.partido] = { juego: x.juego, inicio: x.inicio, P: {} }); (g.P[x.txt] || (g.P[x.txt] = [])).push(x); }
  const dias = Object.keys(F).sort().reverse(); if (!dias.length) return "";
  const cl = L => [...new Set(L.map(x => CLASE[x.clase] || x.clase))].join(" · ");
  return `<h2>Ya resueltos · ${dias.length} ${dias.length === 1 ? "día" : "días"}</h2>` + dias.slice(0, 30).map(f => {
    const J = Object.values(F[f]).sort((a, b) => a.inicio < b.inicio ? -1 : 1), U = J.flatMap(g => Object.values(g.P).map(L => L[0])), ya = U.filter(x => x.estado === "gano" || x.estado === "perdio"), g = ya.filter(x => x.estado === "gano").length;
    return `<details class="res"><summary><b>${new Date(f + "T12:00").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })}</b><span>${plural(J.length, "partido", "partidos")}</span><span class="num ${g * 2 >= ya.length ? "pos" : "neg"}">${g} de ${ya.length} aciertos</span></summary>${J.map(j => { const P = Object.values(j.P), a = P.filter(L => L[0].estado === "gano").length, n = P.filter(L => L[0].estado === "gano" || L[0].estado === "perdio").length;
      return `<div class="resj"><div class="pkt"><b>${esc(juegoN(j.juego))}</b><span class="sub num">${a} de ${n}</span></div>${P.map(L => `<div class="resp"><span>${L[0].estado === "gano" ? "✅" : L[0].estado === "perdio" ? "❌" : "➖"}</span><span>${esc(L[0].txt)}<small>${cl(L)} · cuota ${cu(L[0].cuota)}${L[0].real != null ? (L[0].quien ? " · hizo " : " · terminó ") + realN(L[0]) : ""}${L[0].estado === "nula" ? " · anulado" : ""}</small></span></div>`).join("")}</div>`; }).join("")}</details>`; }).join("");
}
function vistaPartidos() {
  if (E.partido && partidoDe(E.partido)) return vistaPartido(partidoDe(E.partido));
  const ligas = `<div class="tabs">${[["nba", "NBA"], ["ncaa", "Universitario"], ["euro", "Euroliga"]].map(([k, n]) => `<button data-liga="${k}" aria-pressed="${E.liga === k}">${n}</button>`).join("")}</div>`;
  if (E.liga === "ncaa") return ligas + vistaNcaa();
  if (E.liga === "euro") return ligas + vistaEuro();
  const pt = E.pt || "hoy", sub = `<div class="tabs dos">${[["hoy", "Próximos"], ["res", "Resultados"], ["rac", "Rachas"]].map(([k, n]) => `<button data-pt="${k}" aria-pressed="${pt === k}">${n}</button>`).join("")}</div>`;
  if (pt === "res") return ligas + sub + (resueltos() || `<p class="vacio">Todavía no hay ningún día terminado.</p>`);
  if (pt === "rac") return ligas + sub + vistaRachas();
  return ligas + sub + (E.partido ? `<p class="nota">Ese partido ya no está en los de este día. Su pick y su resultado siguen en Historial.</p>` : "") + ((D.apartados || []).length ? `<p class="nota"><b>${D.apartados.length === 1 ? "Un partido apartado" : D.apartados.length + " partidos apartados"} por un dato raro:</b> ${D.apartados.map(a => esc(juegoN(a.juego)) + " (" + esc(a.motivo) + ")").join("; ")}. Vuelve solo cuando el dato se arregle.</p>` : "") + `<h2>${new Date(D.fecha + "T12:00").toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })} · ${D.partidos.length === 1 ? "1 partido" : D.partidos.length + " partidos"}</h2>` + (listaJuegos() || `<p class="vacio">Hoy no hay partidos.</p>`);
}
// con partidos empezados: primero los que se juegan, luego los que faltan y al final los terminados
function listaJuegos() {
  const G = { in: [], pre: [], post: [], caido: [] }; for (const p of D.partidos) (p.caido ? G.caido : G[tanteo(p).e] || G.pre).push(p);
  if (!D.partidos.length) return "";
  if (G.pre.length === D.partidos.length) return `<div class="fjs">${D.partidos.map(tarjetaJuego).join("")}</div>`;
  return [["in", "En juego"], ["pre", "Por jugarse"], ["post", "Terminados"], ["caido", "Aplazados"]].map(([k, n]) => G[k].length ? `<h2>${n} · ${G[k].length}</h2><div class="fjs">${G[k].map(tarjetaJuego).join("")}</div>` : "").join("");
}

// lo que un jugador lleva haciendo 9 o 10 de sus ultimos 10, con precio y sin duda para jugar. Solo se cuenta: no es un pick ni entra al historial
function rachas() {
  const R = [], T4 = ["pts", "reb", "ast", "tpm"];
  for (const p of D.partidos) if (!p.caido && new Date(p.inicio) > new Date()) for (const j of p.jugadores) {
    if (j.falta || j.duda || j.min < 18 || !j.ult || j.ult.length < 10) continue; const M = {};
    for (const h of j.hitos || []) { if (!T4.includes(h.t) || h.raro || h.c < 1.25) continue; const n = j.ult.slice(-10).filter(u => val(u, h.t) >= h.l).length, m = M[h.t]; if (n >= 9 && (!m || n > m.n || (n === m.n && h.c > m.h.c))) M[h.t] = { p, j, h, n }; }
    R.push(...Object.values(M));
  }
  return R.sort((a, b) => b.n - a.n || b.h.c - a.h.c || (a.j.n < b.j.n ? -1 : 1));
}
function vistaRachas() {
  const R = rachas(), ver = E.hn.rac || 10, L = R.slice(0, ver);
  if (!R.length) return `<p class="vacio">${yaEmpezo() || !D.partidos.length ? "Salen con los partidos del siguiente día." : "Por ahora ninguna: salen cuando la casa abre las líneas de jugadores."}</p>`;
  return `<p class="sub">Lo que más se repite en sus últimos 10 partidos, de los que juegan ${dLocal(D.partidos[0].inicio) === dLocal(Date.now()) ? "hoy" : "el " + fcorta(D.fecha)}. Una racha sola dice poco: al lado va lo que de verdad le da BetMind.</p>
    ${L.map(({ p, j, h, n }) => `<button class="tarjeta rch" data-abrir="${p.id}" data-jug="${j.id}"><div class="hpk"><div><b class="rn">${esc(j.n)}: ${h.l} o más ${NOM[h.t]}</b><small>${esc(juegoN(p.visita.abr + " @ " + p.local.abr))} · ${hora(p.inicio)}</small><small>paga <b class="num" style="color:var(--texto)">${cu(h.c)}</b> · BetMind le da ${pct(h.p)} · vale desde ${cu(conviene(h.p))}</small></div><span class="ani r${n === 10 ? "" : " m"}" style="--p:${n * 10};--t:64px"><b class="num">${n}/10</b></span></div><div class="u10">${diez(j, h.t, h.l, "llega", () => "").replace('<div class="sub"></div>', "")}</div></button>`).join("")}
    ${R.length > ver ? `<button class="boton" data-hn="rac">Ver ${Math.min(20, R.length - ver)} más (quedan ${R.length - ver})</button>` : ""}`;
}

function vistaJugadores() {
  const q = nrm(E.q.trim()), o = E.ord || "pts", con = new Set(PICKS.filter(x => x.fecha === D.fecha && x.quien).map(x => x.quien));
  const ver = E.nj || 60, todos = D.partidos.flatMap(p => p.jugadores.map(j => ({ p, j }))).filter(x => !q || nrm(x.j.n).includes(q) || nrm(x.p[x.j.lado].nombre).includes(q) || nrm(x.p[x.j.lado].abr) === q).sort((a, b) => b.j.mu[o] - a.j.mu[o]);
  return `<input class="buscar" id="buscar" type="search" placeholder="Busca jugador o equipo" value="${esc(E.q)}" aria-label="Buscar jugador o equipo">
    <div class="cab"><span></span>${[["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["tpm", "3S"]].map(([k, n]) => `<button data-ord="${k}" aria-pressed="${o === k}" aria-label="Ordenar por ${NOM[k]}">${n}${o === k ? "↓" : ""}</button>`).join("")}</div>
    <div class="lista" id="lj">${todos.slice(0, ver).map(x => `<div class="jug"><button data-abrir="${x.p.id}" data-jug="${x.j.id}"><span class="n">${esc(x.j.n)}<small>${esc(x.p[x.j.lado].abr)} · ${x.j.min} min · ${plural(x.j.lineas.length, "línea", "líneas")}${x.j.duda ? ` · <b class="neg">${esc(EST[x.j.duda] || x.j.duda)}</b>` : ""}${con.has(x.j.id) ? ' · <b class="pos">con pick</b>' : ""}</small></span><span class="num">${x.j.mu.pts.toFixed(1)}</span><span class="num">${x.j.mu.reb.toFixed(1)}</span><span class="num">${x.j.mu.ast.toFixed(1)}</span><span class="num">${x.j.mu.tpm.toFixed(1)}</span></button></div>`).join("") || `<p class="vacio">Nadie con ese nombre juega ${D.partidos.length ? "ese día" : "hoy"}.</p>`}</div>
    ${todos.length > ver ? `<button class="boton" data-masj="1">Ver ${Math.min(60, todos.length - ver)} más (van ${ver} de ${todos.length})</button>` : ""}
    <p class="sub">${todos.length > ver ? `Salen ${ver} de ${todos.length}: usa el buscador para llegar directo a uno. ` : ""}Toca PTS, REB, AST o 3S para ordenar. Los números son lo que el modelo espera.</p>`;
}

function misApuestas() {
  const L = Object.entries(MIAS()).map(([k, m]) => ({ k, m, x: laDe(k) })).sort((a, b) => (a.m.ts || "") < (b.m.ts || "") ? 1 : -1), s = saldoMio(), ver = E.hn.mias || 10;
  let h = `<h2>Tus apuestas${s.n ? ` · ${s.g} de ${s.n}` : ""}${s.pend ? " · " + plural(s.pend, "pendiente", "pendientes") : ""}</h2>`;
  if (sinGuardar()) h += `<p class="nota" style="border-color:var(--ambar)"><b style="color:var(--ambar)">Falta guardar.</b> ${sinGuardar()}</p>`;
  if (!L.length) return h + `<p class="vacio">Aquí se mide tu dinero de verdad. En un pick toca “La tomé” y anota tu casa y tu cuota. ${SRV ? "Se guarda en tu compu." : "Se guarda solo en este celular."}</p>`;
  return h + `<div class="cifras">
      <div class="cifra"><b class="num ${clsV(s.gan)}">${s.n ? dinero(Math.round(s.gan)) : "—"}</b><span>ganancia</span></div>
      <div class="cifra"><b class="num ${clsV(s.gan)}">${s.apo ? vent(s.gan / s.apo) : "—"}</b><span>rendimiento</span></div>
      <div class="cifra"><b class="num">${s.n ? pct(s.g / s.n) : "—"}</b><span>acierto</span></div>
      <div class="cifra"><b class="num">${s.n ? cu(s.cm) : "—"}</b><span>cuota media</span></div></div>
    <div class="lista">${L.slice(0, ver).map(({ k, m, x }) => { const e = x ? x.estado : "pendiente", mo = m.monto || 100, g = e === "gano" ? (miCuota(m, x) - 1) * mo : e === "perdio" ? -mo : null;
      return `<div class="renglon"><span class="t">${esc(m.txt || (x && x.txt) || "Apuesta")}</span>${x ? x.patas ? (x.clase === "lucky" ? pilLucky : pilX2)(x.s) : estadoPick(x) : `<span class="pildora gris">Sin dato</span>`}<div class="d">${x && x.patas && x.clase !== "lucky" ? CLASE[x.clase] + " · " : ""}${m.fecha ? fcorta(m.fecha) + " · " : ""}${esc(m.casa)} a ${cu(m.cuota)}${m.monto ? " · $" + m.monto.toLocaleString("es-MX") : ""}${g != null ? ` · <b class="${clsV(g)}">${dinero(Math.round(g))}</b>` : ""} <button class="enl" data-quita="${esc(k)}">Quitar</button></div></div>`; }).join("")}</div>
    ${L.length > ver ? `<button class="boton" data-hn="mias">Ver más (quedan ${L.length - ver})</button>` : ""}
    <div class="fila"><button class="boton" data-resp="copia">Copiar respaldo</button><button class="boton" data-resp="pega">Pegar respaldo</button></div>
    <p class="sub" id="resp">${s.sinMonto ? "Donde no pusiste monto se cuentan $100. " : ""}${SRV ? "Tus apuestas se guardan en tu compu: salen igual en todos tus celulares." : "Tus apuestas viven solo en este celular. Con el respaldo las pasas a otro."}</p>`;
}
function buenos() {
  const bc = E.bc, ord = E.orden, g = {};
  const MER = { ml_local: "ganador", ml_visita: "ganador", sp_local: "hándicap", sp_visita: "hándicap", mas: "total", menos: "total" }, LD = { mas: "más de", menos: "menos de", llega: "N o más" };
  const vistos = new Set();
  for (const x of PICKS) {
    if ((x.estado !== "gano" && x.estado !== "perdio") || (bc !== "todas" && x.clase !== bc)) continue;
    if (bc === "todas") { const u = x.fecha + x.partido + x.txt; if (vistos.has(u)) continue; vistos.add(u); }      // la misma apuesta en dos listas cuenta una vez
    const k = x.quien ? (NOM[x.tipo] || x.tipo) + " · " + (LD[x.lado] || x.lado) : "partido · " + (MER[x.lado] || x.lado);
    const f = g[k] || (g[k] = { k, n: 0, g: 0, gan: 0 }); f.n++;
    if (x.estado === "gano") { f.g++; f.gan += x.cuota - 1; } else f.gan -= 1;
  }
  const filas = Object.values(g).sort((a, b) => ord === "n" ? b.n - a.n : ord === "acierto" ? b.g / b.n - a.g / a.n || b.n - a.n : b.gan / b.n - a.gan / a.n || b.n - a.n);
  const fila = f => `<tr><td>${esc(f.k)}</td><td class="num">${f.n}</td><td class="num">${pct(f.g / f.n)}</td><td class="num ${clsV(f.gan)}">${vent(f.gan / f.n)}</td></tr>`;
  const h = `<h2>En qué somos buenos</h2><div class="tabs">${[["todas", "Todos"], ["dia", "La del día"], ["estrella", "⭐ Estrellas"], ["geminis", "Géminis"], ["lucky", "Lucky"], ["apertura", "Apertura"], ["plan", "El plan"], ["elite", "Élite"]].map(([k, n]) => `<button data-bc="${k}" aria-pressed="${bc === k}">${n}</button>`).join("")}</div>`;
  if (!filas.length) return h + `<p class="vacio">Se llena con los primeros resultados. Aquí se verá en qué mercados acierta y deja dinero el modelo, y en cuáles no.</p>`;
  return h + `<div class="rueda"><table><thead><tr><th>Mercado</th>${[["n", "Picks"], ["acierto", "Acierto"], ["rinde", "Rinde"]].map(([k, n]) => `<th><button data-orden="${k}" aria-pressed="${ord === k}">${n}${ord === k ? "↓" : ""}</button></th>`).join("")}</tr></thead><tbody>${filas.filter(f => f.n >= 5).map(fila).join("") || `<tr><td colspan="4" class="sub">Todavía ningún mercado llega a 5 picks.</td></tr>`}</tbody></table>${filas.some(f => f.n < 5) ? `<details><summary class="sub">Con menos de 5 picks (${filas.filter(f => f.n < 5).length}): todavía no dicen nada</summary><table><tbody>${filas.filter(f => f.n < 5).map(f => `<tr><td>${esc(f.k)}</td><td class="num">${f.n}</td><td class="num">${f.g} de ${f.n}</td><td class="num sub">—</td></tr>`).join("")}</tbody></table></details>` : ""}</div>
    <p class="sub">Rinde: lo que deja cada $100 a la cuota anotada. Toca Picks, Acierto o Rinde para ordenar. Con menos de 30 picks en un renglón todavía puede ser suerte.</p>`;
}

// el repaso de la mañana siguiente (motor/repaso.py): si la NBA corrigio algun dato de la noche
function repasoTxt() {
  const r = D.repaso; if (!r) return "";
  const c = r.cambios || [], uno = x => `${esc(x.n)}, ${x.de} → ${x.a} ${NOM[x.s] || x.s}`;
  return ` Al día siguiente se repasa la hoja de cada partido, por si la NBA corrigió algo: del ${fcorta(r.dia)}, ${plural(r.partidos, "partido", "partidos")} y ${!c.length ? "ningún dato cambió" : `${plural(c.length, "dato corregido", "datos corregidos")} (${c.slice(0, 3).map(uno).join("; ")}${c.length > 3 ? "…" : ""})`}.`;
}
// los minutos de GitHub del mes, que mide la compu (servidor/gasto.mjs)
let GAS = null;
function vistaGasto() {
  if (!SRV || !GAS || (!GAS.mes && !GAS.error)) return "";
  if (!GAS.mes) return `<h2>Minutos de GitHub</h2><p class="sub">No se pudieron medir (${esc(GAS.error)}). Se vuelve a intentar solo.</p>`;
  const f = n => n.toLocaleString("es-MX"), q = GAS.usados / GAS.tope, fin = GAS.acaba && new Date(GAS.acaba).toLocaleDateString("es-MX", { day: "numeric", month: "long" });
  return `<h2>Minutos de GitHub</h2><section class="tarjeta"><div class="ceja"><span>${new Date(GAS.mes + "-15T12:00").toLocaleDateString("es-MX", { month: "long" })}</span></div>
    <p>Van unos <b class="num">${f(GAS.usados)}</b> de los <b class="num">${f(GAS.tope)}</b> que GitHub regala al mes.</p>
    <div class="barra2"><i style="width:${Math.min(100, q * 100)}%${q >= 0.9 || GAS.acaba ? ";background:var(--ambar)" : ""}"></i></div>
    <p class="sub">${GAS.repos.length ? GAS.repos.map(r => `${esc(r.n)}: ${f(r.min)}`).join(" · ") + ". " : ""}BetMind NBA no gasta nada: su código es público. ${punto("Medido " + cuando(GAS.t))}</p>
    <p class="sub">${GAS.usados >= GAS.tope ? `<b class="neg">Ya se acabaron.</b> Lo privado deja de actualizarse hasta el día 1.` : fin ? `<b style="color:var(--ambar)">Al ritmo de los últimos 3 días (${f(GAS.ritmo)} al día) se acaban el ${fin}.</b> Si se acaban, lo privado deja de actualizarse hasta el día 1.` : `Al ritmo de los últimos 3 días (${f(GAS.ritmo)} al día) alcanzan para todo el mes.`}</p>
    ${GAS.flujos.length ? `<details class="orig"><summary>En qué se van</summary><table><tbody>${GAS.flujos.map(x => `<tr><td>${esc(x.n)}</td><td class="num">${f(x.min)}</td></tr>`).join("")}</tbody></table></details>` : ""}</section>`;
}
function vistaHistorial() {
  let h = `<div class="tabs">${HIST.map(([k, n]) => `<button data-hist="${k}" aria-pressed="${E.hist === k}">${n}</button>`).join("")}</div>`;
  if (E.hist === "resumen") {
    h += misApuestas();
    const F = E.hf;
    const filtro = `<div class="tabs chi">${[["todos", "Todos"], ["gano", "Entró"], ["perdio", "Falló"], ["pendiente", "Pendientes"]].map(([k, n]) => `<button data-hf="${k}" aria-pressed="${F === k}">${n}</button>`).join("")}</div>`;
    // una seccion a la vez: antes salian todas seguidas y la pagina media diez pantallas
    const T7 = [["dia", "La del día"], ["elite", "Élite"], ["plan", "El plan"], ["geminis", "Géminis"], ["lucky", "Lucky"], ["estrella", "⭐ Estrellas"], ["apertura", "Apertura"]], k = E.ht || "dia";
    h += `<h2>Todos los picks</h2><div class="tabs dos">${T7.map(([q, n]) => `<button data-ht="${q}" aria-pressed="${k === q}">${n}</button>`).join("")}</div>` + filtro;
    if (k === "geminis" || k === "lucky") {
      const lk = k === "lucky", C = lk ? cuentaLucky() : cuentaGeminis(), pen = C.S.filter(s => s.e === "pendiente").length, R = C.S.slice().reverse().filter(s => F === "todos" || s.e === F), ver = E.hn[k] || 5;
      h += `<section class="tarjeta bal"><b class="bt">Entraron ${C.g} de ${C.n}</b><small>${pen ? plural(pen, "pendiente", "pendientes") + " · " : ""}${C.n ? `<b class="num ${clsV(C.din)}">${dinero(Math.round(C.din))}</b> simulados · ` : ""}cada una sola, ${C.patas ? pct(C.pg / C.patas) : "—"}</small></section>`
        + (R.length ? `<div class="lista his">${R.slice(0, ver).map(s => { const g = cuantas(s, "gano"), n = s.L.length - cuantas(s, "nula"); return `<details class="hi"><summary>${circulo({ estado: s.e }, s.L.some(x => fase(x) !== "antes"))}<span><b>${lk ? `Boleto de ${s.L.length}` : "Dos en una"}${s.e === "gano" || s.e === "perdio" ? `: ${g === 1 ? "entró 1" : "entraron " + g}` : ""}</b><small>${fcorta(s.fecha)} · ${s.L.length} juntas${s.e === "gano" || s.e === "perdio" ? ` · ${dinero(Math.round(dinX2(s)))}` : ""}</small></span><span class="num">${cu(s.L.reduce((a, x) => a * x.cuota, 1))}</span></summary><ol class="cad">${s.L.map(pataLucky).join("")}</ol></details>`; }).join("")}</div>` : `<p class="vacio">${C.S.length ? "Ninguna con ese filtro." : "Todavía ninguna."}</p>`)
        + (R.length > ver ? `<button class="boton" data-hn="${k}">Ver ${Math.min(20, R.length - ver)} más (quedan ${R.length - ver})</button>` : "") + `<div class="fila" style="margin-top:0"><button class="boton" data-mj="${k}">Abrir ${lk ? "Lucky" : "Géminis"}</button></div>`;
    } else {
      const m = marcador(k), todos = PICKS.filter(x => x.clase === k).slice().reverse(), r = todos.filter(x => F === "todos" || x.estado === F), ver = E.hn[k] || 5;
      h += (F === "todos" ? balance(k) : "") + (m.pend || m.nulas ? `<p class="sub">${[m.pend ? plural(m.pend, "pendiente", "pendientes") : "", m.nulas ? plural(m.nulas, "anulada", "anuladas") : ""].filter(Boolean).join(" · ")}</p>` : "")
        + `<div class="lista his">${r.slice(0, ver).map(x => `<div class="hi">${circulo(x, x.estado === "pendiente" && fase(x) !== "antes")}<span><b>${esc(x.txt)}</b><small>${fcorta(x.fecha)} · ${enJuego(x)}${falla(x).slice(3) ? falla(x).slice(3) + " · " : ""}${x.motivo === "aplazado" ? "no se jugó ese día" : hizo(x).slice(3) || (x.estado === "nula" ? "no cuenta" : fase(x) === "antes" ? "por jugarse" : fase(x) === "juego" ? "en juego" : "por anotar")}${precioTxt(x)}${tomada(x) ? " · la tomaste a " + cu(tomada(x).cuota) : ""}</small></span><span class="hd"><b class="num">${pct(x.p)}</b><span class="num">${cu(x.cuota)}</span></span></div>`).join("") || `<p class="vacio">${todos.length ? "Ninguna con ese filtro." : "Todavía ninguna."}</p>`}</div>${r.length > ver ? `<button class="boton" data-hn="${k}">Ver ${Math.min(20, r.length - ver)} más (quedan ${r.length - ver})</button>` : ""}`
        + (k === "apertura" ? `<div class="fila" style="margin-top:0"><button class="boton" data-mj="apertura">Abrir Apertura</button></div>` : "");
    }
    const cc = PICKS.filter(x => x.cierre != null && new Date(x.inicio) <= new Date()), mejor = cc.filter(x => x.cuota > x.cierre + 0.004).length, peor = cc.filter(x => x.cuota < x.cierre - 0.004).length;
    const term = PICKS.filter(x => x.quien && (x.estado === "gano" || x.estado === "perdio")), fall = term.filter(x => x.estado === "perdio"), pm = fall.filter(porMin).length;
    h += buenos() + `<h2>Lo aprendido</h2><p class="sub">${!term.length ? "Se llena con el primer pick de jugador terminado." : !fall.length ? `Van ${plural(term.length, "pick de jugador terminado", "picks de jugadores terminados")} y no ha fallado ninguno.` : `Han fallado ${fall.length} de ${plural(term.length, "pick", "picks")} de jugadores: ${pm} por jugar bastante menos de lo esperado y ${fall.length - pm} con sus minutos.`} Cada partido que termina entra al modelo en la siguiente actualización; sus ajustes finos se vuelven a entrenar cada lunes.${repasoTxt()}</p>`;
    h += `<h2>Contra el cierre</h2><p class="sub">${cc.length ? `De ${cc.length} picks ya jugados, en <b class="pos">${mejor}</b> entramos a mejor precio que el del cierre, en <b class="neg">${peor}</b> a peor y en ${cc.length - mejor - peor} igual. Ganarle al cierre seguido es la mejor señal de que hay ventaja de verdad.` : "Se empieza a medir con los picks de hoy: se compara el precio al que entramos contra el último precio antes de empezar el partido."}</p>`;
    // las corridas las pide la compu (cada 20 minutos y al terminar un partido) o el horario de GitHub: lo que importa es que no haya huecos
    const C = COR.map(c => +new Date(c.t)).sort((a, b) => a - b), d1 = Date.now() - 864e5, C24 = C.filter(t => t > d1), hueco = Math.round(Math.max(0, ...[...C24.slice(1), Date.now()].map((t, i) => t - (C24[i] || t))) / 6e4), git = COR.filter(c => c.por === "schedule" && +new Date(c.t) > d1).length;
    h += `<h2>Puntualidad</h2><p class="sub">${C24.length ? `En las últimas 24 horas hubo ${plural(C24.length, "actualización", "actualizaciones")} y el hueco más largo fue de ${hueco < 120 ? plural(hueco, "minuto", "minutos") : (hueco / 60).toFixed(1) + " horas"}. Las pide tu compu: cada 20 minutos con partidos cerca o líneas por abrir, cada 40 minutos o una hora cuando no hay nada nuevo, y al terminar cada partido${git ? `. GitHub hizo ${git} por su cuenta` : ""}.` : "No hay ninguna actualización en las últimas 24 horas."}</p>` + vistaGasto();
    h += NOV.length ? `<h2>Novedades</h2><div class="lista">${NOV.slice(0, E.hn.nov || 3).map(n => `<div class="renglon"><span class="t">${esc(n.t)}</span><span class="d">${n.fecha ? fcorta(n.fecha) + " · " : ""}${esc(n.txt)}</span></div>`).join("")}</div>${NOV.length > (E.hn.nov || 3) ? `<button class="boton" data-hn="nov">Ver más (quedan ${NOV.length - (E.hn.nov || 3)})</button>` : ""}` : "";
    h += `<p class="sub">Todo es dinero simulado. Cada pick se anota antes del partido con su hora y su cuota, y ya no se cambia.</p>`;
  } else if (E.hist === "avisos") {
    h += vistaAvisos();
  } else if (E.hist === "modelo" && EX) {
    const q = EX.quien, v = EX.ventaja, J = EX.juegos, e1 = ENT[ENT.length - 1], ns = E.hn.sem || 3, L = SEM.slice().reverse(), nn = E.hn.noc || 3, LN = NOC.slice().reverse();
    h += `<h2>Noche a noche</h2>` + (LN.length ? LN.slice(0, nn).map(tarjetaNoche).join("") + (LN.length > nn ? `<button class="boton" data-hn="noc">Ver más noches (quedan ${LN.length - nn})</button>` : "")
      : `<p class="vacio">Sale sola al terminar cada noche: cómo le fue a cada pick, cada cuánto pasa algo así y si la falla fue mala suerte o de la regla.</p>`);
    h += `<h2>Semana a semana</h2>` + (L.length ? L.slice(0, ns).map(s => `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>${esc(s.rango)}</span><span class="num ${clsV(s.dinero)}">${dinero(Math.round(s.dinero))}</span></div><ul class="lect">${s.txt.map(t => `<li>${esc(t)}</li>`).join("")}</ul></section>`).join("") + (L.length > ns ? `<button class="boton" data-hn="sem">Ver más semanas (quedan ${L.length - ns})</button>` : "")
      : `<p class="vacio">El primer resumen sale el lunes en la mañana: cómo le fue a cada tipo de pick, el dinero simulado y qué cambió el modelo.</p>`);
    h += seCumple() + `<section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>El examen del modelo</span><span class="sub">${fcorta(EX.hecho)}</span></div>
      <p>Se ajustó con ${esc(EX.ajuste)} y se examinó con la ${esc(EX.prueba).replace(/\d{4}-\d\d-\d\d/g, f => fcorta(f))}, que no había visto: <b>${EX.lineas.toLocaleString("es-MX")} líneas reales de jugadores</b> y ${EX.partidos} partidos.</p>
      <p><b>Resultado: la casa predice mejor que el modelo solo.</b> Por eso BetMind parte del número de la casa y el modelo solo lo mueve un poco (${Math.round(D.pesoModelo.jugadores * 100)}% en jugadores, ${Math.round(D.pesoModelo.partidos * 100)}% en partidos).</p>
      <table><thead><tr><th>Quién predice</th><th>Error (menos es mejor)</th></tr></thead><tbody><tr><td>La casa, sin su margen</td><td class="num">${q.casa}</td></tr><tr><td>BetMind (la casa, y el modelo la mueve 15%)</td><td class="num pos">${q.mezcla15}</td></tr><tr><td>Echar una moneda</td><td class="num">${q.moneda}</td></tr><tr><td>El modelo solo</td><td class="num neg">${q.modelo}</td></tr></tbody></table></section>
    <section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>Entrenamiento automático</span><span class="sub">domingo en la noche</span></div>
      <p class="sub">El modelo se vuelve a entrenar solo. Aparta los últimos 21 días como juez; solo cambia si los números nuevos predicen mejor esos partidos que no vio. «Antes» y «Nuevo» son el error: menos es mejor.</p>
      ${ENT.length ? `<table><thead><tr><th>Fecha</th><th>Partidos</th><th>Antes</th><th>Nuevo</th><th>Resultado</th></tr></thead><tbody>${ENT.slice(-8).reverse().map(e => `<tr><td style="white-space:nowrap">${fcorta(e.fecha.slice(0, 10))}</td><td class="num">${e.partidos.toLocaleString("es-MX")}</td><td class="num">${e.actual.jugadores}</td><td class="num">${e.nuevo.jugadores}</td><td>${e.cambio ? '<span class="pildora ok">Mejoró</span>' : '<span class="pildora gris">Igual</span>'}</td></tr>`).join("")}</tbody></table>
      <p class="sub">Peso del modelo frente a la casa: ${Math.round(e1.pesoModelo * 100)}%${e1.pesoAntes != null && e1.pesoAntes !== e1.pesoModelo ? ` (la semana pasada, ${Math.round(e1.pesoAntes * 100)}%)` : ""}. Lo aprende cada lunes con todas las líneas de la temporada${e1.diasPeso ? ` (${e1.lineasPeso.toLocaleString("es-MX")}, de ${e1.diasPeso} días)` : ""}${e1.pesoMejor != null ? `; el que mejor habría funcionado es ${Math.round(e1.pesoMejor * 100)}%` : ""}. Se mueve 5 puntos por semana como mucho, y solo si no parece suerte: con pocos días ese número brinca de 0% a 50%.</p>` : `<p class="vacio">Todavía no corre el primero.</p>`}</section>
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
  } else if (E.hist === "modelo") {
    h += `<p class="vacio">El examen del modelo no cargó. Recarga la página.</p>`;
  } else if (E.hist === "sim") {
    const tablaE = es => `<table><thead><tr><th>Forma de apostar</th><th>Apuestas</th><th>Resultado</th><th>Rinde</th></tr></thead><tbody>${es.filter(e => e.n).map(e => `<tr><td>${esc(e.nombre)}${e.sobrevive ? ' <span class="pildora ok">Sobrevive</span>' : ""}</td><td class="num">${e.n.toLocaleString("es-MX")}</td><td class="num ${clsV(e.dinero)}">${dinero(e.dinero)}</td><td class="num ${clsV(e.roi)}">${vent(e.roi)}</td></tr>`).join("")}</tbody></table>`;
    if (AS) { const ciegas = AS.estrategias[0];
      h += `<section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>NBA · si hubiéramos apostado</span><span class="sub">${fcorta(AS.hecho.slice(0, 10))}</span></div>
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
      <p class="sub">Cada corrección se aprendió con unas temporadas y tuvo que mejorar en las otras, y al revés. Las aceptadas ya se aplican a los picks de hoy. ${(z => !z ? "" : ` Ojo: esta temporada (${esc(SIM.limpia)}, que no se usó para aprender) ${z.dijo - z.paso >= 0.015 ? "el modelo viene confiado de más" : z.paso - z.dijo >= 0.015 ? "el modelo se queda corto" : "el modelo va parejo"}: cuando dice ${pct(z.dijo)} pasa ${pct(z.paso)}.${z.dijo - z.paso >= 0.015 ? " Por eso su peso sigue bajo." : ""}`)((SIM.limpiaDespues || SIM.limpiaAntes || []).find(t => t.tramo === "70-80%"))}</p></section>`;
    if (EU) h += `<section class="tarjeta rueda"><div class="ceja" style="color:var(--violeta)"><span>Euroliga · ${EU.temporadas.length} temporadas</span></div>
      <table><thead><tr><th>Temporada</th><th>Partidos</th><th>Acierta ganador</th><th>Error (puntos)</th></tr></thead><tbody>${EU.temporadas.map(t => `<tr><td>${esc(t.temporada)}</td><td class="num">${t.partidos}</td><td class="num">${pct(t.acierto)}</td><td class="num">${t.errorPuntos}</td></tr>`).join("")}</tbody></table>
      ${EU.duelo ? `<p>Con dinero solo se puede simular donde hay precios reales guardados: <b>${EU.duelo.n} partidos</b>, del ${fcorta(EU.duelo.desde)} al ${fcorta(EU.duelo.hasta)}. De temporadas anteriores no hay cuotas gratis. En esos partidos el mercado acertó al ganador ${pct(EU.duelo.aciertaMercado)} y el modelo ${pct(EU.duelo.aciertaModelo)}.</p>${tablaE(EU.estrategias)}<p class="sub">Precios de Kalshi justo antes de cada partido, $100 por apuesta, sin contar su comisión. Es una muestra chica: sirve de pista, no de prueba.</p>` : `<p class="sub">Todavía no hay precios guardados para simular con dinero.</p>`}</section>`;
    if (!AS && !SIM && !EU) h += `<p class="vacio">Todavía no corre la simulación.</p>`;
  } else if (E.hist === "reglas") {
    const R = D.reglas, con1 = !!((D.fuentes || {}).x1 || (D.fuentes || {}).x1visto);
    h += `<section class="tarjeta"><div class="ceja"><span>Las reglas</span></div><ul>
      <li><b>La del día.</b> Una sola, escogida entre todos los partidos: sale cuando ya abrieron las líneas de jugadores de todos o, a más tardar, 3 horas antes del primero. Entra entre ${pct(R.dia.pmin)} y ${pct(R.dia.pmax)}, paga ${cu(R.dia.cuota)} o más y no cuesta más de ${Math.abs(R.dia.ventaja * 100)}% a la larga. Si ninguna cumple, ese día no hay. La tarjeta dice desde qué cuota valdría la pena con dinero.</li>
      <li><b>Ver otra.</b> Si la del día bajó de precio, el botón busca una de entre ${pct(R.dia.pmin)} y ${pct(R.dia.pmax)} que pague lo que conviene ahora. No cambia el pick anotado.</li>
      <li><b>Se enfrió.</b> Si el mercado baja 3 puntos o más un pick ya anotado, la tarjeta lo avisa. El pick no se cambia.</li>
      <li><b>El plan.</b> Jugadores, cada uno una sola vez al día. Cuota de ${cu(R.plan.cmin)} a ${cu(R.plan.cmax)} con ${R.plan.ventaja * 100}% de ventaja o más. $${R.plan.monto} simulados, máximo ${R.plan.max} al día.</li>
      <li><b>Élite.</b> Una al día a cuota ${cu(R.elite.cuota)} o más, sacada de Lucky: la más probable de las que escogió. Si no hay Lucky, la más probable con el modelo de ${Math.round(((R.lucky || {}).modelo || [0.05])[0] * 100)} a ${Math.round(((R.lucky || {}).difmax || 0.15) * 100)} puntos arriba de la casa. Acierta cerca de la mitad de las veces. $100 simulados.</li>
      <li><b>Géminis.</b> Una al día, con dinero simulado: las dos apuestas más probables de la noche, de partidos distintos y en la misma casa, que juntas pagan ${cu((R.geminis || {}).junta || 2)} o más. Tienen que entrar las dos. Tiene su sección en Mejor.</li>
      <li><b>Lucky.</b> Una por noche, con $${MONTO_LUCKY} simulados: la combinada más probable que paga ${Math.round((R.lucky || {}).junta || 60)} o más, con una apuesta de jugador por partido y el modelo a favor en cada una. Es de suerte: entra cerca de una de cada 70. Tiene su sección en Mejor.</li>
      <li><b>Apertura (en observación).</b> Sin dinero. Línea que abrió hace menos de ${R.apertura.ventana} minutos donde el modelo ve de ${Math.round(R.apertura.dif * 100)} a ${Math.round(R.apertura.difmax * 100)} puntos más que la apertura, jugadores de ${R.apertura.min}+ minutos. Máximo ${R.apertura.max} al día: primero los “menos de”, y de “más de” caben ${R.apertura.mas ?? R.apertura.max}. Tiene su sección en Mejor.</li>
      <li><b>Si la casa mueve la línea.</b> El pick se queda como se anotó, y se sigue midiendo con la línea nueva: cuánto valdría hoy la tuya.</li>
      <li><b>El ciclo.</b> Termina el partido, se califica el pick, el modelo suma ese partido y, cuando ya no queda nada del día, empieza a sacar los picks del día siguiente en cuanto abren las líneas. Todo solo.</li>
      <li><b>⭐ Estrellas.</b> La opción más probable de cada partido, cuando ya abrieron sus líneas de jugadores (o 90 minutos antes de que empiece). Son para aprender y llevan su marcador aparte.</li>
      <li><b>Aplazados.</b> Si un partido no se juega ese día, sus picks se anulan y no cuentan, como hace la casa.</li>
      <li><b>Avisos.</b> Se activan con un toque y salen de tu compu: pick nuevo, una hora antes, en vivo, resultado, alertas, la semana y cada actualización de la página. Necesitan que esté prendida.</li>
      <li><b>Tus apuestas.</b> Con “La tomé” anotas tu casa y tu cuota real, y el Historial mide tu dinero aparte. ${COMPU ? "Se guarda en tu compu y sale igual en todos tus celulares; a GitHub no llega." : "Eso se guarda solo en tu celular: la página no lo manda a ningún lado."}</li>
      <li><b>La lectura.</b> Cada pick trae lo que hay que saber: sus últimos partidos, minutos, quién falta y el riesgo principal. Sale de los datos; no cambia el porcentaje.</li>
      <li><b>1xBet.</b> ${con1 ? "Su precio se lee dos veces al día: desde las 9 de la mañana y un par de horas antes del primer partido. Si paga 2% o más arriba de lo justo, te avisa. Solo en ese momento puede decidir un pick; el resto del día se enseña con la hora en que se leyó: compruébalo en tu app antes de apostar." : "Todavía no está conectada: falta guardar en GitHub la llave de OddsPapi. Mientras, usa la calculadora con el precio que veas en tu app."}</li>
      <li><b>Cuota fija.</b> Cada pick se anota antes del partido con su hora y su cuota. No se cambia ni se borra, aunque falle.</li>
      <li><b>Minutos seguros.</b> Solo jugadores con 24 o más minutos esperados, al menos 10 partidos en la base y sin estar en duda.</li>
      <li><b>Manda el mercado.</b> El porcentaje parte de lo que cree la casa sin su margen. En jugadores el modelo lo mueve ${Math.round(D.pesoModelo.jugadores * 100)}%; en partidos, ${Math.round(D.pesoModelo.partidos * 100)}%, porque la simulación de 6 temporadas mostró que ahí no aporta. Los “N o más” por debajo de la línea se corrigen cada lunes con lo que de verdad entró, y los jugadores de banca llevan su propia corrección.</li>
      <li><b>Dinero simulado.</b> Nada es dinero real hasta que las pruebas digan que hay ventaja.</li></ul></section>
      <section class="tarjeta"><div class="ceja" style="color:var(--violeta)"><span>De dónde salen los datos</span></div><p class="sub">Partidos, estadísticas de jugadores, lesionados y líneas: páginas públicas de ESPN, con las cuotas de DraftKings como casa de referencia. ${con1 ? "1xBet (ganador y jugadores) llega por OddsPapi hasta 2 veces al día; va “por comprobar” porque no tiene permiso vigente en la lista de la Segob." : "1xBet llegará por OddsPapi cuando se guarde su llave."} Caliente: solo ganador. Kalshi y Polymarket solo como referencia de precio justo. Uso personal, sin revender. La referencia es una casa de Estados Unidos: el precio que cuenta es el de tu casa, y para eso está la calculadora de cada opción.</p></section>`;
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
const V = { sb: null, caja: {}, falla: false, visto: null, leido: null, reloj: null };      // visto: marcador y estadísticas; leido: solo el marcador
// por la compu llegan 2 o 3 KB: el marcador y los numeros de los jugadores con pick. Directo de ESPN son 48 KB por cada partido en juego
async function vivoCompu() {
  const r = await apiS("GET", "vivo?f=" + D.fecha); if (!r || !r.sb) throw new Error("sin marcador");
  V.sb = Object.fromEntries(Object.entries(r.sb).map(([i, g]) => [i, { estado: g.estado, detalle: detES(g.detalle), caido: CAIDO.test(g.nombre || ""), local: g.local, visita: g.visita }]));
  for (const [i, c] of Object.entries(r.caja || {})) V.caja[i] = { fin: c.fin, ...Object.fromEntries(Object.entries(c.jug || {}).map(([k, j]) => [k, { ...j, jugo: true }])) };
  V.leido = V.visto = new Date(); V.falla = false;
}
async function vivoCarga() {
  if (SRV) try { await vivoCompu(); return E.tab === "vivo" ? pinta() : pintaSiPuede(E.tab === "partidos" || E.tab === "mejor"); } catch { }      // si la compu no pudo leerlo, se pide directo
  try {
    const r = await fetch(ESPN + "scoreboard?dates=" + D.fecha.replace(/-/g, "") + "&limit=50", { cache: "no-store" });
    const d = await r.json(); V.sb = {};
    for (const ev of d.events || []) {
      const c = ev.competitions[0], t = Object.fromEntries(c.competitors.map(x => [x.homeAway, x]));
      V.sb[ev.id] = { estado: ev.status.type.state, detalle: detES(ev.status.type.shortDetail), caido: CAIDO.test(ev.status.type.name || ""), local: +t.home.score || 0, visita: +t.away.score || 0 };
    }
    V.leido = new Date(); if (E.tab !== "vivo") { V.falla = false; return pintaSiPuede(E.tab === "partidos" || E.tab === "mejor"); }      // en Partidos basta el marcador: las estadísticas de cada jugador solo se bajan en Vivo
    const con = new Set(PICKS.filter(x => x.fecha === D.fecha && x.quien).map(x => x.partido));
    await Promise.all([...con].filter(id => V.sb[id] && V.sb[id].estado !== "pre" && !(V.caja[id] && V.caja[id].fin)).map(async id => {
      const b = await (await fetch(ESPN + "summary?event=" + id, { cache: "no-store" })).json(), m = { fin: V.sb[id].estado === "post" };
      for (const t of (b.boxscore || {}).players || []) for (const g of t.statistics || []) for (const a of g.athletes || []) {
        const o = {}; (g.keys || []).forEach((k, i) => o[k] = (a.stats || [])[i]);
        m[a.athlete.id] = { min: +o.minutes || 0, pts: +o.points || 0, reb: +o.rebounds || 0, ast: +o.assists || 0, rob: +o.steals || 0, tap: +o.blocks || 0, per: +o.turnovers || 0, faltas: +(o.fouls ?? (a.stats || [])[(g.labels || g.names || []).indexOf("PF")]) || 0,
          tpm: +String(o["threePointFieldGoalsMade-threePointFieldGoalsAttempted"] || "0").split("-")[0] || 0, jugo: (a.stats || []).length > 0 };
      }
      V.caja[id] = m;
    }));
    V.falla = false; V.visto = new Date();
  } catch { V.falla = true; }
  if (E.tab === "vivo") pinta(); else pintaSiPuede(E.tab === "partidos" || E.tab === "mejor");
}
const enCancha = p => { const v = V.sb && V.sb[p.id], ini = new Date(p.inicio) - Date.now(); return !p.caido && !(v && v.caido) && p.estado !== "post" && !(v && v.estado === "post") && ini <= 0 && ini > -5 * 36e5; };
const vivoToca = () => E.tab === "vivo" || (E.tab === "mejor" && !!SRV && D.partidos.some(p => enCancha(p) && PICKS.some(x => x.partido === p.id && x.fecha === D.fecha && x.estado === "pendiente"))) || (E.tab === "partidos" && E.liga === "nba" && (!E.partido || E.sub === "resumen") && D.partidos.some(enCancha));
function vivoReloj() { clearInterval(V.reloj); if (D && (E.tab === "vivo" || E.tab === "partidos" || E.tab === "mejor")) { const va = () => { if (!document.hidden && vivoToca()) vivoCarga(); }; va(); V.reloj = setInterval(va, 30000); } }
function vivoDe(x) {      // -> { txt, bien: true si ya entro, false si ya no, null si sigue; va: cuanto lleva; meta }
  const g = V.sb[x.partido]; if (!g) return null;
  let va = null, meta = x.linea, txt = "", bien = null, nota = "";
  if (g.caido) txt = "El partido no se juega hoy: el pick se anula";
  else if (x.quien) {
    const j = (V.caja[x.partido] || {})[x.quien];
    if (g.estado === "pre") txt = "Aún no empieza";
    else if (!V.caja[x.partido]) txt = V.falla ? "ESPN no contestó" : "Leyendo sus números…";
    else if (!j || !j.jugo) txt = g.estado === "post" ? "No jugó: anulada" : "Todavía no entra a la cancha";
    else { va = val(j, x.tipo); const llego = x.lado === "llega" ? va >= meta : va > meta;
      const enj = g.estado === "in", fin = enj && j.min >= 6 && x.minE ? va / j.min * Math.max(x.minE, j.min) : null;
      const rit = fin != null ? ` A este ritmo acaba en ${Math.round(fin)}.` : "", ft = enj && j.faltas >= 4 ? ` Ojo: lleva ${j.faltas} faltas.` : ""; nota = `${plural(j.min, "minuto jugado", "minutos jugados")}.${rit}${ft}`;
      if (x.lado === "menos") { bien = g.estado === "post" ? va < meta : va < meta ? null : false; txt = `Lleva ${va} (${j.min} min). ${va > meta ? "Ya se pasó: falló" : g.estado === "post" ? "Entró" : "Falla con " + (Math.floor(meta) + 1) + "." + rit + ft}`; }
      else { bien = llego ? true : g.estado === "post" ? false : null; txt = `Lleva ${va} de ${x.lado === "llega" ? meta : Math.floor(meta) + 1} (${j.min} min). ${llego ? "Ya entró" : g.estado === "post" ? "Falló" : "Le faltan " + ((x.lado === "llega" ? meta : Math.floor(meta) + 1) - va) + "." + rit + ft}`; }
    }
  } else {
    const rm = g.local - g.visita, tot = g.local + g.visita, L = x.linea || 0;
    const d = { ml_local: rm, ml_visita: -rm, sp_local: rm + L, sp_visita: -(rm + L), mas: tot - L, menos: L - tot }[x.lado];
    if (g.estado === "pre") txt = "Aún no empieza";
    else {
      const suma = x.lado === "mas" || x.lado === "menos", acabo = g.estado === "post";
      bien = acabo ? (d === 0 ? null : d > 0) : x.lado === "mas" && d > 0 ? true : x.lado === "menos" && d < 0 ? false : null;
      txt = acabo ? (suma ? `Terminó con ${tot} puntos. ` : "") + (d > 0 ? "Entró" : d < 0 ? "Falló" : "Quedó exacto: no cuenta")
        : suma ? `Van ${tot} puntos.${bien === true ? " Ya entró" : bien === false ? " Ya se pasó: falló" : x.lado === "menos" ? " " + fallaCon(x) + "." : ""}` : d > 0 ? "Va ganando la apuesta" : d < 0 ? "Va perdiendo la apuesta" : "Va empatada";
      if (suma) va = tot;
    }
  }
  return { txt, bien, va, meta, nota };
}
function pickVivo(L) {      // L: el mismo pick en una o mas secciones
  const x = L[0], r = vivoDe(x); if (!r) return "";
  return `<div class="pv"><small>${secc(L)}</small><div class="pkt"><b>${esc(x.txt)}</b><span class="num">${cu(x.cuota)}</span></div>${avance(x) || `<div class="sub ${r.bien === true ? "pos" : r.bien === false ? "neg" : ""}">${r.txt}</div>`}</div>`;
}
// Lucky completa, arriba de todo mientras se juega
function luckyVivo() {
  const s = series("lucky").find(s => s.fecha === D.fecha); if (!s || !s.L.some(x => V.sb[x.partido] && V.sb[x.partido].estado !== "pre")) return "";
  const L = s.L.map(x => { const v = x.estado === "pendiente" ? vivoDe(x) : null, g = V.sb[x.partido] || {}, nula = x.estado === "nula" || !!g.caido || !!(v && g.estado === "post" && V.caja[x.partido] && !(V.caja[x.partido][x.quien] || {}).jugo);
    return { x, nula, bien: x.estado === "gano" ? true : x.estado === "perdio" ? false : v ? v.bien : null, va: v && v.va, juega: g.estado === "in" }; });
  const si = L.filter(z => z.bien === true).length, no = L.filter(z => z.bien === false), de = L.length - L.filter(z => z.nula).length, t = no.length ? `<span class="pildora mal">Se cayó</span>` : de && si === de ? `<span class="pildora ok">¡Entró!</span>` : `<span class="pildora prac">Viva · van ${si} de ${de}</span>`;
  return `<section class="tarjeta luc"><div class="ceja"><span>Lucky · paga ${cu(s.L.reduce((a, x) => a * x.cuota, 1))}</span>${t}</div><p style="margin:8px 0 0">${L.map(z => `${z.nula ? "➖" : z.bien === true ? "✅" : z.bien === false ? "❌" : z.juega ? "🏀" : "⏳"} ${esc(apellido(z.x))}${z.va != null && z.bien == null ? ` <span class="num">${z.va}</span><span class="sub"> (${z.x.lado === "menos" ? "menos" : "más"} de ${z.x.linea})</span>` : ""}`).join(" · ")}</p></section>`;
}
function vistaVivo() {
  if (!V.sb) return V.falla ? `<p class="vacio">No pude leer el marcador en vivo: ESPN no contestó. Revisa tu conexión y vuelve a entrar a esta pestaña.</p>` : `<p class="vacio">Leyendo el marcador…</p>`;
  const hoy = PICKS.filter(x => x.fecha === D.fecha), orden = { in: 0, pre: 1, post: 2 };
  const js = D.partidos.filter(p => V.sb[p.id]).sort((a, b) => orden[V.sb[a.id].estado] - orden[V.sb[b.id].estado]);
  const caja = (p, e, der) => `<section class="tarjeta vv"><div class="ceja">${e}</div>${der}</section>`, fe = (e, n, o) => `<div class="vf${n != null && n < o ? " p" : ""}">${camiseta(e, 34)}<b>${esc(e.corto)}</b><span class="num">${n ?? ""}</span></div>`;
  return `<h2>En vivo</h2><p class="sub" style="margin:-10px 0 0">Se actualiza cada 30 segundos.</p>` + luckyVivo() + (js.map(p => { const g = V.sb[p.id], hay = !g.caido && g.estado !== "pre", gr = unicos(hoy.filter(x => x.partido === p.id));
    return caja(p, `<span class="pildora ${g.estado === "in" ? "ok" : "gris"}">${g.caido ? esc(g.detalle) : g.estado === "pre" ? hora(p.inicio) : esc(g.detalle)}</span>${g.estado === "in" ? '<span class="pildora mal">EN VIVO</span>' : ""}`, fe(p.local, hay ? g.local : null, g.visita) + fe(p.visita, hay ? g.visita : null, g.local)
      + (gr.map(pickVivo).join("") || `<div class="pv sub">Sin picks en este partido.</div>`) + `<div class="fila"><button class="boton" data-abrir="${p.id}">Ver el partido</button></div>`); }).join("") || (D.partidos.length ? `<p class="nota">El marcador en vivo no contestó. Estos son los partidos de hoy; reintento solo.</p>` + D.partidos.map(p => caja(p, `<span class="pildora gris">${p.estado === "pre" ? hora(p.inicio) : p.estado === "post" ? "Final" : "En juego"}</span>`, fe(p.local) + fe(p.visita) + `<small class="sub">sin marcador por ahora</small>`)).join("") : `<p class="vacio">Hoy no hay partidos.</p>`))
    + `<p class="sub">${V.falla ? "Se perdió la conexión con el marcador; reintento solo. " : ""}Último dato: ${V.visto ? V.visto.toLocaleTimeString("es-MX").replace(/\.$/, "") : "—"}. El resultado oficial del pick se anota cuando termina el partido.</p>`;
}

function pinta() {
  $("#menu").innerHTML = TABS.map(([k, n, d]) => `<button data-tab="${k}" ${E.tab === k ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>${n}</button>`).join("");
  if (!D) return;
  const viejo = (Date.now() - new Date(D.generado)) / 60000, otroDia = dLocal(D.generado) !== dLocal(Date.now());
  $("#sello").innerHTML = `${viejo > 95 ? `<b class="neg">Datos en pausa desde ${otroDia ? fcorta(D.generado) + ", " : ""}${hora(D.generado)}</b>` : `<i class="pt${SRV ? "" : " gris"}"></i>Actualizado ${hora(D.generado)}`}${FALLA ? ` · <b class="neg">sin conexión</b>` : ""}<br>${plural(D.partidos.length, "partido", "partidos")} · ${plural(D.conteo.opciones, "opción", "opciones")}`;
  const llave = x => (x.querySelector("summary") || x).textContent.slice(0, 60), abiertos = new Set([...document.querySelectorAll("#vista details[open]")].map(llave));
  $("#vista").innerHTML = { mejor: vistaMejor, partidos: vistaPartidos, jugadores: vistaJugadores, vivo: vistaVivo, historial: vistaHistorial }[E.tab]();
  if (abiertos.size) for (const x of document.querySelectorAll("#vista details")) if (abiertos.has(llave(x))) x.open = true;
  for (const c of document.querySelectorAll(".tabs")) { const a = c.querySelector("[aria-pressed=true]"); if (a) c.scrollLeft = a.offsetLeft - c.offsetLeft - (c.clientWidth - a.offsetWidth) / 2;
    const f = () => c.classList.toggle("sigue", c.scrollWidth - c.clientWidth - c.scrollLeft > 8); f(); c.onscroll = f; }
}
// la direccion guarda la pestaña y el partido abierto, para que el boton Atras del celular regrese a donde estabas
const HIST = [["resumen", "Resumen"], ["avisos", "Avisos"], ["modelo", "Modelo"], ["sim", "Simulación"], ["reglas", "Reglas"], ["cuidado", "Juego responsable"]];
function ruta() { const h = E.tab === "mejor" && E.mj !== "dia" ? "mejor/" + E.mj : E.tab === "partidos" && E.partido ? "partidos/" + E.partido : E.tab === "historial" && E.hist !== "resumen" ? "historial/" + E.hist : E.tab; if (location.hash.slice(1) !== h) { try { location.hash = h; } catch { } } }
function deRuta() {
  const [t, id] = location.hash.slice(1).split("/"); if (!TABS.some(x => x[0] === t)) return false;
  const par = t === "partidos" ? id || null : null, hist = t !== "historial" ? E.hist : HIST.some(x => x[0] === id) ? id : "resumen", mj = t !== "mejor" ? E.mj : MJ.some(x => x[0] === id) ? id : "dia";
  const c = t !== E.tab || par !== (E.partido || null) || hist !== E.hist || mj !== E.mj; E.tab = t; E.partido = par; E.hist = hist; E.mj = mj; return c;
}
async function respaldo(q) {
  const di = t => { const o = $("#resp"); if (o) o.textContent = t; };
  if (q === "copia") { const t = JSON.stringify(MIAS()); try { await navigator.clipboard.writeText(t); di("Respaldo copiado. Pégalo en el otro celular con “Pegar respaldo”, o guárdalo en tus notas."); } catch { prompt("Copia este texto y guárdalo:", t); } return; }
  const t = prompt("Pega aquí el respaldo:"); if (!t) return;
  try {
    const n = JSON.parse(t); if (!n || typeof n !== "object" || Array.isArray(n)) throw 0;
    const M = MIASX(), t0 = Date.now(); let k = 0;
    // llevan la hora de ahora, en el orden que tenian: si no, la marca de «quitada» que guarda la compu es mas nueva y las vuelve a borrar
    for (const [a, v] of Object.entries(n).sort((a, b) => String((a[1] || {}).ts || "") < String((b[1] || {}).ts || "") ? -1 : 1)) if (v && +v.cuota > 1 && v.casa) { M[String(a).slice(0, 200)] = { casa: String(v.casa).slice(0, 30), cuota: +v.cuota, monto: Math.max(0, Math.round(+v.monto || 0)), ts: new Date(t0 + k).toISOString(), txt: String(v.txt || "").slice(0, 140), fecha: String(v.fecha || "").slice(0, 10), clase: String(v.clase || "").slice(0, 12), juego: String(v.juego || "").slice(0, 24) }; k++; }
    guarda.set("mias", M); subeMias(); pinta(); di(`Listo: ${plural(k, "apuesta", "apuestas")} del respaldo.`);
  } catch { di("Ese texto no es un respaldo de BetMind. No cambié nada."); }
}

document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.tab) { E.tab = d.tab; E.partido = null; E.mj = "dia"; }
  else if (d.mj) { E.tab = "mejor"; E.mj = d.mj; }
  else if (d.cod === "da") { daCodigo(); return; }
  else if (d.cod === "copia") { try { navigator.clipboard.writeText(COD.c).then(() => { COD.copiado = true; pinta(); }, () => { }); } catch { } return; }
  else if (d.ira) { const [t, hh] = d.ira.split("/"); E.tab = t; E.partido = null; if (hh) E.hist = hh; }
  else if (d.avisos === "activa") { avisosActiva(); return; }
  else if (d.avisos === "quita") { if (confirm("¿Dejar de recibir avisos en este celular?")) avisosQuita(); return; }
  else if (d.avisos === "copia") { const a = guarda.get("avisos", null); if (!a) return; const no = () => { AV.ver = true; pinta(); }; try { navigator.clipboard.writeText(a.llave).then(() => { AV.copiada = true; pinta(); }, no); } catch { no(); } return; }
  else if (d.avisos === "no") guarda.set("avisos.no", true);
  else if (d.compu === "activa") { compuActiva(); return; }
  else if (d.compu === "prueba") { compuPrueba(); return; }
  else if (d.compu === "quita") { if (confirm("¿Dejar de recibir avisos en este celular?")) compuQuita(); return; }
  else if (d.instala) { const i = INST; INST = null; try { i && i.prompt(); } catch { } }
  else if (d.abrir) { E.tab = "partidos"; E.partido = d.abrir; if (d.jug) { const [p, j] = jugadorDe(d.jug); if (j) { E.sub = "jugadores"; E.lado = j.lado; E.jug = j.id; } } else if (!b.classList.contains("boton")) E.sub = "resumen"; }
  else if (d.cambio) E.cambio = !E.cambio;
  else if (d.apv) E.apv = true;
  else if (d.volver) E.partido = null;
  else if (d.sub) E.sub = d.sub;
  else if (d.lado) E.lado = d.lado;
  else if (d.baja) E.baja = E.baja === d.baja ? null : d.baja;
  else if (d.stat) E.stat[d.de] = d.stat;
  else if (d.guarda) {
    const f = b.closest(".calc"), o = $("output", f), q = parseFloat(String($(".mq", f).value).replace(",", ".")), mo = Math.max(0, Math.round(parseFloat(String($(".mm", f).value).replace(/[^0-9.]/g, "")) || 0));
    const x = laDe(d.guarda);
    if (!(q >= 1.01 && q < (x && x.patas ? 1000 : 100))) { o.innerHTML = `<b class="neg">Escribe la cuota a la que entraste, por ejemplo ${x && x.patas ? cu(x.patas.reduce((a, z) => a * z.cuota, 1)) : "1.52"}.</b>`; return; }
    const M = MIASX(), casa = $(".mc", f).value;
    M[d.guarda] = { casa, cuota: q, monto: mo, ts: new Date().toISOString(), txt: x ? x.txt : "", fecha: x ? x.fecha : "", clase: x ? x.clase : "", juego: x ? x.juego : "" };
    guarda.set("mias", M); subeMias(); guarda.set("casa", casa); if (mo) guarda.set("monto", String(mo)); E.tomando = null;
  }
  else if (d.tome != null) E.tomando = d.tome || null;
  else if (d.quita) { if (!confirm("¿Quitar esta apuesta de tus registros?")) return; const M = MIASX(); M[d.quita] = { borrada: true, ts: new Date().toISOString() }; guarda.set("mias", M); subeMias(); }
  else if (d.resp) { respaldo(d.resp); return; }
  else if (d.jug) E.jug = E.jug === d.jug ? null : d.jug;
  else if (d.nov) guarda.set("nov", d.nov);
  else if (d.hist) E.hist = d.hist;
  else if (d.hf) { E.hf = d.hf; E.hn = {}; }
  else if (d.hn) E.hn[d.hn] = (E.hn[d.hn] || { gem: 10, luc: 10, ap: 10, mias: 10, rac: 10, sem: 3, noc: 3, nov: 3 }[d.hn] || 5) + 20;
  else if (d.bc) E.bc = d.bc;
  else if (d.orden) E.orden = d.orden;
  else if (d.ord) E.ord = d.ord;
  else if (d.masj) E.nj = (E.nj || 60) + 60;
  else if (d.otra) { carga(); return; }
  else if (d.liga) E.liga = d.liga;
  else if (d.pt) { E.pt = d.pt; E.partido = null; }
  else if (d.ht) E.ht = d.ht;
  else if (d.mas) E.mas = E.mas === d.mas ? false : d.mas;
  else return;
  pinta(); ruta();
  if (d.tab || d.abrir || d.volver || d.ira || d.mj) scrollTo(0, 0);
  if (d.tab || d.abrir || d.volver || d.liga || d.sub || d.mj) vivoReloj();
  if ((d.tab === "historial" || d.hist || d.ira) && SRV && Date.now() - ULT > 5000) deHistorial().then(pintaSiPuede);
  if (d.tome) { const el = document.querySelector(".mq"); el && el.focus(); }
  if (d.abrir && d.jug) setTimeout(() => { const el = document.querySelector(`.jug button[data-jug="${d.jug}"]`); el && el.scrollIntoView({ block: "center" }) }, 30);
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.calc) { guarda.set("cuota." + t.dataset.calc, t.value); $("#o_" + CSS.escape(t.dataset.calc)).innerHTML = veredicto(t.value, parseFloat(t.dataset.p)); }
  else if (t.id === "buscar") { E.q = t.value; E.nj = 60; const pos = t.selectionStart; pinta(); const n = $("#buscar"); n.focus(); n.setSelectionRange(pos, pos); }
});
document.addEventListener("change", e => { const t = e.target; if (t.dataset.casa) { guarda.set("casa." + t.dataset.casa, t.value); guarda.set("casa", t.value); } });
addEventListener("hashchange", () => { if (deRuta()) { pinta(); vivoReloj(); scrollTo(0, 0); } });

function limpia() {      // los precios que escribiste en la calculadora otro dia ya no sirven
  try { for (const k of Object.keys(localStorage)) if ((k.startsWith("bmnba.cuota.") || k.startsWith("bmnba.casa.")) && !k.includes(D.fecha)) localStorage.removeItem(k); } catch { }
}
// hay otra version de la pagina en la compu: se recarga sola, si no estas escribiendo algo. Una sola vez por version, para no quedarse dando vueltas
const VER = document.body.dataset.v || "";
function versionNueva() {
  if (!SRV || !SRV.pagina || !VER || SRV.pagina === VER || E.tomando || (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) return;
  try { if (sessionStorage.getItem("bmnba.recarga") === SRV.pagina) return; sessionStorage.setItem("bmnba.recarga", SRV.pagina); if (sessionStorage.getItem("bmnba.recarga") !== SRV.pagina) return; } catch { return; }
  location.reload();
}
let REV = "", TODO = 0;      // de que version del repo son los datos que ya tengo, y cuando se bajo todo por ultima vez
let SRV_FALLO = false;
const pintaSiPuede = si => { if (si && D && !E.tomando && !(document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName))) pinta(); };      // sin estorbar a quien esta escribiendo
// lo que solo se ve en Historial: los minutos de GitHub y la bitacora de la compu
async function deHistorial() {
  const [g, b] = await Promise.all([apiS("GET", "gasto").catch(() => null), apiS("GET", "bitacora").catch(() => null)]); let c = false;
  if (g && JSON.stringify(g) !== JSON.stringify(GAS)) { GAS = g; c = true; }
  if (b && JSON.stringify(b) !== JSON.stringify(BIT)) { BIT = b; c = true; }
  return c && E.tab === "historial";
}
async function carga() {
  // «no-cache»: el celular pregunta si el archivo cambio y, si no, usa el que ya tiene (antes bajaba todo cada 5 minutos aunque nada cambiara)
  const j = async f => { try { const r = await fetch(f.includes("/") ? f : "datos/" + f, { cache: "no-cache" }); if (r.status === 401 && COMPU) location.href = "entrar"; return r.ok ? await r.json() : null } catch { return null } };
  let srvCambio = false;
  if (COMPU) { try { const y = await apiS("GET", "yo"); if (y && y.servidor) { const antes = !SRV; const lo = z => JSON.stringify([z.push, z.apuestas, z.repo.mala, z.sinSesion, z.sola]); srvCambio = antes || lo(y) !== lo(SRV); SRV = y; versionNueva(); if (antes || SUBE) subeMias(); if (antes && AV.id !== undefined) compuOtraVez(); } } catch { if (D) SRV_FALLO = true; }
    if (SRV && (!D || E.tab === "historial")) deHistorial().then(pintaSiPuede);
    // la compu dice de que version son sus datos: si es la misma que ya tengo, no hay nada que bajar
    if (D && !FALLA && !SINP && !SRV_FALLO && SRV && SRV.repo && SRV.repo.rev && SRV.repo.rev === REV && Date.now() - TODO < 30 * 6e4) { ULT = Date.now(); pintaSiPuede(srvCambio); return; }
  }
  const rev = SRV && SRV.repo && !SRV_FALLO ? SRV.repo.rev : ""; SRV_FALLO = false;
  const [h, p, x, en, co] = await Promise.all([j("hoy.json"), j("picks.json"), j("examen.json"), j("entrenamiento.json"), j("corridas.json")]);
  const [nc, eu, sim, as, nov, av, tem, sem, noc] = await Promise.all([j("ncaa.json"), j("euroliga.json"), j("simulacion.json"), j("apuestas_sim.json"), j("./novedades.json"), j("avisos.json"), j("temporada.json"), j("semanas.json"), j("noches.json")]);
  ULT = Date.now();
  const otra = () => setTimeout(() => { if ((FALLA || (COMPU && !SRV)) && !document.hidden) carga(); }, 30000);
  if (!h) {       // no llego lo principal: se queda lo ultimo que cargo y se reintenta
    FALLA = true;
    if (!D) $("#vista").innerHTML = `<p class="vacio">No pude leer los datos. Reintento solo en medio minuto; también puedes recargar la página.</p>`; else pinta();
    return otra();
  }
  const primera = !D, antes = FALLA;
  const nuevo = primera || srvCambio || D.generado !== h.generado || (p && JSON.stringify(PICKS) !== JSON.stringify(p)) || antes !== !p || (av && JSON.stringify(av) !== JSON.stringify(AVS));
  D = h;
  if (p) { PICKS = p; SINP = false; } else if (primera) SINP = true;      // si los picks no llegan, se quedan los que ya estaban
  FALLA = !p;
  if (h && p) { REV = rev; TODO = Date.now(); }
  TEM = tem || TEM; SEM = Array.isArray(sem) ? sem : SEM; NOC = Array.isArray(noc) ? noc : NOC;
  EX = x || EX; ENT = en || ENT; COR = co || COR; NC = nc || NC; EU = eu || EU; SIM = sim || SIM; AS = as || AS; NOV = nov || NOV; AVS = av || AVS;
  if (primera) { limpia(); deRuta(); vivoReloj(); avisosMira(); }
  pintaSiPuede(nuevo);
  if (FALLA || (COMPU && !SRV)) otra();
}
if (AV.soporta) navigator.serviceWorker.addEventListener("message", e => {      // tocaron un aviso con la pagina ya abierta
  const ir = e.data && e.data.ir;
  if (typeof ir === "string" && /^[a-z]+(\/[a-z0-9]+)?$/.test(ir) && D) { location.hash = ir; if (deRuta()) { pinta(); vivoReloj(); scrollTo(0, 0); } }
  carga();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && D && Date.now() - ULT > 60000) carga(); });
pinta(); carga();
setInterval(() => { if (!document.hidden) carga(); }, 5 * 60000);   // el motor publica cada 20 minutos; la pagina revisa cada 5
