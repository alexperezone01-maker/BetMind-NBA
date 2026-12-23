"""Entrenamiento automatico del modelo. Corre solo cada semana.

1) Aparta los ultimos 21 dias de partidos: son "el juez" y no se usan para ajustar.
2) Con todo lo anterior busca los mejores numeros del modelo (memoria, local, descanso, bajas, rival, dispersion).
3) El juez compara los numeros nuevos contra los actuales en esos 21 dias que ninguno vio.
   Solo si los nuevos predicen mejor se guardan en params.json. Si no, se quedan los actuales.
4) Con las lineas que habia antes de cada partido (toda la temporada: datos/props y datos/previas) aprende cuanto pesar al modelo frente a la
   casa. Se mueve 5 puntos por semana como mucho, y solo si el cambio sale mejor en 8 de cada 10 formas de revolver los dias: con pocos dias
   ese peso saltaba entre 0% y 50% por pura suerte (medido el 23-dic-2026).
Deja el registro en web/datos/entrenamiento.json.   Uso:  python entrenar.py [--rapido]
       python entrenar.py --toca     solo dice si falta el de esta semana (el horario de GitHub falla seguido): lo pregunta cada actualizacion
"""
import json, math, sys, os, glob, random, datetime as dt
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from modelo import Modelo, cargar, STATS, valor, nb_logpmf, p_mas
from seguimiento import calibra

RAIZ = os.path.join(AQUI, "..")
DIAS_JUEZ = 21
RAPIDO = "--rapido" in sys.argv


def toca(reg, ahora, gracia=60):
    """-> desde cuando falta el entrenamiento de esta semana (lunes 9:33 UTC), o None. Se le da una hora al horario de GitHub para que lo corra el."""
    lunes = (ahora - dt.timedelta(days=ahora.weekday())).replace(hour=9, minute=33, second=0, microsecond=0)
    if lunes > ahora:
        lunes -= dt.timedelta(days=7)
    ult = max((e["fecha"] for e in reg), default="")
    if ult >= lunes.strftime("%Y-%m-%dT%H:%MZ") or ahora < lunes + dt.timedelta(minutes=gracia):
        return None
    return lunes.strftime("%Y-%m-%dT%H:%M:%SZ")


def corrida(params, juegos, ini, fin=None, guardar=False):
    """Recorre los partidos en orden; predice cada uno antes de aprenderlo. Mide el error entre ini y fin."""
    m = Modelo(params)
    se = {s: 0.0 for s in STATS}; n = 0; filas = []
    eq = {"mar": 0.0, "tot": 0.0, "n": 0, "min": 0.0}
    fin = len(juegos) if fin is None else fin
    for i, j in enumerate(juegos[:fin]):
        if i >= ini:
            pr = m.previa(j)
            real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
            for pid, q in pr["jug"].items():
                if q["min"] >= 12 and q["n"] >= 5 and pid in real:
                    p = real[pid]; n += 1
                    eq["min"] += (q["min"] - p["min"]) ** 2
                    for s in STATS:
                        se[s] += (q["mu"][s] - valor(p, s)) ** 2
                    if guardar:
                        filas.append((q["mu"], {s: valor(p, s) for s in STATS}))
            e = pr["equipos"]
            eq["mar"] += (e["margen"] - (j["local"]["pts"] - j["visita"]["pts"])) ** 2
            eq["tot"] += (e["total"] - (j["local"]["pts"] + j["visita"]["pts"])) ** 2
            eq["n"] += 1
        m.aprender(j)
    n = max(n, 1); ne = max(eq["n"], 1)
    return {s: se[s] / n for s in STATS}, {"mar": math.sqrt(eq["mar"] / ne), "tot": math.sqrt(eq["tot"] / ne), "min": math.sqrt(eq["min"] / n)}, n, filas


def puntaje(se):
    return se["pts"] / 36 + se["reb"] / 7 + se["ast"] / 4.5 + se["tpm"] / 1.6


def buscar(J, base):
    """Busca los mejores numeros usando solo los partidos J. Parte de los actuales (base)."""
    def rej(v, lista):          # la rejilla siempre incluye el valor actual
        return sorted(set(lista) | ({v} if v is not None else set()))
    mejor = {}
    best = None
    for al in rej(base.get("alfa_eq"), (0.04, 0.06, 0.08) if not RAPIDO else ()):
        for loc in rej(base.get("local"), (2.0, 2.6, 3.2) if not RAPIDO else ()):
            _, e, _, _ = corrida({"alfa_eq": al, "local": loc}, J, 250)
            if not best or e["mar"] < best[0]:
                best = (e["mar"], al, loc, e)
    mejor.update({"alfa_eq": best[1], "local": best[2], "sd_margen": round(best[3]["mar"], 2), "sd_total": round(best[3]["tot"], 2)})
    for b2b in rej(base.get("b2b"), (0.0, 1.2, 2.4)):
        _, e, _, _ = corrida({**mejor, "b2b": b2b}, J, 250)
        if e["mar"] <= best[0]:
            best = (e["mar"], best[1], best[2], e); mejor["b2b"] = b2b
    mejor.setdefault("b2b", 0.0)
    print("equipos:", mejor, flush=True)
    cero = {"beta": {s: 0.0 for s in STATS}, "a_min": 0.0, "b_uso": 0.0}
    best = None
    for g in rej(base.get("gamma"), (0.955, 0.97, 0.985) if not RAPIDO else ()):
        for k0 in rej(base.get("k0"), (80.0, 150.0, 300.0) if not RAPIDO else ()):
            for am in rej(base.get("alfa_min"), (0.2, 0.3, 0.4) if not RAPIDO else ()):
                se, e, n, _ = corrida({**mejor, **cero, "gamma": g, "k0": k0, "alfa_min": am}, J, 250)
                if not best or puntaje(se) < best[0]:
                    best = (puntaje(se), g, k0, am)
    mejor.update({"gamma": best[1], "k0": best[2], "alfa_min": best[3]})
    print("jugadores:", best, flush=True)
    bb = (best[0], 0.0, 0.0)
    for a in rej(base.get("a_min"), (0.0, 0.3, 0.6) if not RAPIDO else ()):
        for b in rej(base.get("b_uso"), (0.0, 0.3) if not RAPIDO else ()):
            se, e, _, _ = corrida({**mejor, "beta": cero["beta"], "a_min": a, "b_uso": b}, J, 250)
            if puntaje(se) < bb[0]:
                bb = (puntaje(se), a, b)
    mejor.update({"a_min": bb[1], "b_uso": bb[2]})
    res = {b: corrida({**mejor, "beta": {s: b for s in STATS}}, J, 250)[0] for b in (0.0, 0.5, 1.0)}
    mejor["beta"] = {s: min(res, key=lambda b: res[b][s]) for s in STATS}
    se, e, n, filas = corrida(mejor, J, 250, guardar=True)
    ks = {}
    for s in STATS:
        bk = None
        for k in (2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 27, 33, 40, 50, 70, 100, 200):
            ll = sum(nb_logpmf(mu[s], k, v[s]) for mu, v in filas)
            if not bk or ll > bk[0]:
                bk = (ll, k)
        ks[s] = bk[1]
    mejor["k"] = ks
    print("bajas, rival y dispersion listos", flush=True)
    return mejor


REJILLA = [i / 20 for i in range(0, 11)]          # de 0% a 50%
MIN_LINEAS = 5000


def lineas_limpias(juegos):
    """las lineas que habia ANTES de cada partido de esta temporada -> {partido: [lineas]}. De las que se guardan cada dia se usa la ultima foto."""
    temp, L = juegos[-1].get("temporada"), {}
    fechas = {j["id"]: j["fecha"] for j in juegos if j.get("temporada") == temp}
    for f in sorted(glob.glob(os.path.join(RAIZ, "datos", "props", "*.jsonl"))):
        for l in open(f, encoding="utf-8"):
            d = json.loads(l)
            if d["id"] in fechas:
                L[d["id"]] = [x for x in d.get("props") or [] if x.get("h") and x["h"] < fechas[d["id"]]]
    for f in sorted(glob.glob(os.path.join(RAIZ, "datos", "previas", "*.json"))):
        for i, d in json.load(open(f, encoding="utf-8")).items():
            if i in fechas and d.get("props"):
                L[i] = d["props"]
    return L


def filas_peso(juegos, params, L):
    """-> [(dia, prob. del modelo ya calibrada, prob. de la casa sin margen, si paso)]: cada partido visto solo con lo anterior"""
    m, filas, cal = Modelo(params), [], params.get("cal") or {}
    for j in juegos:
        if j["id"] in L:
            pr = m.previa(j)
            real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
            for x in L[j["id"]]:
                q = pr["jug"].get(x["a"]); p = real.get(x["a"])
                if not q or not p or x["t"] not in STATS or not x.get("mas") or not x.get("menos") or x.get("l") is None:
                    continue
                v = valor(p, x["t"])
                if v == x["l"]:
                    continue
                casa = (1 / x["mas"]) / (1 / x["mas"] + 1 / x["menos"])
                filas.append((j["fecha"][:10], calibra(x["t"], p_mas(q["mu"][x["t"]], params["k"][x["t"]], x["l"]), cal), casa, 1 if v > x["l"] else 0))
        m.aprender(j)
    return filas


def decide_peso(filas, actual):
    """-> (peso, {"lineas", "dias", "mejor", "seguro"}). mejor: el que mejor habria predicho en toda la muestra; seguro: en cuantas de cada 100 formas
    de revolver los dias sale mejor dar el paso."""
    D = {}
    for d, pm, c, y in filas:
        t = D.setdefault(d, [0.0] * len(REJILLA))
        for i, w in enumerate(REJILLA):
            p = min(0.98, max(0.02, c + w * (pm - c)))
            t[i] -= math.log(p if y else 1 - p)
    r = {"lineas": len(filas), "dias": len(D), "mejor": None, "seguro": None}
    if len(filas) < MIN_LINEAS:
        return actual, r
    tot = [sum(t[i] for t in D.values()) for i in range(len(REJILLA))]
    b = tot.index(min(tot)); a = min(range(len(REJILLA)), key=lambda i: abs(REJILLA[i] - actual))
    r["mejor"] = REJILLA[b]
    if a == b:
        return actual, r
    s = a + (1 if b > a else -1)
    dif, rnd = [t[s] - t[a] for t in D.values()], random.Random(7)
    r["seguro"] = round(sum(sum(rnd.choices(dif, k=len(dif))) < 0 for _ in range(1000)) / 1000, 2)
    return (REJILLA[s] if r["seguro"] >= 0.8 else actual), r


def peso_modelo(juegos, params, actual):
    return decide_peso(filas_peso(juegos, params, lineas_limpias(juegos)), actual)


def main():
    if "--toca" in sys.argv:
        rr = os.path.join(RAIZ, "web", "datos", "entrenamiento.json")
        print(toca(json.load(open(rr, encoding="utf-8")) if os.path.exists(rr) else [], dt.datetime.now(dt.timezone.utc), 0 if "--ya" in sys.argv else 60) or "")
        return
    juegos = cargar(os.path.join(RAIZ, "datos", "juegos"))
    rp = os.path.join(AQUI, "params.json")
    actual = json.load(open(rp))
    corte = (dt.date.fromisoformat(juegos[-1]["fecha"][:10]) - dt.timedelta(days=DIAS_JUEZ)).isoformat()
    n_ent = sum(1 for j in juegos if j["fecha"][:10] < corte)
    print(f"partidos: {len(juegos)}  para ajustar: {n_ent}  juez (desde {corte}): {len(juegos) - n_ent}", flush=True)
    nuevo = buscar(juegos[:n_ent], actual)
    for k in ("w_jug", "w_eq", "cal", "k_forma"):
        if k in actual:
            nuevo[k] = actual[k]
    sa, ea, na, _ = corrida(actual, juegos, n_ent)
    sn, en, nn, _ = corrida(nuevo, juegos, n_ent)
    ja = {"jugadores": round(puntaje(sa), 4), "margen": round(ea["mar"], 3), "total": round(ea["tot"], 3)}
    jn = {"jugadores": round(puntaje(sn), 4), "margen": round(en["mar"], 3), "total": round(en["tot"], 3)}
    mejora = jn["jugadores"] / ja["jugadores"] + jn["margen"] / ja["margen"] < 2 - 1e-4
    cambio = {k: [actual.get(k), nuevo.get(k)] for k in nuevo if k not in ("w_jug", "w_eq", "cal", "k_forma") and actual.get(k) != nuevo.get(k)}
    print("juez  actual:", ja, " nuevo:", jn, " ->", "SE CAMBIA" if mejora else "se queda el actual", flush=True)
    final = nuevo if mejora else dict(actual)
    antes = final.get("w_jug", 0.15)
    w, rp_ = peso_modelo(juegos, final, antes)
    final["w_jug"] = w
    json.dump(final, open(rp, "w"), indent=1)
    rr = os.path.join(RAIZ, "web", "datos", "entrenamiento.json")
    reg = json.load(open(rr, encoding="utf-8")) if os.path.exists(rr) else []
    reg.append({"fecha": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "partidos": len(juegos), "ajuste": n_ent, "juez": len(juegos) - n_ent,
                "lineasJuez": na, "actual": ja, "nuevo": jn, "cambio": bool(mejora and cambio), "queCambio": cambio if mejora else {},
                "pesoModelo": w, "pesoAntes": antes, "pesoMejor": rp_["mejor"], "pesoSeguro": rp_["seguro"], "lineasPeso": rp_["lineas"], "diasPeso": rp_["dias"]})
    json.dump(reg[-60:], open(rr, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("listo. peso del modelo:", antes, "->", w, rp_)


if __name__ == "__main__":
    main()
