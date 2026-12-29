"""Califica los picks pendientes con los resultados ya descargados. No cambia cuota ni texto: solo el estado.
Si el partido se aplaza, se cancela o cambia de dia, sus picks se anulan, como hace la casa."""
import datetime as dt, json, os, sys, glob
sys.path.insert(0, os.path.dirname(__file__))
from modelo import valor

RAIZ = os.path.join(os.path.dirname(__file__), "..")
CAIDO = ("STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_CANCELLED", "STATUS_ABANDONED", "STATUS_FORFEIT")      # ese dia ya no se juega


def _hora(s):
    return dt.datetime.strptime(s[:16], "%Y-%m-%dT%H:%M")


def otro_dia(a, b):
    """el partido termino jugandose en otra fecha que la del pick"""
    return abs((_hora(a) - _hora(b)).total_seconds()) > 12 * 3600


def anula(x, motivo):
    x.update(estado="nula", real=None, motivo=motivo, revisada=True)


def completa(j):
    """la hoja del partido trae a todos: en cada equipo los puntos de los jugadores suman el marcador y los minutos llegan a los 240 (mas 25 por cada
    tiempo extra). En los 482 partidos de la temporada hasta el 29-dic-2026 se cumple siempre; los minutos quedan a 3 como mucho, por el redondeo."""
    for k in ("local", "visita"):
        L = [p for p in j["jugadores"] if p.get("eq") == j[k]["id"]]
        toca = 240 + 25 * max(0, len(j[k].get("cuartos") or []) - 4)
        if sum(p.get("pts") or 0 for p in L) != j[k]["pts"] or sum(p.get("min") or 0 for p in L) < toca - 5:
            return False
    return True


def caidos(reg, pedir, base, ahora=None):
    """anula los picks pendientes de partidos que ese dia ya no se juegan -> cuantos"""
    n, ahora = 0, ahora or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    for f in sorted({x["fecha"] for x in reg if x["estado"] == "pendiente"}):
        try:
            evs = {e["id"]: e for e in pedir(f"{base}/scoreboard?dates={f.replace('-', '')}&limit=50").get("events", [])}
        except Exception:
            continue                                  # sin respuesta no se anula nada
        for i in sorted({x["partido"] for x in reg if x["estado"] == "pendiente" and x["fecha"] == f}):
            suyos = [x for x in reg if x["partido"] == i and x["fecha"] == f and x["estado"] == "pendiente"]
            cae = i in evs and evs[i]["status"]["type"].get("name") in CAIDO
            if i in evs and not cae:
                cae = otro_dia(evs[i]["date"], suyos[0]["inicio"])
            elif i not in evs and ahora > _hora(suyos[0]["inicio"]) + dt.timedelta(hours=6):      # ya no sale en su dia: se pregunta por el
                try:
                    c = pedir(f"{base}/summary?event={i}")["header"]["competitions"][0]
                    cae = c["status"]["type"].get("name") in CAIDO or otro_dia(c["date"], suyos[0]["inicio"])
                except Exception:
                    cae = False
            if cae:
                for x in suyos:
                    anula(x, "aplazado"); n += 1
    return n


def calificar(pedir=None, base=None, ahora=None):
    ahora = ahora or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    ruta = os.path.join(RAIZ, "web", "datos", "picks.json")
    if not os.path.exists(ruta):
        return 0
    reg = json.load(open(ruta, encoding="utf-8"))
    pend = {x["partido"] for x in reg if x["estado"] == "pendiente"}
    if not pend:
        return 0
    J = {}
    for f in glob.glob(os.path.join(RAIZ, "datos", "juegos", "*.jsonl")):
        for l in open(f, encoding="utf-8"):
            if l[:40].split('"')[3] in pend:
                j = json.loads(l); J[j["id"]] = j
    n = 0
    for x in reg:
        j = J.get(x["partido"])
        if x["estado"] != "pendiente" or not j:
            continue
        if otro_dia(j["fecha"], x["inicio"]):          # se jugo, pero otro dia
            anula(x, "aplazado"); n += 1
            continue
        lado, lin = x.get("lado"), x.get("linea")
        if x.get("quien"):
            p = next((p for p in j["jugadores"] if p["id"] == x["quien"]), None)
            if not p and not completa(j) and ahora < _hora(x["inicio"]) + dt.timedelta(hours=30):
                continue                              # a la hoja le falta gente: no se anula todavia. A las 9 a.m. se vuelve a bajar (motor/repaso.py)
            if not p or not p.get("jugo"):
                x["estado"] = "nula"; x["real"] = None
            else:
                v = valor(p, x["tipo"]); x["real"] = v
                ok = v > lin if lado == "mas" else v < lin if lado == "menos" else v >= lin
                x["estado"] = "gano" if ok else "perdio"
                x["minReal"] = p.get("min")
                if not ok:              # la revision: fallo por jugar bastante menos de lo esperado, o con sus minutos
                    x["rev"] = "min" if lado != "menos" and x.get("minE") and (p.get("min") or 0) < 0.8 * x["minE"] else "juego"      # a un «menos de» jugar poco le ayuda: ese no fallo por minutos
        else:
            rm = j["local"]["pts"] - j["visita"]["pts"]; tot = j["local"]["pts"] + j["visita"]["pts"]
            x["real"] = f'{j["visita"]["pts"]}-{j["local"]["pts"]}'
            d = {"ml_local": rm, "ml_visita": -rm, "sp_local": rm + (lin or 0), "sp_visita": -(rm + (lin or 0)),
                 "mas": tot - (lin or 0), "menos": (lin or 0) - tot}.get(lado)
            x["estado"] = "nula" if d is None or d == 0 else "gano" if d > 0 else "perdio"
        x["revisada"] = True
        n += 1
    if pedir:
        n += caidos(reg, pedir, base)
    json.dump(reg, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    return n


if __name__ == "__main__":
    print("picks calificados:", calificar())
