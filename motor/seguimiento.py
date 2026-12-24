"""Que vale hoy un pick ya anotado, aunque la casa haya movido su linea.

Una de cada cinco lineas de jugador se mueve entre la noche y la manana (medido el 23-dic-2026: 124 de 594). Cuando «menos de 21.5» pasa a
«menos de 22.5», el pick ya no se encuentra en la lista de la casa. Antes su seguimiento se quedaba congelado ahi: ni «se enfrio», ni precio de
cierre bueno. Aqui se toma la linea que la casa tiene ahora y se calcula que probabilidad le da a la linea del pick.

Tambien dice en que vuelta le toca a cada cosa cuando no hay nada nuevo que mirar (hace_falta).
"""
import datetime as dt, math, statistics
from modelo import p_mas

N01 = statistics.NormalDist()
SD_CASA = {"total": 17.5, "margen": 13.6}        # cuanto falla la linea de cierre de la casa: 6 temporadas, 6,957 partidos


def mu_de_casa(p_obj, k, linea):
    """La media que haria que 'mas de linea' tenga la probabilidad que le da la casa."""
    lo, hi = 0.05, 120.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if p_mas(mid, k, linea) < p_obj:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def es_banca(tit):
    """casi nunca abre: menos de 35% de sus ultimos partidos (los recientes pesan mas), con dos decimales, como lo ensena la pagina"""
    return tit is not None and round(tit, 2) <= 0.35


def k_escalon(PAR, t, n, linea, banca=False):
    """Con que dispersion se pasa de la linea de la casa a «n o mas». Arriba de la linea manda k_forma. Abajo, k_casa por «abajo»: el numero que
    aprende el entrenamiento de cada lunes (1 = la cuenta con la que empezo la pagina; mas grande = la casa sabe mas y los porcentajes altos suben).
    Los jugadores de banca tienen el suyo, «abajoBanca»: entraban 4 puntos menos de lo que se decia (24-dic-2026). Mientras no lo haya, usan «abajo»."""
    k = PAR["k"][t]
    return (PAR.get("k_forma") or {}).get(t, k) if n > linea else (PAR.get("k_casa") or PAR["k"]).get(t, k) * (PAR.get("abajoBanca") if banca and PAR.get("abajoBanca") else PAR.get("abajo", 1.0))


def k_anotada(x, linea, k, kf):
    """La dispersion con la que se anoto este pick. Desde la forma 3 la trae guardada; en los de antes se deduce. Asi, cuando el modelo aprende
    algo, lo que se compara en un pick viejo es cuanto se movio el mercado y no el cambio de nuestra cuenta."""
    return x["k"] if x.get("k") else kf if x.get("forma") == 2 and x["linea"] > linea else k


def calibra(t, p, cal):
    """la correccion que aprendio el simulador de temporadas (simula.py): si cuando el modelo dice 70% pasa 67%, aqui se arregla"""
    c = cal.get(t)
    if not c:
        return p
    p = min(0.999, max(0.001, p))
    return 1 / (1 + math.exp(-(c[0] + c[1] * math.log(p / (1 - p)))))


def _dentro(p):
    return min(0.999, max(0.001, p))


def _sin_margen(a, b):
    return (1 / a) / (1 / a + 1 / b)


def _precio(p, cuota, p_linea):
    """lo que pagaria la casa por algo con probabilidad p, cobrando lo mismo que cobra en su linea de ahora"""
    return round(max(1.01, 1 / (_dentro(p) * max(1.0, (1 / cuota) / _dentro(p_linea)))), 3)


def _su_linea(x, P):
    """-> (el jugador del pick en la lista de ahora, la linea que tiene hoy la casa para ese tipo). None donde no hay."""
    j = next((j for j in P.get("jugadores") or [] if j["id"] == x["quien"]), None)
    return j, next((l for l in (j or {}).get("lineas") or [] if l["t"] == x["tipo"]), None)


def casa_escalon(x, b, k_de, kf_de):
    """Lo que el mercado le da hoy al «n o mas» de este pick. b: la linea que tiene ahora la casa para ese jugador y ese tipo."""
    kk = k_anotada(x, b["l"], k_de[x["tipo"]], kf_de.get(x["tipo"], k_de[x["tipo"]]))
    return p_mas(mu_de_casa(b["casa"], kk, b["l"]), kk, x["linea"])


def ahora_vale(x, P, k_de, kf_de):
    """x: un pick anotado; P: su partido recien calculado. -> {"p", "precio", "linea", "cuota", "igual"} o None si la casa ya no publica nada de eso.
    p: lo que el mercado le da hoy a ESE pick. precio: lo que pagaria hoy (exacto si la linea es la misma; si no, calculado).
    linea y cuota: la linea de ahora y lo que paga el mismo lado en ella (en «8 o mas» no hay: ese escalon ya no se publica)."""
    lado, lin = x.get("lado"), x.get("linea")
    if lin is None:
        return None
    if x.get("quien"):
        j, b = _su_linea(x, P)
        if not b or lado not in ("mas", "menos", "llega"):
            return None
        if lado == "llega":
            p = casa_escalon(x, b, k_de, kf_de)
            h = next((h for h in j.get("hitos") or [] if h["t"] == x["tipo"] and h["l"] == lin), None)
            if h and not h.get("raro"):
                return {"p": round(p, 3), "precio": h["c"], "linea": lin, "cuota": h["c"], "igual": True}
            cobra = [(1 / h["c"]) / _dentro(h["casa"]) for h in j.get("hitos") or [] if h["t"] == x["tipo"] and not h.get("raro")]
            m = max(1.0, statistics.median(cobra)) if cobra else 1.06
            return {"p": round(p, 3), "precio": round(max(1.01, 1 / (_dentro(p) * m)), 3), "linea": None, "cuota": None, "igual": False}
        cuota, p_lado = (b["mas"], b["casa"]) if lado == "mas" else (b["menos"], 1 - b["casa"])
        if b["l"] == lin:
            return {"p": round(p_lado, 3), "precio": cuota, "linea": lin, "cuota": cuota, "igual": True}
        k = x.get("k") or k_de[x["tipo"]]
        q = p_mas(mu_de_casa(b["casa"], k, b["l"]), k, lin)
        p = q if lado == "mas" else 1 - q
        return {"p": round(p, 3), "precio": _precio(p, cuota, p_lado), "linea": b["l"], "cuota": cuota, "igual": False}
    L = P.get("linea") or {}
    if lado in ("mas", "menos") and L.get("total") and L.get("mas") and L.get("menos"):
        a = _sin_margen(L["mas"], L["menos"]); ahora = L["total"]
        q = N01.cdf(N01.inv_cdf(_dentro(a)) + (ahora - lin) / SD_CASA["total"])          # P(mas de la linea del pick)
        p, cuota, p_lado = (q, L["mas"], a) if lado == "mas" else (1 - q, L["menos"], 1 - a)
    elif lado in ("sp_local", "sp_visita") and L.get("spread") is not None and L.get("spLocal") and L.get("spVisita"):
        a = _sin_margen(L["spLocal"], L["spVisita"]); ahora = L["spread"]                # la linea se guarda siempre como la del local
        q = N01.cdf(N01.inv_cdf(_dentro(a)) + (lin - ahora) / SD_CASA["margen"])         # P(el local cubre la linea del pick)
        p, cuota, p_lado = (q, L["spLocal"], a) if lado == "sp_local" else (1 - q, L["spVisita"], 1 - a)
    else:
        return None
    igual = ahora == lin
    return {"p": round(p_lado if igual else p, 3), "precio": cuota if igual else _precio(p, cuota, p_lado), "linea": ahora, "cuota": cuota, "igual": igual}


def sigue(x, c, P, ahora, k_de, kf_de, x1visto=None):
    """Pone al dia el seguimiento de un pick por jugarse. c: la misma opcion en la lista de ahora, si la hay. Lo anotado (cuota, linea, hora) no se toca."""
    casa_x = (x.get("casaDe") or "DraftKings").replace(" (referencia)", "")
    for k_ in ("minE", "mu"):                        # para la revision de despues del partido
        if c and x.get(k_) is None and c.get(k_) is not None:
            x[k_] = c[k_]
    if c:                                            # la casa la sigue teniendo tal cual
        pr = c.get("precios") or {c.get("casaDe", "DraftKings"): c["cuota"]}      # cada pick se compara con su misma casa; lo que paga 1xBet va aparte
        for k_ in ("otra", "lineaHoy", "cuotaHoy", "est"):
            x.pop(k_, None)
        if pr.get("1xBet"):
            x["otra"] = {"casa": "1xBet", "cuota": pr["1xBet"], "visto": x1visto}
        x["precios"] = pr
        b = _su_linea(x, P)[1] if x.get("lado") == "llega" and x.get("quien") else None      # los «n o mas» se miden con la cuenta con la que se anotaron
        x["cierre"], x["cierreP"], x["cierreVisto"] = pr.get(casa_x, x.get("cierre")), round(casa_escalon(x, b, k_de, kf_de), 3) if b else c["casa"], ahora
        return True
    v = ahora_vale(x, P, k_de, kf_de)
    if not v:
        return False                                 # la casa no publica nada de esto: se queda lo ultimo que se vio, con su hora
    x["cierre"], x["cierreP"], x["cierreVisto"] = v["precio"], v["p"], ahora
    for k_ in ("otra", "lineaHoy", "cuotaHoy", "est"):
        x.pop(k_, None)
    if v["igual"]:
        x["precios"] = {casa_x: v["precio"]}
    else:                                            # eso ya no se vende: los precios de antes no sirven y el de ahora es calculado (est)
        x.pop("precios", None)
        x["est"] = True
        for k_, k in (("lineaHoy", "linea"), ("cuotaHoy", "cuota")):
            if v[k] is not None:
                x[k_] = v[k]
    return True


# ---- cada cuanto vale la pena actualizar
def hace_falta(ahora, hoy, picks, corridas):
    """-> (si, por que). Con partidos cerca, picks por calificar o lineas por abrir se actualiza en cada vuelta (20 minutos). Si no hay nada
    nuevo que mirar, cada 40 minutos de dia y cada hora de noche: asi el repo crece menos y, si un dia es privado, gasta menos minutos."""
    f = lambda s: dt.datetime.strptime(s[:16], "%Y-%m-%dT%H:%M").replace(tzinfo=dt.timezone.utc)
    try:
        ult = max((f(c["t"]) for c in corridas), default=None)
        if not ult or not hoy or not hoy.get("partidos"):
            return True, "no hay de donde partir"
        van = (ahora - ult).total_seconds() / 60
        if van < 0 or van >= 55:
            return True, "ya va una hora"
        if not corridas[-1].get("bien", True):
            return True, "la anterior fallo"
        for x in picks:
            if x["estado"] == "pendiente" and f(x["inicio"]) <= ahora + dt.timedelta(minutes=10):
                return True, "hay picks en juego o por calificar"
        por_jugar = [f(p["inicio"]) for p in hoy["partidos"] if p.get("estado") == "pre" and not p.get("caido")]
        if not por_jugar or any(p.get("estado") == "in" for p in hoy["partidos"]):
            return True, "el dia va terminando"
        falta = min(por_jugar) - ahora
        if falta <= dt.timedelta(hours=4):
            return True, "faltan menos de 4 horas para el primer partido"
        e = hoy.get("espera") or {}
        if e.get("con", 0) < e.get("de", 0) and falta <= dt.timedelta(hours=30):      # antes de eso la casa no abre lineas de jugadores
            return True, "faltan lineas por abrir"
        de_dia = 14 <= ahora.hour                    # de 8 a.m. a 6 p.m. de Mexico: cada 40 minutos
        return (van >= 35, "de dia, cada 40 minutos") if de_dia else (False, "de noche, cada hora")
    except Exception as ex:                          # ante la duda, se actualiza
        return True, "no se pudo revisar: " + type(ex).__name__
