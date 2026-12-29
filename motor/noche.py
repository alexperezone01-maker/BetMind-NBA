"""La lectura de la noche: en cuanto queda calificado el ultimo pick de un dia, el motor explica solo como le fue y si hay que preocuparse.

- Lo que se aposto (la del dia, Elite, el plan, Geminis, Lucky): cuantas entraron y cada cuantas noches pasa algo asi, con los porcentajes
  que la pagina dijo antes de los partidos.
- Estrellas y Apertura: cuantas entraron contra las que se esperaban.
- Minutos: quien fallo por jugar bastante menos de lo esperado (menos de 80% de sus minutos). Solo cuenta en picks de «N o más» y «más de»:
  a un «menos de» jugar poco le ayuda.
- La regla: si los que fallaron por minutos son de un grupo (banca, titulares), que dice la prueba de la temporada de ese grupo
  (web/datos/temporada.json, «grupos», que arma motor/prueba_temporada.py cada lunes): ¿se cumple lo que la pagina dice de ellos?
- El veredicto: noche buena, mala pero normal, rara, u «ojo» si la falla ya se repite en la temporada.

Queda en web/datos/noches.json (la pagina lo ensena en Mejor y en Historial, pestana Modelo) y motor/avisos.py lo manda al celular una vez.
No cambia ningun pick ni ninguna regla: solo lee. Uso:  python noche.py
"""
import datetime as dt, glob, json, math, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from geminis import x2, series
from seguimiento import es_banca

RAIZ = os.path.join(AQUI, "..")
ROT = {"dia": "la del día", "elite": "la Élite", "plan": "el plan", "geminis": "Géminis", "lucky": "Lucky"}
GRUPO = {"banca": "los jugadores de banca", "titular": "los titulares", "medio": "los que a veces abren y a veces no"}
MONTO_X2, MONTO_LUCKY = 100, 20
DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]


def pct(p):
    return f"{round(100 * p)}%"


def dinero(v):
    v = round(v)
    return ("+" if v >= 0 else "−") + "$" + f"{abs(v):,}"


def en_lista(L):
    L = list(L)
    if len(L) < 2:
        return "".join(L)
    y = " e " if L[-1][:1].lower() == "i" or L[-1][:2].lower() == "hi" and L[-1][:3].lower() != "hie" else " y "
    return ", ".join(L[:-1]) + y + L[-1]


def apellido(x):
    n = [p for p in str(x["txt"]).split(":")[0].split(" ") if p not in ("Jr.", "Sr.", "II", "III", "IV")]
    return " ".join(n[1:]) if len(n) > 1 else n[0]


def cada(q):
    """cada cuantas noches pasa algo que tiene probabilidad q"""
    if q >= 0.6:
        return "la mayoría de las noches"
    if q >= 0.4:
        return "casi una de cada dos noches"
    n = 1 / max(q, 1e-9)
    if n >= 10 or abs(n - round(n)) < 0.25:
        return f"más o menos 1 de cada {round(n):,} noches"
    return f"más o menos 1 de cada {math.floor(n)} o {math.ceil(n)} noches"


def juntas(U, entran):
    """la probabilidad de que entren todas (o de que fallen todas) las apuestas de la noche. U: [{pick: probabilidad}], una por apuesta. El mismo pick
    en dos secciones es uno solo: si falla en la del dia, tambien falla en Geminis. Los picks distintos se cuentan como independientes."""
    P = {}
    for u in U:
        for k, p in u.items():
            P.setdefault(k, p)
    if entran:
        return math.prod(P.values())
    K = list(P)
    I = [sum(1 << K.index(k) for k in u) for u in U]
    q = 0.0
    for m in range(1 << len(K)):                      # cada manera en que pudo salir la noche
        if all(m & i != i for i in I):
            q += math.prod(P[k] if m >> n & 1 else 1 - P[k] for n, k in enumerate(K))
    return q


def titulares(hasta):
    """-> {jugador: que tan titular venia siendo (0 a 1)} con los partidos de esta temporada anteriores a esa hora. La misma cuenta del modelo."""
    T = {}
    arch = sorted(glob.glob(os.path.join(RAIZ, "datos", "juegos", "*.jsonl")))
    if not arch:
        return T
    J = [json.loads(l) for l in open(arch[-1], encoding="utf-8")]
    for j in sorted(J, key=lambda j: j["fecha"]):
        if j["fecha"] >= hasta:
            break
        for p in j["jugadores"]:
            if p.get("min"):
                T[p["id"]] = T.get(p["id"], 0.0) + 0.3 * ((1.0 if p.get("tit") else 0.0) - T.get(p["id"], 0.0))
    return T


def grupo_de(t):
    t = None if t is None else round(t, 2)           # con dos decimales, como lo ensena la pagina («desde la banca»)
    return None if t is None else "banca" if es_banca(t) else "titular" if t >= 0.8 else "medio"


def lee_noche(reg, fecha, tem=None, tit=None):
    """-> la lectura de ese dia (todo calificado), o None si no hubo nada que leer"""
    S = [x for x in reg if x["fecha"] == fecha]
    if not S or any(x["estado"] == "pendiente" for x in S) or not any(x["estado"] in ("gano", "perdio") for x in S):
        return None
    txt = []
    # ---- lo que se aposto: cada apuesta es una unidad (Geminis y Lucky cuentan como una, con el porcentaje de que entren todas)
    U, din, de, llave = [], 0.0, [], lambda x: (x["partido"], x["txt"])
    for x in S:
        if x["clase"] in ("dia", "elite", "plan") and x["estado"] in ("gano", "perdio"):
            U.append((ROT[x["clase"]] + (f' ({apellido(x)})' if x["clase"] == "plan" else ""), x["p"], x["estado"] == "gano"))
            de.append({llave(x): x["p"]})
            din += (x["cuota"] - 1) * (x.get("monto") or 0) if x["estado"] == "gano" else -(x.get("monto") or 0)
    for k, monto in (("geminis", MONTO_X2), ("lucky", MONTO_LUCKY)):
        L = (series(S, k).get(fecha) or [])
        e, paga = x2(L) if L else (None, None)
        if e in ("gano", "perdio"):
            U.append((ROT[k], math.prod(x["p"] for x in L if x["estado"] != "nula"), e == "gano"))
            de.append({llave(x): x["p"] for x in L if x["estado"] != "nula"})
            din += monto * (paga - 1)
    h, q = sum(u[2] for u in U), None
    nom = lambda L: en_lista(u[0] for u in L)
    if U and h == 0:
        q = juntas(de, False)
        txt.append((f"Falló {U[0][0]}, que tenía {pct(U[0][1])}: eso pasa {cada(q)}." if len(U) == 1 else f"No entró ninguna de las {len(U)} con dinero ({nom(U)}). Que fallen todas la misma noche pasa {cada(q)}."))
    elif U and h == len(U):
        q = juntas(de, True)
        txt.append(f"Entró {U[0][0]}, que tenía {pct(U[0][1])}." if len(U) == 1 else f"Entraron las {len(U)} con dinero ({nom(U)}): pasa {cada(q)}.")
    elif U:
        txt.append(f"Con dinero entraron {h} de {len(U)}: {nom(u for u in U if u[2])} sí; {nom(u for u in U if not u[2])} no.")
    if U:
        txt[-1] += f" Dinero simulado: {dinero(din)}."
    # ---- estrellas y Apertura contra lo esperado
    partes, lejos = [], 0
    for k, n in (("estrella", "Estrellas"), ("apertura", "Apertura")):
        L = [x for x in S if x["clase"] == k and x["estado"] in ("gano", "perdio")]
        if len(L) >= 3:
            g, esp, sd = sum(x["estado"] == "gano" for x in L), sum(x["p"] for x in L), math.sqrt(sum(x["p"] * (1 - x["p"]) for x in L))
            z = (g - esp) / sd if sd else 0
            lejos = z if abs(z) > abs(lejos) else lejos
            partes.append(f"{n} {g} de {len(L)} (se esperaban {esp:.1f})")
    if partes:
        txt.append("; ".join(partes) + (": muy por debajo de lo esperado." if lejos <= -2 else ": muy por arriba de lo esperado." if lejos >= 2 else ": dentro de lo normal."))
    # ---- los minutos: quien fallo por jugar bastante menos de lo esperado (cada jugador una vez)
    cortos, visto = [], set()
    fallo = [x for x in S if x.get("quien") and x["estado"] == "perdio"]
    for x in fallo:
        if x.get("rev") == "min" and x.get("lado") != "menos" and x["quien"] not in visto and x.get("minE") and x.get("minReal") is not None:
            visto.add(x["quien"])
            cortos.append(x)
    grupo = None
    if cortos:
        det = [f'{apellido(x)} ({round(x["minReal"])} de {round(x["minE"])} min)' for x in cortos[:4]]
        txt.append(f'{en_lista(det)}{" y " + str(len(cortos) - 4) + " más" if len(cortos) > 4 else ""} {"jugó" if len(cortos) == 1 else "jugaron"} bastante menos de lo esperado.')
        # ---- ¿mala suerte o la regla? lo que dice la temporada del grupo al que pertenecen
        G = (tem or {}).get("grupos") or {}
        tit = tit if tit is not None else titulares(min(x["inicio"] for x in cortos).replace("Z", ":00Z"))
        cuenta = {}
        for x in cortos:
            g = grupo_de(tit.get(x["quien"]))
            if g:
                cuenta[g] = cuenta.get(g, 0) + 1
        k = max(cuenta, key=lambda g: (cuenta[g], g == "banca")) if cuenta else None
        if k and k in G:
            g = G[k]
            d = g["paso"] - g["dice"]
            menos, mas = g["a"] < 0 and d <= -0.02, g["de"] > 0 and d >= 0.02
            de = {"banca": "de banca", "titular": "titulares", "medio": "de los que a veces abren y a veces no"}[k]
            s = (f"{cuenta[k]} de {len(cortos)} son {de}. " if cuenta[k] < len(cortos) else f"Son {de}. " if len(cortos) > 1 else f"Es {de[:-2] if k == 'titular' else de}. ")
            s += f'En la temporada, a {GRUPO[k]} la página les da {pct(g["dice"])} y cumplen {pct(g["paso"])} ({g["n"]:,} opciones)'
            if menos:
                s += f': cumplen menos de lo que decimos (entre {max(1, round(-100 * g["a"]))} y {round(-100 * g["de"])} puntos menos).'
                r = g.get("rec")
                if r:
                    s += f' En las últimas tres semanas, {pct(r["paso"])} contra {pct(r["dice"])}.'
            elif mas:
                s += ": cumplen de más, así que no es la regla."
            else:
                s += ": se cumple, así que la regla se queda como está."
            T = G.get("titular") if k != "titular" else G.get("banca")
            if g.get("corto") and T and T.get("corto"):
                otro = "los titulares" if k != "titular" else "los de banca"
                s += f' Juegan bastante menos de lo esperado 1 de cada {round(1 / g["corto"])} veces ({otro}, 1 de cada {round(1 / T["corto"])}).'
            txt.append(s)
            grupo = {"k": k, "menos": menos, **{c: g[c] for c in ("n", "dice", "paso", "de", "a")}}
    if fallo and not cortos:
        txt.append(f'{"El que falló tuvo" if len({x["quien"] for x in fallo}) == 1 else "Los que fallaron tuvieron"} sus minutos: fue cosa del juego, no de los minutos.')
    # ---- el veredicto
    perdio = bool(U) and (h == 0 or din < 0)
    rara = (q is not None and q < 0.05 and len(U) > 1) or abs(lejos) >= 2
    if grupo and grupo["menos"]:
        ver, cierre = "ojo", f'Ojo: no todo fue mala suerte. A {GRUPO[grupo["k"]]} la página les viene dando de más esta temporada; queda marcado para revisar esa regla.'
    elif rara and (perdio or lejos <= -2):
        ver, cierre = "rara", "Noche rara. Una sola no alcanza para cambiar reglas: si se repite, saldrá en el resumen del lunes."
    elif perdio:
        ver, cierre = "normal-mala", "Mala noche, pero de las normales: no se cambia ninguna regla."
    elif U and h == len(U) or (not U and lejos >= 0 and partes):
        ver, cierre = "buena", "Buena noche, dentro de lo que el modelo esperaba."
    else:
        ver, cierre = "normal", "Noche normal: no hay nada que cambiar."
    txt.append(cierre)
    d = dt.date.fromisoformat(fecha)
    corto = {"rara": "noche rara", "normal-mala": "mala, pero normal", "buena": "buena noche", "normal": "noche normal"}.get(ver) or ("ojo con la banca" if grupo["k"] == "banca" else "ojo con los titulares" if grupo["k"] == "titular" else "ojo con la regla")
    return {"fecha": fecha, "dia": f"{DIAS[d.weekday()]} {d.day} de {MES[d.month - 1]}", "t": "Lectura de la noche · " + corto, "ver": ver, "dinero": round(din, 2) if U else None,
            "cada": round(1 / q, 1) if q else None, "cortos": [{"n": apellido(x), "min": x["minReal"], "minE": x["minE"]} for x in cortos], "grupo": grupo, "txt": txt,
            "corto": [txt[0]] + ([f'Por minutos: {en_lista(apellido(x) for x in cortos[:4])}.'] if cortos else []) + [cierre]}      # lo que cabe en el aviso del celular


def main(ahora=None):
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    ruta = lambda n: os.path.join(RAIZ, "web", "datos", n)
    lee = lambda n, d: json.load(open(ruta(n), encoding="utf-8")) if os.path.exists(ruta(n)) else d
    noches, reg, tem = lee("noches.json", []), lee("picks.json", []), lee("temporada.json", None)
    limite = ((ahora - dt.timedelta(hours=10)).date() - dt.timedelta(days=4)).isoformat()
    ya, nuevas = {n["fecha"] for n in noches}, []
    for f in sorted({x["fecha"] for x in reg if x["fecha"] >= limite} - ya):
        n = lee_noche(reg, f, tem)
        if n:
            nuevas.append(dict(n, hecho=ahora.strftime("%Y-%m-%dT%H:%MZ")))
            print("lectura de la noche:", f, "|", n["t"], "|", " ".join(n["txt"]))
    if nuevas:
        tmp = ruta("noches.json.tmp")
        json.dump((noches + nuevas)[-60:], open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        os.replace(tmp, ruta("noches.json"))
    return nuevas


if __name__ == "__main__":
    main()
