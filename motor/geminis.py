"""Geminis en la NBA: dos apuestas muy seguras, de partidos distintos, que juntas pagan 2.00 o mas. Una al dia y con dinero simulado.

En la web de futbol van en dos dias (una hoy y, si entra, otra manana). Aqui hay partidos de sobra cada noche, asi que las dos van ligadas la
misma noche. Cada una se anota y se califica como cualquier pick (clase "geminis", pata 1 y 2); lo que cuenta es como quedan las dos juntas.
"""


def elige(cands, casas, G):
    """-> (prob. de las dos, lo que pagan juntas, casa, una, otra) o None. Las dos de mas probabilidad que juntas llegan a la meta de pago,
    de partidos distintos (si no, una arrastra a la otra) y al precio de una sola casa (en dos casas no se pueden ligar)."""
    mejor = None
    for casa in casas:
        L = [(c, c["precios"][casa]) for c in cands if (c.get("precios") or {}).get(casa) and c.get("minE", 99) >= 24 and G["pmin"] <= c["p"] <= G["pmax"] and c["precios"][casa] >= G["cmin"]]
        L.sort(key=lambda z: (-z[0]["p"], -z[1], z[0]["txt"]))
        for i, (a, ca) in enumerate(L):
            if mejor and a["p"] * a["p"] <= mejor[0]:
                break                                # las que siguen son menos probables: ya ninguna pareja le gana
            for b, cb in L[i + 1:]:
                if mejor and a["p"] * b["p"] <= mejor[0]:
                    break
                if a["partido"] != b["partido"] and ca * cb >= G["junta"] - 1e-9:
                    mejor = (a["p"] * b["p"], round(ca * cb, 2), casa, dict(a, cuota=ca), dict(b, cuota=cb))
                    break
    return mejor


def x2(patas):
    """-> (estado, cuanto paga cada peso). Si una se anula (no jugo, se aplazo), la apuesta sigue con la otra, como hace la casa."""
    e = [x["estado"] for x in patas]
    if "perdio" in e:
        return "perdio", 0.0
    if "pendiente" in e:
        return "pendiente", None
    if "gano" not in e:
        return "nula", 1.0
    paga = 1.0
    for x in patas:
        paga *= x["cuota"] if x["estado"] == "gano" else 1.0
    return "gano", paga


def series(reg, clase="geminis"):
    """-> {fecha: [la primera, la segunda...]} de las apuestas que van ligadas (Geminis; Lucky, con clase="lucky")"""
    S = {}
    for x in reg:
        if x.get("clase") == clase:
            S.setdefault(x["fecha"], []).append(x)
    return {f: sorted(L, key=lambda x: x.get("pata") or 0) for f, L in sorted(S.items())}
