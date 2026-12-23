"""Desde cuando esta abierta cada linea de jugador.

Una linea solo es "recien abierta" si la vuelta anterior ya se habia mirado ese partido y todavia no estaba. Por eso el archivo de cada dia
(datos/aperturas/AAAA-MM-DD.json) guarda, en "_visto", cuando se miro por ultima vez cada partido, y las lineas del siguiente dia con partidos se
empiezan a mirar desde que el dia de hoy va terminando, no hasta que se empieza a trabajar ese dia.

Uso:  python aperturas.py AAAA-MM-DD      (solo mira y anota las horas: no calcula ni saca picks)
"""
import datetime as dt, json, os, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
NUNCA = "2000-01-01T00:00Z"           # no se sabe desde cuando: nunca cuenta como recien abierta


def ruta(fecha):
    return os.path.join(RAIZ, "datos", "aperturas", fecha + ".json")


def lee(fecha):
    r = ruta(fecha)
    os.makedirs(os.path.dirname(r), exist_ok=True)
    try:
        A = json.load(open(r, encoding="utf-8")) if os.path.exists(r) else {}
    except Exception:
        A = {}                        # un archivo a medias no detiene nada: se empieza otra vez y esas lineas no cuentan como recien abiertas
    A.setdefault("_visto", {})
    return A


def guarda(fecha, A):
    json.dump(A, open(ruta(fecha), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def anota(A, ev, pr, ahora):
    """Guarda la primera foto del partido y desde cuando pudo estar abierta cada linea: lo mas temprano posible es la vuelta anterior en que se miro."""
    antes = A["_visto"].get(ev) or NUNCA
    A["_visto"][ev] = ahora
    if not pr.get("props"):
        return
    lin = A.setdefault(ev, dict(pr, visto=ahora)).setdefault("lin", {})
    for x in pr["props"]:
        lin.setdefault(f'{x["a"]}|{x["t"]}', antes)


def desde(A, ev, pid, t):
    """-> desde cuando esta abierta esa linea (la hora mas temprana posible)"""
    return (A.get(ev) or {}).get("lin", {}).get(f"{pid}|{t}") or NUNCA


def main():
    from descargar import pedir, BASE
    from descargar_props import props_de
    fecha, ahora = sys.argv[1], dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    evs = [e["id"] for e in pedir(f"{BASE}/scoreboard?dates={fecha.replace('-', '')}&limit=50").get("events", []) if e["status"]["type"]["state"] == "pre"]

    def uno(i):
        try:
            return i, props_de(i)
        except Exception:
            return i, None            # si no contesto, no se anota que se miro
    A = lee(fecha)
    with ThreadPoolExecutor(3) as ex:
        for i, pr in ex.map(uno, evs):
            if pr is not None:
                anota(A, i, pr, ahora)
    guarda(fecha, A)
    print("lineas del", fecha + ":", {i[-3:]: len((A.get(i) or {}).get("lin", {})) for i in evs}, flush=True)


if __name__ == "__main__":
    main()
