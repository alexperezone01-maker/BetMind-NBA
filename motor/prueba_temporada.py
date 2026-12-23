"""Las reglas de Apertura y de Geminis puestas a prueba con lo que va de la temporada, cada partido visto solo con lo anterior. Corre cada lunes
despues del entrenamiento y deja web/datos/temporada.json, que la pagina ensena en las secciones de cada una.

- Apertura: entrar a la cuota con la que abrio la linea donde el modelo difiere de 10 a 20 puntos. Se mide lo que rindio, cuantas veces el mercado
  se movio hacia el modelo y cuanto valia esa cuota segun el precio de cierre (lo mas parecido a la verdad: si sale negativo, el rendimiento
  puede ser suerte).
- Geminis: las dos mas probables de la noche que juntas pagan 2.00 o mas, con los precios de antes de empezar. Hasta el 21-dic-2026 solo hay
  guardados escalones de 1.45 o mas, asi que es una idea, no una copia exacta.
- Se cumplen los porcentajes: todos los "N o mas" que se pudieron haber escogido, tengan o no precio guardado. Si la pagina dice 70%, cuantas
  veces entro. No dice si dejan dinero: eso depende de lo que cobre la casa, y los precios completos se guardan desde el 22-dic-2026.

Los precios son de DraftKings, la casa de referencia. Uso:  python prueba_temporada.py
"""
import datetime as dt, json, glob, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from modelo import Modelo, cargar, STATS, valor, p_mas, _dia
from seguimiento import calibra, mu_de_casa
from hoy import REGLAS
import geminis

RAIZ = os.path.join(AQUI, "..")
TRAMOS = ((0.55, 0.60), (0.60, 0.65), (0.65, 0.70), (0.70, 0.75), (0.75, 0.80), (0.80, 0.85))


def fotos(juegos):
    """-> {partido: {"props", "hitos"}} de esta temporada, con lo que habia antes de empezar"""
    temp, F = juegos[-1].get("temporada"), {}
    fechas = {j["id"]: j["fecha"] for j in juegos if j.get("temporada") == temp}
    for f in sorted(glob.glob(os.path.join(RAIZ, "datos", "props", "*.jsonl"))):
        for l in open(f, encoding="utf-8"):
            d = json.loads(l)
            if d["id"] in fechas:
                F[d["id"]] = {k: [x for x in d.get(k) or [] if x.get("h") and x["h"] < fechas[d["id"]]] for k in ("props", "hitos")}
    for f in sorted(glob.glob(os.path.join(RAIZ, "datos", "previas", "*.json"))):
        for i, d in json.load(open(f, encoding="utf-8")).items():
            if i in fechas and d.get("props"):
                F[i] = {"props": d["props"], "hitos": d.get("hitos") or []}
    return F


def recorre(juegos, F, P):
    """-> (aperturas, {dia: [opciones para Geminis]}, [(porcentaje, entro) de cada "N o mas"])"""
    m, A, G, N, cal, W = Modelo(P), [], {}, [], P.get("cal") or {}, P.get("w_jug", 0.15)
    kf = P.get("k_forma") or {}
    for j in juegos:
        if j["id"] in F:
            pr, d = m.previa(j), str(_dia(j["fecha"]))
            real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
            base = {}
            for x in F[j["id"]]["props"]:
                q, p = pr["jug"].get(x["a"]), real.get(x["a"])
                if not q or not p or x["t"] not in STATS or q["n"] < 10 or q["min"] < REGLAS["apertura"]["min"] or x["l"] is None or not x["mas"] or not x["menos"]:
                    continue
                k, v = P["k"][x["t"]], valor(p, x["t"])
                casa = (1 / x["mas"]) / (1 / x["mas"] + 1 / x["menos"])
                base[x["a"], x["t"]] = (casa, x["l"])
                mod = calibra(x["t"], p_mas(q["mu"][x["t"]], k, x["l"]), cal)
                pp = casa + W * (mod - casa)
                for lado, pl, c, ok in (("mas", pp, x["mas"], v > x["l"]), ("menos", 1 - pp, x["menos"], v < x["l"])):
                    G.setdefault(d, []).append({"partido": j["id"], "p": pl, "precios": {"DraftKings": c}, "minE": q["min"], "txt": f'{x["a"]}{x["t"]}{lado}{x["l"]}', "ok": ok, "nula": v == x["l"]})
                k2 = kf.get(x["t"], k); mu1 = mu_de_casa(casa, k, x["l"]); mu2 = mu1 if k2 == k else mu_de_casa(casa, k2, x["l"])
                for n in range(1, int(x["l"]) + 4):       # los escalones de este jugador, con la misma cuenta de la pagina
                    ce = p_mas(mu2, k2, n) if n > x["l"] else p_mas(mu1, k, n)
                    pn = ce + W * (calibra(x["t"], p_mas(q["mu"][x["t"]], k, n), cal) - ce)
                    if TRAMOS[0][0] <= pn < TRAMOS[-1][1]:
                        N.append((pn, v >= n))
                if x.get("la") is None or not x.get("masA") or not x.get("menosA") or v == x["la"]:
                    continue
                ab = (1 / x["masA"]) / (1 / x["masA"] + 1 / x["menosA"])
                dif = calibra(x["t"], p_mas(q["mu"][x["t"]], k, x["la"]), cal) - ab
                ce = casa if x["l"] == x["la"] else p_mas(mu_de_casa(casa, k, x["l"]), k, x["la"])      # lo que decia el cierre sobre la linea de apertura
                s = 1 if dif > 0 else -1
                A.append({"d": d, "q": x["a"], "lado": "mas" if s > 0 else "menos", "dif": abs(dif), "c": x["masA"] if s > 0 else x["menosA"], "ok": (v > x["la"]) == (s > 0), "mov": s * (ce - ab), "pc": ce if s > 0 else 1 - ce})
            for x in F[j["id"]]["hitos"]:
                q, p, b = pr["jug"].get(x["a"]), real.get(x["a"]), base.get((x["a"], x["t"]))
                if not b or not x["c"] or not 1.12 <= x["c"] <= 4:
                    continue
                k = P["k"][x["t"]]; kk = kf.get(x["t"], k) if x["l"] > b[1] else k
                casa = p_mas(mu_de_casa(b[0], kk, b[1]), kk, x["l"])
                if 1 / x["c"] < casa - 0.10:
                    continue
                pp = casa + W * (calibra(x["t"], p_mas(q["mu"][x["t"]], k, x["l"]), cal) - casa)
                G.setdefault(d, []).append({"partido": j["id"], "p": pp, "precios": {"DraftKings": x["c"]}, "minE": q["min"], "txt": f'{x["a"]}{x["t"]}{x["l"]}+', "ok": valor(p, x["t"]) >= x["l"], "nula": False})
        m.aprender(j)
    return A, G, N


def cumple(N):
    """de cada tramo: cuantas opciones, que porcentaje se decia y cuantas entraron"""
    out = []
    for a, b in TRAMOS:
        L = [x for x in N if a <= x[0] < b]
        if len(L) >= 100:
            out.append({"de": a, "a": b, "n": len(L), "dice": round(sum(p for p, _ in L) / len(L), 3), "paso": round(sum(o for _, o in L) / len(L), 3)})
    return out


def mide(L):
    n = len(L)
    if not n:
        return {"n": 0}
    g = [x["c"] - 1 if x["ok"] else -1 for x in L]; r = sum(g) / n
    f, c = sum(x["mov"] >= 0.005 for x in L), sum(x["mov"] <= -0.005 for x in L)
    return {"n": n, "acierto": round(sum(x["ok"] for x in L) / n, 3), "cuota": round(sum(x["c"] for x in L) / n, 2), "rinde": round(r, 3), "err": round(1.96 * (sum((y - r) ** 2 for y in g) / n) ** 0.5 / n ** 0.5, 3),
            "favor": round(f / (f + c), 2) if f + c else None, "cierre": round(sum(x["pc"] * x["c"] - 1 for x in L) / n, 3)}


def del_dia(A, R):
    """con la regla de la pagina: primero «menos de», 5 al dia como mucho y 2 «mas de»; cada jugador una vez"""
    D, out = {}, []
    for x in A:
        D.setdefault(x["d"], []).append(x)
    for d in sorted(D):
        L = []
        for x in sorted(D[d], key=lambda x: (x["lado"] != "menos", -x["dif"])):
            if len(L) >= R["max"] or any(y["q"] == x["q"] for y in L) or (x["lado"] == "mas" and sum(y["lado"] == "mas" for y in L) >= R["mas"]):
                continue
            L.append(x)
        out += L
    return out


def main():
    juegos = cargar(os.path.join(RAIZ, "datos", "juegos"))
    P = json.load(open(os.path.join(AQUI, "params.json")))
    F = fotos(juegos)
    A, G, N = recorre(juegos, F, P)
    R = REGLAS["apertura"]
    B = [x for x in A if R["dif"] <= x["dif"] <= R["difmax"]]
    ap = {"lineas": len(A), "todas": mide(B), "menos": mide([x for x in B if x["lado"] == "menos"]), "mas": mide([x for x in B if x["lado"] == "mas"]), "dia": mide(del_dia(B, R))}
    q = []
    for d in sorted(G):
        g = geminis.elige([x for x in G[d] if not x["nula"]], ["DraftKings"], REGLAS["geminis"])
        if g:
            q.append((g[0], g[1], g[3]["ok"], g[4]["ok"]))
    n = len(q)
    ge = {"dias": n, "g": sum(a and b for _, _, a, b in q), "dice": round(sum(p for p, *_ in q) / n, 3) if n else None, "cuota": round(sum(c for _, c, *_ in q) / n, 2) if n else None,
          "rinde": round(sum((c - 1) if a and b else -1 for _, c, a, b in q) / n, 3) if n else None, "una": sum(a != b for _, _, a, b in q)}
    out = {"hecho": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "desde": min(G) if G else None, "hasta": max(G) if G else None, "partidos": sum(1 for f in F.values() if f["props"]), "apertura": ap, "geminis": ge, "cumple": cumple(N)}
    json.dump(out, open(os.path.join(RAIZ, "web", "datos", "temporada.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
