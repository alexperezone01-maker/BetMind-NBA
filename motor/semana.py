"""El resumen de la semana: cada lunes desde las 9 a.m. de Mexico, con lo que se jugo de lunes a domingo. Queda en web/datos/semanas.json (la pagina
lo ensena en Historial, pestana Modelo) y motor/avisos.py lo manda al celular una vez.

Espera a que todo lo del domingo este calificado y a que haya corrido el entrenamiento; si a las 11 a.m. falta algo, sale con lo que haya y lo dice.
"""
import datetime as dt, json, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from geminis import x2, series

RAIZ = os.path.join(AQUI, "..")
NOM = {"pts": "puntos", "reb": "rebotes", "ast": "asistencias", "tpm": "triples", "rob": "robos", "tap": "tapones", "pra": "pts + reb + ast", "pr": "pts + reb", "pa": "pts + ast", "ra": "reb + ast", "rt": "robos + tapones"}
MER = {"ml_local": "ganador", "ml_visita": "ganador", "sp_local": "hándicap", "sp_visita": "hándicap", "mas": "total", "menos": "total"}
LADO = {"mas": "más de", "menos": "menos de", "llega": "N o más"}
MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
MONTO_X2, MONTO_LUCKY = 100, 20


def dinero(v):
    v = round(v)
    return ("+" if v >= 0 else "−") + "$" + f"{abs(v):,}"


def toca(ahora, semanas, reg, ent):
    """-> (desde, hasta, si el entrenamiento ya corrio) cuando toca hacer el resumen, o None"""
    lunes = (ahora - dt.timedelta(days=ahora.weekday())).replace(hour=15, minute=0, second=0, microsecond=0)
    if not lunes <= ahora < lunes + dt.timedelta(hours=30):
        return None
    desde, hasta = (lunes - dt.timedelta(days=7)).date().isoformat(), (lunes - dt.timedelta(days=1)).date().isoformat()
    if any(s.get("hasta") == hasta for s in semanas):
        return None
    ya = any(e["fecha"] >= lunes.strftime("%Y-%m-%dT04:00Z") for e in ent)      # el entrenamiento es el domingo 10:33 p.m. de Mexico (lunes 4:33 UTC)
    falta = any(x["estado"] == "pendiente" and x["fecha"] <= hasta for x in reg)
    if (falta or not ya) and ahora < lunes + dt.timedelta(hours=2):
        return None
    return desde, hasta, ya


def cuenta(L):
    t = [x for x in L if x["estado"] in ("gano", "perdio")]
    return {"g": sum(x["estado"] == "gano" for x in t), "n": len(t), "gan": round(sum((x["cuota"] - 1 if x["estado"] == "gano" else -1) * (x.get("monto") or 0) for x in t), 2)}


def resume(reg, desde, hasta, ent, entreno):
    S = [x for x in reg if desde <= x["fecha"] <= hasta]
    C = {k: cuenta([x for x in S if x["clase"] == k]) for k in ("dia", "elite", "plan", "estrella", "apertura")}
    for k, monto in (("geminis", MONTO_X2), ("lucky", MONTO_LUCKY)):
        q = [x2(p) for p in series(S, k).values()]
        q = [z for z in q if z[0] in ("gano", "perdio")]
        C[k] = {"g": sum(z[0] == "gano" for z in q), "n": len(q), "gan": round(sum(monto * (z[1] - 1) for z in q), 2)}
    con = [x for x in S if x["clase"] == "apertura" and x["estado"] in ("gano", "perdio") and x.get("cierreP") is not None]
    favor, contra = sum(x["cierreP"] - x["casa"] >= 0.005 for x in con), sum(x["cierreP"] - x["casa"] <= -0.005 for x in con)
    # en que acerto mas y en que menos (cada opcion cuenta una vez, aunque salga en dos listas)
    M, vistos = {}, set()
    for x in S:
        if x["estado"] not in ("gano", "perdio") or (x["fecha"], x["txt"]) in vistos:
            continue
        vistos.add((x["fecha"], x["txt"]))
        k = NOM.get(x["tipo"], x["tipo"]) + " · " + LADO.get(x["lado"], x["lado"]) if x.get("quien") else MER.get(x["lado"], x["lado"])
        f = M.setdefault(k, [0, 0]); f[1] += 1; f[0] += x["estado"] == "gano"
    M = sorted(([k, g, n] for k, (g, n) in M.items() if n >= 4), key=lambda z: (-z[1] / z[2], -z[2]))
    tot = sum(C[k]["gan"] for k in ("dia", "elite", "plan", "geminis", "lucky"))
    de = lambda k, n: f'{n}: {C[k]["g"]} de {C[k]["n"]}'
    d = C["dia"]
    txt = []
    if d["n"]:
        txt.append(f'{de("dia", "La del día")} ({dinero(d["gan"])}).' + (f' {de("estrella", "Estrellas")} ({round(100 * C["estrella"]["g"] / C["estrella"]["n"])}%).' if C["estrella"]["n"] else ""))
    elif C["estrella"]["n"]:
        txt.append(f'{de("estrella", "Estrellas")} ({round(100 * C["estrella"]["g"] / C["estrella"]["n"])}%).')
    otros = [de(k, n) for k, n in (("plan", "El plan"), ("elite", "Élite"), ("geminis", "Géminis"), ("lucky", "Lucky")) if C[k]["n"]]
    if otros:
        txt.append(" · ".join(otros) + ".")
    if any(C[k]["n"] for k in ("dia", "elite", "plan", "geminis", "lucky")):
        txt.append(f"Dinero simulado de la semana: {dinero(tot)}.")
    if C["apertura"]["n"]:
        txt.append(f'{de("apertura", "Apertura")}' + (f"; el mercado se movió a nuestro favor en {favor} de {favor + contra}." if favor + contra else "."))
    if len(M) >= 2 and M[0][1] / M[0][2] > M[-1][1] / M[-1][2]:
        txt.append(f"Lo mejor: {M[0][0]} ({M[0][1]} de {M[0][2]}). Lo que más falló: {M[-1][0]} ({M[-1][1]} de {M[-1][2]}).")
    if not txt:
        txt.append("Esta semana no terminó ningún pick.")
    e = ent[-1] if ent and entreno else None
    if e:
        w, w0 = e.get("pesoModelo"), e.get("pesoAntes")
        s = f'El modelo se volvió a entrenar con {e["partidos"]:,} partidos y ' + ("mejoró sus números" if e.get("cambio") else "sus números se quedaron igual")
        if w is not None:
            s += f"; frente a la casa {'ahora pesa' if w0 is not None and w != w0 else 'sigue pesando' if w0 is not None else 'pesa'} {round(100 * w)}%"
        txt.append(s + ".")
        b, b0, pts, pts0 = (e.get(k) for k in ("abajo", "abajoAntes", "abajoPuntos", "abajoPuntosAntes"))
        if None not in (b, b0, pts, pts0) and b != b0:
            dice = lambda v, suma, quita, igual: igual if not v else f"les {suma if v > 0 else quita} {abs(v):g} {'punto' if abs(v) == 1 else 'puntos'}"
            txt.append(f"También corrigió los «N o más», porque entraban {'más' if b > b0 else 'menos'} de lo que decía: a los de 70 a 85% ahora {dice(pts, 'suma', 'quita', 'los deja igual')} (antes {dice(pts0, 'sumaba', 'quitaba', 'los dejaba igual')}).")
        b, b0, pts, pts0 = (e.get(k) for k in ("banca", "bancaAntes", "bancaPuntos", "bancaPuntosAntes"))
        if None not in (b, b0, pts, pts0) and b != b0 and round(abs(pts - pts0), 1):
            v = round(pts - pts0, 1)
            txt.append(f"A los jugadores de banca les {'subió' if v > 0 else 'bajó'} {abs(v):g} {'punto' if abs(v) == 1 else 'puntos'} en esos «N o más», porque entraban {'más' if v > 0 else 'menos'} de lo que decía.")
    else:
        txt.append("El entrenamiento de esta semana no corrió todavía.")
    f = lambda s: f"{int(s[8:10])} de {MES[int(s[5:7]) - 1]}"
    t = "Tu semana en BetMind NBA" + (f' · la del día {d["g"]} de {d["n"]}' if d["n"] else "")
    return {"desde": desde, "hasta": hasta, "t": t, "rango": f"{f(desde)} al {f(hasta)}", "clases": C, "dinero": round(tot, 2), "apertura": {"favor": favor, "contra": contra}, "mercados": M, "txt": txt}


def main(ahora=None):
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    lee = lambda n, d: json.load(open(os.path.join(RAIZ, "web", "datos", n), encoding="utf-8")) if os.path.exists(os.path.join(RAIZ, "web", "datos", n)) else d
    semanas, reg, ent = lee("semanas.json", []), lee("picks.json", []), lee("entrenamiento.json", [])
    t = toca(ahora, semanas, reg, ent)
    if not t:
        return None
    s = dict(resume(reg, t[0], t[1], ent, t[2]), hecho=ahora.strftime("%Y-%m-%dT%H:%MZ"))
    json.dump((semanas + [s])[-60:], open(os.path.join(RAIZ, "web", "datos", "semanas.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("resumen de la semana:", s["t"], "|", " ".join(s["txt"]))
    return s


if __name__ == "__main__":
    main()
