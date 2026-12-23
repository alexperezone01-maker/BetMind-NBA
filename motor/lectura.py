"""La lectura de un pick: lo que hay que saber para entenderlo, en frases cortas. Todo sale de datos ya calculados;
no inventa nada: si un dato falta, esa frase no sale."""
from modelo import COMBOS, NOMBRE

GRUPO = {"G": "bases y escoltas", "F": "aleros", "C": "pivotes"}


def _v(u, t):
    return sum((u.get(k) or 0) for k in COMBOS[t]) if t in COMBOS else (u.get(t) or 0)


def _lista(ns):
    ns = list(ns)
    return ns[0] if len(ns) == 1 else ", ".join(ns[:-1]) + " y " + ns[-1]


def _num(v):
    return str(int(v)) if float(v).is_integer() else f"{v:g}"


def lectura(x, P, J=None):
    """x: el pick; P: el partido; J: el jugador (o None si es pick de partido). -> {"f": [frases], "r": riesgo}"""
    f = []
    if not J:
        m, L = P["modelo"], P["linea"]
        f.append(f"El modelo espera {P['visita']['abr']} {m['ptsVisita']:.0f}, {P['local']['abr']} {m['ptsLocal']:.0f}.")
        if L.get("spread") is not None:
            f.append("La casa lo ve parejo." if L["spread"] == 0 else f"La casa tiene de favorito a {P['local']['abr'] if L['spread'] < 0 else P['visita']['abr']} por {_num(abs(L['spread']))}.")
        for lado in ("visita", "local"):
            if P["descanso"][lado] <= 1:
                f.append(f"{P[lado]['abr']} jugó ayer.")
        return {"f": f, "r": "En partidos el modelo no le gana a la casa: esta apuesta depende del precio, no del pronóstico."}
    t, lado, lin = x["tipo"], x["lado"], x["linea"]
    nom = NOMBRE.get(t, t)
    cumple = (lambda v: v >= lin) if lado == "llega" else (lambda v: v > lin) if lado == "mas" else (lambda v: v < lin)
    vals = [_v(u, t) for u in J.get("ult", [])]
    ok = sum(1 for v in vals if cumple(v))
    if vals:
        prom = sum(vals) / len(vals)
        verbo = f"Llegó a {_num(lin)}" if lado == "llega" else f"Pasó de {_num(lin)}" if lado == "mas" else f"Se quedó abajo de {_num(lin)}"
        f.append(f"{verbo} en {ok} de sus últimos {len(vals)}; promedia {prom:.1f} {nom} en ese tramo.")
    # minutos
    mi, tit = J["min"], J.get("tit", 0.5)
    s = f"Se esperan {mi:.0f} minutos" + (" como titular" if tit >= 0.8 else " desde la banca" if tit <= 0.35 else "")
    m5 = [u["min"] for u in J.get("ult", [])[-5:] if u.get("min")]
    if m5 and abs(sum(m5) / len(m5) - mi) >= 4:
        s += f"; en sus últimos {len(m5)} jugó {sum(m5) / len(m5):.0f}"
    if J.get("fmin", 1) >= 1.03:
        s += "; suben por las bajas de su equipo"
    f.append(s + ".")
    # bajas
    ape = lambda n: (n or "").split(" ", 1)[-1]
    mias = [b for b in P.get("bajas", []) if b["lado"] == J["lado"] and b["id"] != J["id"] and b["min"] >= 20]
    fuera = sorted([b for b in mias if b["estado"] == "Out"], key=lambda b: -b["min"])
    duda = sorted([b for b in mias if b["estado"] != "Out"], key=lambda b: -b["min"])
    if fuera:
        s = f"No {'juega' if len(fuera) == 1 else 'juegan'} {_lista(ape(b['n']) for b in fuera[:3])}."
        cs = next((c for c in J.get("sin", []) if c["id"] == fuera[0]["id"]), None)
        if cs:
            s += f" Sin {ape(fuera[0]['n'])} promedia {_v(cs['sin'], t):.1f} {nom} en {cs['sin']['n']} partidos; con él, {_v(cs['con'], t):.1f}."
        f.append(s)
    if duda:
        f.append(f"En duda en su equipo: {_lista(ape(b['n']) for b in duda[:3])}.")
    otro = "visita" if J["lado"] == "local" else "local"
    riv = sorted([b for b in P.get("bajas", []) if b["lado"] == otro and b["estado"] == "Out" and b["min"] >= 26], key=lambda b: -b["min"])
    if riv:
        f.append(f"Del rival no {'juega' if len(riv) == 1 else 'juegan'} {_lista(ape(b['n']) for b in riv[:3])}.")
    r = (J.get("rival") or {}).get(t)
    if r and abs(r - 1) >= 0.05:
        f.append(f"Los {P[otro]['corto']} permiten {abs(r - 1) * 100:.0f}% {'más' if r > 1 else 'menos'} {nom} que el promedio a los {GRUPO.get(J.get('pos'), 'de su posición')}.")
    b2b = P["descanso"][J["lado"]] <= 1
    if b2b:
        f.append("Su equipo jugó ayer.")
    sp = P["linea"].get("spread")
    paliza = sp is not None and abs(sp) >= 9.5
    if paliza:
        f.append(f"La casa espera una diferencia de {_num(abs(sp))} puntos.")
    if x.get("cierreP") is not None and abs(x["cierreP"] - x["casa"]) >= 0.02:
        f.append(f"El mercado le daba {x['casa'] * 100:.0f}% cuando se anotó y ahora {x['cierreP'] * 100:.0f}%.")
    # el riesgo principal: uno solo
    if lado == "menos":
        rz = "que sus compañeros en duda no jueguen y le toque más juego" if duda else "que el partido salga cerrado y juegue más minutos de lo esperado" if paliza else "un partido largo o con tiempo extra"
    elif tit <= 0.35 or mi < 26:
        rz = f"sus minutos: sale {'de la banca' if tit <= 0.35 else 'con minutos justos'} y depende de cómo vaya el partido"
    elif vals and ok <= 0.4 * len(vals):
        rz = "su racha reciente no acompaña"
    elif paliza:
        rz = "una paliza que siente a los titulares en el último cuarto"
    elif duda:
        rz = f"que {ape(duda[0]['n'])} sí juegue y le quite juego" if J.get("fmin", 1) >= 1.03 else "que el reparto cambie según quién juegue de los que están en duda"
    elif b2b:
        rz = "el cansancio: segundo partido en dos noches"
    else:
        rz = ("una mala noche de tiro" if t in ("pts", "tpm", "pra", "pr", "pa") else "una noche floja") + "; no hay una señal en contra"
    # un apellido que ya trae punto (Smith Jr.) no lleva otro al final de la frase
    return {"f": [y.replace("r..", "r.") for y in f[:6]], "r": "El riesgo: " + rz + "."}
