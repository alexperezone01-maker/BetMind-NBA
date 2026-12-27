"""Elite: una por noche, de cuota 1.70 o mas. Regla de Alex del 27-dic-2026: sale de Lucky, la pata mas probable.

Antes pedia 58% segun el mercado a cuota 1.70 o mas, y eso casi no existe (1 opcion de 35,901 en 60 noches): nunca salia. Lucky ya escoge jugadores con
el modelo a favor, de 5 a 15 puntos arriba de la casa; Elite toma uno y lo juega solo. La noche que no hay Lucky (o que ya empezaron sus partidos) se
usa la misma condicion y se toma el mas probable. Medido con la temporada: 39 de 60 (+18%, entre -5% y +41%); las noches de Lucky, 15 de 27.
Son pocas: puede ser suerte, por eso va con dinero simulado y se revisa a los 30 picks.
"""


def elige(cands, patas, R, L):
    """cands: las opciones por jugarse al precio de ahora; patas: las de la Lucky de hoy ([] si no hay); R: regla de Elite; L: regla de Lucky -> opcion o None"""
    orden = lambda c: (-c["p"], -c["cuota"], c["txt"])
    de = {(x["partido"], x["txt"]) for x in patas}
    paga = [c for c in cands if c.get("quien") and c.get("lado") in ("mas", "menos") and c.get("minE", 0) >= L["min"] and R["cuota"] <= c["cuota"] <= L["cmax"]]
    una = sorted((c for c in paga if (c["partido"], c["txt"]) in de), key=orden)
    if not una:
        una = sorted((c for c in paga if L["modelo"][0] - 1e-9 <= c["modelo"] - c["casa"] <= L["difmax"] + 1e-9), key=orden)
    return una[0] if una else None
