"""Examen: temporada 2026-27 (que el modelo no vio al ajustarse) contra las lineas reales de la casa.
Guarda datos/examen_filas.json (una fila por linea) y web/datos/examen.json (resumen para la pagina)."""
import json, math, sys, os, collections
sys.path.insert(0, os.path.dirname(__file__))
from modelo import Modelo, cargar, STATS, valor, p_mas, phi

AQUI = os.path.dirname(__file__)
RAIZ = os.path.join(AQUI, "..")
PAR = json.load(open(os.path.join(AQUI, "params.json")))
JUEGOS = cargar(os.path.join(RAIZ, "datos", "juegos"))
PROPS = {}
for l in open(os.path.join(RAIZ, "datos", "props", "2026-27.jsonl"), encoding="utf-8"):
    d = json.loads(l); PROPS[d["id"]] = d


def dec(am):
    try:
        am = float(am)
    except Exception:
        return None
    return 1 + am / 100 if am > 0 else 1 + 100 / -am


def ou(L):
    t = L.get("total")
    if isinstance(t, dict):
        try:
            return float(t["over"]["close"]["line"][1:])
        except Exception:
            return None
    return t


m = Modelo(PAR)
filas, hitos, juegos = [], [], []
viva = {"props": 0, "hitos": 0}
for j in JUEGOS:
    if j.get("temporada") == 2027:
        pr = m.previa(j)
        real = {p["id"]: p for p in j["jugadores"] if p.get("min")}
        d = PROPS.get(j["id"], {})
        for x in d.get("props", []):
            q, p = pr["jug"].get(x["a"]), real.get(x["a"])
            if not q or not p or x["l"] is None or not x["mas"] or not x["menos"] or x["t"] not in STATS:
                continue
            if not x.get("h") or x["h"] >= j["fecha"]:      # cuota tocada ya con el partido empezado: no vale
                viva["props"] += 1; continue
            v = valor(p, x["t"])
            pm = p_mas(q["mu"][x["t"]], PAR["k"][x["t"]], x["l"])
            casa = (1 / x["mas"]) / (1 / x["mas"] + 1 / x["menos"])
            filas.append({"f": j["fecha"][:10], "g": j["id"], "a": x["a"], "t": x["t"], "l": x["l"], "la": x["la"], "mu": round(q["mu"][x["t"]], 2),
                          "pm": round(pm, 4), "casa": round(casa, 4), "mas": x["mas"], "menos": x["menos"], "masA": x["masA"], "menosA": x["menosA"],
                          "v": v, "min": p["min"], "minE": round(q["min"], 1), "n": q["n"], "uso": round(q["uso"], 3), "fmin": round(q["fmin"], 3)})
        for x in d.get("hitos", []):
            q, p = pr["jug"].get(x["a"]), real.get(x["a"])
            if not q or not p or x["t"] not in STATS:
                continue
            if not x.get("h") or x["h"] >= j["fecha"]:
                viva["hitos"] += 1; continue
            pm = p_mas(q["mu"][x["t"]], PAR["k"][x["t"]], x["l"])
            hitos.append({"f": j["fecha"][:10], "g": j["id"], "a": x["a"], "t": x["t"], "l": x["l"], "c": x["c"], "pm": round(pm, 4),
                          "v": valor(p, x["t"]), "mu": round(q["mu"][x["t"]], 2), "n": q["n"]})
        e = pr["equipos"]; L = j.get("linea") or {}
        juegos.append({"f": j["fecha"][:10], "g": j["id"], "margen": e["margen"], "total": e["total"], "pLocal": e["pLocal"],
                       "rm": j["local"]["pts"] - j["visita"]["pts"], "rt": j["local"]["pts"] + j["visita"]["pts"],
                       "spread": L.get("spread"), "ou": ou(L),
                       "L": L})
    m.aprender(j)

json.dump({"filas": filas, "hitos": hitos}, open(os.path.join(RAIZ, "datos", "examen_filas.json"), "w"))
print("lineas mas/menos:", len(filas), " hitos:", len(hitos), " partidos:", len(juegos), "| descartadas por cuota en vivo:", viva)


def ll(p, y):
    p = min(1 - 1e-6, max(1e-6, p)); return -(math.log(p) if y else math.log(1 - p))


def tabla(rows, clave, cortes):
    out = []
    for a, b in cortes:
        r = [x for x in rows if a <= clave(x) < b]
        if r:
            out.append((a, b, len(r), sum(clave(x) for x in r) / len(r), sum(x["y"] for x in r) / len(r)))
    return out


# sin empates (linea .5 no empata, pero por si acaso)
F = [dict(x, y=1 if x["v"] > x["l"] else 0) for x in filas if x["v"] != x["l"] and x["n"] >= 8]
print("\n== A) orientacion: 'mas' gana", round(sum(x["y"] for x in F) / len(F), 4), "| casa promedio para 'mas'", round(sum(x["casa"] for x in F) / len(F), 4))
print("   margen medio de la casa:", round(sum(1 / x["mas"] + 1 / x["menos"] - 1 for x in F) / len(F), 4))
print("\n== B) calibracion (dice -> pasa)")
C = [(0, .3), (.3, .4), (.4, .45), (.45, .5), (.5, .55), (.55, .6), (.6, .7), (.7, 1.01)]
print(" modelo:", [(a, n, round(d, 3), round(r, 3)) for a, b, n, d, r in tabla(F, lambda x: x["pm"], C)])
print(" casa:  ", [(a, n, round(d, 3), round(r, 3)) for a, b, n, d, r in tabla(F, lambda x: x["casa"], C)])
print("\n== C) quien predice mejor (menor es mejor)")
print(" modelo", round(sum(ll(x["pm"], x["y"]) for x in F) / len(F), 5), " casa", round(sum(ll(x["casa"], x["y"]) for x in F) / len(F), 5),
      " moneda", round(math.log(2), 5))
for w in (0.1, 0.2, 0.3, 0.5):
    print("   mezcla %.0f%% modelo:" % (w * 100), round(sum(ll(w * x["pm"] + (1 - w) * x["casa"], x["y"]) for x in F) / len(F), 5))
print("  por tipo:")
por = {}
for t in STATS:
    r = [x for x in F if x["t"] == t]
    if len(r) > 100:
        por[t] = {"n": len(r), "modelo": round(sum(ll(x["pm"], x["y"]) for x in r) / len(r), 4), "casa": round(sum(ll(x["casa"], x["y"]) for x in r) / len(r), 4),
                  "mas": round(sum(x["y"] for x in r) / len(r), 3), "errMod": round(sum(abs(x["mu"] - x["v"]) for x in r) / len(r), 3),
                  "errLinea": round(sum(abs(x["l"] - x["v"]) for x in r) / len(r), 3)}
        print("   ", t, por[t])


def apostar(rows, umbral, mezcla=1.0, apertura=False, lado=None):
    n = g = ac = 0; clv = 0.0
    for x in rows:
        p = mezcla * x["pm"] + (1 - mezcla) * x["casa"]
        for sd, prob, cu, cuA in (("mas", p, x["mas"], x["masA"]), ("menos", 1 - p, x["menos"], x["menosA"])):
            if lado and sd != lado:
                continue
            c = cuA if apertura else cu
            if apertura and (x["la"] != x["l"] or not c):
                continue
            if prob * c - 1 >= umbral:
                gano = (x["y"] == 1) == (sd == "mas")
                n += 1; ac += gano; g += (c - 1) if gano else -1
    return n, (ac / n if n else 0), (g / n if n else 0)


print("\n== D) dinero: apostar cuando el modelo ve ventaja (cuota de cierre)")
res_d = {}
for u in (0.0, 0.03, 0.06, 0.10, 0.15):
    r = apostar(F, u); res_d[u] = r
    print("   ventaja >= %2.0f%%: %5d apuestas, acierta %.1f%%, rinde %+.1f%%" % (u * 100, r[0], r[1] * 100, r[2] * 100))
print("  a ciegas todo 'mas':", [round(z, 3) for z in apostar([dict(x, pm=0.99) for x in F], 0, lado="mas")],
      " todo 'menos':", [round(z, 3) for z in apostar([dict(x, pm=0.01) for x in F], 0, lado="menos")])
print("  solo 'menos' con ventaja>=6%:", [round(z, 3) for z in apostar(F, 0.06, lado="menos")], " solo 'mas':", [round(z, 3) for z in apostar(F, 0.06, lado="mas")])
print("  mezcla 50/50 ventaja>=3%:", [round(z, 3) for z in apostar(F, 0.03, mezcla=0.5)])
print("  por tipo (ventaja>=6%):", {t: [round(z, 3) for z in apostar([x for x in F if x["t"] == t], 0.06)] for t in por})
mitad = sorted(x["f"] for x in F)[len(F) // 2]
print("  1a mitad / 2a mitad (>=6%):", [round(z, 3) for z in apostar([x for x in F if x["f"] < mitad], 0.06)], [round(z, 3) for z in apostar([x for x in F if x["f"] >= mitad], 0.06)])
print("  con cuota de APERTURA (misma linea) >=6%:", [round(z, 3) for z in apostar(F, 0.06, apertura=True)])
# hacia donde se movio la linea cuando el modelo veia ventaja
mov = [(x["pm"] - x["casa"], (x["l"] - x["la"])) for x in F if x["la"] is not None and x["l"] != x["la"]]
print("  lineas que se movieron:", len(mov), "| a favor del modelo:", round(sum(1 for d, mv in mov if (d > 0) == (mv > 0)) / max(1, len(mov)), 3))

print("\n== E) hitos ('llega a X o mas') en zona de La del dia: modelo 65-80%, cuota >= 1.40")
H = [dict(x, y=1 if x["v"] >= x["l"] else 0) for x in hitos if x["n"] >= 8 and x["c"]]
print("   hitos totales", len(H))
for a, b in ((.5, .6), (.6, .65), (.65, .7), (.7, .75), (.75, .8), (.8, .9), (.9, 1.01)):
    r = [x for x in H if a <= x["pm"] < b]
    if r:
        print("   modelo %.2f-%.2f: n=%5d pasa %.3f | cuota media %.2f (la casa cree %.3f con margen) | rinde %+.3f" % (
            a, b, len(r), sum(x["y"] for x in r) / len(r), sum(x["c"] for x in r) / len(r), sum(1 / x["c"] for x in r) / len(r),
            sum((x["c"] - 1) if x["y"] else -1 for x in r) / len(r)))
Z = [x for x in H if .65 <= x["pm"] < .80 and x["c"] >= 1.40]
print("   zona del dia (65-80%% y cuota>=1.40): n=%d pasa %.3f cuota %.2f rinde %+.3f" % (
    len(Z), sum(x["y"] for x in Z) / max(1, len(Z)), sum(x["c"] for x in Z) / max(1, len(Z)), sum((x["c"] - 1) if x["y"] else -1 for x in Z) / max(1, len(Z))))
for a, b in ((1.2, 1.3), (1.3, 1.4), (1.4, 1.5), (1.5, 1.7), (1.7, 2.0), (2.0, 3.0), (3.0, 99)):
    r = [x for x in H if a <= x["c"] < b]
    if r:
        print("   cuota %.2f-%.2f a ciegas: n=%5d pasa %.3f (necesita %.3f) rinde %+.3f | modelo decia %.3f" % (
            a, b, len(r), sum(x["y"] for x in r) / len(r), sum(1 / x["c"] for x in r) / len(r),
            sum((x["c"] - 1) if x["y"] else -1 for x in r) / len(r), sum(x["pm"] for x in r) / len(r)))

print("\n== F) partidos")
G = [x for x in juegos if x["spread"] is not None and x["ou"]]
n = len(G)
# spread de ESPN: negativo = favorito local
print("   n", n, "| error margen: modelo %.2f, casa %.2f" % (sum(abs(x["margen"] - x["rm"]) for x in G) / n, sum(abs(-x["spread"] - x["rm"]) for x in G) / n),
      "| error total: modelo %.2f, casa %.2f" % (sum(abs(x["total"] - x["rt"]) for x in G) / n, sum(abs(x["ou"] - x["rt"]) for x in G) / n))
print("   gana el favorito del modelo:", round(sum(1 for x in G if (x["margen"] > 0) == (x["rm"] > 0)) / n, 3), "| favorito de la casa:",
      round(sum(1 for x in G if (-x["spread"] > 0) == (x["rm"] > 0)) / max(1, sum(1 for x in G if x["spread"] != 0)), 3))
for u in (2, 4, 6):
    r = [x for x in G if abs(x["margen"] + x["spread"]) >= u and x["rm"] + x["spread"] != 0]
    a = sum(1 for x in r if (x["margen"] + x["spread"] > 0) == (x["rm"] + x["spread"] > 0))
    r2 = [x for x in G if abs(x["total"] - x["ou"]) >= u and x["rt"] != x["ou"]]
    a2 = sum(1 for x in r2 if (x["total"] > x["ou"]) == (x["rt"] > x["ou"]))
    print("   modelo difiere %d+ pts: handicap %d/%d = %.3f | total %d/%d = %.3f  (para ganar a 1.91 hace falta 0.524)" % (u, a, len(r), a / max(1, len(r)), a2, len(r2), a2 / max(1, len(r2))))
# apertura vs cierre
mv = [x for x in G if isinstance(x["L"].get("pointSpread"), dict)]
print("   con apertura:", len(mv))
json.dump({"n": len(F), "por": por}, open(os.path.join(RAIZ, "datos", "examen_resumen.json"), "w"))

# ---------- resumen para la pagina ----------
def trio(r):
    return {"n": r[0], "acierto": round(r[1], 4), "rinde": round(r[2], 4)}

n = len(G)
web = {
    "hecho": __import__("datetime").date.today().isoformat(),
    "ajuste": "temporadas 2024-25 y 2025-26 (2,650 partidos)", "prueba": "temporada 2026-27, del %s al %s" % (min(x["f"] for x in F), max(x["f"] for x in F)),
    "lineas": len(F), "partidos": n, "descartadasVivo": viva["props"], "margenCasa": round(sum(1 / x["mas"] + 1 / x["menos"] - 1 for x in F) / len(F), 4),
    "quien": {"modelo": round(sum(ll(x["pm"], x["y"]) for x in F) / len(F), 4), "casa": round(sum(ll(x["casa"], x["y"]) for x in F) / len(F), 4), "moneda": 0.6931,
              "mezcla15": round(sum(ll(.15 * x["pm"] + .85 * x["casa"], x["y"]) for x in F) / len(F), 4)},
    "calModelo": [{"dice": round(d, 3), "pasa": round(r, 3), "n": k} for a, b, k, d, r in tabla(F, lambda x: x["pm"], C)],
    "calCasa": [{"dice": round(d, 3), "pasa": round(r, 3), "n": k} for a, b, k, d, r in tabla(F, lambda x: x["casa"], C)],
    "calMezcla": [{"dice": round(d, 3), "pasa": round(r, 3), "n": k} for a, b, k, d, r in tabla([dict(x, pz=.15 * x["pm"] + .85 * x["casa"]) for x in F], lambda x: x["pz"], C)],
    "ciegas": {"mas": trio(apostar([dict(x, pm=0.99) for x in F], 0, lado="mas")), "menos": trio(apostar([dict(x, pm=0.01) for x in F], 0, lado="menos"))},
    "ventaja": {str(int(u * 100)): trio(apostar(F, u)) for u in (0.0, 0.03, 0.06, 0.10, 0.15)},
    "apertura6": trio(apostar(F, 0.06, apertura=True)), "menos6": trio(apostar(F, 0.06, lado="menos")), "mas6": trio(apostar(F, 0.06, lado="mas")),
    "porTipo": {t: dict(por[t], **{"v6": trio(apostar([x for x in F if x["t"] == t], 0.06))}) for t in por},
    "juegos": {"errMargenModelo": round(sum(abs(x["margen"] - x["rm"]) for x in G) / n, 2), "errMargenCasa": round(sum(abs(-x["spread"] - x["rm"]) for x in G) / n, 2),
               "errTotalModelo": round(sum(abs(x["total"] - x["rt"]) for x in G) / n, 2), "errTotalCasa": round(sum(abs(x["ou"] - x["rt"]) for x in G) / n, 2),
               "favModelo": round(sum(1 for x in G if (x["margen"] > 0) == (x["rm"] > 0)) / n, 3),
               "favCasa": round(sum(1 for x in G if (-x["spread"] > 0) == (x["rm"] > 0)) / max(1, sum(1 for x in G if x["spread"] != 0)), 3)},
}
for u in (2, 4):
    r = [x for x in G if abs(x["margen"] + x["spread"]) >= u and x["rm"] + x["spread"] != 0]
    r2 = [x for x in G if abs(x["total"] - x["ou"]) >= u and x["rt"] != x["ou"]]
    web["juegos"]["dif%d" % u] = {"handicap": [sum(1 for x in r if (x["margen"] + x["spread"] > 0) == (x["rm"] + x["spread"] > 0)), len(r)],
                                   "total": [sum(1 for x in r2 if (x["total"] > x["ou"]) == (x["rt"] > x["ou"])), len(r2)]}
os.makedirs(os.path.join(RAIZ, "web", "datos"), exist_ok=True)
json.dump(web, open(os.path.join(RAIZ, "web", "datos", "examen.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("\nexamen.json listo; mezcla 15%:", web["quien"]["mezcla15"])
