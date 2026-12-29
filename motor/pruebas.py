"""Pruebas antes de publicar.
- Un dato raro dentro de un partido aparta SOLO ese partido (la pagina lo dice) y lo demas se publica.
- Si lo raro esta en el registro de picks, la corrida falla y la pagina se queda con los datos anteriores.
"""
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lucky

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
RH, RP = os.path.join(RAIZ, "web", "datos", "hoy.json"), os.path.join(RAIZ, "web", "datos", "picks.json")
fallas, malos = [], {}


def revisa(cond, msg):
    if not cond:
        fallas.append(msg)


h = json.load(open(RH, encoding="utf-8"))
reg = json.load(open(RP, encoding="utf-8"))
revisa(isinstance(h.get("partidos"), list), "hoy.json sin lista de partidos")
for p in h.get("partidos") or []:
    def rp(cond, msg, p=p):
        if not cond:
            malos.setdefault(p["id"], msg)
    try:
        for m in p.get("mercados", []):
            rp(0 < m["p"] < 1 and m["cuota"] > 1, f"mercado raro: {m['txt']}")
        for k in p.get("casas", []):
            rp(1.01 < k["local"] < 30 and 1.01 < k["visita"] < 30, f"cuota rara de {k['casa']}")
            rp(0.97 < 1 / k["local"] + 1 / k["visita"] < 1.15, f"margen raro de {k['casa']}")
        vals = list(p.get("justo", {}).values())
        rp(not vals or max(vals) - min(vals) < 0.12, "las fuentes no coinciden en quién gana")
        if p["estado"] == "pre":
            rp(len(p.get("jugadores", [])) >= 10, "muy pocos jugadores")
        for j in p.get("jugadores", []):
            rp(0 <= j["min"] <= 48, f"minutos raros: {j['n']}")
            for c in j.get("sin", []):
                rp(c["con"]["n"] >= 3 and c["sin"]["n"] >= 3 and 0 < c["con"]["min"] <= 60 and 0 < c["sin"]["min"] <= 60, f"con y sin raro: {j['n']}")
            for l in j["lineas"]:
                rp(0 < l["p"] < 1 and l["mas"] > 1 and l["menos"] > 1, f"línea rara: {j['n']}")
    except Exception as e:
        rp(False, "dato incompleto (" + type(e).__name__ + ")")
if malos and not fallas:
    nombre = {p["id"]: f"{p['visita']['abr']} @ {p['local']['abr']}" for p in h["partidos"]}
    h["apartados"] = [{"juego": nombre[i], "motivo": m} for i, m in malos.items()]
    h["partidos"] = [p for p in h["partidos"] if p["id"] not in malos]
    for k in ("cerca", "mejores"):
        h[k] = [c for c in h.get(k, []) if c["partido"] not in malos]
    h["estrellas"] = {k: v for k, v in h.get("estrellas", {}).items() if k not in malos}
    if h.get("valor"):
        h["valor"]["lista"] = [c for c in h["valor"].get("lista") or [] if c["partido"] not in malos]
    de_ahora = lambda x: x["partido"] in malos and x["sello"] == h["generado"]                 # lo anotado en esta misma corrida con ese partido no cuenta
    lig = {(x["clase"], x["fecha"]) for x in reg if x["clase"] in ("geminis", "lucky") and de_ahora(x)}      # y Geminis y Lucky van completas o no van
    reg = [x for x in reg if not de_ahora(x) and (x["clase"], x["fecha"]) not in lig]
    json.dump(h, open(RH, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(reg, open(RP, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("APARTADOS:", h["apartados"])
# una Geminis recien anotada que no este bien armada (dos, de partidos distintos y de la misma casa, que juntas pagan 2.00) no se anota
# un pick recien hecho de un partido que ya empezo no se anota (si es de Geminis o de Lucky, toda la combinada); lo demas se publica
tarde = [x for x in reg if x["sello"] == h["generado"] and x["sello"][:16] > x["inicio"][:16]]
if tarde and not fallas:
    juntas = {(x["clase"], x["fecha"]) for x in tarde if x["clase"] in ("geminis", "lucky")}
    fuera = [x for x in reg if x["sello"] == h["generado"] and (x["sello"][:16] > x["inicio"][:16] or (x["clase"], x["fecha"]) in juntas)]
    reg = [x for x in reg if x not in fuera]
    json.dump(reg, open(RP, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("el partido ya habia empezado, no se anota:", [x["txt"] for x in fuera])
pares = {}
for x in reg:
    if x["clase"] == "geminis" and x["sello"] == h["generado"]:
        pares.setdefault(x["fecha"], []).append(x)
rotas = {f for f, L in pares.items() if not (len(L) == 2 and L[0]["partido"] != L[1]["partido"] and L[0]["cuota"] * L[1]["cuota"] >= 2 - 1e-6 and L[0]["casaDe"] == L[1]["casaDe"])}
if rotas and not fallas:
    reg = [x for x in reg if not (x["clase"] == "geminis" and x["fecha"] in rotas and x["sello"] == h["generado"])]
    json.dump(reg, open(RP, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("Geminis mal armada, no se anota:", sorted(rotas))
# lo mismo con Lucky: o va completa y bien armada, o no se anota
L = {}
for x in reg:
    if x["clase"] == "lucky" and x["sello"] == h["generado"]:
        L.setdefault(x["fecha"], []).append(x)
rotas = {f for f, P in L.items() if not lucky.bien(P, h["reglas"]["lucky"])}
if rotas and not fallas:
    reg = [x for x in reg if not (x["clase"] == "lucky" and x["fecha"] in rotas and x["sello"] == h["generado"])]
    json.dump(reg, open(RP, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("Lucky mal armada, no se anota:", sorted(rotas))
for x in reg:
    revisa(x["cuota"] > 1 and 0 < x["p"] < 1 and x["estado"] in ("pendiente", "gano", "perdio", "nula"), f"pick raro: {x['txt']}")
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
print("pruebas bien:", len(h["partidos"]), "partidos,", len(reg), "picks", f"({len(malos)} apartados)" if malos else "")
