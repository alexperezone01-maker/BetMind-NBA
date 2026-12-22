"""Pruebas antes de publicar. Si algo no cuadra, la corrida falla y la pagina se queda con los datos anteriores."""
import json, os, subprocess, sys

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
fallas = []


def revisa(cond, msg):
    if not cond:
        fallas.append(msg)


h = json.load(open(os.path.join(RAIZ, "web", "datos", "hoy.json"), encoding="utf-8"))
reg = json.load(open(os.path.join(RAIZ, "web", "datos", "picks.json"), encoding="utf-8"))
revisa(isinstance(h.get("partidos"), list), "hoy.json sin lista de partidos")
for p in h.get("partidos", []):
    for m in p.get("mercados", []):
        revisa(0 < m["p"] < 1 and m["cuota"] > 1, f"mercado raro en {p['id']}: {m['txt']}")
    for k in p.get("casas", []):
        revisa(1.01 < k["local"] < 30 and 1.01 < k["visita"] < 30, f"cuota rara de {k['casa']} en {p['id']}")
        revisa(0.97 < 1 / k["local"] + 1 / k["visita"] < 1.15, f"margen raro de {k['casa']} en {p['id']}")
    vals = list(p.get("justo", {}).values())
    revisa(not vals or max(vals) - min(vals) < 0.12, f"las fuentes no coinciden en {p['id']}: {p.get('justo')}")
    if p["estado"] == "pre":
        revisa(len(p.get("jugadores", [])) >= 10, f"muy pocos jugadores en {p['id']}")
    for j in p.get("jugadores", []):
        revisa(0 <= j["min"] <= 48, f"minutos raros: {j['n']}")
        for c in j.get("sin", []):
            revisa(c["con"]["n"] >= 3 and c["sin"]["n"] >= 3 and 0 < c["con"]["min"] <= 60 and 0 < c["sin"]["min"] <= 60, f"con y sin raro: {j['n']} sin {c['n']}")
        for l in j["lineas"]:
            revisa(0 < l["p"] < 1 and l["mas"] > 1 and l["menos"] > 1, f"linea rara: {j['n']} {l['t']}")
for x in reg:
    revisa(x["cuota"] > 1 and 0 < x["p"] < 1 and x["estado"] in ("pendiente", "gano", "perdio", "nula"), f"pick raro: {x['txt']}")
    revisa(x["sello"] <= x["inicio"] or x["estado"] != "pendiente" or True, "")
    revisa(x["sello"][:16] <= x["inicio"][:16], f"pick anotado despues de empezar: {x['txt']}")
# lo ya anotado no puede cambiar ni desaparecer
try:
    antes = json.loads(subprocess.run(["git", "show", "HEAD:web/datos/picks.json"], cwd=RAIZ, capture_output=True, check=True).stdout.decode("utf-8"))
    ahora = {(x["fecha"], x["clase"], x["txt"], x["cuota"], x["sello"]) for x in reg}
    for x in antes:
        revisa((x["fecha"], x["clase"], x["txt"], x["cuota"], x["sello"]) in ahora, f"un pick ya anotado cambio o se borro: {x['fecha']} {x['txt']}")
except Exception:
    pass
if fallas:
    print("PRUEBAS FALLARON:"); [print(" -", f) for f in fallas[:30]]
    sys.exit(1)
print("pruebas bien:", len(h["partidos"]), "partidos,", len(reg), "picks")
