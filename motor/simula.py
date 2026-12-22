"""Simulador de temporadas: el modelo vuelve a "jugar" todas las temporadas guardadas, partido por partido,
viendo solo lo anterior, y se compara lo que dijo contra lo que paso.

Que aprende: una correccion de calibracion por tipo de apuesta ("cuando digo 70%, de verdad pasa 64%").
Regla para aceptar una correccion (la misma del simulador de futbol): se aprende con unas temporadas y tiene que
mejorar en las otras, y tambien al reves. Si no mejora en los dos sentidos, se descarta.
La temporada en curso NO se usa para aprender: queda limpia para el examen contra las lineas reales.

Escribe params.json (clave "cal") y web/datos/simulacion.json.     Uso: python simula.py
"""
import json, math, os, sys, collections, datetime as dt
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from modelo import Modelo, cargar, valor, p_mas, NOMBRE

RAIZ = os.path.join(AQUI, "..")
TIPOS = ["pts", "reb", "ast", "tpm", "pra", "pr", "pa", "ra", "rob", "tap"]
CUBO = 0.01          # las predicciones se agrupan de 1 en 1 punto porcentual


def logit(p):
    p = min(0.999, max(0.001, p)); return math.log(p / (1 - p))


def sig(z):
    return 1 / (1 + math.exp(-z))


def aplica(cal, p):
    return sig(cal[0] + cal[1] * logit(p)) if cal else p


def ajusta(cubos):
    """Regresion logistica de 2 numeros (a, b) sobre cubos {p: [n, aciertos]}. Newton."""
    a, b = 0.0, 1.0
    datos = [(logit(p), n, y) for p, (n, y) in cubos.items() if n]
    for _ in range(40):
        g0 = g1 = h00 = h01 = h11 = 0.0
        for x, n, y in datos:
            q = sig(a + b * x); w = n * q * (1 - q)
            g0 += y - n * q; g1 += (y - n * q) * x
            h00 += w; h01 += w * x; h11 += w * x * x
        det = h00 * h11 - h01 * h01
        if abs(det) < 1e-12:
            break
        da = (g0 * h11 - g1 * h01) / det; db = (g1 * h00 - g0 * h01) / det
        a += da; b += db
        if abs(da) + abs(db) < 1e-9:
            break
    return [round(a, 4), round(b, 4)]


def brier(cubos, cal=None):
    s = n_ = 0.0
    for p, (n, y) in cubos.items():
        q = aplica(cal, p); s += y * (1 - q) ** 2 + (n - y) * q ** 2; n_ += n
    return s / max(n_, 1)


def suma(lista):
    out = collections.defaultdict(lambda: [0, 0])
    for c in lista:
        for p, (n, y) in c.items():
            out[p][0] += n; out[p][1] += y
    return out


def tabla(cubos, cal=None):
    """Lo que dijo contra lo que paso, en tramos de 10 puntos."""
    t = collections.defaultdict(lambda: [0, 0.0, 0])
    for p, (n, y) in cubos.items():
        q = aplica(cal, p); k = min(9, int(q * 10))
        t[k][0] += n; t[k][1] += q * n; t[k][2] += y
    return [{"tramo": f"{k * 10}-{k * 10 + 10}%", "n": v[0], "dijo": round(v[1] / v[0], 3), "paso": round(v[2] / v[0], 3)} for k, v in sorted(t.items()) if v[0] >= 200]


def main():
    par = json.load(open(os.path.join(AQUI, "params.json")))
    juegos = cargar(os.path.join(RAIZ, "datos", "juegos"))
    temporadas = sorted({j["temporada"] for j in juegos})
    actual = temporadas[-1]
    print("partidos:", len(juegos), "temporadas:", temporadas, flush=True)
    # C[temporada][tipo][p redondeada] = [veces, aciertos]
    C = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0])))
    m = Modelo(par)
    ult = None
    for i, j in enumerate(juegos):
        T = j["temporada"]
        if i >= 250:
            pr = m.previa(j)
            real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
            for pid, q in pr["jug"].items():
                if q["min"] < 18 or q["n"] < 10 or pid not in real:
                    continue
                p_ = real[pid]
                for s in TIPOS:
                    mu, k, v = q["mu"][s], par["k"][s], valor(p_, s)
                    base = math.floor(mu)
                    for n in range(max(1, base - 3), base + 5):         # escalera "n o mas" alrededor de lo esperado
                        p = p_mas(mu, k, n)
                        if 0.08 <= p <= 0.92:
                            c = C[T][s][round(round(p / CUBO) * CUBO, 2)]
                            c[0] += 1; c[1] += 1 if v >= n else 0
            pl = pr["equipos"]["pLocal"]
            c = C[T]["ganador"][round(round(pl / CUBO) * CUBO, 2)]
            c[0] += 1; c[1] += 1 if j["local"]["pts"] > j["visita"]["pts"] else 0
        m.aprender(j)
        if i % 1500 == 0:
            print("  van", i, flush=True)
    # ---- aprender la correccion, con la regla de las dos mitades ----
    pasadas = [t for t in temporadas if t != actual and sum(n for n, _ in C[t]["pts"].values()) > 5000]
    A, B = pasadas[0::2], pasadas[1::2]
    print("aprende con", pasadas, "| mitades", A, B, flush=True)
    cal, veredictos = {}, []
    for s in TIPOS + ["ganador"]:
        ca, cb = suma([C[t][s] for t in A]), suma([C[t][s] for t in B])
        todo = suma([C[t][s] for t in pasadas])
        fa, fb = ajusta(ca), ajusta(cb)
        m1 = brier(cb) - brier(cb, fa)          # aprende en A, mejora en B?
        m2 = brier(ca) - brier(ca, fb)          # aprende en B, mejora en A?
        ok = m1 > 0 and m2 > 0 and len(A) > 0 and len(B) > 0
        f = ajusta(todo)
        if ok:
            cal[s] = f
        hoy_ = C[actual][s]
        n = sum(v[0] for v in todo.values())
        dijo = sum(p * v[0] for p, v in todo.items()) / max(n, 1); paso = sum(v[1] for v in todo.values()) / max(n, 1)
        veredictos.append({"tipo": s, "nombre": NOMBRE.get(s, "ganador del partido"), "n": n, "dijo": round(dijo, 4), "paso": round(paso, 4),
                           "mejoraAB": round(m1 * 1e4, 2), "mejoraBA": round(m2 * 1e4, 2), "aceptada": ok, "cal": f,
                           "ejemplo70": round(aplica(f, 0.70), 3), "ejemplo30": round(aplica(f, 0.30), 3),
                           "actualAntes": round(brier(hoy_), 5), "actualDespues": round(brier(hoy_, f if ok else None), 5)})
        print(f"  {s:8s} n={n:8d} dijo {dijo:.3f} paso {paso:.3f} | mejora A->B {m1 * 1e4:+.2f} B->A {m2 * 1e4:+.2f} | {'ACEPTADA' if ok else 'descartada'} {f} | 70% -> {aplica(f, 0.70):.3f}", flush=True)
    par["cal"] = cal
    json.dump(par, open(os.path.join(AQUI, "params.json"), "w"), indent=1)
    jug = [s for s in TIPOS]
    todo_j = suma([C[t][s] for t in pasadas for s in jug])
    act_j = suma([C[actual][s] for s in jug])
    def corregida(ts):
        out = collections.defaultdict(lambda: [0, 0])
        for t in ts:
            for s in jug:
                for p, (n, y) in C[t][s].items():
                    q = round(round(aplica(cal.get(s), p) / CUBO) * CUBO, 2)
                    out[q][0] += n; out[q][1] += y
        return out
    por_t = []
    for t in temporadas:
        c = suma([C[t][s] for s in jug]); n = sum(v[0] for v in c.values())
        if n:
            por_t.append({"temporada": f"{t - 1}-{str(t)[2:]}", "apuestas": n, "dijo": round(sum(p * v[0] for p, v in c.items()) / n, 4),
                          "paso": round(sum(v[1] for v in c.values()) / n, 4), "error": round(brier(c), 5), "errorCorregido": round(brier(corregida([t])), 5)})
    out = {"hecho": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "partidos": len(juegos), "temporadas": por_t,
           "aprendioCon": [f"{t - 1}-{str(t)[2:]}" for t in pasadas], "limpia": f"{actual - 1}-{str(actual)[2:]}",
           "apuestas": sum(x["apuestas"] for x in por_t), "veredictos": veredictos,
           "antes": tabla(todo_j), "despues": tabla(corregida(pasadas)),
           "limpiaAntes": tabla(act_j), "limpiaDespues": tabla(corregida([actual])),
           "errorLimpia": {"antes": round(brier(act_j), 5), "despues": round(brier(corregida([actual])), 5)}}
    json.dump(out, open(os.path.join(RAIZ, "web", "datos", "simulacion.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("apuestas simuladas:", out["apuestas"], "| temporada limpia, error antes", out["errorLimpia"]["antes"], "despues", out["errorLimpia"]["despues"])
    for a, d in zip(out["limpiaAntes"], out["limpiaDespues"]):
        print("   ", a["tramo"], "dijo", a["dijo"], "paso", a["paso"], "| corregido dijo", d["dijo"], "paso", d["paso"])


if __name__ == "__main__":
    main()
