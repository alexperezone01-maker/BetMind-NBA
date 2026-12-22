"""Cuotas de 1xBet Mexico (1xbet.com.mx), leidas de la misma fuente que usa su pagina publica. Sin clave.
Trae ganador, handicap, total y lineas de jugadores de la NBA. Si la pagina cambia o no responde, devuelve vacio
y el resto del sistema sigue con las demas fuentes. No se salta ningun bloqueo: si niega el acceso, se queda sin datos.

  todo(juegos) -> {gid: {"ml": (local, visita), "sp": (linea_local, cLocal, cVisita), "total": (linea, mas, menos),
                         "lineas": {(nombre, stat): (linea, mas, menos)}, "hitos": {(nombre, stat, n): cuota}}}, fallas
  juegos = [{"id", "inicio", "local", "visita"}]  (nombres completos de ESPN)
"""
import json, time, unicodedata, datetime as dt, urllib.request

BASE = "https://1xbet.com.mx/service-api/LineFeed/"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Accept": "application/json"}
NBA = 13589
# grupo de mercado -> (estadistica, codigo de "mas", codigo de "menos")
LINEAS = {850: ("pts", 1807, 1806), 749: ("reb", 1489, 1490), 751: ("ast", 1491, 1492), 755: ("tpm", 1495, 1496),
          7035: ("pr", 5671, 5672), 7037: ("pa", 5673, 5674), 8073: ("ra", 7141, 7142)}
# grupo -> estadistica, para "N o mas"
HITOS = {3355: "pts", 11293: "tpm", 11471: "ast", 11472: "reb", 11482: "pra", 11685: "pa", 11686: "pr"}


def pedir(ruta):
    time.sleep(0.4)
    with urllib.request.urlopen(urllib.request.Request(BASE + ruta, headers=UA), timeout=25) as r:
        return (json.loads(r.read().decode("utf-8")) or {}).get("Value")


def nm(s):
    s = "".join(c for c in unicodedata.normalize("NFD", (s or "").lower()) if c.isalpha() or c == " ")
    return " ".join(w for w in s.split() if w not in ("jr", "sr", "ii", "iii", "iv"))


def claves(nombre):
    """Formas de reconocer a un jugador: nombre completo, e inicial + apellido."""
    n = nm(nombre).split()
    return {"".join(n), (n[0][:1] + n[-1]) if len(n) > 1 else "".join(n)}


def _equipo(a, b):
    A, B = set(nm(a).split()), set(nm(b).split())
    return len(A & B) >= 1 and (nm(a).split()[0] == nm(b).split()[0] or len(A & B) >= 2)


def todo(juegos):
    out, fallas = {}, []
    try:
        lista = pedir(f"Get1x2_VZip?sports=3&champs={NBA}&count=60&lng=es&mode=4&country=119&getEmpty=true") or []
    except Exception as ex:
        return {}, ["1xbet: " + str(ex)[:50]]
    for j in juegos:
        t0 = dt.datetime.strptime(j["inicio"][:16], "%Y-%m-%dT%H:%M").replace(tzinfo=dt.timezone.utc).timestamp()
        x = next((g for g in lista if abs((g.get("S") or 0) - t0) < 3 * 3600 and _equipo(g.get("O1", ""), j["local"]) and _equipo(g.get("O2", ""), j["visita"])), None)
        if not x:
            continue
        R = {"lineas": {}, "hitos": {}}
        try:
            g = pedir(f"GetGameZip?id={x['CI']}&lng=es&isSubGames=true&GroupEvents=true&countevents=300&country=119&marketType=1&isNewBuilder=true") or {}
            ev = [e for q in g.get("GE") or [] for col in q.get("E") or [] for e in col]
            uno = lambda T: next((e for e in ev if e["T"] == T and not e.get("B")), None)
            a, b = uno(401), uno(402)
            if a and b:
                R["ml"] = (a["C"], b["C"])
            # la linea principal es la primera de cada grupo (marcada CE)
            ce = lambda T: next((e for e in ev if e["T"] == T and e.get("CE")), None) or uno(T)
            a, b = ce(7), ce(8)
            if a and b and a.get("P") is not None and abs((a.get("P") or 0) + (b.get("P") or 0)) < 0.01:
                R["sp"] = (a["P"], a["C"], b["C"])
            a, b = ce(9), ce(10)
            if a and b and a.get("P") and a.get("P") == b.get("P"):
                R["total"] = (a["P"], a["C"], b["C"])
            sub = next((s for s in g.get("SG") or [] if s.get("TG") == "Estadísticas de jugadores" and not s.get("PN")), None)
            if sub:
                pj = pedir(f"GetGameZip?id={sub['CI']}&lng=es&isSubGames=true&GroupEvents=true&countevents=2500&country=119&marketType=1&isNewBuilder=true") or {}
                for q in pj.get("GE") or []:
                    G = q.get("G")
                    es = [e for col in q.get("E") or [] for e in col if e.get("PL") and e.get("P") is not None and e.get("C") and "/" not in e["PL"].get("N", "") and not e.get("B")]
                    if G in LINEAS:
                        st, tm, tn = LINEAS[G]
                        par = {}
                        for e in es:
                            par.setdefault((e["PL"]["N"], e["P"]), {})[e["T"]] = e["C"]
                        porj = {}
                        for (n, l), d in par.items():
                            if tm in d and tn in d and abs(l * 2 % 2 - 1) < 0.01:
                                porj.setdefault(n, []).append((abs(1 / d[tm] - 1 / d[tn]), l, d[tm], d[tn]))
                        for n, ls in porj.items():                 # si hay varias, la mas pareja es la principal
                            _, l, cm, cn = min(ls)
                            for k in claves(n):
                                R["lineas"][(k, st)] = (l, cm, cn)
                    elif G in HITOS:
                        for e in es:
                            if abs(e["P"] - round(e["P"])) < 0.01 and 1.01 < e["C"] < 30:
                                for k in claves(e["PL"]["N"]):
                                    R["hitos"][(k, HITOS[G], int(round(e["P"])))] = e["C"]
        except Exception as ex:
            fallas.append("1xbet " + str(x.get("CI")) + ": " + str(ex)[:40])
        out[j["id"]] = R
    return out, fallas


if __name__ == "__main__":
    import sys, os
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from descargar import pedir as pe
    f = sys.argv[1] if len(sys.argv) > 1 else dt.date.today().isoformat()
    sb = pe("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=" + f.replace("-", ""))
    js = []
    for ev in sb.get("events", []):
        t = {c["homeAway"]: c["team"] for c in ev["competitions"][0]["competitors"]}
        js.append({"id": ev["id"], "inicio": ev["date"], "local": t["home"]["displayName"], "visita": t["away"]["displayName"]})
    r, fa = todo(js)
    for gid, R in r.items():
        print(gid, R.get("ml"), R.get("sp"), R.get("total"), "lineas", len(R["lineas"]) // 2, "hitos", len(R["hitos"]) // 2, list(R["lineas"].items())[:3])
    print("fallas", fa)
