"""El repaso: al dia siguiente se vuelven a bajar los partidos de la noche anterior.

La NBA corrige a veces una estadistica horas despues de terminado el partido (un rebote o una asistencia que pasan a otro jugador). El modelo aprende
de esos numeros, asi que si algo cambio se corrige el historial de partidos. El resultado de un pick ya calificado NO se cambia: las casas pagan con lo
que decia la hoja al terminar. En el pick solo queda anotado el dato nuevo («corregido») y la pagina lo dice.

Cada dia se repasa una sola vez, desde las 9 de la manana de Mexico. Si un partido no contesta, ese dia queda pendiente y se intenta en la vuelta que sigue.
"""
import datetime as dt, glob, json, os, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from modelo import valor

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MIRA = ("min", "pts", "reb", "ast", "tpm", "rob", "tap", "per", "fgm", "fga", "tpa", "ftm", "fta", "oreb", "dreb", "pf")
CUENTA = ("pts", "reb", "ast", "tpm", "rob", "tap", "per")      # las que se apuestan: son las que se ensenan


def dia_nba(iso):
    return (dt.datetime.strptime(iso[:16], "%Y-%m-%dT%H:%M") - dt.timedelta(hours=10)).date()


def tocan(ahora, hechos):
    """los dias por repasar: ayer y antier, desde las 15:00 UTC (9 a.m. de Mexico) del dia siguiente"""
    hoy = (ahora - dt.timedelta(hours=10)).date()
    return [d for d in (hoy - dt.timedelta(days=2), hoy - dt.timedelta(days=1))
            if d.isoformat() not in hechos and ahora >= dt.datetime.combine(d + dt.timedelta(days=1), dt.time(15), dt.timezone.utc)]


def sano(j):
    """la hoja nueva esta completa: los puntos de los jugadores suman el marcador"""
    try:
        return all(j[k]["pts"] and sum(p.get("pts") or 0 for p in j["jugadores"] if p["eq"] == j[k]["id"]) == j[k]["pts"] for k in ("local", "visita"))
    except (KeyError, TypeError):
        return False


def compara(a, b):
    """-> [(jugador, que, cuanto decia, cuanto dice)] entre la hoja guardada y la de ahora"""
    N, dif = {p["id"]: p for p in b["jugadores"]}, []
    for p in a["jugadores"]:
        q = N.get(p["id"])
        if q:
            dif += [(p["n"], s, p.get(s), q.get(s)) for s in MIRA if (p.get(s) or 0) != (q.get(s) or 0)]
    return dif


def guarda(ruta, texto):
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(ruta + ".tmp", ruta)


def repasa(dias, pide, base, compactar, ahora, hechos):
    """repasa esos dias y corrige los archivos -> hechos, con lo de cada dia"""
    J = {}
    for f in sorted(glob.glob(os.path.join(RAIZ, "datos", "juegos", "*.jsonl")))[-1:]:
        for l in open(f, encoding="utf-8"):
            j = json.loads(l); J[j["id"]] = j
    rp = os.path.join(RAIZ, "web", "datos", "picks.json")
    reg, tocado = json.load(open(rp, encoding="utf-8")) if os.path.exists(rp) else [], False
    nuevos = {}
    for d in dias:
        suyos = [j for j in J.values() if dia_nba(j["fecha"]) == d]
        if not suyos and any(x["fecha"] == d.isoformat() for x in reg):
            continue                                  # hubo picks pero sus partidos no se han bajado: todavia no hay nada que repasar
        def uno(j):
            try:
                return j, compactar({"id": j["id"], "date": j["fecha"]}, pide(f"{base}/summary?event={j['id']}"))
            except Exception:
                return j, None
        with ThreadPoolExecutor(4) as ex:
            L = list(ex.map(uno, suyos))
        if any(b is None for _, b in L):
            print("repaso del", d, "a medias: se intenta en la siguiente vuelta", flush=True)
            continue
        cambios = []
        for a, b in L:
            if not sano(b) or a["local"]["pts"] != b["local"]["pts"] or a["visita"]["pts"] != b["visita"]["pts"]:
                continue                              # una hoja a medias, o un marcador distinto: no se toca nada
            dif = compara(a, b)
            tenia = {p["id"] for p in a["jugadores"]}
            if not dif and all(p["id"] in tenia for p in b["jugadores"] if p.get("jugo")):      # si a la hoja de anoche le faltaba alguien que jugo, tambien se cambia
                continue
            nuevos[a["id"]] = dict(a, jugadores=b["jugadores"], equipos=b["equipos"] or a.get("equipos"))      # la linea y las bajas se quedan como estaban ese dia
            juego = f"{a['visita']['abr']} @ {a['local']['abr']}"
            cambios += [{"juego": juego, "n": n, "s": s, "de": x or 0, "a": y or 0} for n, s, x, y in dif if s in CUENTA]
            P = {p["id"]: p for p in b["jugadores"]}
            for x in reg:
                if x["partido"] == a["id"] and x.get("quien") in P and x["estado"] in ("gano", "perdio") and x.get("real") is not None and valor(P[x["quien"]], x["tipo"]) != x["real"]:
                    x["corregido"] = valor(P[x["quien"]], x["tipo"]); tocado = True
        hechos[d.isoformat()] = {"t": ahora.strftime("%Y-%m-%dT%H:%MZ"), "partidos": len(suyos), "cambios": cambios}
        print("repaso del", str(d) + ":", len(suyos), "partidos,", len(cambios), "datos corregidos", flush=True)
    if nuevos:
        f = sorted(glob.glob(os.path.join(RAIZ, "datos", "juegos", "*.jsonl")))[-1]
        guarda(f, "".join((json.dumps(nuevos[i], ensure_ascii=False, separators=(",", ":")) + "\n") if (i := l[:40].split('"')[3]) in nuevos else l for l in open(f, encoding="utf-8")))
    if tocado:
        guarda(rp, json.dumps(reg, ensure_ascii=False, indent=0))
    return hechos


def lee():
    try:
        return json.load(open(os.path.join(RAIZ, "datos", "repaso.json"), encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def ultimo():
    """el ultimo dia repasado que tuvo partidos, para la pagina"""
    H = {d: r for d, r in lee().items() if r["partidos"]}
    return dict(H[max(H)], dia=max(H)) if H else None


def main(ahora=None):
    from descargar import pedir, compactar, BASE
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    hechos = lee(); dias = tocan(ahora, hechos)
    if not dias:
        return
    hechos = repasa(dias, pedir, BASE, compactar, ahora, hechos)
    guarda(os.path.join(RAIZ, "datos", "repaso.json"), json.dumps(dict(sorted(hechos.items())[-30:]), ensure_ascii=False, indent=0))


if __name__ == "__main__":
    main()
