"""Las reglas de Apertura, de Geminis y de Lucky puestas a prueba con lo que va de la temporada, cada partido visto solo con lo anterior. Corre cada lunes
despues del entrenamiento y deja web/datos/temporada.json, que la pagina ensena en las secciones de cada una.

- Apertura: entrar a la cuota con la que abrio la linea donde el modelo difiere de 10 a 20 puntos. Se mide lo que rindio, cuantas veces el mercado
  se movio hacia el modelo y cuanto valia esa cuota segun el precio de cierre (lo mas parecido a la verdad: si sale negativo, el rendimiento
  puede ser suerte).
- Geminis: las dos mas probables de la noche que juntas pagan 2.00 o mas, con los precios de antes de empezar. Hasta el 21-dic-2026 solo hay
  guardados escalones de 1.45 o mas, asi que es una idea, no una copia exacta.
- Lucky: la combinada de cada noche con la regla de la pagina. Entra una de cada 70 o asi, de modo que una temporada no alcanza para saber si deja
  dinero; por eso tambien se mide lo que regresaron TODAS las combinadas de 5 patas que se podian armar, con el modelo a favor y con el modelo en contra.
- Por grupos: los "N o mas" de 60 a 85% separados en jugadores de banca, titulares y los de en medio: si se cumple lo que dice la pagina y cada
  cuanto juegan bastante menos de lo esperado. Lo lee motor/noche.py cada noche.
- Se cumplen los porcentajes: todos los "N o mas" que se pudieron haber escogido, tengan o no precio guardado. Si la pagina dice 70%, cuantas
  veces entro. No dice si dejan dinero: eso depende de lo que cobre la casa, y los precios completos se guardan desde el 22-dic-2026.

Los precios son de DraftKings, la casa de referencia. Uso:  python prueba_temporada.py
"""
import datetime as dt, json, glob, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from modelo import Modelo, cargar, STATS, valor, p_mas, _dia
from seguimiento import calibra, es_banca, k_escalon, mu_de_casa
from hoy import REGLAS
import geminis, lucky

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
    """-> (aperturas, {dia: [opciones para Geminis]}, [(porcentaje, entro, porcentaje con la cuenta del principio) de cada "N o mas"],
    [(dia, porcentaje, entro, que tan titular venia siendo, jugo bastante menos de lo esperado) de cada "N o mas" de 60 a 85% de jugadores de 20+ minutos])"""
    m, A, G, N, H, cal, W = Modelo(P), [], {}, [], [], P.get("cal") or {}, P.get("w_jug", 0.15)
    for j in juegos:
        if j["id"] in F:
            pr, d = m.previa(j), str(_dia(j["fecha"]))
            real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
            base = {}
            for x in F[j["id"]]["props"]:
                q, p = pr["jug"].get(x["a"]), real.get(x["a"])
                if not q or not p or x["t"] not in STATS or q["n"] < 10 or q["min"] < 20 or x["l"] is None or not x["mas"] or not x["menos"]:
                    continue
                k, v = P["k"][x["t"]], valor(p, x["t"])
                casa = (1 / x["mas"]) / (1 / x["mas"] + 1 / x["menos"])
                tit, corto = m.jug[x["a"]]["tit"] if x["a"] in m.jug else 0.5, p["min"] < 0.8 * q["min"]
                ban = es_banca(tit)
                forma = [(z, mu_de_casa(casa, z, x["l"])) for z in (k_escalon(P, x["t"], x["l"], x["l"], ban), k_escalon(P, x["t"], x["l"] + 1, x["l"]), k_escalon(dict(P, abajo=1.0, abajoBanca=1.0), x["t"], x["l"], x["l"], ban))]      # abajo, arriba y abajo como al principio
                for n in range(1, int(x["l"]) + 4):       # los escalones de este jugador, con la misma cuenta de la pagina. Para los grupos, desde 20 minutos (como las estrellas)
                    ke, mc = forma[n > x["l"]]; ce = p_mas(mc, ke, n)
                    pn = ce + W * (calibra(x["t"], p_mas(q["mu"][x["t"]], k, n), cal) - ce)
                    if 0.60 <= pn < 0.85:
                        H.append((d, pn, v >= n, tit, corto))
                if q["min"] < REGLAS["apertura"]["min"]:
                    continue
                base[x["a"], x["t"]] = (casa, x["l"])
                mod = calibra(x["t"], p_mas(q["mu"][x["t"]], k, x["l"]), cal)
                pp = casa + W * (mod - casa)
                for lado, pl, c, ok, ca, mo in (("mas", pp, x["mas"], v > x["l"], casa, mod), ("menos", 1 - pp, x["menos"], v < x["l"], 1 - casa, 1 - mod)):
                    G.setdefault(d, []).append({"partido": j["id"], "quien": x["a"], "lado": lado, "p": pl, "casa": ca, "modelo": mo, "precios": {"DraftKings": c}, "minE": q["min"], "txt": f'{x["a"]}{x["t"]}{lado}{x["l"]}', "ok": ok, "nula": v == x["l"]})
                for n in range(1, int(x["l"]) + 4):
                    ke, mc = forma[n > x["l"]]; ce = p_mas(mc, ke, n)
                    mod = calibra(x["t"], p_mas(q["mu"][x["t"]], k, n), cal); pn = p0 = ce + W * (mod - ce)
                    if n <= x["l"]:                   # abajo de la linea: cuanto diria sin lo que aprendio el entrenamiento
                        c0 = p_mas(forma[2][1], forma[2][0], n); p0 = c0 + W * (mod - c0)
                    if 0.5 <= pn < 0.95:
                        N.append((pn, v >= n, p0))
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
                k = P["k"][x["t"]]; kk = k_escalon(P, x["t"], x["l"], b[1], es_banca(m.jug[x["a"]]["tit"] if x["a"] in m.jug else 0.5))
                casa = p_mas(mu_de_casa(b[0], kk, b[1]), kk, x["l"])
                if 1 / x["c"] < casa - 0.10:
                    continue
                pp = casa + W * (calibra(x["t"], p_mas(q["mu"][x["t"]], k, x["l"]), cal) - casa)
                G.setdefault(d, []).append({"partido": j["id"], "quien": x["a"], "lado": "llega", "p": pp, "precios": {"DraftKings": x["c"]}, "minE": q["min"], "txt": f'{x["a"]}{x["t"]}{x["l"]}+', "ok": valor(p, x["t"]) >= x["l"], "nula": False})
        m.aprender(j)
    return A, G, N, H


def cumple(N):
    """de cada tramo: cuantas opciones, que porcentaje se decia y cuantas entraron"""
    out = []
    for a, b in TRAMOS:
        L = [x for x in N if a <= x[0] < b]
        if len(L) >= 100:
            out.append({"de": a, "a": b, "n": len(L), "dice": round(sum(x[0] for x in L) / len(L), 3), "paso": round(sum(x[1] for x in L) / len(L), 3)})
    return out


def grupos(H, dias=21):
    """los «N o más» de 60 a 85% separados por quien es el jugador: de la banca (casi nunca abre), titular, o entre los dos. De cada grupo: que
    porcentaje se decia, cuantos entraron, entre que y que anda la diferencia (volviendo a sortear las noches, porque las opciones de una misma
    noche van juntas), cuantas veces jugo bastante menos de lo esperado (menos de 80% de sus minutos) y lo mismo en las ultimas tres semanas.
    Lo usa motor/noche.py para la lectura de cada noche: si un pick falla por minutos, ¿fue mala suerte o es la regla?"""
    import random
    rnd, out = random.Random(7), {}
    if not H:
        return out
    corte = str(dt.date.fromisoformat(max(x[0] for x in H)) - dt.timedelta(days=dias))
    for k, si in (("banca", es_banca), ("titular", lambda t: t >= 0.8), ("medio", lambda t: 0.35 < t < 0.8), ("todos", lambda t: True)):
        D = {}
        for x in H:
            if si(round(x[3], 2)):
                D.setdefault(x[0], []).append(x)
        n = sum(map(len, D.values()))
        if n < 300 or len(D) < 20:
            continue
        dd = sorted(D)
        dif = lambda ds: sum(x[2] - x[1] for d in ds for x in D[d]) / sum(len(D[d]) for d in ds)
        s = sorted(dif(rnd.choices(dd, k=len(dd))) for _ in range(1000))
        T, U = [x for d in dd for x in D[d]], [x for d in dd if d > corte for x in D[d]]
        out[k] = {"n": n, "noches": len(D), "dice": round(sum(x[1] for x in T) / n, 3), "paso": round(sum(x[2] for x in T) / n, 3), "de": round(s[25], 3), "a": round(s[974], 3), "corto": round(sum(x[4] for x in T) / n, 3),
                  **({"rec": {"n": len(U), "dice": round(sum(x[1] for x in U) / len(U), 3), "paso": round(sum(x[2] for x in U) / len(U), 3)}} if len(U) >= 150 else {})}
    return out


def corrige(N, m):
    """cuantos puntos le suma lo aprendido a lo que antes decia de 70 a 85%, y cuantas de esas entraron"""
    L = [x for x in N if 0.70 <= x[2] < 0.85 and x[0] != x[2]]
    return {"m": m, "n": len(L), "antes": round(sum(x[2] for x in L) / len(L), 3), "ahora": round(sum(x[0] for x in L) / len(L), 3), "paso": round(sum(x[1] for x in L) / len(L), 3)} if len(L) >= 100 else None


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


def prueba_lucky(G, R):
    """la Lucky de cada noche, y lo que regresaron todas las combinadas de 5 patas con el modelo a favor (como pide la regla) y en contra"""
    q = [z for z in (lucky.elige([x for x in G[d] if not x["nula"]], ["DraftKings"], R) for d in sorted(G)) if z]
    n, ent = len(q), [[x["ok"] for x in z["patas"]] for z in q]

    def noches(si):
        out = []
        for d in sorted(G):
            P = {}
            for x in G[d]:
                c = x["precios"]["DraftKings"]
                if x["lado"] in ("mas", "menos") and not x["nula"] and x["minE"] >= R["min"] and R["cmin"] <= c <= R["cmax"] and si(x["modelo"] - x["casa"]):
                    P.setdefault(x["partido"], []).append(c if x["ok"] else 0.0)
            out.append(list(P.values()))
        return out
    (fa, nf), (co, nc) = lucky.regresa(noches(lambda v: R["modelo"][0] <= v <= R["difmax"])), lucky.regresa(noches(lambda v: v < 0))
    r3 = lambda v: None if v is None else round(v, 3)
    return {"noches": n, "g": sum(all(e) for e in ent), "dice": round(sum(z["p"] for z in q) / n, 4) if n else None, "cuota": round(sum(z["junta"] for z in q) / n, 1) if n else None,
            "patas": sum(map(len, ent)), "pg": sum(map(sum, ent)), "una": sum(len(e) - sum(e) == 1 for e in ent), "favor": r3(fa), "favorN": nf, "contra": r3(co), "contraN": nc}


def main():
    juegos = cargar(os.path.join(RAIZ, "datos", "juegos"))
    P = json.load(open(os.path.join(AQUI, "params.json")))
    F = fotos(juegos)
    A, G, N, H = recorre(juegos, F, P)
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
    out = {"hecho": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "desde": min(G) if G else None, "hasta": max(G) if G else None, "partidos": sum(1 for f in F.values() if f["props"]), "apertura": ap, "geminis": ge, "lucky": prueba_lucky(G, REGLAS["lucky"]), "cumple": cumple(N), "grupos": grupos(H), "corrige": corrige(N, P.get("abajo", 1.0))}
    json.dump(out, open(os.path.join(RAIZ, "web", "datos", "temporada.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
