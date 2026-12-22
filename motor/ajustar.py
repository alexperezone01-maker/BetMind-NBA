"""Ajusta el modelo SOLO con las temporadas 2024-25 y 2025-26 y guarda los numeros en motor/params.json.
La temporada 2026-27 no se toca aqui: es la del examen."""
import json, math, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from modelo import Modelo, cargar, STATS, valor, nb_logpmf

AQUI = os.path.dirname(__file__)
JUEGOS = [j for j in cargar(os.path.join(AQUI, "..", "datos", "juegos")) if j.get("temporada") in (2025, 2026)]
print("partidos para ajustar:", len(JUEGOS), flush=True)


def corrida(params, guardar=False):
    """Devuelve error cuadratico por stat (jugadores con 12+ min esperados) y de equipos."""
    m = Modelo(params)
    se = {s: 0.0 for s in STATS}; n = 0; filas = []
    eq = {"mar": 0.0, "tot": 0.0, "n": 0, "min": 0.0}
    for i, j in enumerate(JUEGOS):
        if i > 250:
            pr = m.previa(j)
            real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
            for pid, q in pr["jug"].items():
                if q["min"] >= 12 and q["n"] >= 5 and pid in real:
                    p = real[pid]; n += 1
                    eq["min"] += (q["min"] - p["min"]) ** 2
                    for s in STATS:
                        v = valor(p, s)
                        se[s] += (q["mu"][s] - v) ** 2
                    if guardar:
                        filas.append((q["mu"], {s: valor(p, s) for s in STATS}))
            e = pr["equipos"]
            eq["mar"] += (e["margen"] - (j["local"]["pts"] - j["visita"]["pts"])) ** 2
            eq["tot"] += (e["total"] - (j["local"]["pts"] + j["visita"]["pts"])) ** 2
            eq["n"] += 1
        m.aprender(j)
    return {s: se[s] / n for s in STATS}, {"mar": math.sqrt(eq["mar"] / eq["n"]), "tot": math.sqrt(eq["tot"] / eq["n"]),
                                             "min": math.sqrt(eq["min"] / n)}, n, filas


mejor = {}
# 1) equipos
best = None
for al in (0.04, 0.06, 0.08, 0.11):
    for loc in (2.0, 2.6, 3.2):
        _, e, _, _ = corrida({"alfa_eq": al, "local": loc})
        sc = e["mar"]
        if not best or sc < best[0]:
            best = (sc, al, loc, e)
print("equipos:", best, flush=True)
mejor.update({"alfa_eq": best[1], "local": best[2], "sd_margen": round(best[3]["mar"], 2), "sd_total": round(best[3]["tot"], 2)})
for b2b in (0.0, 1.2, 2.4):
    _, e, _, _ = corrida({**mejor, "b2b": b2b}); print("  b2b", b2b, round(e["mar"], 3), flush=True)
    if e["mar"] <= best[0]:
        best = (e["mar"], best[1], best[2], e); mejor["b2b"] = b2b
mejor.setdefault("b2b", 0.0)

# 2) jugadores: memoria, prior y minutos (sin rival ni bajas)
def puntaje(se):
    return se["pts"] / 36 + se["reb"] / 7 + se["ast"] / 4.5 + se["tpm"] / 1.6

cero = {"beta": {s: 0.0 for s in STATS}, "a_min": 0.0, "b_uso": 0.0}
best = None
for g in (0.955, 0.97, 0.985):
    for k0 in (80.0, 150.0, 300.0):
        for am in (0.2, 0.3, 0.4):
            se, e, n, _ = corrida({**mejor, **cero, "gamma": g, "k0": k0, "alfa_min": am})
            sc = puntaje(se)
            if not best or sc < best[0]:
                best = (sc, g, k0, am, e["min"])
print("jugadores base:", best, "n", n, flush=True)
mejor.update({"gamma": best[1], "k0": best[2], "alfa_min": best[3]})

# 3) bajas de companeros
bb = (best[0], 0.0, 0.0)
for a in (0.0, 0.3, 0.6, 1.0):
    for b in (0.0, 0.3, 0.6):
        se, e, _, _ = corrida({**mejor, "beta": cero["beta"], "a_min": a, "b_uso": b})
        sc = puntaje(se)
        print("  bajas a_min", a, "b_uso", b, round(sc, 4), "err min", round(e["min"], 3), flush=True)
        if sc < bb[0]:
            bb = (sc, a, b)
mejor.update({"a_min": bb[1], "b_uso": bb[2]})

# 4) rival, por estadistica
betas = {}
res = {}
for b in (0.0, 0.5, 1.0):
    se, _, _, _ = corrida({**mejor, "beta": {s: b for s in STATS}})
    res[b] = se
for s in STATS:
    betas[s] = min(res, key=lambda b: res[b][s])
print("rival:", betas, flush=True)
mejor["beta"] = betas

# 5) dispersion de cada estadistica
se, e, n, filas = corrida(mejor, guardar=True)
ks = {}
for s in STATS:
    bk = None
    for k in (2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 27, 33, 40, 50, 70, 100, 200):
        ll = sum(nb_logpmf(mu[s], k, v[s]) for mu, v in filas)
        if not bk or ll > bk[0]:
            bk = (ll, k)
    ks[s] = bk[1]
mejor["k"] = ks
print("dispersion:", ks, flush=True)
print("error final:", {s: round(math.sqrt(se[s]), 3) for s in STATS}, e, "n", n)
json.dump(mejor, open(os.path.join(AQUI, "params.json"), "w"), indent=1)
print("guardado params.json")
