"""El modelo de BetMind NBA.

Recorre los partidos en orden de fecha. Antes de cada partido hace su pronostico (equipos y
jugadores) SOLO con lo que ya habia pasado; despues aprende del resultado. Asi cada examen es
con partidos que no habia visto.

Equipos:  ataque, defensa (puntos por 100 posesiones) y ritmo, corregidos por rival.
Jugadores: minutos esperados x lo que hace por minuto x rival (por posicion) x ritmo x bajas del equipo.
"""
import json, math, glob, os, collections

EQUIPOS = {str(i) for i in range(1, 31)}      # los 30 de la NBA en ESPN (los mismos de descargar.py)
BASICOS = ["pts", "reb", "ast", "tpm", "rob", "tap", "per"]
COMBOS = {"pra": ("pts", "reb", "ast"), "pr": ("pts", "reb"), "pa": ("pts", "ast"), "ra": ("reb", "ast"), "rt": ("rob", "tap")}
STATS = BASICOS + list(COMBOS)
NOMBRE = {"pts": "puntos", "reb": "rebotes", "ast": "asistencias", "tpm": "triples", "rob": "robos", "tap": "tapones",
          "per": "pérdidas", "pra": "puntos + rebotes + asistencias", "pr": "puntos + rebotes", "pa": "puntos + asistencias",
          "ra": "rebotes + asistencias", "rt": "robos + tapones"}

PARAMS = {
    "gamma": 0.97,      # memoria por partido de lo que hace por minuto
    "k0": 150.0,        # minutos de "prior" (lo normal de su posicion)
    "alfa_min": 0.30,   # que tanto pesa el ultimo partido en los minutos
    "beta": {s: 0.5 for s in STATS},   # cuanto pesa el rival
    "a_min": 0.5,       # reparto de minutos cuando faltan companeros
    "b_uso": 0.3,       # mas tiros/pases cuando faltan companeros
    "alfa_eq": 0.08,    # aprendizaje de equipos
    "local": 2.6,       # ventaja de local en puntos por 100 posesiones
    "b2b": 1.2,         # castigo por jugar dos dias seguidos (pts/100)
    "k": {"pts": 14, "reb": 10, "ast": 9, "tpm": 8, "rob": 12, "tap": 6, "per": 12, "pra": 22, "pr": 18, "pa": 16, "ra": 12, "rt": 10},
    "sd_margen": 13.2, "sd_total": 18.5,
}


def valor(p, s):
    if s in COMBOS:
        return sum((p.get(x) or 0) for x in COMBOS[s])
    return p.get(s) or 0


def grupo(pos):
    pos = (pos or "F").upper()
    return "G" if "G" in pos else ("C" if pos == "C" else "F")


def pareja(x):
    try:
        a, b = str(x).split("-")
        return float(a), float(b)
    except Exception:
        return 0.0, 0.0


def posesiones(e):
    fgm, fga = pareja(e.get("fieldGoalsMade-fieldGoalsAttempted"))
    ftm, fta = pareja(e.get("freeThrowsMade-freeThrowsAttempted"))
    try:
        oreb = float(e.get("offensiveRebounds", 0)); tov = float(e.get("totalTurnovers", e.get("turnovers", 0)))
    except Exception:
        oreb = tov = 0.0
    return fga - oreb + tov + 0.44 * fta


def cargar(carpeta):
    js = []
    for f in sorted(glob.glob(os.path.join(carpeta, "*.jsonl"))):
        for l in open(f, encoding="utf-8"):
            try:
                j = json.loads(l)
            except Exception:
                continue
            if j.get("local", {}).get("pts") and j.get("visita", {}).get("pts") and j.get("jugadores") and {str(j["local"].get("id")), str(j["visita"].get("id"))} <= EQUIPOS:
                js.append(j)              # sin el Juego de Estrellas: sus equipos inventados le cambiaban el equipo a cada jugador
    vistos, out = set(), []
    for j in sorted(js, key=lambda x: x["fecha"]):
        if j["id"] not in vistos:
            vistos.add(j["id"]); out.append(j)
    return out


def nb_cola(mu, k, n):
    """Probabilidad de llegar a n o mas, con media mu y dispersion k (binomial negativa)."""
    if n <= 0:
        return 1.0
    if mu <= 0:
        return 0.0
    p = k / (k + mu)
    logp, logq = math.log(p), math.log(1 - p)
    acum = 0.0
    lg = math.lgamma
    for x in range(int(n)):
        acum += math.exp(lg(x + k) - lg(k) - lg(x + 1) + k * logp + x * logq)
    return max(0.0, min(1.0, 1 - acum))


def nb_logpmf(mu, k, x):
    p = k / (k + mu)
    return math.lgamma(x + k) - math.lgamma(k) - math.lgamma(x + 1) + k * math.log(p) + x * math.log(1 - p)


def phi(z):
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


class Modelo:
    def __init__(self, params=None):
        self.P = json.loads(json.dumps(PARAMS))
        if params:
            for a, b in params.items():
                if isinstance(b, dict):
                    self.P.setdefault(a, {}).update(b)
                else:
                    self.P[a] = b
        self.eq = {}           # equipo -> {O, D, R, n, ultimo, plantel{jug: partidosSinVerlo}}
        self.liga = {"O": 114.0, "R": 99.0}
        self.jug = {}          # jugador -> estado
        self.lpos = {g: {"den": 1.0, **{s: 0.0 for s in STATS}} for g in "GFC"}       # liga por posicion
        self.rival = {}        # equipo -> grupo -> lo que permite
        self.temporada = None
        self.nombres = {}

    # ---------- equipos ----------
    def _eq(self, t):
        if t not in self.eq:
            self.eq[t] = {"O": self.liga["O"], "D": self.liga["O"], "R": self.liga["R"], "n": 0, "ultimo": None, "plantel": {}}
        return self.eq[t]

    def _dias(self, t, fecha):
        u = self._eq(t)["ultimo"]
        if not u:
            return 9
        return (_dia(fecha) - _dia(u)).days

    def previa_equipos(self, loc, vis, fecha):
        P = self.P
        a, b = self._eq(loc), self._eq(vis)
        ritmo = a["R"] + b["R"] - self.liga["R"]
        el = a["O"] + b["D"] - self.liga["O"] + P["local"] / 2
        ev = b["O"] + a["D"] - self.liga["O"] - P["local"] / 2
        if self._dias(loc, fecha) <= 1:
            el -= P["b2b"]
        if self._dias(vis, fecha) <= 1:
            ev -= P["b2b"]
        pl, pv = ritmo * el / 100, ritmo * ev / 100
        return {"ritmo": ritmo, "ptsLocal": pl, "ptsVisita": pv, "margen": pl - pv, "total": pl + pv,
                "pLocal": phi((pl - pv) / P["sd_margen"])}

    # ---------- jugadores ----------
    def _lrate(self, g, s):
        d = self.lpos[g]
        return d[s] / d["den"] if d["den"] > 50 else {"pts": .45, "reb": .18, "ast": .1, "tpm": .05, "rob": .03, "tap": .02, "per": .055,
                                                         "pra": .73, "pr": .63, "pa": .55, "ra": .28, "rt": .05}[s]

    def _tasa(self, e, s):
        return (e["num"][s] + self.P["k0"] * self._lrate(e["g"], s)) / (e["den"] + self.P["k0"])

    def esperados(self, t, hasta=8):
        """Jugadores que el equipo ha usado en sus ultimos partidos."""
        return [pid for pid, falta in self._eq(t)["plantel"].items() if falta <= hasta and pid in self.jug and self.jug[pid]["eq"] == t]

    def previa_jugadores(self, t, rival, fuera, pe, es_local):
        """fuera: ids de jugadores del equipo que NO juegan. Devuelve {id: {min, mu{stat}}}

        Bajas: si falta alguien que venia jugando, sus minutos y tiros se reparten. Pero si ya lleva
        varios partidos fuera, los companeros ya traen ese cambio en sus numeros, asi que solo cuenta
        la parte "nueva". Igual al reves cuando alguien regresa."""
        P = self.P
        plantel = self._eq(t)["plantel"]
        rot = self.esperados(t)
        am = P["alfa_min"]
        neto_min = neto_pts = tot_pts = 0.0
        for pid in rot:
            e = self.jug[pid]
            apo = e["m"] * self._tasa(e, "pts")
            f = plantel[pid]
            if pid not in fuera:
                tot_pts += apo
            if e["m"] < 12:
                continue
            if pid in fuera:
                w = (1 - am) ** f
                neto_min += w * e["m"]; neto_pts += w * apo
            elif f > 0:
                w = 1 - (1 - am) ** f
                neto_min -= w * e["m"]; neto_pts -= w * apo
        uso = max(-0.3, min(0.4, neto_pts / tot_pts)) if tot_pts > 0 else 0.0
        fmin = max(0.8, min(1.3, 1 + P["a_min"] * neto_min / 200.0))
        ritmo_eq = self._eq(t)["R"]
        fr = pe["ritmo"] / ritmo_eq if ritmo_eq > 0 else 1.0
        out = {}
        for pid in rot:
            if pid in fuera:
                continue
            e = self.jug[pid]
            m = min(e["m"] * fmin, max(e["m"], 39.0)) if e["m"] >= 10 else e["m"]
            mu = {}
            for s in STATS:
                r = self._tasa(e, s)
                L = self._lrate(e["g"], s)
                rv = self.rival.get(rival, {}).get(e["g"])
                if rv and L > 0:
                    perm = (rv[s] + 1500 * L) / (rv["den"] + 1500)
                    r *= (perm / L) ** P["beta"][s]
                if s in ("pts", "tpm", "ast", "pra", "pr", "pa"):
                    r *= 1 + P["b_uso"] * uso
                mu[s] = max(0.01, m * r * fr)
            out[pid] = {"min": m, "mu": mu, "n": e["n"], "g": e["g"], "falta": plantel[pid], "fmin": fmin, "uso": uso}
        return out

    def previa(self, j, fuera_real=True):
        """Pronostico de un partido ya jugado, usando solo lo anterior. fuera = los que de verdad no jugaron."""
        loc, vis = j["local"]["id"], j["visita"]["id"]
        pe = self.previa_equipos(loc, vis, j["fecha"])
        jugaron = {p["id"] for p in j["jugadores"] if p.get("min")}
        res = {"equipos": pe, "jug": {}}
        for t, r, esl in ((loc, vis, True), (vis, loc, False)):
            fuera = {pid for pid in self.esperados(t) if pid not in jugaron}
            res["jug"].update(self.previa_jugadores(t, r, fuera, pe, esl))
        return res

    # ---------- aprender ----------
    def aprender(self, j):
        P = self.P
        temp = j.get("temporada")
        if self.temporada is not None and temp != self.temporada:
            for e in self.eq.values():       # temporada nueva: los equipos regresan a la mitad
                e["O"] = self.liga["O"] + 0.5 * (e["O"] - self.liga["O"]); e["D"] = self.liga["O"] + 0.5 * (e["D"] - self.liga["O"])
                e["R"] = self.liga["R"] + 0.7 * (e["R"] - self.liga["R"]); e["plantel"] = {}
            for e in self.jug.values():
                e["den"] *= 0.6
                for s in STATS:
                    e["num"][s] *= 0.6
        self.temporada = temp
        loc, vis = j["local"]["id"], j["visita"]["id"]
        a, b = self._eq(loc), self._eq(vis)
        pos = [posesiones(j["equipos"].get(loc, {})), posesiones(j["equipos"].get(vis, {}))]
        pos = sum(pos) / 2 if min(pos) > 60 else None
        if pos:
            ol, ov = 100 * j["local"]["pts"] / pos, 100 * j["visita"]["pts"] / pos
            # quitar tiempo extra del ritmo: ritmo por 48 minutos
            ot = max(0, len(j["local"].get("cuartos") or []) - 4)
            r48 = pos * 48 / (48 + 5 * ot)
            al = P["alfa_eq"]
            eol = a["O"] + b["D"] - self.liga["O"] + P["local"] / 2
            eov = b["O"] + a["D"] - self.liga["O"] - P["local"] / 2
            er = a["R"] + b["R"] - self.liga["R"]
            a["O"] += al * (ol - eol); b["D"] += al * (ol - eol)
            b["O"] += al * (ov - eov); a["D"] += al * (ov - eov)
            a["R"] += al * (r48 - er); b["R"] += al * (r48 - er)
            self.liga["O"] += 0.01 * ((ol + ov) / 2 - self.liga["O"]); self.liga["R"] += 0.01 * (r48 - self.liga["R"])
        for t in (loc, vis):
            e = self._eq(t); e["n"] += 1; e["ultimo"] = j["fecha"]
            for pid in list(e["plantel"]):
                e["plantel"][pid] += 1
                if e["plantel"][pid] > 12:
                    del e["plantel"][pid]
        g = P["gamma"]
        for p in j["jugadores"]:
            m = p.get("min")
            if not m:
                continue
            pid, t = p["id"], p["eq"]
            self.nombres[pid] = p.get("n")
            if pid not in self.jug:
                self.jug[pid] = {"m": float(m), "den": 0.0, "num": {s: 0.0 for s in STATS}, "n": 0, "g": grupo(p.get("pos")), "eq": t,
                                 "tit": 0.0, "hist": []}
            e = self.jug[pid]
            e["g"] = grupo(p.get("pos")) if p.get("pos") else e["g"]
            e["eq"] = t
            am = P["alfa_min"] if e["n"] >= 3 else 0.5
            e["m"] += am * (m - e["m"])
            e["den"] = g * e["den"] + m
            fila = {}
            for s in STATS:
                v = valor(p, s); fila[s] = v
                e["num"][s] = g * e["num"][s] + v
            e["tit"] += 0.3 * ((1.0 if p.get("tit") else 0.0) - e["tit"])
            e["n"] += 1
            e["hist"].append((j["fecha"][:10], m, fila, loc == t, vis if loc == t else loc))
            if len(e["hist"]) > 25:
                e["hist"].pop(0)
            self._eq(t)["plantel"][pid] = 0
            # liga por posicion y lo que permite el rival
            riv = vis if t == loc else loc
            L = self.lpos[e["g"]]; L["den"] = 0.9995 * L["den"] + m
            R = self.rival.setdefault(riv, {}).setdefault(e["g"], {"den": 0.0, **{s: 0.0 for s in STATS}})
            R["den"] = 0.998 * R["den"] + m
            for s in STATS:
                L[s] = 0.9995 * L[s] + fila[s]
                R[s] = 0.998 * R[s] + fila[s]


def _dia(f):
    import datetime as dt
    # la fecha viene en UTC; un partido de las 7 pm del este cae al dia siguiente en UTC
    d = dt.datetime.fromisoformat(f.replace("Z", "+00:00")) - dt.timedelta(hours=10)
    return d.date()


def p_mas(mu, k, linea):
    """Probabilidad de 'mas de linea' (linea .5) o de llegar a linea (entera, tipo 15+)."""
    n = math.floor(linea) + 1 if abs(linea - round(linea)) > 1e-9 else int(round(linea))
    return nb_cola(mu, k, n)
