"""Simulacion con dinero: que habria pasado si hubieramos apostado a los mercados de partido (ganador, handicap, total)
en todas las temporadas guardadas, con el modelo viendo solo lo anterior y pagando la cuota real de cierre.
$100 por apuesta. Aprende dos cosas, y solo las acepta si funcionan en las dos mitades de las temporadas:
  1) cuanto peso darle al modelo frente a la casa (w_eq),   2) en que tipo de apuesta hay o no hay ventaja.
Escribe web/datos/apuestas_sim.json y, si hay algo aceptado, params.json.    Uso: python apuestas_sim.py"""
import json, math, os, sys, collections, datetime as dt
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
from modelo import Modelo, cargar
RAIZ = os.path.join(AQUI, "..")


def dec(am):
    try:
        am = float(am)
    except Exception:
        return None
    if abs(am) < 100:
        return None
    return round(1 + am / 100, 3) if am > 0 else round(1 + 100 / -am, 3)


def phi(z):
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def linea_de(j, viejas):
    L = j.get("linea") or {}
    if L.get("mlLocal"):
        tot = None
        try:
            tot = float(L["total"]["over"]["close"]["line"][1:])
        except Exception:
            pass
        out = {"spread": L.get("spread"), "total": tot, "mlLocal": dec(L.get("mlLocal")), "mlVisita": dec(L.get("mlVisita")),
               "spLocal": dec(L.get("spLocal")), "spVisita": dec(L.get("spVisita")), "mas": dec(L.get("mas")), "menos": dec(L.get("menos"))}
        v = viejas.get(j["id"]) or {}
        if out["total"] is None and v.get("total"):
            out["total"] = v["total"]; out["mas"] = v.get("mas") or out["mas"]; out["menos"] = v.get("menos") or out["menos"]
        return out
    return viejas.get(j["id"]) or None


def roi(fs):
    n = len(fs); g = sum(f["g"] for f in fs)
    return {"n": n, "gano": sum(1 for f in fs if f["g"] > 0), "dinero": round(g * 100), "roi": round(g / n, 4) if n else 0}


def main():
    par = json.load(open(os.path.join(AQUI, "params.json")))
    rv = os.path.join(RAIZ, "datos", "lineas_viejas.json")
    viejas = json.load(open(rv)) if os.path.exists(rv) else {}
    juegos = cargar(os.path.join(RAIZ, "datos", "juegos"))
    m = Modelo(par)
    F = []
    for i, j in enumerate(juegos):
        L = linea_de(j, viejas) if i >= 250 else None
        if L:
            pe = m.previa_equipos(j["local"]["id"], j["visita"]["id"], j["fecha"])
            mg, tt = j["local"]["pts"] - j["visita"]["pts"], j["local"]["pts"] + j["visita"]["pts"]
            def fila(mer, lado, c1, c2, mod, v, fav=None):
                if not c1 or not c2 or not (1.02 < c1 < 15) or not (1.02 < c2 < 15):
                    return
                casa = (1 / c1) / (1 / c1 + 1 / c2)
                F.append({"T": j["temporada"], "d": j["fecha"][:10], "mer": mer, "lado": lado, "fav": fav, "casa": casa, "mod": mod, "c": c1,
                          "y": 1 if v > 0 else 0, "g": (c1 - 1) if v > 0 else 0.0 if v == 0 else -1.0, "nula": v == 0})
            pl = pe["pLocal"]
            if L.get("mlLocal") and L.get("mlVisita"):
                fila("ganador", "local", L["mlLocal"], L["mlVisita"], pl, mg, L["mlLocal"] < L["mlVisita"])
                fila("ganador", "visita", L["mlVisita"], L["mlLocal"], 1 - pl, -mg, L["mlVisita"] < L["mlLocal"])
            if L.get("spread") is not None:
                ps = phi((pe["margen"] + L["spread"]) / par["sd_margen"])
                fila("handicap", "local", L.get("spLocal"), L.get("spVisita"), ps, mg + L["spread"], L["spread"] < 0)
                fila("handicap", "visita", L.get("spVisita"), L.get("spLocal"), 1 - ps, -(mg + L["spread"]), L["spread"] > 0)
            if L.get("total"):
                pt = phi((pe["total"] - L["total"]) / par["sd_total"])
                fila("total", "mas", L.get("mas"), L.get("menos"), pt, tt - L["total"])
                fila("total", "menos", L.get("menos"), L.get("mas"), 1 - pt, L["total"] - tt)
        m.aprender(j)
    temps = sorted({f["T"] for f in F})
    A, B = set(temps[0::2]), set(temps[1::2])
    nom = lambda t: f"{t - 1}-{str(t)[2:]}"
    print("filas", len(F), "temporadas", temps, flush=True)
    # ---- 1) peso del modelo frente a la casa ----
    def ll(fs, w):
        s = 0.0
        for f in fs:
            p = min(0.99, max(0.01, f["casa"] + w * (f["mod"] - f["casa"])))
            s -= math.log(p if f["y"] else 1 - p)
        return s / max(len(fs), 1)
    pesos, W = [], {}
    for mer in ("ganador", "handicap", "total"):
        fs = [f for f in F if f["mer"] == mer and not f["nula"]]
        fa, fb = [f for f in fs if f["T"] in A], [f for f in fs if f["T"] in B]
        rej = [x / 100 for x in range(0, 55, 5)]
        wa, wb, wt = min(rej, key=lambda w: ll(fa, w)), min(rej, key=lambda w: ll(fb, w)), min(rej, key=lambda w: ll(fs, w))
        ok = wa > 0 and wb > 0 and ll(fb, wa) < ll(fb, 0) and ll(fa, wb) < ll(fa, 0)
        W[mer] = min(wa, wb) if ok else 0.0
        pesos.append({"mercado": mer, "n": len(fs), "mitadA": wa, "mitadB": wb, "todo": wt, "aceptado": W[mer], "errCasa": round(ll(fs, 0), 5), "errModelo": round(ll(fs, 1), 5), "errMezcla": round(ll(fs, W[mer]), 5)})
        print(" peso", mer, pesos[-1], flush=True)
    for f in F:
        f["p"] = f["casa"] + W[f["mer"]] * (f["mod"] - f["casa"]); f["vm"] = f["mod"] * f["c"] - 1; f["v"] = f["p"] * f["c"] - 1
    # ---- 2) estrategias ----
    def por_temp(fs):
        return [dict(roi([f for f in fs if f["T"] == t]), temporada=nom(t)) for t in temps]
    def del_dia(fs, clave, tope=1):
        dias = collections.defaultdict(list)
        for f in fs:
            dias[f["d"]].append(f)
        return [f for d in dias.values() for f in sorted(d, key=clave)[:tope]]
    E = []
    def estrategia(nombre, que, fs):
        r = roi(fs); ra, rb = roi([f for f in fs if f["T"] in A]), roi([f for f in fs if f["T"] in B])
        E.append(dict(r, nombre=nombre, que=que, temporadas=por_temp(fs), mitadA=ra["roi"], mitadB=rb["roi"], sobrevive=bool(ra["n"] >= 150 and rb["n"] >= 150 and ra["roi"] > 0 and rb["roi"] > 0)))
        print(f"  {nombre:34s} n={r['n']:6d} roi {r['roi'] * 100:+6.2f}%  $ {r['dinero']:+8d} | A {ra['roi'] * 100:+.1f}% B {rb['roi'] * 100:+.1f}% | {'SOBREVIVE' if E[-1]['sobrevive'] else '-'}", flush=True)
    estrategia("Apostar a todo, a ciegas", "Todas las opciones de todos los partidos. Es lo que cobra la casa por jugar.", F)
    for mer in ("ganador", "handicap", "total"):
        for u in (0.03, 0.06, 0.10):
            estrategia(f"{mer.replace('handicap', 'hándicap')}: el modelo ve {int(u * 100)}% o más", f"Solo cuando el modelo solo (sin mezclar con la casa) ve {int(u * 100)}% o más de ventaja en {mer.replace('handicap', 'hándicap')}.", [f for f in F if f["mer"] == mer and f["vm"] >= u])
    estrategia("La del día (reglas de hoy)", "Una al día: acierto 65-80%, cuota 1.40 o más, ventaja no peor que -4%. La de más acierto.", del_dia([f for f in F if 0.65 <= f["p"] <= 0.80 and f["c"] >= 1.40 and f["v"] >= -0.04], lambda f: -f["p"]))
    estrategia("El plan (reglas de hoy)", "Hasta 3 al día: cuota 1.40-1.70 y ventaja de 2% o más.", del_dia([f for f in F if 1.40 <= f["c"] <= 1.70 and f["v"] >= 0.02], lambda f: -f["v"], 3))
    estrategia("Élite (regla de antes del 27 de diciembre)", "Una al día: cuota 1.70 o más, 58% o más segun el mercado.", del_dia([f for f in F if f["c"] >= 1.70 and f["casa"] >= 0.58 and f["v"] >= -0.02], lambda f: -f["v"]))
    estrategia("Favoritos claros (cuota menor a 1.40)", "Ganador del partido cuando la casa paga menos de 1.40.", [f for f in F if f["mer"] == "ganador" and f["c"] < 1.40])
    estrategia("No favoritos (cuota 2.50 o más)", "Ganador del partido cuando la casa paga 2.50 o más.", [f for f in F if f["mer"] == "ganador" and f["c"] >= 2.50])
    estrategia("Local no favorito con hándicap", "Hándicap del local cuando el local no es favorito.", [f for f in F if f["mer"] == "handicap" and f["lado"] == "local" and f["fav"] is False])
    estrategia("Menos puntos, siempre", "Total: siempre 'menos'.", [f for f in F if f["mer"] == "total" and f["lado"] == "menos"])
    estrategia("Más puntos, siempre", "Total: siempre 'más'.", [f for f in F if f["mer"] == "total" and f["lado"] == "mas"])
    estrategia("Modelo y casa de acuerdo en el favorito", "Ganador: favorito de la casa y el modelo le da todavía más.", [f for f in F if f["mer"] == "ganador" and f["fav"] and f["mod"] > f["casa"] + 0.03])
    estrategia("Modelo en contra de la casa (5 puntos)", "Cualquier mercado donde el modelo difiere 5 puntos o más de la casa, del lado del modelo.", [f for f in F if f["mod"] - f["casa"] >= 0.05])
    sob = [e["nombre"] for e in E if e["sobrevive"]]
    par["w_eq"] = W          # si la simulacion no acepta ningun peso, queda en 0: en partidos manda el mercado
    json.dump(par, open(os.path.join(AQUI, "params.json"), "w"), indent=1)
    con = collections.Counter(f["T"] for f in F if f["mer"] == "ganador" and f["lado"] == "local")
    out = {"hecho": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "apuestas": len(F), "partidos": sum(con.values()),
           "temporadas": [{"temporada": nom(t), "partidos": con[t]} for t in temps], "pesos": pesos, "estrategias": E, "sobreviven": sob}
    json.dump(out, open(os.path.join(RAIZ, "web", "datos", "apuestas_sim.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("sobreviven:", sob, "| pesos aceptados:", W)


if __name__ == "__main__":
    main()
