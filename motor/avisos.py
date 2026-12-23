"""Que se le avisa al celular en esta actualizacion. Compara lo ya publicado (HEAD) con lo recien calculado y arma la cola:
   · pick nuevo de la del dia, elite, plan o apertura;
   · resultado en cuanto se califica, y el cierre del dia cuando ya no queda nada por jugarse (las estrellas van en el cierre);
   · alertas de un pick con dinero antes de su partido: su jugador pasa a duda o a fuera, o el mercado se enfria.
No manda nada. Deja la cola en dos lados:
   · datos/avisos/cola.json, que el servidor de la compu de Alex (servidor/nba.mjs) recoge con su git pull y manda a los celulares
     dados de alta ahi. Guarda los avisos que todavia sirven ("hasta"), para que no se pierdan si la compu estuvo apagada un rato;
   · la salida "cola" de este paso, para motor/avisos_envia.mjs, que corre al final y les manda a los celulares dados de alta en
     GitHub (secretos AVISOS, AVISOS_2 y AVISOS_3). Aqui solo se saca la huella de cada uno, para que la pagina sepa cuales tiene
     GitHub (web/datos/avisos.json). La llave nunca se imprime ni se guarda.
Si algo falla aqui, la actualizacion sigue igual."""
import base64, datetime as dt, hashlib, json, math, os, re, subprocess, sys, urllib.parse

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOMBRES = ("AVISOS", "AVISOS_2", "AVISOS_3")
SERVICIOS = (r"fcm\.googleapis\.com", r"updates\.push\.services\.mozilla\.com", r"(?:[a-z0-9-]+\.)*push\.apple\.com", r"(?:[a-z0-9-]+\.)*notify\.windows\.com")
DINERO = ("dia", "elite", "plan")                    # clases que se apuestan: de estas tambien se mandan alertas
AVISA = ("dia", "elite", "plan", "apertura")         # clases que se avisan en cuanto salen y en cuanto se califican
ROTULO = {"dia": "La del día", "elite": "Élite", "plan": "El plan", "apertura": "Apertura", "estrella": "Estrellas"}
ORDEN = {"dia": 0, "elite": 1, "plan": 2, "apertura": 3, "estrella": 4}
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
        out.append({"t": t, "c": "\n".join(c), "tag": f'nuevo-{otros[0]["fecha"]}-otros-{otros[0]["sello"]}', "url": "./#mejor", "urgente": True, "ttl": ttl_hasta(min(x["inicio"] for x in otros), ahora), "hasta": max(x["inicio"] for x in otros)})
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
        delf = [x for x in reg if x["fecha"] == f]
        cierre = not any(x["estado"] == "pendiente" for x in delf)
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
            if partes:
                c.append(" · ".join(partes) + ".")
            con = [x for x in res if x.get("monto")]
            if con:
                c.append("Dinero simulado del día: " + dinero(sum((x["cuota"] - 1) * x["monto"] if x["estado"] == "gano" else -x["monto"] for x in con)) + ".")
        out.append({"t": t, "c": "\n".join(c[:9]), "tag": f"res-{f}", "url": "./#mejor" if d or cierre else "./#historial", "urgente": False, "ttl": 12 * 3600, "hasta": hasta})
    return out


# ---- alertas de un pick con dinero antes de su partido
def _bajas(hoy):
    """-> {id del partido: (estado del partido, {id del jugador: su fila en la lista de bajas})}"""
    return {p["id"]: (p.get("estado"), {b["id"]: b for b in p.get("bajas") or []}) for p in (hoy or {}).get("partidos") or []}


def avisos_alertas(reg, viejo_reg, hoy, viejo_hoy, ahora):
    out, B, B0 = [], _bajas(hoy), _bajas(viejo_hoy)
    antes = {clave(x): x for x in viejo_reg}
    nivel = lambda b: 0 if not b else 2 if b.get("estado") == "Out" else 1
    for x in reg:
        if x["clase"] not in DINERO or x["estado"] != "pendiente" or clave(x) not in antes or t_iso(x["inicio"]) <= ahora:
            continue
        rot = {"dia": "la del día", "elite": "la Élite", "plan": "el plan"}[x["clase"]]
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
            if a:
                out.append({"t": a[0], "c": a[1], "tag": f'baja-{x["partido"]}-{x["quien"]}', "url": f'./#partidos/{x["partido"]}', "urgente": True, "ttl": ttl, "hasta": x["inicio"]})
        if frio(x, ahora) and not frio(antes[clave(x)], ahora):
            c = f'El mercado le daba {pct(x["casa"])} y ahora {pct(x["cierreP"])}.'
            if x.get("cierre"):
                c += f' Ya paga {cu(x["cierre"])}; se anotó a {cu(x["cuota"])}.'
            out.append({"t": f'{Rot} se enfrió · {x["txt"]}', "c": c + f" {cuando}", "tag": "frio-" + hashlib.sha256(clave(x).encode()).hexdigest()[:12], "url": "./#mejor", "urgente": True, "ttl": ttl, "hasta": x["inicio"]})
    return out


# ---- todo junto
def cola(reg, viejo_reg, hoy, viejo_hoy, ahora):
    """los avisos de esta actualizacion (sin los saludos). viejo_reg = lo ya publicado"""
    antes = {clave(x): x for x in viejo_reg}
    limite = (ahora - dt.timedelta(days=4)).strftime("%Y-%m-%d")
    nuevos = [x for x in reg if clave(x) not in antes and x["estado"] == "pendiente" and x.get("sello") == hoy.get("generado") and t_iso(x["inicio"]) > ahora]
    cal = [x for x in reg if x["estado"] in ("gano", "perdio", "nula") and antes.get(clave(x), {}).get("estado") == "pendiente" and x["fecha"] >= limite]
    A = []
    for parte in (lambda: avisos_nuevos(nuevos, hoy.get("lecturas") or {}, ahora), lambda: avisos_alertas(reg, viejo_reg, hoy, viejo_hoy, ahora), lambda: avisos_resultados(cal, reg, ahora)):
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
        C = cola(reg, viejo_reg, hoy, _git("web/datos/hoy.json"), ahora)[:12]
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
