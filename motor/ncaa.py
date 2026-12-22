"""Baloncesto universitario de EE. UU. (NCAA, hombres). Solo mercados de partido: ganador, handicap y total.
No hay lineas de jugadores gratis para esta liga, asi que aqui no se proyectan jugadores.

  python ncaa.py historia AAAA-MM-DD AAAA-MM-DD    baja resultados de un rango (una consulta por dia)
  python ncaa.py [AAAA-MM-DD]                      dia normal: resultados recientes, partidos de hoy, picks y examen

Modelo: cada equipo tiene un ataque y una defensa (puntos sobre la media) que se actualizan partido a partido.
Los picks de esta liga son de aprendizaje (marcador aparte): no entran a La del dia hasta que el examen propio,
que se arma solo con las lineas guardadas cada dia, diga que el modelo aporta algo.
"""
import json, math, os, sys, time, statistics, datetime as dt
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from descargar import pedir

RAIZ = os.path.join(AQUI, "..")
DIR = os.path.join(RAIZ, "datos", "ncaa")
SB = "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?limit=400&groups=50&dates="
PAR = {"alfa": 0.085, "local": 3.0, "arrastre": 0.6, "sd_margen": 11.0, "sd_total": 16.5, "w": 0.10}

MIN_EXAMEN = 100

def dec(am):
    try:
        am = float(str(am).replace("+", "").replace("EVEN", "100"))
    except Exception:
        return None
    return round(1 + am / 100, 3) if am > 0 else round(1 + 100 / -am, 3)


def phi(z):
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def leer(nombre, defecto):
    r = os.path.join(DIR, nombre)
    return json.load(open(r, encoding="utf-8")) if os.path.exists(r) else defecto


def guardar(nombre, x, carpeta=DIR):
    os.makedirs(carpeta, exist_ok=True)
    json.dump(x, open(os.path.join(carpeta, nombre), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def temporada(fecha):          # 2026-12-22 -> 2027
    a, m = int(fecha[:4]), int(fecha[5:7])
    return a + 1 if m >= 8 else a


def linea_de(c):
    """Linea de DraftKings de un partido del marcador: handicap del local, total y precios."""
    for o in c.get("odds") or []:
        try:
            ml, ps, tt = o.get("moneyline") or {}, o.get("pointSpread") or {}, o.get("total") or {}
            pr = lambda d, k: dec((((d.get(k) or {}).get("close") or {}).get("odds")))
            sp = o.get("spread")
            if sp is not None:
                fav_local = (o.get("homeTeamOdds") or {}).get("favorite")
                sp = -abs(sp) if fav_local else abs(sp)
            L = {"sp": sp, "total": o.get("overUnder"), "mlL": pr(ml, "home"), "mlV": pr(ml, "away"),
                 "spL": pr(ps, "home"), "spV": pr(ps, "away"), "mas": pr(tt, "over"), "menos": pr(tt, "under")}
            if L["sp"] is not None or L["mlL"]:
                return L
        except Exception:
            continue
    return None


def del_dia(fecha):
    """(terminados, todos los eventos crudos) de un dia."""
    sb = pedir(SB + fecha.replace("-", ""))
    fin, eq = [], {}
    for ev in sb.get("events", []):
        c = ev["competitions"][0]
        t = {x["homeAway"]: x for x in c["competitors"]}
        if "home" not in t or "away" not in t:
            continue
        for x in t.values():
            tm = x["team"]
            eq[tm["id"]] = [tm.get("abbreviation", ""), tm.get("shortDisplayName", ""), tm.get("color", "444444"), tm.get("alternateColor", "cccccc")]
        if ev["status"]["type"]["state"] == "post" and ev["status"]["type"].get("completed"):
            try:
                pl, pv = int(t["home"]["score"]), int(t["away"]["score"])
            except Exception:
                continue
            if pl + pv > 60:
                fin.append({"id": ev["id"], "f": ev["date"], "l": t["home"]["team"]["id"], "v": t["away"]["team"]["id"], "pl": pl, "pv": pv, "n": 1 if c.get("neutralSite") else 0})
    return fin, sb.get("events", []), eq


def historia(ini, fin_):
    juegos = {j["id"]: j for j in leer("juegos.json", [])}
    eq = leer("equipos.json", {})
    d, hasta, n = dt.date.fromisoformat(ini), dt.date.fromisoformat(fin_), 0
    while d <= hasta:
        try:
            f, _, e = del_dia(d.isoformat())
            for j in f:
                juegos[j["id"]] = j
            eq.update(e); n += len(f)
        except Exception as ex:
            print("  fallo", d, str(ex)[:60], flush=True)
        d += dt.timedelta(days=1); time.sleep(0.25)
    guardar("juegos.json", sorted(juegos.values(), key=lambda j: j["f"])); guardar("equipos.json", eq)
    print("ncaa historia", ini, fin_, "terminados:", n, "total guardado:", len(juegos), flush=True)


class Liga:
    def __init__(s, par):
        s.P, s.a, s.d, s.n, s.media, s.temp = par, {}, {}, {}, 71.0, None
        s.err_m, s.err_t = [], []

    def previa(s, l, v, neutral=False):
        hca = 0 if neutral else s.P["local"]
        el = s.media + s.a.get(l, 0) - s.d.get(v, 0) + hca / 2
        ev = s.media + s.a.get(v, 0) - s.d.get(l, 0) - hca / 2
        return el, ev

    def aprender(s, j):
        t = temporada(j["f"][:10])
        if s.temp is not None and t != s.temp:                      # temporada nueva: cada equipo conserva una parte de su nivel
            for k in s.a:
                s.a[k] *= s.P["arrastre"]; s.d[k] *= s.P["arrastre"]
            s.n = {k: min(v, 4) for k, v in s.n.items()}
        s.temp = t
        l, v = j["l"], j["v"]
        el, ev = s.previa(l, v, j["n"])
        if min(s.n.get(l, 0), s.n.get(v, 0)) >= 8:
            s.err_m.append((j["pl"] - j["pv"]) - (el - ev)); s.err_t.append((j["pl"] + j["pv"]) - (el + ev))
        for eq, riv, real, esp in ((l, v, j["pl"], el), (v, l, j["pv"], ev)):
            k = max(s.P["alfa"], 1 / (s.n.get(eq, 0) + 2))        # los primeros partidos pesan mas
            e = max(-30, min(30, real - esp))
            s.a[eq] = s.a.get(eq, 0) + k * e * 0.5
            s.d[riv] = s.d.get(riv, 0) - k * e * 0.5
        s.n[l] = s.n.get(l, 0) + 1; s.n[v] = s.n.get(v, 0) + 1
        s.media += 0.002 * ((j["pl"] + j["pv"]) / 2 - s.media)


def entrenar(juegos):
    """Prueba unos cuantos ajustes viendo solo hacia atras y se queda con el de menor error."""
    mejor = None
    for alfa in (0.05, 0.07, 0.085, 0.10, 0.13):
        for local in (2.5, 3.2, 4.0):
            for arr in (0.5, 0.65, 0.8):
                p = dict(PAR, alfa=alfa, local=local, arrastre=arr)
                L = Liga(p)
                for j in juegos:
                    L.aprender(j)
                e = L.err_m[len(L.err_m) // 3:]
                if len(e) < 500:
                    return dict(PAR)
                mae = sum(abs(x) for x in e) / len(e)
                if mejor is None or mae < mejor[0]:
                    mejor = (mae, p, statistics.pstdev(e), statistics.pstdev(L.err_t[len(L.err_t) // 3:]))
    p = dict(mejor[1], sd_margen=round(mejor[2], 2), sd_total=round(mejor[3], 2), mae=round(mejor[0], 2))
    return p


def kalshi(eventos):
    """Probabilidad de que gane el local segun Kalshi (mercado sin margen). Solo referencia; si falla, se sigue sin ella."""
    out = {}
    try:
        mk, cursor = [], ""
        for _ in range(4):
            r = pedir("https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXNCAAMBGAME&status=open&with_nested_markets=true&limit=200" + (f"&cursor={cursor}" if cursor else ""))
            mk += [m for e in r.get("events", []) for m in e.get("markets", [])]
            cursor = r.get("cursor") or ""
            if not cursor:
                break
        norm = lambda x: "".join(ch for ch in x.lower() if ch.isalnum())
        por = {}
        for m in mk:
            try:
                b, a = float(m["yes_bid_dollars"]), float(m["yes_ask_dollars"])
            except Exception:
                continue
            if 0 < b < a <= 1 and a - b <= 0.06:
                por[(m["ticker"].split("-")[1][:7], norm(m.get("yes_sub_title", "")))] = (a + b) / 2
        MES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
        for ev in eventos:
            t = {x["homeAway"]: x["team"] for x in ev["competitions"][0]["competitors"]}
            d = dt.datetime.strptime(ev["date"][:16], "%Y-%m-%dT%H:%M") - dt.timedelta(hours=5)
            cod = f"{d.year % 100:02d}{MES[d.month - 1]}{d.day:02d}"
            pl, pv = por.get((cod, norm(t["home"].get("shortDisplayName", "")))), por.get((cod, norm(t["away"].get("shortDisplayName", ""))))
            if pl and pv and 0.9 < pl + pv < 1.1:
                out[ev["id"]] = round(pl / (pl + pv), 4)
    except Exception:
        pass
    return out


def main():
    fecha = sys.argv[1] if len(sys.argv) > 1 else (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=10)).date().isoformat()
    ahora = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    juegos = {j["id"]: j for j in leer("juegos.json", [])}
    eq = leer("equipos.json", {})
    hoy_d = dt.date.fromisoformat(fecha)
    eventos = []
    for k in (2, 1, 0):                                   # anteayer, ayer y hoy
        f = (hoy_d - dt.timedelta(days=k)).isoformat()
        fin, evs, e = del_dia(f)
        for j in fin:
            juegos[j["id"]] = j
        eq.update(e)
        if k == 0:
            eventos = evs
    lista = sorted(juegos.values(), key=lambda j: j["f"])
    guardar("juegos.json", lista); guardar("equipos.json", eq)
    par = leer("params.json", None)
    if par is None or par.get("hecho", "")[:7] != fecha[:7]:      # se vuelve a ajustar una vez al mes
        par = dict(entrenar(lista), hecho=fecha)
        guardar("params.json", par)
    L = Liga(par)
    previas = {}                                           # pronostico de cada partido antes de jugarse (para el examen)
    for j in lista:
        if min(L.n.get(j["l"], 0), L.n.get(j["v"], 0)) >= 8:
            el, ev = L.previa(j["l"], j["v"], j["n"]); previas[j["id"]] = (el - ev, el + ev)
        L.aprender(j)
    # ---- lineas guardadas (la ultima vista antes de empezar es el cierre) ----
    lineas = leer("lineas.json", {})
    K = kalshi([e for e in eventos if e["status"]["type"]["state"] == "pre"])
    partidos, cand = [], []
    for ev in eventos:
        c = ev["competitions"][0]
        t = {x["homeAway"]: x for x in c["competitors"]}
        if "home" not in t or "away" not in t:
            continue
        l, v = t["home"]["team"]["id"], t["away"]["team"]["id"]
        estado = ev["status"]["type"]["state"]
        cara = lambda x: {"id": x["team"]["id"], "abr": x["team"].get("abbreviation", ""), "corto": x["team"].get("shortDisplayName", ""),
                          "color": x["team"].get("color", "444444"), "alt": x["team"].get("alternateColor", "cccccc"),
                          "rec": ((x.get("records") or [{}])[0]).get("summary", ""), "rank": (x.get("curatedRank") or {}).get("current", 99), "pts": x.get("score")}
        el, evv = L.previa(l, v, c.get("neutralSite"))
        fiable = min(L.n.get(l, 0), L.n.get(v, 0)) >= 8
        P = {"id": ev["id"], "inicio": ev["date"], "estado": estado, "detalle": ev["status"]["type"].get("shortDetail", ""), "local": cara(t["home"]), "visita": cara(t["away"]),
             "neutral": bool(c.get("neutralSite")), "modelo": {"margen": round(el - evv, 1), "total": round(el + evv, 1), "pLocal": round(phi((el - evv) / par["sd_margen"]), 3)}, "fiable": fiable, "mercados": []}
        Ln = linea_de(c) if estado == "pre" else None
        if Ln:
            lineas[ev["id"]] = dict(Ln, f=ev["date"], visto=ahora)
        Ln = Ln or (lineas.get(ev["id"]) if estado != "pre" else None)
        P["linea"] = Ln
        if Ln and estado == "pre" and fiable:
            w, M = par["w"], P["modelo"]
            def agrega(clave, txt, casa, mod, cuota, **mas):
                if not cuota or not (0.02 < casa < 0.98):
                    return
                p = casa + w * (mod - casa)
                x = dict(clave=clave, txt=txt, p=round(p, 3), casa=round(casa, 3), modelo=round(mod, 3), cuota=cuota, justa=round(1 / p, 2), ventaja=round(p * cuota - 1, 3), **mas)
                P["mercados"].append(x)
                cand.append(dict(x, partido=ev["id"], juego=f"{P['visita']['abr']} @ {P['local']['abr']}", inicio=ev["date"]))
            if Ln["mlL"] and Ln["mlV"]:
                f = [(1 / Ln["mlL"]) / (1 / Ln["mlL"] + 1 / Ln["mlV"])] + ([K[ev["id"]]] if ev["id"] in K else [])
                casa = sum(f) / len(f)
                P["justo"] = {"DraftKings": round(f[0], 3), **({"Kalshi": K[ev["id"]]} if ev["id"] in K else {})}
                agrega("ml_local", f"Gana {P['local']['corto']}", casa, M["pLocal"], Ln["mlL"])
                agrega("ml_visita", f"Gana {P['visita']['corto']}", 1 - casa, 1 - M["pLocal"], Ln["mlV"])
            if Ln["sp"] is not None and Ln["spL"] and Ln["spV"]:
                casa = (1 / Ln["spL"]) / (1 / Ln["spL"] + 1 / Ln["spV"])
                mod = phi((M["margen"] + Ln["sp"]) / par["sd_margen"])
                agrega("sp_local", f"{P['local']['corto']} {Ln['sp']:+g}", casa, mod, Ln["spL"], linea=Ln["sp"])
                agrega("sp_visita", f"{P['visita']['corto']} {-Ln['sp']:+g}", 1 - casa, 1 - mod, Ln["spV"], linea=-Ln["sp"])
            if Ln["total"] and Ln["mas"] and Ln["menos"]:
                casa = (1 / Ln["mas"]) / (1 / Ln["mas"] + 1 / Ln["menos"])
                mod = phi((M["total"] - Ln["total"]) / par["sd_total"])
                agrega("mas", f"Más de {Ln['total']} puntos", casa, mod, Ln["mas"], linea=Ln["total"])
                agrega("menos", f"Menos de {Ln['total']} puntos", 1 - casa, 1 - mod, Ln["menos"], linea=Ln["total"])
        partidos.append(P)
    corte = (hoy_d - dt.timedelta(days=200)).isoformat()
    lineas = {k: x for k, x in lineas.items() if x["f"][:10] >= corte}
    guardar("lineas.json", lineas)
    # ---- examen propio: contra las lineas de cierre guardadas ----
    ex = {"n": 0, "errModelo": 0.0, "errCasa": 0.0, "lados": 0, "cubre": 0, "totales": 0, "totOk": 0}
    for gid, Ln in lineas.items():
        j, pv = juegos.get(gid), previas.get(gid)
        if not j or not pv or Ln.get("sp") is None:
            continue
        m, tot = j["pl"] - j["pv"], j["pl"] + j["pv"]
        ex["n"] += 1; ex["errModelo"] += abs(m - pv[0]); ex["errCasa"] += abs(m + Ln["sp"])
        dif = pv[0] + Ln["sp"]                             # >0: el modelo ve al local mejor que la linea
        if abs(dif) >= 3 and m + Ln["sp"] != 0:
            ex["lados"] += 1; ex["cubre"] += 1 if (m + Ln["sp"] > 0) == (dif > 0) else 0
        if Ln.get("total") and abs(pv[1] - Ln["total"]) >= 4 and tot != Ln["total"]:
            ex["totales"] += 1; ex["totOk"] += 1 if (tot > Ln["total"]) == (pv[1] > Ln["total"]) else 0
    if ex["n"]:
        ex["errModelo"] = round(ex["errModelo"] / ex["n"], 2); ex["errCasa"] = round(ex["errCasa"] / ex["n"], 2)
    # Solo da picks si ya paso su examen: 100 partidos o mas donde difiere 3+ puntos de la linea, acertando mas de 52.4%.
    ex["pide"] = MIN_EXAMEN
    ex["paso"] = ex["lados"] >= MIN_EXAMEN and ex["cubre"] / ex["lados"] > 0.524
    # ---- picks de aprendizaje: los 3 mejores del dia, uno por partido ----
    rp = os.path.join(RAIZ, "web", "datos", "ncaa_picks.json")
    reg = json.load(open(rp, encoding="utf-8")) if os.path.exists(rp) else []
    for x in reg:                                         # calificar
        j = juegos.get(x["partido"])
        if x["estado"] != "pendiente" or not j:
            continue
        m, tot = j["pl"] - j["pv"], j["pl"] + j["pv"]
        v = {"ml_local": m, "ml_visita": -m, "sp_local": m + (x.get("linea") or 0), "sp_visita": -m + (x.get("linea") or 0),
             "mas": tot - (x.get("linea") or 0), "menos": (x.get("linea") or 0) - tot}[x["clave"]]
        x["estado"] = "gano" if v > 0 else "nula" if v == 0 else "perdio"; x["real"] = f"{j['pv']}-{j['pl']}"
    actual = {(c["partido"], c["clave"]): c for c in cand}
    for x in reg:                                         # precio de cierre mientras no empiece
        c = actual.get((x["partido"], x["clave"]))
        if x["estado"] == "pendiente" and c and c.get("linea") == x.get("linea"):
            x["cierre"] = c["cuota"]
    ya = [x for x in reg if x["fecha"] == fecha]
    usados = {x["partido"] for x in ya}
    buenos = sorted([c for c in cand if abs(lineas.get(c["partido"], {}).get("sp") or 0) <= 15 and 1.40 <= c["cuota"] <= 2.30 and c["ventaja"] >= -0.03 and c["inicio"] > ahora], key=lambda c: -c["ventaja"])
    for c in buenos if ex["paso"] else []:
        if len(ya) >= 3:
            break
        if c["partido"] in usados:
            continue
        usados.add(c["partido"])
        x = {"fecha": fecha, "partido": c["partido"], "juego": c["juego"], "inicio": c["inicio"], "clave": c["clave"], "txt": c["txt"], "linea": c.get("linea"),
             "p": c["p"], "casa": c["casa"], "modelo": c["modelo"], "cuota": c["cuota"], "ventaja": c["ventaja"], "sello": ahora, "estado": "pendiente"}
        reg.append(x); ya.append(x)
    json.dump(reg, open(rp, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    partidos.sort(key=lambda p: (p["inicio"], min(p["local"]["rank"], p["visita"]["rank"])))
    out = {"generado": ahora, "fecha": fecha, "partidos": partidos, "picks": ya, "examen": ex, "kalshi": len(K),
           "historia": {"partidos": len(lista), "equipos": len(L.n), "errorMedio": par.get("mae"), "desde": lista[0]["f"][:10] if lista else None}}
    guardar("ncaa.json", out, os.path.join(RAIZ, "web", "datos"))
    print("ncaa", fecha, "partidos", len(partidos), "con linea", sum(1 for p in partidos if p["mercados"]), "kalshi", len(K), "picks", [(x["txt"], x["cuota"], x["ventaja"]) for x in ya], "examen", ex)


if __name__ == "__main__":
    if len(sys.argv) > 3 and sys.argv[1] == "historia":
        historia(sys.argv[2], sys.argv[3])
    else:
        main()
