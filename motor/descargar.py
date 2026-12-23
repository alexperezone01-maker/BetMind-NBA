"""Baja partidos de NBA terminados (marcador, jugadores, linea de la casa, arbitros)
desde las paginas publicas de ESPN y los guarda compactos, un partido por renglon.

Uso:  python descargar.py 2026-10-20 2026-12-21 datos/juegos/2026-27.jsonl
Solo pide lo que falta: si el partido ya esta en el archivo, no lo vuelve a bajar.
"""
import json, sys, time, os, urllib.request, datetime as dt
from concurrent.futures import ThreadPoolExecutor

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
EQUIPOS = {str(i) for i in range(1, 31)}      # los 30 de la NBA en ESPN
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"}


def pedir(url, intentos=4):
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            if i == intentos - 1:
                raise
            time.sleep(1.5 * (i + 1))


def es_nba(ev):
    """los dos equipos son de la NBA. El fin de semana del Juego de Estrellas ESPN mete equipos inventados («Team Stars», «World»): no tienen historial,
    asi que no hay pronostico, y aprender de ellos le cambiaba el equipo a cada jugador."""
    try:
        return all(str(c["team"]["id"]) in EQUIPOS for c in ev["competitions"][0]["competitors"])
    except (KeyError, IndexError, TypeError):
        return False


def partidos_de(fecha, pide=None):
    """los partidos de NBA de ese dia (fecha = AAAA-MM-DD o AAAAMMDD), tal como los da ESPN"""
    return [e for e in (pide or pedir)(f"{BASE}/scoreboard?dates={str(fecha).replace('-', '')}&limit=50").get("events", []) if es_nba(e)]


def num(x):
    try:
        return float(x) if "." in str(x) else int(x)
    except Exception:
        return None


def par(x):
    """'8-15' -> (8, 15)"""
    try:
        a, b = str(x).split("-")
        return int(a), int(b)
    except Exception:
        return None, None


def compactar(ev, s):
    comp = s["header"]["competitions"][0]
    j = {"id": ev["id"], "fecha": ev["date"], "tipo": s["header"].get("season", {}).get("type"),
         "temporada": s["header"].get("season", {}).get("year")}
    for c in comp["competitors"]:
        lado = "local" if c["homeAway"] == "home" else "visita"
        j[lado] = {"id": c["team"]["id"], "abr": c["team"].get("abbreviation"), "nombre": c["team"].get("displayName"),
                   "pts": num(c.get("score")), "cuartos": [num(q.get("displayValue")) for q in c.get("linescores", [])],
                   "record": (c.get("record") or [{}])[0].get("summary")}
    # linea de la casa
    pc = (s.get("pickcenter") or [])
    if pc:
        p = pc[0]
        j["linea"] = {"casa": p.get("provider", {}).get("name"), "spread": p.get("spread"), "total": p.get("overUnder"),
                      "mas": p.get("overOdds"), "menos": p.get("underOdds"),
                      "mlLocal": (p.get("homeTeamOdds") or {}).get("moneyLine"), "mlVisita": (p.get("awayTeamOdds") or {}).get("moneyLine"),
                      "spLocal": (p.get("homeTeamOdds") or {}).get("spreadOdds"), "spVisita": (p.get("awayTeamOdds") or {}).get("spreadOdds")}
        for k in ("pointSpread", "total", "moneyline"):
            if k in p:
                j["linea"][k] = p[k]
    j["arbitros"] = [o.get("displayName") for o in s.get("gameInfo", {}).get("officials", [])]
    j["sede"] = (s.get("gameInfo", {}).get("venue") or {}).get("fullName")
    # equipos
    j["equipos"] = {}
    for t in s.get("boxscore", {}).get("teams", []):
        j["equipos"][t["team"]["id"]] = {x["name"]: x["displayValue"] for x in t.get("statistics", [])}
    # jugadores
    j["jugadores"] = []
    for t in s.get("boxscore", {}).get("players", []):
        tid = t["team"]["id"]
        for bloque in t.get("statistics", []):
            lab = bloque.get("labels") or bloque.get("names") or []
            for a in bloque.get("athletes", []):
                st = dict(zip(lab, a.get("stats", [])))
                fgm, fga = par(st.get("FG")); tpm, tpa = par(st.get("3PT")); ftm, fta = par(st.get("FT"))
                j["jugadores"].append({
                    "id": a["athlete"]["id"], "n": a["athlete"].get("displayName"), "eq": tid,
                    "pos": (a["athlete"].get("position") or {}).get("abbreviation"),
                    "tit": bool(a.get("starter")), "jugo": not a.get("didNotPlay", False) and bool(a.get("stats")),
                    "motivo": a.get("reason"),
                    "min": num(st.get("MIN")), "pts": num(st.get("PTS")), "reb": num(st.get("REB")), "ast": num(st.get("AST")),
                    "rob": num(st.get("STL")), "tap": num(st.get("BLK")), "per": num(st.get("TO")),
                    "fgm": fgm, "fga": fga, "tpm": tpm, "tpa": tpa, "ftm": ftm, "fta": fta,
                    "oreb": num(st.get("OREB")), "dreb": num(st.get("DREB")), "pf": num(st.get("PF")), "mm": num(st.get("+/-"))})
    # bajas que ESPN listaba para ese partido
    j["bajas"] = []
    for t in s.get("injuries", []):
        for i in t.get("injuries", []):
            j["bajas"].append({"eq": t.get("team", {}).get("id"), "id": i.get("athlete", {}).get("id"),
                               "n": i.get("athlete", {}).get("displayName"), "estado": i.get("status")})
    return j


def main():
    ini, fin, salida = sys.argv[1], sys.argv[2], sys.argv[3]
    os.makedirs(os.path.dirname(salida) or ".", exist_ok=True)
    ya = set()
    if os.path.exists(salida):
        for l in open(salida, encoding="utf-8"):
            try:
                ya.add(json.loads(l)["id"])
            except Exception:
                pass
    d0, d1 = dt.date.fromisoformat(ini), dt.date.fromisoformat(fin)
    dias = [(d0 + dt.timedelta(days=i)).strftime("%Y%m%d") for i in range((d1 - d0).days + 1)]

    def del_dia(d):
        try:
            return [e for e in partidos_de(d)
                    if e["status"]["type"].get("completed") and e.get("season", {}).get("type") in (2, 3, 5, 6)]
        except Exception as e:
            print("dia", d, "fallo", e, flush=True)
            return []

    with ThreadPoolExecutor(4) as ex:
        eventos = [e for lista in ex.map(del_dia, dias) for e in lista]
    faltan = [e for e in eventos if e["id"] not in ya]
    print(f"partidos terminados {len(eventos)}, ya guardados {len(ya)}, por bajar {len(faltan)}", flush=True)

    def uno(e):
        try:
            return compactar(e, pedir(f"{BASE}/summary?event={e['id']}"))
        except Exception as err:
            print("partido", e["id"], "fallo", err, flush=True)
            return None

    hechos = 0
    with open(salida, "a", encoding="utf-8") as f, ThreadPoolExecutor(4) as ex:
        for j in ex.map(uno, faltan):
            if j:
                f.write(json.dumps(j, ensure_ascii=False, separators=(",", ":")) + "\n")
                hechos += 1
                if hechos % 100 == 0:
                    f.flush(); print("van", hechos, flush=True)
    print("listo, nuevos:", hechos, flush=True)


if __name__ == "__main__":
    main()
