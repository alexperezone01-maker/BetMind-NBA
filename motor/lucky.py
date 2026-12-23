"""Lucky: una combinada por noche que paga 60 o mas. Es de suerte: lo normal es que falle, y va con dinero simulado.

Como se arma (medido el 23-dic-2026 con 338 partidos de esta temporada, motor/prueba_temporada.py lo repite cada lunes):
- La casa cobra en cada apuesta, y en una combinada ese cobro se multiplica. Por eso lleva pocas patas de cuota mediana y no muchas chiquitas: con
  patas de 1.60 a 2.60 salen de 5 a 7.
- Cada pata necesita al modelo a favor, de 5 a 15 puntos arriba de lo que dice la casa. De cada $100 puestos en combinadas de 5 patas regresaron cerca de
  $100 cuando el modelo estaba a favor y $51 cuando estaba en contra. Con mas de 15 puntos de diferencia casi siempre es algo que el modelo no sabe.
- Una sola por partido: dos del mismo partido se arrastran, y las casas las pagan de otra forma.
- De todas las que se pueden armar asi y pagan 60 o mas al precio de una sola casa, se queda la que mas probabilidad tiene de entrar.

Cada pata se anota y se califica como cualquier pick (clase "lucky", pata 1, 2, 3...); lo que cuenta es como quedan todas juntas (geminis.x2).
"""
import math

PASO = 0.001                          # dos combinadas a medio armar que pagan casi lo mismo (menos de 0.1%) se comparan entre si y sigue la mas probable


def la_mejor(ops, meta):
    """ops: {partido: [(prob., cuota, pata)]} -> (prob. de todas, [patas]) o None. La combinada de mas probabilidad que paga meta o mas, con una pata
    por partido como mucho. Va partido por partido y guarda, para cada pago alcanzado, la mas probable que llega ahi."""
    M = math.log(meta) - 1e-12
    best = {0: (0.0, 0.0, ())}                       # casilla del pago -> (log de la prob., log del pago, patas); la casilla "ya" es la de las que llegaron
    for g in sorted(ops):
        L, tope = [], 0.0
        for p, c, x in sorted(ops[g], key=lambda z: (-z[0], -z[1], z[2]["txt"])):
            if c > tope + 1e-9:       # las demas pagan menos y son menos probables: nunca convienen
                L.append((math.log(c), math.log(p), (p, c, x))); tope = c
        nb = dict(best)
        for k0, (v, s, cad) in best.items():
            if k0 == "ya":            # ya paga la meta: otra pata solo le quita probabilidad
                continue
            for lc, lp, x in L:
                t = s + lc; k = "ya" if t >= M else int(t / PASO)
                if k not in nb or v + lp > nb[k][0] + 1e-12:
                    nb[k] = (v + lp, t, cad + (x,))
        best = nb
    return (math.exp(best["ya"][0]), list(best["ya"][2])) if "ya" in best else None


def elige(cands, casas, R):
    """-> {"p", "junta", "casa", "patas": [...]} o None. Primero con el modelo a favor por lo que pide la regla; si con eso no se llega a la meta
    (noches de pocos partidos), con un poco menos."""
    for piso in R["modelo"]:
        mejor = None
        for casa in casas:
            ops = {}
            for c in cands:
                q = (c.get("precios") or {}).get(casa)
                if q and c.get("quien") and c.get("lado") in ("mas", "menos") and R["cmin"] <= q <= R["cmax"] and c.get("minE", 0) >= R["min"] and piso - 1e-9 <= c["modelo"] - c["casa"] <= R["difmax"] + 1e-9:
                    ops.setdefault(c["partido"], []).append((c["p"], q, c))
            r = la_mejor(ops, R["junta"])
            if r and (not mejor or r[0] > mejor["p"]):
                mejor = {"p": r[0], "junta": round(math.prod(c for _, c, _ in r[1]), 2), "casa": casa, "patas": [dict(x, cuota=c) for _, c, x in r[1]]}
        if mejor:
            return mejor
    return None


def regresa(noches, k=5):
    """noches: [[ [cuota si entro o 0 de cada opcion] de cada partido ] de cada noche] -> (cuantos pesos regresan de cada peso puesto en TODAS las combinadas
    de k patas que se podian armar, una por partido; en cuantas noches). Es exacto, sin sorteo: el promedio de un producto sobre todos los grupos de k."""
    V = []
    for G in noches:
        M = [sum(g) / len(g) for g in G if len(g) >= 2]
        if len(M) < k:
            continue
        e = [1.0] + [0.0] * k
        for r in M:
            for i in range(k, 0, -1):
                e[i] += e[i - 1] * r
        V.append(e[k] / math.comb(len(M), k))
    return (sum(V) / len(V) if V else None), len(V)


def bien(L, R):
    """una Lucky recien anotada esta bien armada: de 4 patas o mas, de partidos distintos y de la misma casa, que juntas pagan la meta"""
    return len(L) >= 4 and len({x["partido"] for x in L}) == len(L) and len({x["casaDe"] for x in L}) == 1 and math.prod(x["cuota"] for x in L) >= R["junta"] - 1e-6
