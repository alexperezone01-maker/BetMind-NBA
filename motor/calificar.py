"""Califica los picks pendientes con los resultados ya descargados. No cambia cuota ni texto: solo el estado."""
import json, os, sys, glob
sys.path.insert(0, os.path.dirname(__file__))
from modelo import valor

RAIZ = os.path.join(os.path.dirname(__file__), "..")


def calificar():
    ruta = os.path.join(RAIZ, "web", "datos", "picks.json")
    if not os.path.exists(ruta):
        return 0
    reg = json.load(open(ruta, encoding="utf-8"))
    pend = {x["partido"] for x in reg if x["estado"] == "pendiente"}
    if not pend:
        return 0
    J = {}
    for f in glob.glob(os.path.join(RAIZ, "datos", "juegos", "*.jsonl")):
        for l in open(f, encoding="utf-8"):
            if l[:40].split('"')[3] in pend:
                j = json.loads(l); J[j["id"]] = j
    n = 0
    for x in reg:
        j = J.get(x["partido"])
        if x["estado"] != "pendiente" or not j:
            continue
        lado, lin = x.get("lado"), x.get("linea")
        if x.get("quien"):
            p = next((p for p in j["jugadores"] if p["id"] == x["quien"]), None)
            if not p or not p.get("jugo"):
                x["estado"] = "nula"; x["real"] = None
            else:
                v = valor(p, x["tipo"]); x["real"] = v
                ok = v > lin if lado == "mas" else v < lin if lado == "menos" else v >= lin
                x["estado"] = "gano" if ok else "perdio"
                x["minReal"] = p.get("min")
                if not ok:              # la revision: fallo por jugar bastante menos de lo esperado, o con sus minutos
                    x["rev"] = "min" if x.get("minE") and (p.get("min") or 0) < 0.8 * x["minE"] else "juego"
        else:
            rm = j["local"]["pts"] - j["visita"]["pts"]; tot = j["local"]["pts"] + j["visita"]["pts"]
            x["real"] = f'{j["visita"]["pts"]}-{j["local"]["pts"]}'
            d = {"ml_local": rm, "ml_visita": -rm, "sp_local": rm + (lin or 0), "sp_visita": -(rm + (lin or 0)),
                 "mas": tot - (lin or 0), "menos": (lin or 0) - tot}.get(lado)
            x["estado"] = "nula" if d is None or d == 0 else "gano" if d > 0 else "perdio"
        x["revisada"] = True
        n += 1
    json.dump(reg, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    return n


if __name__ == "__main__":
    print("picks calificados:", calificar())
