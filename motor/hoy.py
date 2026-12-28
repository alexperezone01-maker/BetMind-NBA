"""Arma los partidos del dia para la pagina: proyeccion de equipos y jugadores, comparacion con la
linea de la casa de referencia y los picks con las reglas de BetMind.

Uso:  python hoy.py [AAAA-MM-DD]      (sin fecha = hoy)
Escribe web/datos/hoy.json y agrega picks nuevos a web/datos/picks.json (los ya anotados no se tocan).
"""
import json, math, sys, os, re, datetime as dt, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from modelo import Modelo, cargar, STATS, NOMBRE, p_mas, nb_cola, valor
from descargar import pedir, partidos_de, BASE
from descargar_props import props_de
import mercados as otras
import unoxbet, oddspapi_x1
from bajas_es import baja_es, estado_real
import aperturas as aper
from lectura import lectura
from calificar import CAIDO
from seguimiento import calibra, es_banca, k_escalon, mu_de_casa, sigue
import elite, geminis, lucky, repaso
import statistics, csv

AQUI = os.path.dirname(__file__)
RAIZ = os.path.join(AQUI, "..")
PAR = json.load(open(os.path.join(AQUI, "params.json")))
W_JUG = PAR.get("w_jug", 0.15)      # cuanto pesa el modelo frente a la casa en jugadores (lo demas es la casa). Sale del examen.
WE = PAR.get("w_eq", {"ganador": 0.10, "handicap": 0.10, "total": 0.10})      # igual, en partidos. Sale de la simulacion con dinero (apuestas_sim.py)
# Forma del mercado: con que dispersion se pasa de la linea principal de la casa a los otros escalones ("30 o mas").
# La k del modelo sirve para el modelo; para la casa era muy ancha e inflaba las cuotas altas (decia 28% y pasaba 21-24%).
# Se ajusto con la primera mitad de la temporada 2026-27 y solo quedaron los tipos que mejoraron en la segunda (22-dic-2026).
# Eso es arriba de la linea. Abajo la k ancha se quedaba corta (decia 72% y pasaba 75%): esa parte la corrige el entrenamiento cada lunes
# (entrenar.py, "abajo"). Las dos salen de seguimiento.k_escalon.
KF = PAR.get("k_forma", {})
CAL = PAR.get("cal", {})          # correccion de calibracion por tipo de apuesta. Sale del simulador de temporadas (simula.py)


def corrige(t, p):
    return calibra(t, p, CAL)


REGLAS = {"dia": {"pmin": 0.65, "pmax": 0.80, "cuota": 1.40, "ventaja": -0.04},
          "plan": {"cmin": 1.40, "cmax": 1.70, "ventaja": 0.02, "monto": 300, "max": 3},
          "elite": {"cuota": 1.70},          # sale de Lucky, la mas probable (motor/elite.py)
          # Apertura (en observacion, sin dinero): linea recien abierta donde el modelo difiere de 10 a 20 puntos de la apertura.
          # Medido con la temporada (motor/prueba_temporada.py, se repite cada lunes): 1,295 lineas, +5.5% a precio de apertura y el mercado se movio
          # hacia el modelo 72% de las veces. "Menos de" dio +9.5% (824) y "mas de" -1.7% (471): por eso primero van los "menos de" y de "mas de"
          # solo caben 2 de los 5 del dia. Contra el precio de cierre todavia sale abajo (-2.3%): puede ser suerte, por eso sigue sin dinero.
          "apertura": {"dif": 0.10, "difmax": 0.20, "min": 24, "max": 5, "mas": 2, "ventana": 45},
          # Geminis (simulado): las dos mas probables, de partidos distintos y al precio de la misma casa, que juntas pagan 2.00 o mas. Una al dia.
          "geminis": {"junta": 2.00, "pmin": 0.60, "pmax": 0.85, "cmin": 1.25, "monto": 100, "meta": 0.50},
          # Lucky (simulado): una combinada por noche que paga 60 o mas, una pata por partido. Como se escogio cada numero esta en motor/lucky.py
          "lucky": {"junta": 60.0, "cmin": 1.60, "cmax": 2.60, "min": 24, "modelo": [0.05, 0.03, 0.0], "difmax": 0.15, "monto": 20},
          # Tu casa paga de mas: lo que 1xBet, recien leida, paga 2% o mas sobre lo justo.
          "valor": {"ventaja": 0.02, "max": 8},
          # La del dia se escoge entre todos los partidos y la estrella entre todos los jugadores de su partido: las dos esperan a que abran las
          # lineas de jugadores (8 jugadores con linea = partido abierto). Para que siempre salgan, la del dia deja de esperar 3 horas antes del
          # primer partido y la estrella 90 minutos antes del suyo.
          "espera": {"jugadores": 8, "dia": 180, "estrella": 90}}


def minutos(a, b):
    f = lambda s: dt.datetime.strptime(s[:16], "%Y-%m-%dT%H:%M")
    return (f(b) - f(a)).total_seconds() / 60


def hora_mas(s, m):
    return (dt.datetime.strptime(s[:16], "%Y-%m-%dT%H:%M") + dt.timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%MZ") if s else None


def dec(am):
    try:
        am = float(str(am).replace("+", ""))
    except Exception:
        return None
    return round(1 + am / 100, 3) if am > 0 else round(1 + 100 / -am, 3)


def sube(v):
    """La cuota minima se redondea hacia arriba: con 1.5157 hay que pedir 1.52, no 1.51 (con 1.51 no alcanza)."""
    return math.ceil(v * 100 - 1e-6) / 100


CS = ["min", "pts", "reb", "ast", "tpm", "rob", "tap"]


def con_y_sin(juegos, fecha):
    """Promedios de esta temporada de un jugador con y sin un companero, solo en partidos con el mismo equipo.
    Es informacion para entender el partido: medido con lineas reales, la casa ya cobra las bajas."""
    temp = next((j.get("temporada") for j in reversed(juegos) if j["fecha"][:10] <= fecha), None)
    por = {}                                    # equipo -> [{jugador: fila}] en orden
    for j in juegos:
        if j.get("temporada") != temp:
            continue
        for t in (j["local"]["id"], j["visita"]["id"]):
            por.setdefault(t, []).append({p["id"]: p for p in j["jugadores"] if p.get("min") and p["eq"] == t})

    def prom(filas):
        n = len(filas)
        return {"n": n, **{s: round(sum((f.get(s) or 0) for f in filas) / n, 1) for s in CS}} if n else {"n": 0}

    def par(t, pid, otro):
        fs = [g for g in por.get(t, []) if pid in g]
        c, s = prom([g[pid] for g in fs if otro in g]), prom([g[pid] for g in fs if otro not in g])
        return {"con": c, "sin": s} if c["n"] >= 3 and s["n"] >= 3 else None      # con menos de 3 no se ensena
    return par


def main():
    fecha = sys.argv[1] if len(sys.argv) > 1 else dt.date.today().isoformat()
    ahora = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    m = Modelo(PAR)
    evs = partidos_de(fecha, pedir)
    de_hoy = {ev["id"] for ev in evs}
    # los partidos de este dia que ya terminaron no se aprenden hasta el dia siguiente: si no, su pronostico cambiaria ya sabiendo el resultado
    juegos = [j for j in cargar(os.path.join(RAIZ, "datos", "juegos")) if j["id"] not in de_hoy]
    for j in juegos:
        m.aprender(j)
    par = con_y_sin(juegos, fecha)
    inj = pedir(f"{BASE}/injuries")
    estado = {}
    for t in inj.get("injuries", []):
        for i in t.get("injuries", []):
            href = (i.get("athlete", {}).get("links") or [{}])[0].get("href", "")
            mm = re.search(r"/id/(\d+)", href)
            if mm:
                real = estado_real(i.get("status"), i.get("shortComment"), fecha)
                estado[mm.group(1)] = {"estado": real, "nota": i.get("shortComment"), "n": i["athlete"].get("displayName"),
                                       "regreso": (i.get("details") or {}).get("returnDate")}
                try:
                    estado[mm.group(1)]["es"] = baja_es(real, i.get("shortComment"), i.get("details"), fecha)
                except Exception:
                    estado[mm.group(1)]["es"] = None
    partidos, candidatos, aperts = [], [], []
    lista = []
    for ev in evs:
        tm = {x["homeAway"]: x["team"] for x in ev["competitions"][0]["competitors"]}
        lista.append({"id": ev["id"], "inicio": ev["date"], "local": tm["home"].get("displayName", ""), "visita": tm["away"].get("displayName", ""),
                      "idLocal": tm["home"]["id"], "idVisita": tm["away"]["id"], "localCorto": tm["home"].get("shortDisplayName", ""), "visitaCorto": tm["away"].get("shortDisplayName", "")})
    EXT = otras.todo(fecha, lista)
    # 1xBet: sus precios llegan por OddsPapi (llave gratis de Alex). Su pagina no se lee con un programa: decision del 22-dic-2026.
    equipo_de = {k: e["eq"] for pid, e in m.jug.items() for k in unoxbet.claves(m.nombres.get(pid) or "") if k and e["n"]}
    X1, f1, x1visto = oddspapi_x1.todo([j for j in lista if j["inicio"] > ahora], equipo_de)
    # 1xBet se lee pocas veces al dia. Su precio solo puede decidir un pick en la corrida en que se acaba de leer: mas tarde ya pudo
    # cambiar (una baja mueve la linea en minutos) y compararlo con el precio fresco de la referencia inventaria ventajas. Se sigue ensenando, con su hora.
    x1ok = bool(x1visto) and abs(minutos(x1visto, ahora)) <= 5
    EXT["fallas"] += f1
    cuotas_csv = []
    aperturas = aper.lee(fecha)
    # lo que se calculo de cada partido antes de que empezara: al empezar se queda asi
    rh = os.path.join(RAIZ, "web", "datos", "hoy.json")
    try:
        antes = json.load(open(rh, encoding="utf-8"))
        fotos = {p["id"]: dict(p, foto=p.get("foto") or antes["generado"]) for p in antes["partidos"] if p.get("estado") == "pre" or p.get("foto")} if antes.get("fecha") == fecha else {}
    except Exception:
        antes, fotos = None, {}
    rp = os.path.join(RAIZ, "datos", "previas", fecha + ".json")
    os.makedirs(os.path.dirname(rp), exist_ok=True)
    previas = json.load(open(rp, encoding="utf-8")) if os.path.exists(rp) else {}
    for ev in evs:
        c = ev["competitions"][0]
        tm = {x["homeAway"]: x for x in c["competitors"]}
        loc, vis = tm["home"]["team"]["id"], tm["away"]["team"]["id"]
        caido = ev["status"]["type"].get("name") in CAIDO
        empezo = caido or ev["status"]["type"]["state"] != "pre"

        def eq(x):
            t = x["team"]
            return {"id": t["id"], "abr": t.get("abbreviation"), "nombre": t.get("displayName"), "corto": t.get("shortDisplayName"),
                    "color": t.get("color"), "color2": t.get("alternateColor"), "record": (x.get("records") or [{}])[0].get("summary"),
                    "pts": x.get("score") if empezo else None}
        P = {"id": ev["id"], "inicio": ev["date"], "estado": ev["status"]["type"]["state"], "detalle": ev["status"]["type"].get("shortDetail"),
             "local": eq(tm["home"]), "visita": eq(tm["away"]), "sede": (c.get("venue") or {}).get("fullName"), **({"caido": True} if caido else {})}
        if empezo and ev["id"] in fotos:        # ya empezo: solo cambian el estado y el marcador
            partidos.append(dict(fotos[ev["id"]], **P))
            continue
        pe = m.previa_equipos(loc, vis, ev["date"])
        P["modelo"] = {k: round(v, 3 if k == "pLocal" else 1) for k, v in pe.items()}
        P["descanso"] = {"local": m._dias(loc, ev["date"]), "visita": m._dias(vis, ev["date"])}
        # linea del partido
        o = (c.get("odds") or [{}])[0]
        L = {"casa": (o.get("provider") or {}).get("name"), "spread": o.get("spread"), "total": o.get("overUnder")}
        ml = o.get("moneyline") or {}
        L["mlLocal"] = dec(((ml.get("home") or {}).get("close") or {}).get("odds")); L["mlVisita"] = dec(((ml.get("away") or {}).get("close") or {}).get("odds"))
        ps = o.get("pointSpread") or {}; tt = o.get("total") or {}
        L["spLocal"] = dec(((ps.get("home") or {}).get("close") or {}).get("odds")); L["spVisita"] = dec(((ps.get("away") or {}).get("close") or {}).get("odds"))
        L["mas"] = dec(((tt.get("over") or {}).get("close") or {}).get("odds")); L["menos"] = dec(((tt.get("under") or {}).get("close") or {}).get("odds"))
        P["linea"] = L
        mercados = []
        # ganador: se comparan todas las fuentes. El precio justo es la mediana de lo que creen; se apuesta donde mas paguen.
        casas, justo = [], {}
        if L["mlLocal"] and L["mlVisita"]:
            casas.append({"casa": "DraftKings", "local": L["mlLocal"], "visita": L["mlVisita"], "nota": "referencia de EE. UU."})
        cal = EXT["caliente"].get(ev["id"])
        if cal and not empezo:
            casas.append({"casa": "Caliente", "local": cal["local"], "visita": cal["visita"], "nota": "casa mexicana"})
        x1 = X1.get(ev["id"]) or {"lineas": {}, "hitos": {}}
        if x1.get("ml") and not empezo and x1ok and 1.0 < 1 / x1["ml"][0] + 1 / x1["ml"][1] < 1.15:
            casas.append({"casa": "1xBet", "local": x1["ml"][0], "visita": x1["ml"][1], "nota": "por comprobar"})
        for k in casas:
            justo[k["casa"]] = round((1 / k["local"]) / (1 / k["local"] + 1 / k["visita"]), 4)
        if not empezo:
            for nombre, clave in (("Kalshi", "kalshi"), ("Polymarket", "polymarket")):
                if ev["id"] in EXT[clave]:
                    justo[nombre] = EXT[clave][ev["id"]]
        P["casas"], P["justo"] = casas, justo
        if casas:
            casa = statistics.median(justo.values())
            p = casa + WE["ganador"] * (pe["pLocal"] - casa)
            P["pLocal"] = {"casa": round(casa, 3), "modelo": round(pe["pLocal"], 3), "p": round(p, 3), "fuentes": len(justo)}
            mex = [k for k in casas if k["casa"] != "DraftKings"] or casas         # el pick usa el mejor precio de una casa donde si se puede apostar
            ml_ = max(mex, key=lambda k: k["local"]); mv_ = max(mex, key=lambda k: k["visita"])
            mercados.append({"clave": "ml_local", "txt": f"Gana {P['local']['corto']}", "p": p, "casa": casa, "modelo": pe["pLocal"], "cuota": ml_["local"], "casaDe": ml_["casa"]})
            mercados.append({"clave": "ml_visita", "txt": f"Gana {P['visita']['corto']}", "p": 1 - p, "casa": 1 - casa, "modelo": 1 - pe["pLocal"], "cuota": mv_["visita"], "casaDe": mv_["casa"]})
        precios_ml = {"ml_local": {k["casa"]: k["local"] for k in casas}, "ml_visita": {k["casa"]: k["visita"] for k in casas}}
        if not empezo:
            for k in casas:
                cuotas_csv.append([ahora, ev["id"], ev["date"], k["casa"], "ganador", "", k["local"], k["visita"]])
            for nombre in ("Kalshi", "Polymarket"):
                if nombre in justo:
                    cuotas_csv.append([ahora, ev["id"], ev["date"], nombre, "ganador_prob", "", justo[nombre], round(1 - justo[nombre], 4)])
            if L["spread"] is not None and L["spLocal"] and L["spVisita"]:
                cuotas_csv.append([ahora, ev["id"], ev["date"], "DraftKings", "handicap", L["spread"], L["spLocal"], L["spVisita"]])
            if L["total"] and L["mas"] and L["menos"]:
                cuotas_csv.append([ahora, ev["id"], ev["date"], "DraftKings", "total", L["total"], L["mas"], L["menos"]])
        if L["total"] and L["mas"] and L["menos"]:
            casa = (1 / L["mas"]) / (1 / L["mas"] + 1 / L["menos"])
            pm_ = 1 - 0.5 * (1 + math.erf(((L["total"] - pe["total"]) / PAR["sd_total"]) / math.sqrt(2)))
            p = casa + WE["total"] * (pm_ - casa)
            mercados.append({"clave": "mas", "txt": f"Más de {L['total']} puntos", "p": p, "casa": casa, "modelo": pm_, "cuota": L["mas"]})
            mercados.append({"clave": "menos", "txt": f"Menos de {L['total']} puntos", "p": 1 - p, "casa": 1 - casa, "modelo": 1 - pm_, "cuota": L["menos"]})
        if L["spread"] is not None and L["spLocal"] and L["spVisita"]:
            casa = (1 / L["spLocal"]) / (1 / L["spLocal"] + 1 / L["spVisita"])
            pm_ = 0.5 * (1 + math.erf(((pe["margen"] + L["spread"]) / PAR["sd_margen"]) / math.sqrt(2)))
            p = casa + WE["handicap"] * (pm_ - casa)
            sg = lambda v: ("+" if v > 0 else "") + str(v)
            mercados.append({"clave": "sp_local", "txt": f"{P['local']['corto']} {sg(L['spread'])}", "p": p, "casa": casa, "modelo": pm_, "cuota": L["spLocal"]})
            mercados.append({"clave": "sp_visita", "txt": f"{P['visita']['corto']} {sg(-L['spread'])}", "p": 1 - p, "casa": 1 - casa, "modelo": 1 - pm_, "cuota": L["spVisita"]})
        P["x1"] = {k: x1[k] for k in ("sp", "total") if x1.get(k)}
        for x in mercados:                      # handicap y total: si 1xBet tiene la misma linea, el precio que cuenta es el suyo
            c1 = None
            if x["clave"] in ("sp_local", "sp_visita") and x1.get("sp") and x1["sp"][0] == L["spread"]:
                c1 = x1["sp"][1] if x["clave"] == "sp_local" else x1["sp"][2]
            if x["clave"] in ("mas", "menos") and x1.get("total") and x1["total"][0] == L["total"]:
                c1 = x1["total"][1] if x["clave"] == "mas" else x1["total"][2]
            if c1 and 1 / c1 >= x["casa"] - 0.10 and not empezo and x1ok:
                x["ref"], x["cuota"], x["casaDe"] = x["cuota"], c1, "1xBet"
        for x in mercados:
            for k in ("p", "casa", "modelo"):
                x[k] = round(x[k], 3)
            x["justa"] = sube(1 / x["p"]); x["ventaja"] = round(x["p"] * x["cuota"] - 1, 3)
            if not empezo:
                # el total lleva el partido en el nombre: dos partidos pueden tener la misma linea. txt0 = como se llamaba antes (hay picks anotados asi)
                txt = f"{P['visita']['abr']} @ {P['local']['abr']}: {x['txt'][0].lower()}{x['txt'][1:]}" if x["clave"] in ("mas", "menos") else x["txt"]
                candidatos.append({"partido": ev["id"], "quien": None, "txt": txt, "txt0": x["txt"], "tipo": "partido", "p": x["p"], "cuota": x["cuota"],
                                   "ventaja": x["ventaja"], "casa": x["casa"], "modelo": x["modelo"], "clave": x["clave"], "casaDe": x.get("casaDe", "DraftKings"), "linea": L["total"] if "mas" in x["clave"] or "menos" in x["clave"] else L["spread"],
                                   "precios": precios_ml.get(x["clave"]) or {"DraftKings": x.get("ref", x["cuota"]), **({"1xBet": x["cuota"]} if x.get("casaDe") == "1xBet" else {})}})
        P["mercados"] = mercados
        # jugadores
        try:
            pr = props_de(ev["id"])
            if not empezo:
                aper.anota(aperturas, ev["id"], pr, ahora)          # la primera foto del dia, que no se vuelve a tocar, y desde cuando esta cada linea
                # la ultima foto antes del partido: con estas lineas aprende cuanto pesar el modelo. Se guarda desde 6 horas antes: la de la manana no hace falta
                if pr["props"] and (ev["id"] not in previas or minutos(ahora, ev["date"]) <= 360):
                    previas[ev["id"]] = dict(pr, visto=ahora)
        except Exception as e:
            pr = {"props": [], "hitos": []}
        lineas, hitos = {}, {}
        for x in pr["props"]:
            lineas.setdefault(x["a"], []).append(x)
        for x in pr["hitos"]:
            hitos.setdefault(x["a"], []).append(x)
        P["jugadores"], P["bajas"] = [], []
        for t, r, lado in ((loc, vis, "local"), (vis, loc, "visita")):
            rot = m.esperados(t)
            fuera = {pid for pid in rot if estado.get(pid, {}).get("estado") == "Out"}
            for pid in rot:
                if pid in estado and m.jug[pid]["m"] >= 10:
                    P["bajas"].append({"lado": lado, "id": pid, "n": m.nombres.get(pid), "estado": estado[pid]["estado"], "min": round(m.jug[pid]["m"], 1),
                                       "nota": estado[pid]["nota"], "regreso": estado[pid]["regreso"], "es": estado[pid].get("es")})
            pj = m.previa_jugadores(t, r, fuera, pe, lado == "local")
            for pid, q in pj.items():
                e = m.jug[pid]
                if q["min"] < 8 and pid not in lineas:
                    continue
                duda = estado.get(pid, {}).get("estado")
                J = {"id": pid, "n": m.nombres.get(pid), "lado": lado, "pos": e["g"], "min": round(q["min"], 1), "pj": e["n"], "tit": round(e["tit"], 2),
                     "duda": duda, "falta": q["falta"], "uso": round(q["uso"], 3), "fmin": round(q["fmin"], 3),
                     "mu": {s: round(q["mu"][s], 2) for s in STATS},
                     "ult": [{"f": h[0][5:], "min": h[1], "loc": h[3], **{s: h[2][s] for s in ("pts", "reb", "ast", "tpm", "rob", "tap", "per")}} for h in e["hist"][-10:]],
                     "lineas": [], "hitos": []}
                rv = m.rival.get(r, {}).get(e["g"])       # lo que permite el rival a su posicion, contra el promedio de la liga (1.08 = 8% mas)
                J["rival"] = {s: round(((rv[s] + 1500 * m._lrate(e["g"], s)) / (rv["den"] + 1500)) / m._lrate(e["g"], s), 3) for s in STATS if m._lrate(e["g"], s) > 0} if rv else {}
                J["sin"] = []                           # como le va sin cada companero importante que hoy esta fuera o en duda
                for o in P["bajas"]:
                    if o["lado"] == lado and o["id"] != pid and o["min"] >= 20:
                        cs = par(t, pid, o["id"])
                        if cs:
                            J["sin"].append(dict(cs, id=o["id"], n=o["n"]))
                kx = unoxbet.claves(m.nombres.get(pid) or "")
                de1 = lambda *resto: next((x1[resto[0]][(k,) + resto[1:]] for k in kx if (k,) + resto[1:] in x1[resto[0]]), None)
                for x in lineas.get(pid, []):
                    if x["t"] not in STATS or not x["mas"] or not x["menos"] or x["l"] is None:
                        continue
                    k = PAR["k"][x["t"]]
                    casa = (1 / x["mas"]) / (1 / x["mas"] + 1 / x["menos"])
                    mod = corrige(x["t"], p_mas(q["mu"][x["t"]], k, x["l"]))
                    p = casa + W_JUG * (mod - casa)
                    J["lineas"].append({"t": x["t"], "l": x["l"], "mas": x["mas"], "menos": x["menos"], "casa": round(casa, 3), "modelo": round(mod, 3),
                                        "p": round(p, 3), "la": x["la"], "masA": x["masA"], "menosA": x["menosA"],
                                        "vMas": round(p * x["mas"] - 1, 3), "vMenos": round((1 - p) * x["menos"] - 1, 3)})
                    ok = e["n"] >= 10 and q["min"] >= 18 and not duda and not empezo
                    u = de1("lineas", x["t"], x["l"]) or de1("lineas", x["t"])                      # (linea, mas, menos) en 1xBet
                    if u and 1.0 < 1 / u[1] + 1 / u[2] < 1.2:
                        J["lineas"][-1]["x1"] = list(u)
                    igual = bool(u and u[0] == x["l"] and "x1" in J["lineas"][-1])
                    v1 = aper.desde(aperturas, ev["id"], pid, x["t"]) if not empezo else None
                    if ok:
                        porlado = {}
                        for ld, pp, cu in (("mas", p, x["mas"]), ("menos", 1 - p, x["menos"])):
                            de, cdk, p1 = "DraftKings", cu, None
                            if igual:
                                c1 = u[1] if ld == "mas" else u[2]
                                if 1 / c1 >= pp - 0.10:
                                    p1 = c1                          # se ensena siempre; decide solo recien leido
                                    if x1ok:
                                        cu, de = c1, "1xBet"
                            porlado[ld] = ({"partido": ev["id"], "quien": pid, "tipo": x["t"], "lado": ld, "linea": x["l"], "p": round(pp, 3), "cuota": cu, "casaDe": de, "precios": {"DraftKings": cdk, **({"1xBet": p1} if p1 else {})},
                                               "ventaja": round(pp * cu - 1, 3), "casa": round(casa if ld == "mas" else 1 - casa, 3),
                                               "modelo": round(mod if ld == "mas" else 1 - mod, 3), "k": k, "minE": round(q["min"], 1),
                                               "txt": f"{m.nombres.get(pid)}: {'más' if ld == 'mas' else 'menos'} de {x['l']} {NOMBRE[x['t']]}", "mu": round(q["mu"][x["t"]], 1)})
                            candidatos.append(porlado[ld])
                        A = REGLAS["apertura"]
                        if v1 and q["min"] >= A["min"] and x["la"] == x["l"] and x["masA"] and x["menosA"] and minutos(v1, ahora) <= A["ventana"]:
                            ab = (1 / x["masA"]) / (1 / x["masA"] + 1 / x["menosA"]); d = mod - ab
                            ld = "mas" if d > 0 else "menos"
                            if A["dif"] <= abs(d) <= A["difmax"] and x[ld] >= 0.97 * x[ld + "A"]:      # y el precio sigue cerca del de apertura
                                aperts.append(dict(porlado[ld], dif=round(abs(d), 3), abre=x[ld + "A"], abreP=round(ab if ld == "mas" else 1 - ab, 3)))
                base = {x["t"]: x for x in J["lineas"]}
                for x in sorted(hitos.get(pid, []), key=lambda z: (z["t"], z["l"])):
                    if x["t"] not in base or not x["c"] or not (1.12 <= x["c"] <= 4.0):
                        continue
                    k = PAR["k"][x["t"]]; b = base[x["t"]]
                    ke = round(k_escalon(PAR, x["t"], x["l"], b["l"], es_banca(e["tit"])), 4)
                    casa = p_mas(mu_de_casa(b["casa"], ke, b["l"]), ke, x["l"])
                    mod = corrige(x["t"], p_mas(q["mu"][x["t"]], k, x["l"]))
                    p = casa + W_JUG * (mod - casa)
                    raro = (1 / x["c"]) < casa - 0.10       # paga demasiado para lo que deberia: no es creible
                    c1 = de1("hitos", x["t"], int(x["l"]))
                    de, cdk, p1 = "DraftKings", x["c"], None
                    if c1 and 1 / c1 >= casa - 0.10 and not empezo:
                        p1 = c1
                        if x1ok:
                            x = dict(x, c=c1); de = "1xBet"; raro = False
                    J["hitos"].append({"t": x["t"], "l": x["l"], "c": x["c"], "casa": round(casa, 3), "modelo": round(mod, 3), "p": round(p, 3),
                                       "v": round(p * x["c"] - 1, 3), "raro": raro, "de": de})
                    if e["n"] >= 10 and q["min"] >= 18 and not duda and not empezo and not raro:
                        candidatos.append({"partido": ev["id"], "quien": pid, "tipo": x["t"], "lado": "llega", "linea": x["l"], "p": round(p, 3), "cuota": x["c"], "casaDe": de, "precios": {"DraftKings": cdk, **({"1xBet": p1} if p1 else {})},
                                           "ventaja": round(p * x["c"] - 1, 3), "casa": round(casa, 3), "k": ke, "modelo": round(mod, 3), "minE": round(q["min"], 1),
                                           "txt": f"{m.nombres.get(pid)}: {int(x['l'])} o más {NOMBRE[x['t']]}", "mu": round(q["mu"][x["t"]], 1)})
                P["jugadores"].append(J)
        P["jugadores"].sort(key=lambda z: -z["min"])
        partidos.append(P)

    json.dump(previas, open(rp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    aper.guarda(fecha, aperturas)
    if cuotas_csv:                       # historial propio de precios: una fila por fuente y mercado en cada corrida
        rc = os.path.join(RAIZ, "datos", "cuotas", fecha[:7] + ".csv")
        os.makedirs(os.path.dirname(rc), exist_ok=True)
        nuevo = not os.path.exists(rc)
        with open(rc, "a", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            if nuevo:
                w.writerow(["capturado", "partido", "inicio", "fuente", "mercado", "linea", "local_o_mas", "visita_o_menos"])
            w.writerows(cuotas_csv)
    # ---------- picks ----------
    R = REGLAS
    por_id = {p["id"]: p for p in partidos}

    def rotulo(c):
        P = por_id[c["partido"]]
        return dict(c, juego=f"{P['visita']['abr']} @ {P['local']['abr']}", inicio=P["inicio"], justa=sube(1 / c["p"]),
                    desde=sube(1.02 / c["p"]))
    fijo = lambda c: c.get("minE", 99) >= 24      # para apostar: solo jugadores con minutos seguros
    dia = [c for c in candidatos if fijo(c) and R["dia"]["pmin"] <= c["p"] <= R["dia"]["pmax"] and c["cuota"] >= R["dia"]["cuota"] and c["ventaja"] >= R["dia"]["ventaja"]]
    dia.sort(key=lambda c: (-c["ventaja"], -c["p"]))
    plan, vistos = [], set()
    for c in sorted([c for c in candidatos if c["quien"] and fijo(c) and R["plan"]["cmin"] <= c["cuota"] <= R["plan"]["cmax"] and c["ventaja"] >= R["plan"]["ventaja"]], key=lambda c: -c["ventaja"]):
        if c["quien"] in vistos:
            continue
        vistos.add(c["quien"]); plan.append(c)
        if len(plan) >= R["plan"]["max"]:
            break
    estrellas = {}
    for c in candidatos:
        if c["cuota"] >= 1.30 and c["p"] <= 0.85 and c.get("minE", 99) >= 20:
            b = estrellas.get(c["partido"])
            if not b or (c["p"], c["ventaja"]) > (b["p"], b["ventaja"]):
                estrellas[c["partido"]] = c
    # la del dia y las estrellas esperan a que abran las lineas de jugadores
    porjugar = [p for p in partidos if p["estado"] == "pre" and not p.get("caido")]
    abierto = {p["id"] for p in porjugar if sum(1 for j in p["jugadores"] if j["lineas"]) >= R["espera"]["jugadores"]}
    primero = min((p["inicio"] for p in porjugar), default=None)
    listo_dia = bool(porjugar) and (len(abierto) == len(porjugar) or minutos(ahora, primero) <= R["espera"]["dia"])
    listo_est = lambda i: i in abierto or minutos(ahora, por_id[i]["inicio"]) <= R["espera"]["estrella"]
    gem = geminis.elige(candidatos, ["DraftKings", "Caliente"] + (["1xBet"] if x1ok else []), R["geminis"]) if listo_dia else None
    luc = lucky.elige(candidatos, ["DraftKings"] + (["1xBet"] if x1ok else []), R["lucky"]) if listo_dia else None
    # tu casa paga de mas: solo se mira en la vuelta en que 1xBet se acaba de leer. En las siguientes se ensena esa misma lista, con su hora
    valor = None
    if x1ok:
        V_ = [dict(c, cuota=c["precios"]["1xBet"], casaDe="1xBet", ventaja=round(c["p"] * c["precios"]["1xBet"] - 1, 3)) for c in candidatos if fijo(c) and (c.get("precios") or {}).get("1xBet")]
        V_ = sorted([c for c in V_ if c["ventaja"] >= R["valor"]["ventaja"]], key=lambda c: -c["ventaja"])
        valor = {"visto": x1visto, "miradas": sum(1 for c in candidatos if fijo(c) and (c.get("precios") or {}).get("1xBet")), "lista": [rotulo(c) for c in V_[:R["valor"]["max"]]]}
    elif antes and antes.get("fecha") == fecha and antes.get("valor"):
        valor = dict(antes["valor"], lista=[c for c in antes["valor"].get("lista") or [] if c["partido"] in por_id and por_id[c["partido"]]["estado"] == "pre"])
    # lo que mas se acerca, para que la pagina lo explique cuando no hay
    cerca = sorted([c for c in candidatos if fijo(c) and R["dia"]["pmin"] <= c["p"] <= R["dia"]["pmax"] and c["cuota"] >= 1.25], key=lambda c: -c["ventaja"])[:6]
    mejores = sorted([c for c in candidatos if fijo(c) and c["cuota"] >= 1.40], key=lambda c: -c["ventaja"])[:12]

    # registro: lo ya anotado no se toca; solo se agrega lo que falta para esta fecha
    ruta = os.path.join(RAIZ, "web", "datos", "picks.json")
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    reg = json.load(open(ruta, encoding="utf-8")) if os.path.exists(ruta) else []
    tiene = {(x["fecha"], x["clase"], x.get("partido") if x["clase"] in ("estrella",) else "") for x in reg}

    # los picks del lunes esperan al entrenamiento del domingo en la noche, para salir ya con lo aprendido. Si a las 7 a.m. de Mexico no ha
    # corrido, salen igual: la pagina no depende de el.
    lun = dt.date.fromisoformat(fecha)
    if lun.weekday() == 0 and ahora < lun.isoformat() + "T13:00Z":
        re_ = os.path.join(RAIZ, "web", "datos", "entrenamiento.json")
        ent = json.load(open(re_, encoding="utf-8")) if os.path.exists(re_) else []
        espera_ent = not any(e["fecha"] >= lun.isoformat() + "T04:00Z" for e in ent)
    else:
        espera_ent = False
    if espera_ent:
        print("los picks del lunes esperan al entrenamiento de esta semana", flush=True)

    def anotar(clase, c, monto):
        if espera_ent:
            return
        llave = (fecha, clase, c["partido"] if clase == "estrella" else "")
        if llave in tiene and clase not in ("plan", "apertura", "geminis", "lucky"):
            return
        if clase == "apertura":
            A = [x for x in reg if x["fecha"] == fecha and x["clase"] == "apertura"]
            if len(A) >= R["apertura"]["max"] or any(x["quien"] == c["quien"] for x in A) or (c["lado"] == "mas" and sum(x["lado"] == "mas" for x in A) >= R["apertura"]["mas"]):
                return
        if clase == "plan" and sum(1 for x in reg if x["fecha"] == fecha and x["clase"] == "plan") >= R["plan"]["max"]:
            return
        if clase == "plan" and any(x["fecha"] == fecha and x["clase"] == "plan" and x["quien"] == c["quien"] for x in reg):
            return                                   # un jugador, una sola vez al dia: si no, con dos opciones suyas se le apostaria el doble
        reg.append({"fecha": fecha, "clase": clase, "sello": ahora, "partido": c["partido"], "juego": rotulo(c)["juego"], "inicio": por_id[c["partido"]]["inicio"],
                    "txt": c["txt"], "quien": c["quien"], "tipo": c["tipo"], "lado": c.get("lado") or c.get("clave"), "linea": c.get("linea"),
                    "cuota": c["cuota"], "casaDe": c.get("casaDe", "DraftKings"), "p": c["p"], "modelo": c["modelo"], "casa": c["casa"], "ventaja": c["ventaja"],
                    "monto": monto, "estado": "pendiente", "revisada": False, "forma": 3, **({"k": c["k"]} if c.get("k") else {}), "minE": c.get("minE"), "mu": c.get("mu"),
                    **({"dif": c["dif"], "abre": c["abre"], "abreP": c["abreP"]} if clase == "apertura" else {"pata": c["pata"], "juntas": c["juntas"]} if clase in ("geminis", "lucky") else {})})      # forma 3: el pick trae la k de su cuenta (la 2 usaba k_forma arriba de la linea y k abajo)
        tiene.add(llave)
    # precio de cierre: mientras el partido no empiece se guarda el ultimo precio visto de cada pick; al empezar queda fijo
    actual = {(c["partido"], c.get("txt0") or c["txt"]): c for c in candidatos}
    actual.update({(c["partido"], c["txt"]): c for c in candidatos})
    for x in reg:
        P_ = por_id.get(x["partido"])
        if x["estado"] == "pendiente" and P_ and P_["estado"] == "pre" and not P_.get("caido"):
            sigue(x, actual.get((x["partido"], x["txt"])), P_, ahora, PAR["k"], KF, x1visto)      # si la casa movio la linea, tambien
    if dia and listo_dia:
        anotar("dia", dia[0], 100)
    for c in plan:
        anotar("plan", c, R["plan"]["monto"])
    for i, c in estrellas.items():
        if listo_est(i):
            anotar("estrella", c, 0)
    for c in sorted(aperts, key=lambda c: (c["lado"] != "menos", -c["dif"])):
        anotar("apertura", c, 0)
    if gem and not any(x["fecha"] == fecha and x["clase"] == "geminis" for x in reg):
        for i, c in enumerate(sorted(gem[3:], key=lambda c: (por_id[c["partido"]]["inicio"], c["txt"]))):      # la primera es la que empieza antes
            anotar("geminis", dict(c, casaDe=gem[2], ventaja=round(c["p"] * c["cuota"] - 1, 3), pata=i + 1, juntas=gem[1]), 0)      # el dinero es de las dos juntas (reglas)
    if luc and not any(x["fecha"] == fecha and x["clase"] == "lucky" for x in reg):
        for i, c in enumerate(sorted(luc["patas"], key=lambda c: (por_id[c["partido"]]["inicio"], c["txt"]))):
            anotar("lucky", dict(c, casaDe=luc["casa"], ventaja=round(c["p"] * c["cuota"] - 1, 3), pata=i + 1, juntas=luc["junta"]), 0)      # el dinero es de todas juntas (reglas)
    # Elite: la mas probable de la Lucky de hoy que pague 1.70 o mas; si no hay Lucky, con la misma condicion
    eli = elite.elige(candidatos, [x for x in reg if x["fecha"] == fecha and x["clase"] == "lucky"], R["elite"], R["lucky"]) if listo_dia else None
    if eli:
        anotar("elite", eli, 100)
    # la lectura de cada pick por jugarse (en la del dia y la elite, la ultima antes de empezar se queda guardada en el pick)
    lecturas = {}
    for x in reg:
        P_ = por_id.get(x["partido"])
        if x["estado"] != "pendiente" or not P_:
            continue
        try:
            J_ = next((j for j in P_["jugadores"] if j["id"] == x["quien"]), None) if x.get("quien") else None
            if x.get("quien") and not J_:
                continue
            le = lectura(x, P_, J_)
            if not (le["f"] and all(isinstance(t, str) and 5 < len(t) < 260 for t in le["f"] + [le["r"]])):
                continue                                 # una lectura rara no se publica (y no detiene nada)
            lecturas[x["partido"] + "|" + x["txt"]] = le
            if x["clase"] in ("dia", "elite") and P_["estado"] == "pre" and not P_.get("caido"):
                x["lectura"] = le
        except Exception as ex:
            print("lectura fallo:", x["txt"], type(ex).__name__, ex)
    json.dump(reg, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

    out = {"generado": ahora, "fecha": fecha, "reglas": R, "pesoModelo": {"jugadores": W_JUG, "partidos": max(WE.values())}, "partidos": partidos, "fuentes": {"caliente": len(EXT["caliente"]), "kalshi": len(EXT["kalshi"]), "polymarket": len(EXT["polymarket"]), "x1": len(X1), "x1visto": x1visto, "fallas": EXT["fallas"]},
           "lecturas": lecturas, "espera": {"con": len(abierto), "de": len(porjugar), "listo": listo_dia, "limite": hora_mas(primero, -R["espera"]["dia"])}, "cerca": [rotulo(c) for c in cerca], "mejores": [rotulo(c) for c in mejores],
           "estrellas": {k: rotulo(v) for k, v in estrellas.items()}, "valor": valor, "repaso": repaso.ultimo(),
           "conteo": {"opciones": len(candidatos), "jugadores": sum(len(p["jugadores"]) for p in partidos)}}
    json.dump(out, open(rh, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("fecha", fecha, "partidos", len(partidos), "opciones revisadas", len(candidatos))
    print("del dia:", [(c["txt"], c["p"], c["cuota"], c["ventaja"]) for c in dia[:3]])
    print("elite:", (eli["txt"], eli["p"], eli["cuota"], eli["ventaja"]) if eli else "no hay" if listo_dia else "espera a que abran las lineas")
    print("plan:", [(c["txt"], c["p"], c["cuota"], c["ventaja"]) for c in plan])
    print("apertura:", [(c["txt"], c["cuota"], c["abre"], c["dif"]) for c in aperts[:6]])
    print("geminis:", (round(gem[0], 3), gem[1], gem[2], gem[3]["txt"], gem[4]["txt"]) if gem else "no hay" if listo_dia else "espera a que abran las lineas")
    print("lucky:", (f'{len(luc["patas"])} patas', luc["junta"], f'{100 * luc["p"]:.2f}%', luc["casa"], [c["txt"] for c in luc["patas"]]) if luc else "no hay" if listo_dia else "espera a que abran las lineas")
    if valor and x1ok:
        print("1xBet paga de mas en", len(valor["lista"]), "de", valor["miradas"])
    print("cerca:", [(c["txt"], c["p"], c["cuota"], c["ventaja"]) for c in cerca[:4]])
    print("estrellas:", [(c["txt"], c["p"], c["cuota"]) for c in estrellas.values()])
    print("lineas de jugadores abiertas en", len(abierto), "de", len(porjugar), "partidos;", "la del dia ya puede salir" if listo_dia else "la del dia espera")
    print("tamano hoy.json KB:", os.path.getsize(rh) // 1024)


if __name__ == "__main__":
    main()
