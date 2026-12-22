"""Otras fuentes de precio, todas abiertas y sin llave. Si una falla, se sigue sin ella.
- Caliente: precio del ganador, tal como lo publica ESPN en su version de Mexico.
- Kalshi y Polymarket: mercados de prediccion. No tienen margen de casa: sirven como precio justo.
"""
import json, urllib.request, datetime as dt

UA = {"User-Agent": "Mozilla/5.0", "Accept": "application/json"}
MESES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def _get(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=25))


def _dec(am):
    try:
        am = float(str(am).replace("+", ""))
    except Exception:
        return None
    if am == 0:
        return None
    return round(1 + am / 100, 3) if am > 0 else round(1 + 100 / -am, 3)


def caliente(fecha):
    out = {}
    d = _get(f"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={fecha.replace('-', '')}&region=mx&lang=es&limit=50")
    for ev in d.get("events", []):
        for o in ev["competitions"][0].get("odds") or []:
            if (o.get("provider") or {}).get("name", "").lower() != "caliente":
                continue
            a, b = _dec((o.get("homeTeamOdds") or {}).get("moneyLine")), _dec((o.get("awayTeamOdds") or {}).get("moneyLine"))
            if a and b:
                out[ev["id"]] = {"local": a, "visita": b}
    return out


def kalshi(juegos):
    """juegos: [{id, inicio, local, visita (nombres completos de ESPN)}] -> {id: prob de que gane el local}"""
    out = {}
    d = _get("https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXNBAGAME&status=open&with_nested_markets=true&limit=100")
    def es(sub, nombre):
        sub, nombre = sub.lower().strip(), nombre.lower()
        if sub.startswith("los angeles") or sub.startswith("la "):
            return ("lakers" in nombre and sub.endswith("l")) or ("clippers" in nombre and sub.endswith("c")) or sub.split()[-1] in nombre
        return nombre.startswith(sub)
    for j in juegos:
        t = dt.datetime.fromisoformat(j["inicio"].replace("Z", "+00:00")) - dt.timedelta(hours=5)       # dia en hora del este
        clave = f"{t.year % 100:02d}{MESES[t.month - 1]}{t.day:02d}"
        for e in d.get("events", []):
            if clave not in e.get("event_ticker", ""):
                continue
            ms = e.get("markets") or []
            pl = [m for m in ms if es(m.get("yes_sub_title", ""), j["local"])]
            pv = [m for m in ms if es(m.get("yes_sub_title", ""), j["visita"])]
            if len(ms) == 2 and len(pl) == 1 and len(pv) == 1 and pl[0] is not pv[0]:
                def medio(m):
                    b, a = float(m.get("yes_bid_dollars") or 0), float(m.get("yes_ask_dollars") or 0)
                    return (a + b) / 2 if a > 0 and b > 0 and a - b <= 0.06 else None
                a, b = medio(pl[0]), medio(pv[0])
                if a and b:
                    out[j["id"]] = round(a / (a + b), 4)
    return out


def polymarket(juegos):
    """juegos: [{id, inicio, localCorto, visitaCorto}] -> {id: prob de que gane el local}"""
    out = {}
    if not juegos:
        return out
    t0 = min(j["inicio"] for j in juegos); t1 = max(j["inicio"] for j in juegos)
    a = (dt.datetime.fromisoformat(t0.replace("Z", "+00:00")) - dt.timedelta(hours=6)).strftime("%Y-%m-%dT%H:%M:%SZ")
    b = (dt.datetime.fromisoformat(t1.replace("Z", "+00:00")) + dt.timedelta(hours=6)).strftime("%Y-%m-%dT%H:%M:%SZ")
    d = _get(f"https://gamma-api.polymarket.com/markets?tag_id=745&sports_market_types=moneyline&closed=false&end_date_min={a}&end_date_max={b}&limit=100")
    for m in d:
        try:
            nombres, precios = json.loads(m["outcomes"]), [float(x) for x in json.loads(m["outcomePrices"])]
        except Exception:
            continue
        if len(nombres) != 2 or (m.get("bestAsk") or 1) - (m.get("bestBid") or 0) > 0.06:
            continue
        for j in juegos:
            if set(n.lower() for n in nombres) == {j["localCorto"].lower(), j["visitaCorto"].lower()} and (m.get("gameStartTime") or "")[:13].replace(" ", "T") == j["inicio"][:13]:
                pl = precios[[n.lower() for n in nombres].index(j["localCorto"].lower())]
                if 0.02 < pl < 0.98 and sum(precios) > 0:
                    out[j["id"]] = round(pl / sum(precios), 4)
    return out


def todo(fecha, juegos):
    r = {"caliente": {}, "kalshi": {}, "polymarket": {}, "fallas": []}
    for nombre, f in (("caliente", lambda: caliente(fecha)), ("kalshi", lambda: kalshi(juegos)), ("polymarket", lambda: polymarket(juegos))):
        try:
            r[nombre] = f()
        except Exception as e:
            r["fallas"].append(f"{nombre}: {type(e).__name__}")
    return r
