"""Precios de 1xBet para la NBA por OddsPapi (fuente autorizada, llave gratis de Alex). No se lee la pagina de 1xBet.

- La llave llega solo por la variable ODDSPAPI_KEY (secreto del repo) y solo va a api.oddspapi.io. Nunca se imprime
  ni una direccion ni un error completo, porque la llave va en la direccion.
- Una consulta trae todos los partidos de la NBA. Maximo 2 al dia: la primera desde las 9 a.m. de Mexico y otra en las
  2.5 horas antes del primer partido por jugar. Sin llave o sin respuesta, el resto sigue igual.
- La llave es la misma que usa la web de futbol: 250 consultas al mes entre las dos (se reinician el dia 1). Antes de gastar se mira cuantas
  quedan (eso no cuenta) y, si no alcanzan para dejarle a futbol 5 al dia hasta fin de mes, aqui no se consulta.
- Lo leido se guarda en .x1/ (fuera de git: el repo es publico y la fuente no deja redistribuir sus datos).
- Un precio con mas de 3 horas ya no cuenta (misma regla que BetMind futbol).

La numeracion de las lineas se comprobo el 22-dic-2026 contra las de ESPN. Total y handicap no se pudieron asegurar: no se usan.
"""
import json, os, datetime as dt, collections, time, urllib.error, urllib.request, urllib.parse
from unoxbet import LINEAS, claves

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DIR = os.path.join(RAIZ, ".x1")
NBA, MAX_DIA, VIDA = 132, 2, dt.timedelta(hours=3)
FUTBOL = 5                                           # consultas al dia que se le dejan a la web de futbol
# mercado de la primera linea y cuanto vale; cada linea siguiente sube 2 en el numero y 1 en la linea
BASE = {"pts": (111680, 5.5), "reb": (111768, 3.5), "ast": (111892, 2.5), "tpm": (111792, 0.5), "pr": (111992, 8.5), "pa": (112092, 9.5), "ra": (111926, 4.5)}
# "N o mas": mercado -> estadistica; N = numero de la opcion menos el del mercado
HITO = {112254: "pts", 112317: "tpm", 112389: "ast", 112305: "reb", 112328: "pra"}


def _h(s):
    return dt.datetime.fromisoformat(str(s).replace("Z", "+00:00"))


def _consulta():
    llave = os.environ.get("ODDSPAPI_KEY", "").strip()
    u = "https://api.oddspapi.io/v4/odds-by-tournaments?" + urllib.parse.urlencode({"tournamentIds": NBA, "bookmaker": "1xbet", "apiKey": llave})
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "BetMind/1.0", "Accept": "application/json"}), timeout=90) as r:
            x = json.loads(r.read())
        return (x if isinstance(x, list) else x.get("data") or []), None
    except urllib.error.HTTPError as e:
        return None, f"respuesta {e.code}"
    except Exception as e:
        return None, type(e).__name__


def _quedan():
    """cuantas consultas le quedan este mes a la cuenta, o None si no se pudo saber. No gasta. De la respuesta solo se usan esos dos numeros."""
    llave = os.environ.get("ODDSPAPI_KEY", "").strip()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://api.oddspapi.io/v4/account?" + urllib.parse.urlencode({"apiKey": llave}), headers={"User-Agent": "BetMind/1.0", "Accept": "application/json"}), timeout=30) as r:
            x = json.loads(r.read())
        S = x.get("subscriptions") or []
        s = next((s for s in S if s.get("subscription_id") == x.get("current_subscription_id")), None) or next((s for s in S if s.get("is_active")), None)
        return int(s["request_limit"]) - int(s["request_count"])
    except Exception:
        return None
    finally:
        time.sleep(1)                                # la fuente pide medio segundo entre una llamada y otra


def alcanza(quedan, ahora):
    """¿se puede gastar una sin dejar corta a la web de futbol?"""
    sig = dt.date(ahora.year + ahora.month // 12, ahora.month % 12 + 1, 1)
    return quedan is None or quedan - 1 >= FUTBOL * (sig - ahora.date()).days


def leer(crudo):
    """Respuesta de OddsPapi -> [{inicio, ml, jugadores: [nombre], lineas: [[nombre, stat, linea, mas, menos]], hitos: [[nombre, stat, n, cuota]]}]"""
    out = []
    for d in crudo:
        b = (d.get("bookmakerOdds") or {}).get("1xbet") or {}
        if b.get("suspended") or not b.get("markets"):
            continue
        R = {"inicio": d["startTime"], "ml": None, "lineas": [], "hitos": []}
        for mid, m in b["markets"].items():
            mid, clase = int(mid), str(m.get("bookmakerMarketId"))
            ops = [(int(o), p) for o, v in (m.get("outcomes") or {}).items() for p in (v.get("players") or {}).values() if p.get("active") and (p.get("price") or 0) > 1.01]
            if clase == "101":
                c = {p["bookmakerOutcomeId"]: p["price"] for _, p in ops}
                if "401" in c and "402" in c:
                    R["ml"] = [c["401"], c["402"]]
            elif clase.startswith("Players' stats|"):
                G = int(clase.split("|")[1])
                if G in LINEAS:
                    st, cm, cn = LINEAS[G]
                    l = BASE[st][1] + (mid - BASE[st][0]) / 2
                    if l < 0 or l % 1 != 0.5:
                        continue
                    por = collections.defaultdict(dict)
                    for _, p in ops:
                        por[p["playerName"]][p["bookmakerOutcomeId"]] = p["price"]
                    R["lineas"] += [[n, st, l, c[str(cm)], c[str(cn)]] for n, c in por.items() if n and str(cm) in c and str(cn) in c]
                elif mid in HITO:
                    R["hitos"] += [[p["playerName"], HITO[mid], o - mid, p["price"]] for o, p in ops if p.get("playerName") and 0 < o - mid < 80]
        out.append(R)
    return out


def _toca(e, juegos, ahora):
    por = [_h(j["inicio"]) for j in juegos if _h(j["inicio"]) > ahora]
    dia = (ahora - dt.timedelta(hours=10)).date().isoformat()
    hechas = e.get("n", 0) if e.get("dia") == dia else 0
    if not por or hechas >= MAX_DIA or ahora.hour < 15 and ahora.hour >= 10:      # antes de las 9 a.m. de Mexico todavia no
        return False, dia, hechas
    if hechas == 0:
        return True, dia, hechas
    return min(por) - ahora <= dt.timedelta(hours=2.5) and ahora - _h(e["visto"]) > dt.timedelta(hours=1), dia, hechas


def todo(juegos, equipo_de, ahora=None, consulta=_consulta, quedan=_quedan):
    """juegos: [{id, inicio, idLocal, idVisita}]; equipo_de: clave de jugador -> id de su equipo. Devuelve ({gid: igual que unoxbet.todo}, fallas, hora leida)."""
    if not os.environ.get("ODDSPAPI_KEY", "").strip():
        return {}, [], None
    ahora = ahora or dt.datetime.now(dt.timezone.utc)
    ruta = os.path.join(DIR, "nba.json")
    try:
        e = json.load(open(ruta, encoding="utf-8"))
    except Exception:
        e = {}
    fallas = []
    toca, dia, n = _toca(e, juegos, ahora)
    if toca and e.get("corto") == dia:
        toca = False                                 # hoy ya se vio que no alcanza
    elif toca and not alcanza(quedan(), ahora):
        toca, e["corto"] = False, dia
        fallas.append("oddspapi: no alcanza el cupo del mes")
        os.makedirs(DIR, exist_ok=True)
        json.dump(e, open(ruta, "w", encoding="utf-8"), ensure_ascii=False)
        print("1xBet por OddsPapi: hoy no se consulta, para no dejar sin cupo a la web de futbol")
    if toca:
        crudo, mal = consulta()
        e.update(dia=dia, n=n + 1)                          # cuenta aunque falle, para no gastar el cupo reintentando
        e["visto"] = e.get("visto") if mal else ahora.isoformat()
        if mal:
            fallas.append("oddspapi: " + mal); e["visto"] = e["visto"] or (ahora - dt.timedelta(days=1)).isoformat()
        else:
            e["partidos"] = leer(crudo)
        os.makedirs(DIR, exist_ok=True)
        json.dump(e, open(ruta, "w", encoding="utf-8"), ensure_ascii=False)
        print(f"1xBet por OddsPapi: consulta {n + 1} de {MAX_DIA} hoy,", "fallo" if mal else f"{len(e['partidos'])} partidos")
    if not e.get("partidos") or ahora - _h(e["visto"]) > VIDA:
        return {}, fallas, None
    out = {}
    voltea = lambda s: " ".join(reversed([x.strip() for x in s.split(",", 1)]))
    for j in juegos:
        mejor = None
        for x in e["partidos"]:
            if abs(_h(x["inicio"]) - _h(j["inicio"])) > dt.timedelta(hours=3):
                continue
            quien = {q[0] for q in x["lineas"] + x["hitos"]}
            eqs = [next((equipo_de[k] for k in claves(voltea(q)) if k in equipo_de), None) for q in quien]
            dentro = sum(1 for q in eqs if q in (j["idLocal"], j["idVisita"]))
            if dentro >= 6 and dentro >= 0.7 * len(quien) and {j["idLocal"], j["idVisita"]} <= set(eqs) and (mejor is None or dentro > mejor[0]):
                mejor = (dentro, x)
        if not mejor:
            continue
        x, R = mejor[1], {"lineas": {}, "hitos": {}}
        if x["ml"]:
            R["ml"] = tuple(x["ml"])
        porj = collections.defaultdict(list)
        for q, st, l, cm, cn in x["lineas"]:
            porj[(q, st)].append((abs(1 / cm - 1 / cn), l, cm, cn))
        for (q, st), ls in porj.items():
            for k in claves(voltea(q)):
                R["lineas"][(k, st)] = min(ls)[1:]         # la mas pareja es la principal
                for _, l, cm, cn in ls:
                    R["lineas"][(k, st, l)] = (l, cm, cn)
        for q, st, m, c in x["hitos"]:
            for k in claves(voltea(q)):
                R["hitos"][(k, st, m)] = c
        out[j["id"]] = R
    return out, fallas, _h(e["visto"]).strftime("%Y-%m-%dT%H:%MZ")
