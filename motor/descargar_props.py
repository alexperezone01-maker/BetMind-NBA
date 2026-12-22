"""Baja las lineas de jugadores (puntos, rebotes, asistencias, triples...) que publico la casa
para cada partido, con su cuota de apertura y la ultima.

Uso:  python descargar_props.py datos/juegos/2026-27.jsonl datos/props/2026-27.jsonl
      python descargar_props.py --ids 401910169,401910170 datos/props/hoy.jsonl
"""
import json, sys, os, re, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

CORE = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"}
TIPOS = {"Total Points": "pts", "Total Rebounds": "reb", "Total Assists": "ast", "Total 3-Point Field Goals": "tpm",
         "Total Points, Rebounds, and Assists": "pra", "Total Points and Rebounds": "pr", "Total Points and Assists": "pa",
         "Total Assists and Rebounds": "ra", "Total Steals": "rob", "Total Blocks": "tap", "Total Turnovers": "per",
         "Total Steals and Blocks": "rt"}


HITOS = {"Points Milestones": "pts", "Rebounds Milestones": "reb", "Assists Milestones": "ast",
         "3-Point Field Goals Milestones": "tpm", "Points + Assists + Rebounds Milestones": "pra",
         "Points + Assists Milestones": "pa", "Points + Rebounds Milestones": "pr", "Steals Milestones": "rob",
         "Blocks Milestones": "tap"}


def pedir(url, intentos=4):
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if i == intentos - 1:
                raise
        except Exception:
            if i == intentos - 1:
                raise
        time.sleep(1.5 * (i + 1))


def f(x):
    try:
        return float(x)
    except Exception:
        return None


def props_de(gid):
    items, pag = [], 1
    while True:
        d = pedir(f"{CORE}/events/{gid}/competitions/{gid}/odds/100/propBets?limit=1000&page={pag}")
        if not d:
            break
        items += d.get("items", [])
        if pag >= (d.get("pageCount") or 1):
            break
        pag += 1
    crudos, hitos = [], []
    for x in items:
        nombre = x.get("type", {}).get("name")
        t = TIPOS.get(nombre)
        m = re.search(r"athletes/(\d+)", (x.get("athlete") or {}).get("$ref", ""))
        o = x.get("odds", {})
        if m and nombre in HITOS:
            # "15+" = llega a 15 o mas; solo trae un lado
            v = (x.get("current") or {}).get("target", {}).get("value")
            if v is not None and f(o.get("decimal", {}).get("value")):
                hitos.append({"a": m.group(1), "t": HITOS[nombre], "l": v, "c": f(o.get("decimal", {}).get("value")),
                              "h": x.get("lastUpdated")})
            continue
        if not t or not m:
            continue
        crudos.append({"a": m.group(1), "t": t, "l": f(o.get("total", {}).get("value")), "la": f(o.get("total", {}).get("open")),
                       "c": f(o.get("decimal", {}).get("value")), "ca": f(o.get("decimal", {}).get("open")),
                       "h": x.get("lastUpdated")})
    # vienen de dos en dos: mismo jugador, tipo y linea (primero "mas de", luego "menos de")
    pares, i = [], 0
    while i < len(crudos) - 1:
        a, b = crudos[i], crudos[i + 1]
        if (a["a"], a["t"], a["l"]) == (b["a"], b["t"], b["l"]):
            pares.append({"a": a["a"], "t": a["t"], "l": a["l"], "la": a["la"], "mas": a["c"], "menos": b["c"],
                          "masA": a["ca"], "menosA": b["ca"], "h": a["h"]})
            i += 2
        else:
            i += 1
    return {"id": gid, "n": len(items), "props": pares, "hitos": hitos}


def main():
    if sys.argv[1] == "--ids":
        ids, salida = sys.argv[2].split(","), sys.argv[3]
        ya = set()
        if os.path.exists(salida):
            os.remove(salida)
    else:
        ids = [json.loads(l)["id"] for l in open(sys.argv[1], encoding="utf-8")]
        salida = sys.argv[2]
        ya = set()
        if os.path.exists(salida):
            ya = {json.loads(l)["id"] for l in open(salida, encoding="utf-8")}
    os.makedirs(os.path.dirname(salida) or ".", exist_ok=True)
    faltan = [g for g in ids if g not in ya]
    print("partidos", len(ids), "por bajar", len(faltan), flush=True)

    def uno(g):
        try:
            return props_de(g)
        except Exception as e:
            print("fallo", g, e, flush=True)
            return None

    n = con = 0
    with open(salida, "a", encoding="utf-8") as out, ThreadPoolExecutor(3) as ex:
        for r in ex.map(uno, faltan):
            if r:
                out.write(json.dumps(r, separators=(",", ":")) + "\n")
                n += 1
                con += 1 if r["props"] else 0
                if n % 100 == 0:
                    out.flush(); print("van", n, "con lineas", con, flush=True)
    print("listo", n, "con lineas", con, flush=True)


if __name__ == "__main__":
    main()
