"""Rellena las lineas de cierre de partidos viejos que el resumen de ESPN ya no trae (2023-24, 2024-25 y parte de 2025-26).
Las guarda aparte en datos/lineas_viejas.json: {id: {casa, spread, total, mlLocal, mlVisita, spLocal, spVisita, mas, menos}} en cuota decimal.
Uso: python lineas_viejas.py"""
import json, os, sys, glob, statistics
from concurrent.futures import ThreadPoolExecutor
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
from descargar import pedir
RAIZ = os.path.join(AQUI, "..")
SAL = os.path.join(RAIZ, "datos", "lineas_viejas.json")


def dec(am):
    try:
        am = float(am)
    except Exception:
        return None
    if am == 0:
        return None
    return round(1 + am / 100, 3) if am > 0 else round(1 + 100 / -am, 3)


def una(gid):
    try:
        o = pedir(f"https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/{gid}/competitions/{gid}/odds?limit=30", 3)
    except Exception:
        return gid, None
    its = [i for i in o.get("items", []) if i.get("spread") is not None and (i.get("homeTeamOdds") or {}).get("moneyLine") and (i.get("awayTeamOdds") or {}).get("moneyLine") and "accuscore" not in (i.get("provider") or {}).get("name", "").lower()]
    if not its:
        return gid, {}
    dk = [i for i in its if (i.get("provider") or {}).get("name") == "DraftKings"]
    i = dk[0] if dk else sorted(its, key=lambda x: x["spread"])[len(its) // 2]
    h, a = i["homeTeamOdds"], i["awayTeamOdds"]
    sp = -abs(i["spread"]) if h.get("favorite") else abs(i["spread"])
    return gid, {"casa": (i.get("provider") or {}).get("name"), "spread": sp, "total": i.get("overUnder"), "mlLocal": dec(h["moneyLine"]), "mlVisita": dec(a["moneyLine"]),
                 "spLocal": dec(h.get("spreadOdds")), "spVisita": dec(a.get("spreadOdds")), "mas": dec(i.get("overOdds")), "menos": dec(i.get("underOdds")), "casas": len(its)}


def main():
    ya = json.load(open(SAL)) if os.path.exists(SAL) else {}
    faltan = []
    for f in glob.glob(os.path.join(RAIZ, "datos", "juegos", "*.jsonl")):
        for l in open(f, encoding="utf-8"):
            j = json.loads(l)
            if not (j.get("linea") or {}).get("mlLocal") and j["id"] not in ya:
                faltan.append(j["id"])
    print("faltan", len(faltan), flush=True)
    with ThreadPoolExecutor(5) as ex:
        for n, (gid, L) in enumerate(ex.map(una, faltan)):
            if L is not None:
                ya[gid] = L
            if n % 400 == 0:
                print("  van", n, flush=True); json.dump(ya, open(SAL, "w"))
    json.dump(ya, open(SAL, "w"), separators=(",", ":"))
    print("listo. con linea:", sum(1 for v in ya.values() if v), "sin linea:", sum(1 for v in ya.values() if not v))


if __name__ == "__main__":
    main()
