"""Que se le avisa al celular en esta actualizacion. Compara lo ya publicado (HEAD) con lo recien calculado y arma la cola:
   · pick nuevo de la del dia, elite, plan, geminis o apertura;
   · una hora antes del partido: si el pick sigue en pie (el jugador activo) y si el precio todavia conviene;
   · tu casa paga de mas: lo que 1xBet, recien leida, paga arriba de lo justo;
   · Lucky: cuando sale, si se cae, cuando solo le falta una y si entra;
   · resultado en cuanto se califica, y el cierre del dia cuando ya no queda nada por jugarse (las estrellas van en el cierre);
   · alertas de un pick con dinero antes de su partido: su jugador pasa a duda o a fuera, o el mercado se enfria;
   · el precio de la del dia, el plan, Elite o Geminis bajo y ya no conviene, y si despues vuelve a convenir (una vez cada uno);
   · los lunes, el resumen de la semana (web/datos/semanas.json, que arma motor/semana.py).
   · al cerrar cada dia, la lectura de la noche (web/datos/noches.json, que arma motor/noche.py): como le fue, cada cuanto pasa y si es la regla.
No manda nada. Deja la cola en dos lados:
   · datos/avisos/cola.json, que el servidor de la compu de Alex (servidor/nba.mjs) recoge con su git pull y manda a los celulares
     dados de alta ahi. Guarda los avisos que todavia sirven ("hasta"), para que no se pierdan si la compu estuvo apagada un rato;
   · la salida "cola" de este paso, para motor/avisos_envia.mjs, que corre al final y les manda a los celulares dados de alta en
     GitHub (secretos AVISOS, AVISOS_2 y AVISOS_3). Aqui solo se saca la huella de cada uno, para que la pagina sepa cuales tiene
     GitHub (web/datos/avisos.json). La llave nunca se imprime ni se guarda.
Si algo falla aqui, la actualizacion sigue igual."""
import base64, datetime as dt, hashlib, json, math, os, re, subprocess, sys, urllib.parse

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RAIZ, "motor"))
from geminis import x2, series
NOMBRES = ("AVISOS", "AVISOS_2", "AVISOS_3")
SERVICIOS = (r"fcm\.googleapis\.com", r"updates\.push\.services\.mozilla\.com", r"(?:[a-z0-9-]+\.)*push\.apple\.com", r"(?:[a-z0-9-]+\.)*notify\.windows\.com")
DINERO = ("dia", "elite", "plan", "geminis")         # clases que se apuestan (o se simulan como si se apostaran): de estas tambien se mandan alertas
AVISA = ("dia", "elite", "plan", "apertura")         # clases que se avisan en cuanto salen y en cuanto se califican (Geminis y Lucky van aparte: son varias en una)
ROTULO = {"dia": "La del día", "elite": "Élite", "plan": "El plan", "geminis": "Géminis", "apertura": "Apertura", "estrella": "Estrellas", "lucky": "Lucky"}
ORDEN = {"dia": 0, "elite": 1, "plan": 2, "geminis": 3, "apertura": 4, "estrella": 5, "lucky": 6}
MONTO_X2 = 100                                       # dinero simulado de cada Geminis
MONTO_LUCKY = 20                                     # y de cada Lucky (el mismo de las reglas de hoy.py)
MX = dt.timezone(dt.timedelta(hours=-6))             # centro de Mexico: sin horario de verano


# ---- los celulares
def huella(e):
    return base64.urlsafe_b64encode(hashlib.sha256(e.encode()).digest()).decode()[:10]


def _b(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def celulares(env):
    """-> [{"id", "llave"}] por cada llave buena de los secretos, o {"llave", "error": True} si una no se pudo leer. Mismas reglas que avisos_envia.mjs."""
    out, ya = [], set()
    for n in NOMBRES:
        for t in re.split(r"[\s,]+", env.get(n) or ""):
            if not t:
                continue
            try:
                m = re.fullmatch(r"bmnba1\.([A-Za-z0-9_-]{100,4000})", t)
                o = json.loads(_b(m.group(1)))
                u = urllib.parse.urlsplit(o["e"])
                assert len(o["e"]) <= 1500 and u.scheme == "https" and not u.username and not u.password and u.port in (None, 443)
                assert any(re.fullmatch(r, u.hostname or "") for r in SERVICIOS)
                p, a, d, q = (_b(o[k]) for k in "padq")
                assert len(p) == 65 and p[0] == 4 and len(a) == 16 and len(d) == 32 and len(q) == 65 and q[0] == 4
                i = huella(o["e"])
                if i not in ya:
                    ya.add(i)
                    out.append({"id": i, "llave": n})
            except Exception:
                out.append({"llave": n, "error": True})
    return out


def estado_avisos(cel, viejo, entregas, ahora):
    """lo que la pagina puede saber: que celulares tiene GitHub (por su huella) y como le fue al ultimo aviso de cada uno"""
    antes = {c["id"]: c for c in ((viejo or {}).get("celulares") or []) if c.get("id")}
    L = []
    for c in cel:
        if c.get("error"):
            L.append({"llave": c["llave"], "error": True})
            continue
        a, e = antes.get(c["id"], {}), (entregas or {}).get(c["id"]) or {}
        fila = {"id": c["id"], "llave": c["llave"], "desde": a.get("desde") or ahora}
        for k in ("ok", "cod", "t"):
            v = e.get(k, a.get(k))
            if v is not None:
                fila[k] = v
        L.append(fila)
    return {"v": 1, "celulares": L}


# ---- como se escribe
def t_iso(s):
    return dt.datetime.strptime(s[:16], "%Y-%m-%dT%H:%M").replace(tzinfo=dt.timezone.utc)


def hora(s):
    d = t_iso(s).astimezone(MX)
    return f"{d.hour % 12 or 12}:{d.minute:02d} {'a.m.' if d.hour < 12 else 'p.m.'}"


def alas(s):
    h = hora(s)
    return ("a la " if h.startswith("1:") else "a las ") + h


def donde(x):
    """el partido con su dia y su hora: un aviso puede salir la noche anterior o leerse al otro dia"""
    d = t_iso(x["inicio"]).astimezone(MX)
    c = f'{("lun", "mar", "mié", "jue", "vie", "sáb", "dom")[d.weekday()]} {d.day}, {hora(x["inicio"])}'
    return c if x["txt"].startswith(x["juego"]) else f'{x["juego"]}, {c}'


def fallacon(x):
    """«menos de 1.5» se explica con el numero con el que falla"""
    return f"falla con {math.floor(x['linea']) + 1}" if x.get("lado") == "menos" and x.get("linea") is not None else ""


def cu(c):
    return f"{c:.2f}"


def movida(x):
    """la linea que tiene ahora la casa, vista desde el lado del pick (el handicap se guarda como el del local)"""
    v = x["lineaHoy"]
    return f"{-v if x.get('lado') == 'sp_visita' else v:+g}" if str(x.get("lado")).startswith("sp_") else num(v)


def pct(p):
    return f"{math.floor(p * 100 + 0.5)}%"


def num(v):
    return str(int(v)) if isinstance(v, (int, float)) and float(v).is_integer() else str(v)


def pide(p):
    return math.ceil(1.02 / p * 100 - 1e-6) / 100


def dinero(v):
    return ("+" if v >= 0 else "−") + "$" + f"{abs(round(v)):,}"


def punto(s):
    return s if s.endswith(".") else s + "."


def clave(x):
    return x["fecha"] + "|" + x["clase"] + "|" + x["txt"]


def marca(x):
    return {"gano": "✅", "perdio": "❌"}.get(x["estado"], "➖")


def ttl_hasta(inicio, ahora):
    return int(max(600, min(12 * 3600, (t_iso(inicio) - ahora).total_seconds())))


def frio(x, ahora):
    return x["estado"] == "pendiente" and t_iso(x["inicio"]) > ahora and x.get("cierreP") is not None and x["casa"] - x["cierreP"] >= 0.0295


# ---- pick nuevo
def avisos_nuevos(nuevos, lecturas, ahora):
    out = []
    for x in sorted((x for x in nuevos if x["clase"] in ("dia", "elite")), key=lambda x: ORDEN[x["clase"]]):
        c = [f'Paga {cu(x["cuota"])}{" · " + fallacon(x) if fallacon(x) else ""} · {pct(x["p"])} de acierto · {donde(x)}', f'Con dinero, solo si tu casa paga {cu(pide(x["p"]))} o más.']
        o = x.get("otra")
        try:                                         # el precio de otra casa, diciendo de cuando es
            if o and o.get("cuota") and (ahora - t_iso(o["visto"])).total_seconds() <= 30 * 60:
                c.append(f'{o["casa"]} paga {cu(o["cuota"])}: ' + ("ahí sí vale." if o["cuota"] >= pide(x["p"]) else "no llega."))
            elif o and o.get("cuota"):
                c.append(f'{o["casa"]} pagaba {cu(o["cuota"])} {alas(o["visto"])}')
        except Exception:
            pass
        r = (lecturas.get(x["partido"] + "|" + x["txt"]) or {}).get("r")
        if r:
            c.append(r)
        out.append({"t": f'{ROTULO[x["clase"]]} · {x["txt"]}', "c": "\n".join(c), "tag": f'nuevo-{x["fecha"]}-{x["clase"]}', "url": "./#mejor", "urgente": True, "ttl": ttl_hasta(x["inicio"], ahora), "hasta": x["inicio"]})
    for f, P in series(nuevos).items():
        if len(P) == 2:
            c = [f'{x["txt"]} · {cu(x["cuota"])}{" · " + fallacon(x) if fallacon(x) else ""} · {pct(x["p"])} · {donde(x)}' for x in P]
            c.append(f'Tienen que entrar las dos: {pct(P[0]["p"] * P[1]["p"])}. Es simulada: ${MONTO_X2} serían ${round(MONTO_X2 * P[0]["cuota"] * P[1]["cuota"])}.')
            out.append({"t": f'Géminis · dos que juntas pagan {cu(P[0].get("juntas") or P[0]["cuota"] * P[1]["cuota"])}', "c": "\n".join(c), "tag": f"nuevo-{f}-geminis", "url": "./#mejor/geminis", "urgente": True,
                        "ttl": ttl_hasta(P[0]["inicio"], ahora), "hasta": P[0]["inicio"]})
    otros = sorted((x for x in nuevos if x["clase"] in ("plan", "apertura")), key=lambda x: ORDEN[x["clase"]])
    if otros:
        clases = sorted({x["clase"] for x in otros}, key=ORDEN.get)

        def detalle(x):
            f = " · " + fallacon(x) if fallacon(x) else ""
            if x["clase"] == "apertura" and x.get("abreP") is not None:
                return f'{cu(x["cuota"])}{f} · el modelo ve {pct(x["modelo"])}, la apertura {pct(x["abreP"])} · {donde(x)}'
            return f'{cu(x["cuota"])}{f} · {pct(x["p"])} · {donde(x)}'
        if len(otros) == 1:
            t = f'{ROTULO[otros[0]["clase"]]} · {otros[0]["txt"]}'
            c = [punto("Paga " + detalle(otros[0]))]
        else:
            t = (ROTULO[clases[0]] + " · " if len(clases) == 1 else "") + f"{len(otros)} picks nuevos"
            c = [(ROTULO[x["clase"]] + ": " if len(clases) > 1 else "") + x["txt"] + " · " + detalle(x) for x in otros]
        if "apertura" in clases:
            c.append("Apertura va sin dinero: es de observación.")
        out.append({"t": t, "c": "\n".join(c), "tag": f'nuevo-{otros[0]["fecha"]}-otros-{otros[0]["sello"]}', "url": "./#mejor/apertura" if clases == ["apertura"] else "./#mejor", "urgente": True, "ttl": ttl_hasta(min(x["inicio"] for x in otros), ahora), "hasta": max(x["inicio"] for x in otros)})
    return out


# ---- resultado y cierre del dia
def linea_res(x):
    if x["estado"] == "nula":
        return f'➖ {x["txt"]} · ' + ("el partido se aplazó, no cuenta" if x.get("motivo") == "aplazado" else "no jugó, no cuenta" if x.get("quien") else "quedó exacto, no cuenta")
    r, s = x.get("real"), ""
    if r is not None:
        s = f"hizo {num(r)}" + (f' en {num(x["minReal"])} min' if x.get("minReal") is not None else "") if x.get("quien") else f"terminó {num(r)}"
    return f'{marca(x)} {x["txt"]}' + (" · " + s if s else "")


def avisos_resultados(cal, reg, ahora):
    out, hasta = [], (ahora + dt.timedelta(hours=12)).strftime("%Y-%m-%dT%H:%MZ")
    for f in sorted({x["fecha"] for x in cal}):
        hoy_cal = [x for x in cal if x["fecha"] == f]
        delf = [x for x in reg if x["fecha"] == f and x["clase"] not in ("geminis", "lucky")]
        G, U = (series((x for x in reg if x["fecha"] == f), k).get(f) or [] for k in ("geminis", "lucky"))
        eg, paga = x2(G) if G else (None, None)
        el, pagal = x2(U) if U else (None, None)
        cierre = not any(x["estado"] == "pendiente" for x in reg if x["fecha"] == f)
        imp = sorted((x for x in hoy_cal if x["clase"] in AVISA), key=lambda x: ORDEN[x["clase"]])
        if not imp and not cierre:
            continue                                 # solo estrellas: esperan al cierre
        res = [x for x in delf if x["estado"] in ("gano", "perdio")]
        g = sum(x["estado"] == "gano" for x in res)
        d = next((x for x in imp if x["clase"] == "dia"), None)
        if d:
            t = {"gano": "✅ Entró la del día", "perdio": "❌ Falló la del día"}.get(d["estado"], "➖ La del día no cuenta")
        elif cierre:
            t = "Cierre del día"
        elif len(imp) == 1:
            t = f'{marca(imp[0])} {ROTULO[imp[0]["clase"]]}: ' + {"gano": "entró", "perdio": "falló"}.get(imp[0]["estado"], "no cuenta")
        else:
            t = f'Resultados · {sum(x["estado"] == "gano" for x in imp)} de {sum(x["estado"] in ("gano", "perdio") for x in imp)}'
        if cierre and res:
            t += f' · {"cierre: " if d else ""}{g} de {len(res)}'
        c = [linea_res(x) for x in imp]
        if d and d["estado"] in ("gano", "perdio"):
            todas = [x for x in reg if x["clase"] == "dia" and x["estado"] in ("gano", "perdio")]
            c.append(f'La del día lleva {sum(x["estado"] == "gano" for x in todas)} de {len(todas)}.')
        if cierre:
            dd = next((x for x in delf if x["clase"] == "dia"), None)
            if dd and not d:
                c.insert(0, "La del día: " + linea_res(dd))
            partes = []
            for k in ("estrella", "plan", "elite", "apertura"):
                r = [x for x in delf if x["clase"] == k and x["estado"] in ("gano", "perdio")]
                if r:
                    partes.append(f'{ROTULO[k]} {sum(x["estado"] == "gano" for x in r)} de {len(r)}')
            if eg in ("gano", "perdio"):
                partes.append("Géminis " + ("entró" if eg == "gano" else "falló"))
            if el in ("gano", "perdio"):
                partes.append("Lucky " + ("entró" if el == "gano" else "falló"))
            if partes:
                c.append(" · ".join(partes) + ".")
            con = [x for x in res if x.get("monto")]
            if con or eg in ("gano", "perdio") or el in ("gano", "perdio"):
                c.append("Dinero simulado del día: " + dinero(sum((x["cuota"] - 1) * x["monto"] if x["estado"] == "gano" else -x["monto"] for x in con) + (MONTO_X2 * (paga - 1) if eg in ("gano", "perdio") else 0) + (MONTO_LUCKY * (pagal - 1) if el in ("gano", "perdio") else 0)) + ".")
        out.append({"t": t, "c": "\n".join(c[:9]), "tag": f"res-{f}", "url": "./#mejor" if d or cierre else "./#historial", "urgente": False, "ttl": 12 * 3600, "hasta": hasta})
    return out


def avisos_geminis(reg, antes, ahora):
    """como quedo la Geminis del dia: se avisa una vez, en cuanto se decide (falla una, o ya se jugaron las dos)"""
    out, hasta = [], (ahora + dt.timedelta(hours=12)).strftime("%Y-%m-%dT%H:%MZ")
    for f, P in series(reg).items():
        e, paga = x2(P)
        previo = [antes.get(clave(x)) for x in P]
        if len(P) != 2 or e == "pendiente" or any(p is None for p in previo) or x2(previo)[0] != "pendiente" or f < (ahora - dt.timedelta(days=4)).strftime("%Y-%m-%d"):
            continue
        malas, nulas = [x for x in P if x["estado"] == "perdio"], [x for x in P if x["estado"] == "nula"]
        c = [linea_res(x) if x["estado"] != "pendiente" else f'⏳ {x["txt"]} · falta jugarse' for x in P]
        if e == "gano":
            t = "✅ Géminis: entraron las dos" if not nulas else "✅ Géminis: entró la que quedaba"
            c.append((f"La otra no cuenta, así que paga {cu(paga)}. " if nulas else "") + f"${MONTO_X2} simulados quedaron en ${round(MONTO_X2 * paga)}.")
        elif e == "perdio":
            t = "❌ Géminis falló por una" if len(malas) == 1 else "❌ Géminis: fallaron las dos"
            c.append(f"−${MONTO_X2} simulados.")
        else:
            t = "➖ Géminis no cuenta: se anularon las dos"
        todas = [x2(q)[0] for q in series(reg).values()]
        n = sum(q in ("gano", "perdio") for q in todas)
        if n:
            c.append(f'Géminis lleva {todas.count("gano")} de {n}.')
        out.append({"t": t, "c": "\n".join(c), "tag": f"gem-{f}", "url": "./#mejor/geminis", "urgente": False, "ttl": 12 * 3600, "hasta": hasta})
    return out


def apellido(x):
    """«Quentin Grimes: más de 9.5 puntos» -> «Grimes» (con el Jr. y lo compuesto juntos)"""
    n = x["txt"].split(":")[0].split()
    return " ".join(n[1:]) if len(n) > 1 else n[0]


def avisos_lucky(reg, antes, nuevos, ahora):
    """Lucky: cuando sale; y despues, una vez cada cosa, si se cae, si ya solo le falta una y si entra"""
    out, hasta = [], (ahora + dt.timedelta(hours=12)).strftime("%Y-%m-%dT%H:%MZ")
    for f, P in series(nuevos, "lucky").items():
        p, junta = math.prod(x["p"] for x in P), P[0].get("juntas") or math.prod(x["cuota"] for x in P)
        ini = min(x["inicio"] for x in P)
        c = [f'{x["txt"]} · {cu(x["cuota"])} · {hora(x["inicio"])}' for x in P]
        c.append(f"Tienen que entrar todas: pasa cerca de 1 de cada {round(1 / p)} noches. Es simulada: ${MONTO_LUCKY} serían ${round(MONTO_LUCKY * junta):,}.")
        d = t_iso(ini).astimezone(MX)                # la de manana sale la noche anterior: se dice de que dia es
        de = "" if d.date() == ahora.astimezone(MX).date() else f' del {("lun", "mar", "mié", "jue", "vie", "sáb", "dom")[d.weekday()]} {d.day}'
        out.append({"t": f"🍀 Lucky{de} · {len(P)} que juntas pagan {cu(junta)}", "c": "\n".join(c), "tag": f"nuevo-{f}-lucky", "url": "./#mejor/lucky", "urgente": True, "ttl": ttl_hasta(ini, ahora), "hasta": ini})
    for f, P in series(reg, "lucky").items():
        previo = [antes.get(clave(x)) for x in P]
        if any(p is None for p in previo) or f < (ahora - dt.timedelta(days=4)).strftime("%Y-%m-%d"):
            continue
        (e, paga), e0 = x2(P), x2(previo)[0]
        va = [x for x in P if x["estado"] in ("gano", "nula")]
        falta, falta0 = ([x for x in L if x["estado"] == "pendiente"] for L in (P, previo))
        if e0 != "pendiente" or (e == "pendiente" and not (len(falta) == 1 and len(falta0) > 1)):
            continue
        van = f"{sum(x['estado'] == 'gano' for x in va)} de {len(P)}"
        if e == "gano":
            t, c = f"🍀 ¡Entró Lucky! Pagó {cu(paga)}", [linea_res(x) for x in P] + [f"${MONTO_LUCKY} simulados quedaron en ${round(MONTO_LUCKY * paga):,}."]
        elif e == "perdio":
            t = "❌ Lucky se cayó" + (f" · entraron {van}" if not falta else "")
            c = [linea_res(x) for x in P if x["estado"] == "perdio"] + ([(f"Llevaba {van}." if any(x["estado"] == "gano" for x in va) else f"Todavía no entraba ninguna de las {len(P)}.") + " Lo que falta ya no cuenta." if falta else "Era la última que faltaba." if len(falta0) == 1 and sum(x["estado"] == "perdio" for x in P) == 1 else ""])
        elif e == "nula":
            t, c = "➖ Lucky no cuenta: se anularon todas", []
        else:
            x = falta[0]
            t, c = "🍀 A Lucky ya solo le falta una", [f'{x["txt"]} · {donde(x)}', f"Ya entraron {van}" + (" (las anuladas no cuentan)" if any(z["estado"] == "nula" for z in P) else "") + f". Si entra, paga {cu(paga or math.prod(z['cuota'] for z in P if z['estado'] != 'nula'))}."]
        out.append({"t": t, "c": "\n".join(z for z in c if z), "tag": f"lucky-{f}", "url": "./#mejor/lucky", "urgente": e == "pendiente", "ttl": 12 * 3600, "hasta": hasta})
    return out


# ---- una hora antes: ¿sigue en pie?
def avisos_previa(reg, hoy, ahora, ya=()):
    """para los picks que se apuestan, la primera vuelta que cae a 75 minutos o menos de su partido. ya: los rotulos que ya salieron (la cola guardada)"""
    out, P_ = [], {p["id"]: p for p in (hoy or {}).get("partidos") or []}
    toca = []
    for x in sorted((x for x in reg if x["clase"] in DINERO and x["estado"] == "pendiente"), key=lambda x: (ORDEN[x["clase"]], x.get("pata") or 0)):
        m = (t_iso(x["inicio"]) - ahora).total_seconds() / 60
        p = P_.get(x["partido"])
        if 8 <= m <= 75 and p and p.get("estado") == "pre" and not p.get("caido") and x.get("sello") != hoy.get("generado"):      # lo que acaba de salir en esta vuelta ya se aviso
            toca.append((x, p, m))
    grupos = {}
    for x, p, m in toca:                             # la del dia va sola; lo demas que empieza a la misma hora, junto
        grupos.setdefault((x["fecha"], "dia" if x["clase"] == "dia" else "otros", x["inicio"]), []).append((x, p))
    for (f, cual, ini), L in grupos.items():
        tag = f"previa-{f}-{cual}-{ini[11:16]}"
        if tag in ya:
            continue
        c, mal, duda = [], 0, 0
        m = (t_iso(ini) - ahora).total_seconds() / 60
        cuando = "En una hora" if m >= 50 else f"En {round(m / 5) * 5} minutos"
        rot = lambda x: ROTULO[x["clase"]] + (f', la {"segunda" if x.get("pata") == 2 else "primera"}' if x["clase"] == "geminis" else "")
        for x, p in L:
            b = next((b for b in p.get("bajas") or [] if b["id"] == x.get("quien")), None)
            j = next((j for j in p.get("jugadores") or [] if j["id"] == x.get("quien")), None)
            fuera, en_duda = bool(b) and b.get("estado") == "Out", (bool(b) and b.get("estado") != "Out") or bool(j and j.get("duda"))
            nom = x["txt"].split(":")[0]
            pa = x.get("cierreP") if x.get("cierreP") is not None else x["casa"]
            viva = min(x["p"], x["p"] + pa - x["casa"])                     # la misma cuenta que la pagina: si el mercado baja, baja; si sube, se queda
            quien_paga = (x.get("casaDe") or "DraftKings").replace(" (referencia)", "")
            fresco = bool(x.get("cierreVisto")) and (ahora - t_iso(x["cierreVisto"])).total_seconds() <= 45 * 60
            if fuera:
                mal += 1
                c.append(f"{nom} no juega: no la metas. Si no juega, el pick se anula.")
                continue
            if en_duda:
                duda += 1
                c.append(f"{nom} sigue en duda{': ' + b['es'].rstrip('.') if b and b.get('es') else ''}. Espera a que confirmen que juega.")
            t = (rot(x) + ": " + x["txt"] + ". ") if cual == "otros" else ""
            if x.get("quien") and not en_duda:
                t += "No está en la lista de bajas. "
            d = pa - x["casa"]
            t += f"El mercado le da {pct(pa)}" + (f" (era {pct(x['casa'])})" if abs(d) >= 0.0095 else ", igual que cuando se anotó") + "."
            if x.get("lineaHoy") is not None:
                t += f" La casa ya movió la línea a {movida(x)}."
            elif fresco and x.get("cierre") and not x.get("est"):
                t += f" {quien_paga} paga {cu(x['cierre'])}."
            o = x.get("otra")
            if o and o.get("cuota") and (ahora - t_iso(o["visto"])).total_seconds() <= 3 * 3600:
                t += f' {o["casa"]} pagaba {cu(o["cuota"])} {alas(o["visto"])}.'
            if x["clase"] != "geminis":
                t += f" Con dinero, solo desde {cu(pide(viva))}."
            c.append(t)
        if len(L) == 1 and mal:
            tit = f'No juega · {L[0][0]["txt"]}'
        elif cual == "dia":
            tit = ("Ojo, está en duda" if duda else cuando) + " · " + L[0][0]["txt"]
        elif len(L) == 1:
            tit = ("Ojo, está en duda" if duda else cuando) + " · " + rot(L[0][0])
        else:
            tit = f"{cuando} · {len(L)} picks"
        out.append({"t": tit, "c": "\n".join(c), "tag": tag, "url": "./#mejor" if cual == "dia" else "./#partidos/" + L[0][0]["partido"], "urgente": True, "ttl": ttl_hasta(ini, ahora), "hasta": ini})
    return out


# ---- tu casa paga de mas
def avisos_valor(hoy, ahora):
    V = (hoy or {}).get("valor") or {}
    L = [c for c in V.get("lista") or [] if t_iso(c["inicio"]) > ahora]
    if not L or not V.get("visto") or (ahora - t_iso(V["visto"])).total_seconds() > 12 * 60:       # solo en la vuelta en que se leyo
        return []
    c = [f'{x["txt"]} · paga {cu(x["cuota"])}, vale desde {cu(pide(x["p"]))}{" · " + fallacon(x) if fallacon(x) else ""} · {pct(x["p"])} · {donde(x)}' for x in L[:4]]
    if len(L) > 4:
        c.append(f"Y {len(L) - 4} más en la página.")
    c.append(f"Precio de {alas(V['visto'])[2:]}: compruébalo en tu app antes. 1xBet no tiene permiso vigente en la lista de la Segob.")
    fin = max(x["inicio"] for x in L)
    return [{"t": "1xBet paga de más en " + ("una opción" if len(L) == 1 else f"{len(L)} opciones"), "c": "\n".join(c), "tag": "valor-" + V["visto"], "url": "./#mejor", "urgente": True, "ttl": min(3 * 3600, ttl_hasta(fin, ahora)),
             "hasta": min(fin, (ahora + dt.timedelta(hours=3)).strftime("%Y-%m-%dT%H:%MZ"))}]


# ---- los lunes: la semana
def avisos_semana(semanas, viejas, ahora):
    if not semanas or not isinstance(semanas, list):
        return []
    s = semanas[-1]
    if any(v.get("hasta") == s["hasta"] for v in viejas or []) or not s.get("txt"):
        return []
    return [{"t": s["t"], "c": "\n".join(s["txt"]), "tag": "semana-" + s["hasta"], "url": "./#historial/modelo", "urgente": False, "ttl": 24 * 3600, "hasta": (ahora + dt.timedelta(hours=36)).strftime("%Y-%m-%dT%H:%MZ")}]


# ---- al cerrar cada dia: la lectura de la noche (motor/noche.py)
def avisos_noche(noches, viejas, ahora):
    if not noches or not isinstance(noches, list):
        return []
    ya = {v.get("fecha") for v in viejas or []}
    return [{"t": n["t"], "c": "\n".join(n.get("corto") or n["txt"]), "tag": "noche-" + n["fecha"], "url": "./#historial/modelo", "urgente": False, "ttl": 12 * 3600, "hasta": (ahora + dt.timedelta(hours=18)).strftime("%Y-%m-%dT%H:%MZ")}
            for n in noches[-1:] if n.get("fecha") not in ya and n.get("txt")]      # solo la ultima: si se escriben dos de golpe, la vieja queda en la pagina


# ---- alertas de un pick con dinero antes de su partido
def _bajas(hoy):
    """-> {id del partido: (estado del partido, {id del jugador: su fila en la lista de bajas})}"""
    return {p["id"]: (p.get("estado"), {b["id"]: b for b in p.get("bajas") or []}) for p in (hoy or {}).get("partidos") or []}


def avisos_alertas(reg, viejo_reg, hoy, viejo_hoy, ahora, ya=()):
    """ya: los rotulos de la cola guardada. «Se enfrio» sale una sola vez por pick: el precio sube y baja alrededor del limite, y cada bajada volvia a avisar"""
    out, B, B0 = [], _bajas(hoy), _bajas(viejo_hoy)
    antes = {clave(x): x for x in viejo_reg}
    nivel = lambda b: 0 if not b else 2 if b.get("estado") == "Out" else 1
    for x in sorted((x for x in reg if x["clase"] in DINERO + ("lucky",)), key=lambda x: ORDEN[x["clase"]]):
        if x["estado"] != "pendiente" or clave(x) not in antes or t_iso(x["inicio"]) <= ahora:
            continue
        rot = {"dia": "la del día", "elite": "la Élite", "plan": "el plan", "geminis": "Géminis", "lucky": "Lucky"}[x["clase"]]
        Rot = rot[0].upper() + rot[1:]
        cuando = donde(x)
        cuando = cuando[0].upper() + cuando[1:]
        ttl = ttl_hasta(x["inicio"], ahora)
        if x.get("quien") and x["partido"] in B and x["partido"] in B0 and B[x["partido"]][0] == "pre":
            b, b0 = B[x["partido"]][1].get(x["quien"]), B0[x["partido"]][1].get(x["quien"])
            n, n0 = nivel(b), nivel(b0)
            nom = (b or b0 or {}).get("n") or x["txt"].split(":")[0]
            es = ((b or {}).get("es") or "").rstrip(".")
            a = None
            if n == 2 and n0 < 2:
                a = (f"{Rot} se cae · {nom} no juega", (es + ". " if es else "") + "Si no juega, el pick se anula y no cuenta.")
            elif n == 1 and n0 == 0:
                a = (f"Ojo con {rot} · {nom} en duda", (es + ". " if es else "") + "Si juega limitado, el pick corre riesgo; si no juega, se anula.")
            elif n == 1 and n0 == 2:
                a = (f"{nom} pasa de fuera a duda", f"{Rot}: {x['txt']}. {cuando}")
            elif n == 0 and n0 > 0:
                a = (f"{nom} ya no aparece en las bajas", f"{Rot} sigue en pie: {x['txt']}. {cuando}")
            if x["clase"] == "lucky":                # de Lucky solo se avisa si uno no juega: esa pata se anula y las demas siguen
                L = [y for y in reg if y["clase"] == "lucky" and y["fecha"] == x["fecha"]]
                quedan = math.prod(y["cuota"] for y in L if y is not x and y["estado"] != "nula")
                a = (f"A Lucky se le va una · {nom} no juega", f"Esa se anula y las demás siguen: pagarían {cu(quedan)} en vez de {cu(L[0].get('juntas') or quedan * x['cuota'])}.") if n == 2 and n0 < 2 and not any(y["estado"] == "perdio" for y in L) else None
            tag = f'baja-{x["partido"]}-{x["quien"]}'
            if a and not any(o["tag"] == tag for o in out):      # si el mismo jugador esta en dos, avisa una vez: la de la mas importante
                out.append({"t": a[0], "c": a[1], "tag": tag, "url": f'./#partidos/{x["partido"]}', "urgente": True, "ttl": ttl, "hasta": x["inicio"]})
        fria = "frio-" + hashlib.sha256(clave(x).encode()).hexdigest()[:12]
        if x["clase"] != "lucky" and fria not in ya and frio(x, ahora) and not frio(antes[clave(x)], ahora):
            c = f'El mercado le daba {pct(x["casa"])} y ahora {pct(x["cierreP"])}.'
            if x.get("lineaHoy") is not None:
                c += f' La casa ya movió la línea a {movida(x)}.'
            elif x.get("cierre") and not x.get("est"):
                c += f' Ya paga {cu(x["cierre"])}; se anotó a {cu(x["cuota"])}.'
            out.append({"t": f'{Rot} se enfrió · {x["txt"]}', "c": c + f" {cuando}", "tag": fria, "url": "./#mejor", "urgente": True, "ttl": ttl, "hasta": x["inicio"]})
    return out


# ---- el precio bajo y ya no conviene (o volvio a convenir)
def avisos_precio(reg, hoy, ahora, ya=()):
    """Un pick vale por su precio: si paga menos de lo justo, y bastante menos que cuando se anoto, se avisa una vez. Si despues vuelve a pagar lo
    que pide la pagina, tambien una vez. El mismo pick en dos secciones es un solo aviso. Solo cuenta el precio leido en esta actualizacion.
    Geminis se mide junta: deja de valer cuando las dos ya no pagan lo que pide su regla."""
    vivo = lambda x: x["estado"] == "pendiente" and t_iso(x["inicio"]) > ahora and x.get("cierre") and x.get("cierreP") is not None and x.get("cierreVisto") == hoy.get("generado")
    huella = lambda s: hashlib.sha256(s.encode()).hexdigest()[:12]
    G, out = {}, []
    for x in reg:
        if x["clase"] in ("dia", "elite", "plan") and vivo(x):
            G.setdefault((x["fecha"], x["partido"], x["txt"]), []).append(x)
    S = [(f, L) for f, L in series(reg).items() if len(L) == 2 and all(vivo(x) for x in L)]
    meta = ((hoy.get("reglas") or {}).get("geminis") or {}).get("junta", 2.0)
    for (f, _, txt), L in G.items():
        L.sort(key=lambda x: ORDEN[x["clase"]])
        x = L[0]
        viva = min(x["p"], x["p"] + x["cierreP"] - x["casa"])            # la misma cuenta que la pagina
        q, tag, vuelve = x["cierre"], "bajo-" + huella(f + "|" + txt), "volvio-" + huella(f + "|" + txt)
        cerca = "cerca de " if x.get("est") or x.get("lineaHoy") is not None else ""
        n = [ROTULO[y["clase"]] for y in L]
        donde_va = ", ".join(n[:-1]) + " y " + n[-1] if len(n) > 1 else n[0]
        donde_va = donde_va.replace(" y El", " y el").replace(", El", ", el")
        a = {"url": "./#mejor", "urgente": True, "ttl": ttl_hasta(x["inicio"], ahora), "hasta": x["inicio"]}
        if q * viva < 1 and x["cuota"] - q >= 0.045 and tag not in ya:
            c = f'{donde_va}: bajó de {cu(x["cuota"])} a {cerca}{cu(q)}. Pide {cu(pide(viva))} o más; si tu casa no llega, déjala pasar.'
            for g, P in S:                             # si tambien va en Geminis, que lo diga aqui y no en otro aviso
                j, j0 = P[0]["cierre"] * P[1]["cierre"], P[0]["cuota"] * P[1]["cuota"]
                gt = "bajo-" + huella(g + "|geminis")
                if any(y["txt"] == txt for y in P) and j < meta and j0 - j >= 0.095 and gt not in ya:
                    c += f" Géminis lleva este pick: juntas ya pagan {cu(j)}."
            out.append(dict(a, t=f"Ya no conviene · {txt}", c=c + " " + donde(x)[0].upper() + donde(x)[1:], tag=tag))
        elif tag in ya and vuelve not in ya and q >= pide(viva):
            out.append(dict(a, t=f"Vuelve a convenir · {txt}", c=f'{donde_va}: ya paga {cerca}{cu(q)} otra vez (pide {cu(pide(viva))} o más). {donde(x)[0].upper() + donde(x)[1:]}', tag=vuelve))
    dichos = {o["tag"] for o in out} | set(ya)
    for g, P in S:
        j, j0, tag, x = P[0]["cierre"] * P[1]["cierre"], P[0]["cuota"] * P[1]["cuota"], "bajo-" + huella(g + "|geminis"), min(P, key=lambda x: x["inicio"])
        en_otro = any("bajo-" + huella(g + "|" + y["txt"]) in dichos for y in P)
        if j < meta and j0 - j >= 0.095 and tag not in ya and not en_otro:
            out.append({"t": f"Géminis ya no paga {cu(meta)}", "c": f"Las dos juntas bajaron de {cu(j0)} a {cu(j)}: {P[0]['txt']} y {P[1]['txt']}. Si tu casa no paga {cu(meta)} o más, déjala pasar.",
                        "tag": tag, "url": "./#mejor/geminis", "urgente": True, "ttl": ttl_hasta(x["inicio"], ahora), "hasta": x["inicio"]})
    return out


# ---- todo junto
def cola(reg, viejo_reg, hoy, viejo_hoy, ahora, ya=(), semanas=None, viejas=None, noches=None, noches_antes=None):
    """los avisos de esta actualizacion (sin los saludos). viejo_reg = lo ya publicado; ya = los rotulos de la cola guardada"""
    antes = {clave(x): x for x in viejo_reg}
    limite = (ahora - dt.timedelta(days=4)).strftime("%Y-%m-%d")
    nuevos = [x for x in reg if clave(x) not in antes and x["estado"] == "pendiente" and x.get("sello") == hoy.get("generado") and t_iso(x["inicio"]) > ahora]
    cal = [x for x in reg if x["estado"] in ("gano", "perdio", "nula") and antes.get(clave(x), {}).get("estado") == "pendiente" and x["fecha"] >= limite]
    A = []
    for parte in (lambda: avisos_nuevos(nuevos, hoy.get("lecturas") or {}, ahora), lambda: avisos_valor(hoy, ahora), lambda: avisos_alertas(reg, viejo_reg, hoy, viejo_hoy, ahora, ya), lambda: avisos_precio(reg, hoy, ahora, ya), lambda: avisos_previa(reg, hoy, ahora, ya),
                  lambda: avisos_geminis(reg, antes, ahora), lambda: avisos_lucky(reg, antes, nuevos, ahora), lambda: avisos_resultados(cal, reg, ahora), lambda: avisos_noche(noches, noches_antes, ahora), lambda: avisos_semana(semanas, viejas, ahora)):
        try:
            A += parte()
        except Exception as e:                       # si una parte falla, las otras salen igual
            print("avisos: una parte fallo:", type(e).__name__)
    h = ahora.astimezone(MX).hour
    for a in A:
        a["id"] = hoy.get("generado") or ahora.strftime("%Y-%m-%dT%H:%MZ")     # de que actualizacion salio: el servidor de la compu no repite (id + tag)
        a["callado"] = h >= 23 or h < 8              # de 11 p.m. a 8 a.m. llegan sin sonido
    return A


def cola_compu(nuevos, ahora, maximo=40):
    """deja en datos/avisos/cola.json los avisos nuevos junto con los de antes que todavia sirven. Solo escribe si hay nuevos."""
    if not nuevos:
        return 0
    ruta = "datos/avisos/cola.json"
    ya = lambda a: t_iso(a["hasta"]) > ahora
    viejos = []
    try:
        viejos = [a for a in (_lee(ruta) or {}).get("avisos") or [] if a.get("id") and a.get("tag") and a.get("hasta") and ya(a)]
    except Exception:
        viejos = []
    claves = {(a["id"], a["tag"]) for a in nuevos}
    L = ([a for a in viejos if (a["id"], a["tag"]) not in claves] + nuevos)[-maximo:]
    os.makedirs(os.path.join(RAIZ, "datos", "avisos"), exist_ok=True)
    tmp = os.path.join(RAIZ, ruta + ".tmp")
    json.dump({"v": 1, "avisos": L}, open(tmp, "w", encoding="utf-8"), ensure_ascii=False)
    os.replace(tmp, os.path.join(RAIZ, ruta))
    return len(L)


def _git(ruta):
    try:
        r = subprocess.run(["git", "show", "HEAD:" + ruta], cwd=RAIZ, capture_output=True, timeout=30)
        return json.loads(r.stdout.decode("utf-8")) if r.returncode == 0 else None
    except Exception:
        return None


def _lee(ruta):
    try:
        return json.load(open(os.path.join(RAIZ, ruta), encoding="utf-8"))
    except Exception:
        return None


def main(env=os.environ, ahora=None):
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    sello = ahora.strftime("%Y-%m-%dT%H:%MZ")
    cel = celulares(env)
    ruta = "web/datos/avisos.json"
    viejo = _lee(ruta)
    est = estado_avisos(cel, viejo, _lee(".avisos/estado.json"), sello)
    if est != viejo:
        tmp = os.path.join(RAIZ, ruta + ".tmp")
        json.dump(est, open(tmp, "w", encoding="utf-8"), ensure_ascii=False)
        os.replace(tmp, os.path.join(RAIZ, ruta))
    buenos = [c for c in cel if not c.get("error")]
    if len(buenos) < len(cel):
        print("avisos: hay", len(cel) - len(buenos), "llave(s) que no se pudieron leer")
    # lo de esta actualizacion: sirve para la compu de Alex (siempre) y para los celulares dados de alta en GitHub (si hay)
    C = []
    reg, hoy, viejo_reg = _lee("web/datos/picks.json"), _lee("web/datos/hoy.json"), _git("web/datos/picks.json")
    if reg is None or hoy is None or viejo_reg is None:
        print("avisos: no hay con que comparar")
    else:
        ya = {a.get("tag") for a in (_lee("datos/avisos/cola.json") or {}).get("avisos") or []}
        C = cola(reg, viejo_reg, hoy, _git("web/datos/hoy.json"), ahora, ya, _lee("web/datos/semanas.json"), _git("web/datos/semanas.json"), _lee("web/datos/noches.json"), _git("web/datos/noches.json") or [])[:12]
    for a in C:
        print("aviso:", a["tag"], "|", a["t"])
    try:
        n = cola_compu(C, ahora)
        if n:
            print("avisos: la cola para la compu queda con", n)
    except Exception as e:
        print("avisos: no se pudo dejar la cola para la compu:", type(e).__name__)
    prueba = str(env.get("PRUEBA") or "").lower() == "true"     # lo pide quien corre la actualizacion a mano en GitHub y marca la casilla
    A = [{"t": "BetMind NBA · aviso de prueba", "c": "Si lees esto, los avisos funcionan en este celular.", "tag": "prueba", "url": "./#historial/avisos", "urgente": True, "ttl": 600, "callado": False}] if prueba else []
    if not buenos:
        print("avisos: ningun celular dado de alta en GitHub")
    else:
        ya = {c.get("id") for c in ((viejo or {}).get("celulares") or [])}
        A += [{"solo": c["id"], "t": "BetMind NBA · avisos activados", "c": "Este celular ya recibe los avisos: pick nuevo, resultado y alertas de la del día.", "tag": "hola-" + c["id"], "url": "./#historial/avisos", "urgente": True, "ttl": 3600, "callado": False}
              for c in buenos if c["id"] not in ya]
        A += C
    A = A[:12]
    if A and env.get("GITHUB_OUTPUT"):
        with open(env["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write("cola=" + base64.b64encode(json.dumps({"t": ahora.strftime("%Y-%m-%dT%H:%M:%SZ"), "avisos": A}, ensure_ascii=False).encode("utf-8")).decode() + "\n")
    print(f"avisos: {len(A)} para {len(buenos)} celular(es) de GitHub")
    return A


if __name__ == "__main__":
    try:
        main()
    except Exception as e:                           # los avisos nunca tumban la actualizacion
        print("avisos: fallo", type(e).__name__, e)
    sys.exit(0)
