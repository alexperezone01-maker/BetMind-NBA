"""Euroliga. Resultados de la fuente oficial de la liga; precios de Kalshi (mercado sin margen de casa).
Solo ganador del partido. Los picks son de aprendizaje.

  python euroliga.py            dia normal: resultados nuevos, precios nuevos, simulacion y proximos partidos
  python euroliga.py precios    ademas baja los precios viejos que falten (una consulta por partido, despacio)
"""
import json, math, os, sys, time, datetime as dt, collections, urllib.request
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
from ncaa import Liga, phi
RAIZ = os.path.join(AQUI, "..")
DIR = os.path.join(RAIZ, "datos", "euroliga")
API = "https://api-live.euroleague.net/v2/competitions/E/seasons/E{}/games"
KAL = "https://api.elections.kalshi.com/trade-api/v2/"
PAR0 = {"alfa": 0.06, "local": 4.0, "arrastre": 0.7, "sd_margen": 11.5, "sd_total": 16.0}
MES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def pedir(u, pausa=0.0):
    time.sleep(pausa)
    return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"}), timeout=40).read())


def leer(n, d):
    r = os.path.join(DIR, n)
    return json.load(open(r, encoding="utf-8")) if os.path.exists(r) else d


def guardar(n, x, carpeta=DIR):
    os.makedirs(carpeta, exist_ok=True)
    json.dump(x, open(os.path.join(carpeta, n), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def temporada_el(f):
    a, m = int(f[:4]), int(f[5:7])
    return a if m >= 8 else a - 1


def de_temporada(y):
    js, prox, eq = [], [], {}
    for x in pedir(API.format(y))["data"]:
        for k in ("local", "road"):
            c = x[k]["club"]; eq[c["code"]] = [c.get("tvCode") or c["code"], c.get("editorialName") or c.get("abbreviatedName") or c["name"], c["name"]]
        b = {"id": x["identifier"], "f": x["utcDate"], "l": x["local"]["club"]["code"], "v": x["road"]["club"]["code"], "n": 1 if x.get("isNeutralVenue") else 0}
        if x.get("played") and x["local"].get("score") and x["road"].get("score"):
            js.append(dict(b, pl=x["local"]["score"], pv=x["road"]["score"]))
        elif not x.get("played"):
            prox.append(b)
    return js, prox, eq


def palabras(x):
    quita = {"fc", "bc", "kk", "bk", "as", "basket", "basketball", "club", "istanbul", "tel", "aviv", "telaviv"}
    return {w for w in "".join(ch if ch.isalnum() else " " for ch in x.lower()).split() if w not in quita and len(w) > 2}


def parecido(a, nombres):
    A = palabras(a)
    return max((len(A & palabras(n)) for n in nombres), default=0)


def empareja(ev, juegos_dia, eq):
    """Partido de la Euroliga que corresponde a un evento de Kalshi: (juego, mercado del local, mercado del visitante)."""
    ms = ev.get("markets") or []
    if len(ms) != 2:
        return None
    mejor = None
    for j in juegos_dia:
        for a, b in ((0, 1), (1, 0)):
            s1, s2 = parecido(ms[a].get("yes_sub_title", ""), eq[j["l"]]), parecido(ms[b].get("yes_sub_title", ""), eq[j["v"]])
            if s1 and s2 and (mejor is None or s1 + s2 > mejor[0]):
                mejor = (s1 + s2, j, ms[a], ms[b])
    return mejor[1:] if mejor else None


def fecha_de(ticker):
    c = ticker.split("-")[1]
    return dt.date(2000 + int(c[:2]), MES.index(c[2:5]) + 1, int(c[5:7]))


def main():
    ahora = dt.datetime.now(dt.timezone.utc)
    sello = ahora.strftime("%Y-%m-%dT%H:%MZ")
    juegos = {j["id"]: j for j in leer("juegos.json", [])}
    eq = leer("equipos.json", {})
    y = temporada_el(ahora.strftime("%Y-%m-%d"))
    js, prox, e = de_temporada(y)
    for j in js:
        juegos[j["id"]] = {k: j[k] for k in ("id", "f", "l", "v", "pl", "pv", "n")}
    eq.update(e)
    eq = {k: (v if len(v) == 3 else v + [v[1]]) for k, v in eq.items()}
    lista = sorted(juegos.values(), key=lambda j: j["f"])
    guardar("juegos.json", lista); guardar("equipos.json", eq)
    por_dia = collections.defaultdict(list)
    for j in lista + prox:
        d = dt.date.fromisoformat(j["f"][:10])
        for k in (-1, 0, 1):
            por_dia[d + dt.timedelta(days=k)].append(j)
    # ---- precios de Kalshi ----
    K = leer("kalshi.json", {})          # id del partido -> {"p": prob. del local antes de empezar, "compra": lo que costaba el local, "compraV": el visitante}
    fallas = []
    try:
        if len(sys.argv) > 1 and sys.argv[1] == "precios":
            evs, cur = [], ""
            for _ in range(8):
                r = pedir(KAL + "events?series_ticker=KXEUROLEAGUEGAME&status=settled&with_nested_markets=true&limit=200" + (f"&cursor={cur}" if cur else ""), 1.2)
                evs += r.get("events", []); cur = r.get("cursor") or ""
                if not cur:
                    break
            n = 0
            cierre = lambda x, k: (x.get(k) or {}).get("close_dollars") or (x.get(k) or {}).get("close")
            hechos = set(leer("kalshi_vistos.json", []))
            for ev in evs:
                viejo = not ev.get("markets")
                if ev["event_ticker"] in hechos:
                    continue
                if viejo:                       # los mercados de hace mas de unas semanas estan en el archivo historico
                    try:
                        ev["markets"] = pedir(KAL + "historical/markets?event_ticker=" + ev["event_ticker"], 1.3).get("markets", [])
                    except Exception as ex:
                        fallas.append(str(ex)[:40]); time.sleep(5); continue
                hechos.add(ev["event_ticker"])
                try:
                    par = empareja(ev, por_dia.get(fecha_de(ev["event_ticker"]), []), eq)
                except Exception:
                    par = None
                if not par or par[0]["id"] in K or "pl" not in par[0]:
                    continue
                j, ml, mv = par
                t0 = int(dt.datetime.fromisoformat(j["f"].replace("Z", "+00:00")).timestamp())
                try:
                    c = pedir(KAL + (f"historical/markets/{ml['ticker']}" if viejo else f"series/KXEUROLEAGUEGAME/markets/{ml['ticker']}") + f"/candlesticks?start_ts={t0 - 3600 * 30}&end_ts={t0}&period_interval=60", 1.3).get("candlesticks", [])
                except Exception as ex:
                    fallas.append(str(ex)[:40]); time.sleep(5); continue
                c = [x for x in c if x.get("end_period_ts", 0) <= t0 and cierre(x, "yes_bid") and cierre(x, "yes_ask")]
                if not c:
                    K[j["id"]] = {}; continue
                b, a = float(cierre(c[-1], "yes_bid")), float(cierre(c[-1], "yes_ask"))
                K[j["id"]] = {"p": round((a + b) / 2, 4), "compra": a, "compraV": round(1 - b, 4)} if 0 < b <= a < 1 and a - b <= 0.08 else {}
                n += 1
                if n % 50 == 0:
                    print("  precios", n, flush=True); guardar("kalshi.json", K); guardar("kalshi_vistos.json", sorted(hechos))
            guardar("kalshi.json", K); guardar("kalshi_vistos.json", sorted(hechos))
            print("precios viejos nuevos:", n, "fallas:", len(fallas), flush=True)
        # precios de los partidos que vienen (y con eso se va armando la historia sola)
        r = pedir(KAL + "events?series_ticker=KXEUROLEAGUEGAME&status=open&with_nested_markets=true&limit=200")
        vivos = {}
        for ev in r.get("events", []):
            try:
                par = empareja(ev, por_dia.get(fecha_de(ev["event_ticker"]), []), eq)
            except Exception:
                par = None
            if not par or "pl" in par[0] or par[0]["f"] <= sello:
                continue
            j, ml, mv = par
            try:
                b, a = float(ml["yes_bid_dollars"]), float(ml["yes_ask_dollars"])
                bv = float(mv["yes_bid_dollars"])
            except Exception:
                continue
            if 0 < b <= a < 1 and a - b <= 0.08:
                vivos[j["id"]] = {"p": round((a + b) / 2, 4), "compra": a, "compraV": round(1 - b, 4), "visto": sello}
        for gid, x in vivos.items():
            K[gid] = x                      # el ultimo visto antes de empezar queda como precio de cierre
        guardar("kalshi.json", K)
    except Exception as ex:
        fallas.append(str(ex)[:60]); vivos = {}
    # ---- simulacion: el modelo recorre todas las temporadas viendo solo lo anterior ----
    par = dict(PAR0)
    L = Liga(par); L.media = 80.0
    T = collections.defaultdict(lambda: {"n": 0, "ok": 0, "err": 0.0, "b": 0.0})
    ap = []                                   # apuestas contra precio real
    for j in lista:
        el, ev_ = L.previa(j["l"], j["v"], j["n"])
        listo = min(L.n.get(j["l"], 0), L.n.get(j["v"], 0)) >= 6
        if listo:
            p = phi((el - ev_) / par["sd_margen"]); gano = j["pl"] > j["pv"]
            t = T[temporada_el(j["f"][:10])]
            t["n"] += 1; t["ok"] += 1 if (p > 0.5) == gano else 0; t["err"] += abs((j["pl"] - j["pv"]) - (el - ev_)); t["b"] += (p - gano) ** 2
            k = K.get(j["id"]) or {}
            if k.get("p"):
                ap.append({"T": temporada_el(j["f"][:10]), "d": j["f"][:10], "mod": p, "casa": k["p"], "cL": 1 / k["compra"], "cV": 1 / k["compraV"], "y": gano})
        L.aprender(j)
    def roi(fs):
        n = len(fs); g = sum(f[1] for f in fs)
        return {"n": n, "gano": sum(1 for f in fs if f[1] > 0), "dinero": round(g * 100), "roi": round(g / n, 4) if n else 0}
    def lado(a, local):
        c = a["cL"] if local else a["cV"]; gana = a["y"] == local
        return (a, (c - 1) if gana else -1.0)
    def est(nombre, que, fs):
        mitad = sorted(fs, key=lambda f: f[0]["d"]); h = len(mitad) // 2
        r, ra, rb = roi(fs), roi(mitad[:h]), roi(mitad[h:])
        return dict(r, nombre=nombre, que=que, mitadA=ra["roi"], mitadB=rb["roi"], sobrevive=bool(ra["n"] >= 40 and rb["n"] >= 40 and ra["roi"] > 0 and rb["roi"] > 0))
    E = []
    if ap:
        E.append(est("Apostar siempre al local", "Todos los partidos, al equipo de casa.", [lado(a, True) for a in ap]))
        E.append(est("Apostar siempre al favorito", "Al que el mercado da más de 50%.", [lado(a, a["casa"] >= 0.5) for a in ap]))
        E.append(est("Apostar siempre al no favorito", "Al que el mercado da menos de 50%.", [lado(a, a["casa"] < 0.5) for a in ap]))
        for u in (0.03, 0.06, 0.10):
            fs = [lado(a, True) for a in ap if a["mod"] * a["cL"] - 1 >= u] + [lado(a, False) for a in ap if (1 - a["mod"]) * a["cV"] - 1 >= u]
            E.append(est(f"El modelo ve {int(u * 100)}% o más de ventaja", f"Solo cuando el modelo ve {int(u * 100)}% o más sobre el precio real.", fs))
        E.append(est("Modelo y mercado de acuerdo", "Al favorito del mercado, solo si el modelo le da todavía más.", [lado(a, a["casa"] >= 0.5) for a in ap if (a["mod"] - a["casa"]) * (1 if a["casa"] >= 0.5 else -1) > 0.02]))
        bm = sum((a["mod"] - a["y"]) ** 2 for a in ap) / len(ap); bk = sum((a["casa"] - a["y"]) ** 2 for a in ap) / len(ap)
        duelo = {"n": len(ap), "errorModelo": round(bm, 4), "errorMercado": round(bk, 4), "aciertaModelo": round(sum(1 for a in ap if (a["mod"] > .5) == a["y"]) / len(ap), 3),
                 "aciertaMercado": round(sum(1 for a in ap if (a["casa"] > .5) == a["y"]) / len(ap), 3), "desde": min(a["d"] for a in ap), "hasta": max(a["d"] for a in ap)}
    else:
        duelo = None
    temporadas = [{"temporada": f"{t}-{str(t + 1)[2:]}", "partidos": v["n"], "acierto": round(v["ok"] / v["n"], 3), "errorPuntos": round(v["err"] / v["n"], 1), "brier": round(v["b"] / v["n"], 4)} for t, v in sorted(T.items()) if v["n"]]
    # ---- proximos partidos (7 dias) y picks de aprendizaje ----
    rp = os.path.join(RAIZ, "web", "datos", "euroliga_picks.json")
    reg = json.load(open(rp, encoding="utf-8")) if os.path.exists(rp) else []
    for x in reg:
        j = juegos.get(x["partido"])
        if x["estado"] == "pendiente" and j:
            x["estado"] = "gano" if (j["pl"] > j["pv"]) == (x["clave"] == "ml_local") else "perdio"; x["real"] = f"{j['pv']}-{j['pl']}"
    limite = (ahora + dt.timedelta(days=7)).strftime("%Y-%m-%dT%H:%M")
    partidos = []
    for j in sorted(prox, key=lambda j: j["f"]):
        if not (sello[:16] < j["f"][:16] <= limite):
            continue
        el, ev_ = L.previa(j["l"], j["v"], j["n"]); p = phi((el - ev_) / par["sd_margen"])
        k = vivos.get(j["id"])
        P = {"id": j["id"], "inicio": j["f"], "local": {"abr": eq[j["l"]][0], "corto": eq[j["l"]][1]}, "visita": {"abr": eq[j["v"]][0], "corto": eq[j["v"]][1]},
             "modelo": {"pLocal": round(p, 3), "margen": round(el - ev_, 1), "total": round(el + ev_, 1)}, "mercado": k}
        if k:
            P["cuotaLocal"], P["cuotaVisita"] = round(1 / k["compra"], 2), round(1 / k["compraV"], 2)
        partidos.append(P)
    hoy = (ahora - dt.timedelta(hours=10)).date().isoformat()
    for P in partidos:                         # pick de aprendizaje: el lado del modelo, una vez por partido, cuando hay precio
        if not P["mercado"] or any(x["partido"] == P["id"] for x in reg) or P["inicio"][:10] > (ahora + dt.timedelta(days=1)).strftime("%Y-%m-%d"):
            continue
        loc = P["modelo"]["pLocal"] >= P["mercado"]["p"]
        reg.append({"fecha": hoy, "partido": P["id"], "juego": f"{P['visita']['abr']} @ {P['local']['abr']}", "inicio": P["inicio"], "clave": "ml_local" if loc else "ml_visita",
                    "txt": f"Gana {(P['local'] if loc else P['visita'])['corto']}", "p": P["mercado"]["p"] if loc else round(1 - P["mercado"]["p"], 4), "modelo": P["modelo"]["pLocal"] if loc else round(1 - P["modelo"]["pLocal"], 3),
                    "cuota": P["cuotaLocal"] if loc else P["cuotaVisita"], "sello": sello, "estado": "pendiente"})
    json.dump(reg, open(rp, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    out = {"generado": sello, "partidos": partidos, "temporadas": temporadas, "historia": {"partidos": len(lista), "desde": lista[0]["f"][:10]}, "duelo": duelo, "estrategias": E,
           "picks": [x for x in reg if x["estado"] == "pendiente"], "fallas": fallas[:3]}
    guardar("euroliga.json", out, os.path.join(RAIZ, "web", "datos"))
    print("euroliga: historia", len(lista), "| proximos", len(partidos), "con precio", sum(1 for p in partidos if p["mercado"]), "| precios guardados", sum(1 for v in K.values() if v), "| fallas", fallas[:2])
    for t in temporadas:
        print("  ", t)
    print("  duelo", duelo)
    for e in E:
        print(f"   {e['nombre']:36s} n={e['n']:4d} roi {e['roi'] * 100:+6.1f}% $ {e['dinero']:+6d} | 1a mitad {e['mitadA'] * 100:+.1f}% 2a {e['mitadB'] * 100:+.1f}% {'SOBREVIVE' if e['sobrevive'] else ''}")


if __name__ == "__main__":
    main()
