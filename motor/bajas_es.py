"""Las bajas, en espanol. ESPN las escribe en ingles; aqui se saca la parte del cuerpo y que tan seguro es que juegue.
Solo traduce lo que reconoce: si no reconoce nada, se queda con el estado ("Fuera" o "En duda") y la nota original aparte."""
import datetime as dt, re

PARTES = [("lower back", "espalda baja"), ("hip flexor", "flexor de la cadera"), ("achilles", "tendón de Aquiles"), ("hamstring", "isquiotibial"),
          ("quadriceps", "cuádriceps"), ("quad", "cuádriceps"), ("adductor", "aductor"), ("abductor", "abductor"), ("groin", "ingle"), ("oblique", "oblicuo"),
          ("abdominal", "abdomen"), ("abdomen", "abdomen"), ("pectoral", "pectoral"), ("lumbar", "espalda baja"), ("rotator cuff", "hombro"), ("collarbone", "clavícula"), ("clavicle", "clavícula"),
          ("fibula", "peroné"), ("tibia", "tibia"), ("sternum", "esternón"), ("facial", "cara"), ("meniscus", "menisco"), ("patella", "rótula"), ("acl", "ligamento cruzado"), ("mcl", "ligamento de la rodilla"),
          ("plantar", "fascia plantar"), ("knee", "rodilla"), ("ankle", "tobillo"), ("calf", "pantorrilla"), ("shin", "espinilla"), ("thigh", "muslo"), ("heel", "talón"),
          ("toe", "dedo del pie"), ("foot", "pie"), ("leg", "pierna"), ("hip", "cadera"), ("pelvis", "pelvis"), ("glute", "glúteo"), ("back", "espalda"), ("spine", "columna"),
          ("neck", "cuello"), ("shoulder", "hombro"), ("elbow", "codo"), ("wrist", "muñeca"), ("thumb", "pulgar"), ("finger", "dedo"), ("hand", "mano"), ("forearm", "antebrazo"),
          ("biceps", "bíceps"), ("triceps", "tríceps"), ("arm", "brazo"), ("rib", "costillas"), ("chest", "pecho"), ("concussion", "conmoción"), ("head", "cabeza"),
          ("eye", "ojo"), ("nose", "nariz"), ("jaw", "mandíbula"), ("face", "cara"), ("tooth", "diente"), ("dental", "diente"), ("illness", "enfermedad"), ("flu", "gripe"),
          ("covid", "covid"), ("rest", "descanso"), ("personal", "asunto personal"), ("suspension", "suspensión"), ("suspended", "suspensión"),
          ("conditioning", "puesta a punto"), ("reconditioning", "puesta a punto"), ("g league", "está en la G League"), ("not injury related", "no es lesión")]
# palabras del cuerpo que en la nota quieren decir otra cosa: «be back», «rest of the season», «head coach», «face the Mavs»
OTRO_USO = re.compile(r"\bhead coach(es)?\b|\bback-to-back\b|\brest of\b|\bleg of\b|\beither leg\b|\bboth legs\b|\b(on|at) hand\b|\ban eye on\b|\bface(s|d)? (the|off|his|a)\b|\bto face\b"
                      r"|\b(be|is|was|been|being|come|comes|came|coming|get|gets|getting|got|go|going|went|make it|making it|welcome|welcomed|bring|bringing|brought|him|them) back\b"
                      r"|\bback (on|in|to|from|with|at|into|by|soon|next|this|when|before|after|until|around|sometime|some|early|late|later|for)\b")
NUM = {"one": 1, "a": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "several": None, "multiple": None}


def _parte(txt):
    t = " " + re.sub(r"[^a-z ]", " ", OTRO_USO.sub(" ", (txt or "").lower())) + " "
    for en, es in PARTES:
        if re.search(r"\b" + re.escape(en) + r"s?\b", t):
            return es
    return None


DIAS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
DIA_ES = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
NO_JUEGA = r"won't play|will not play|ruled out|has been ruled|is out\b|out for|will miss|sidelined|won't return|will not return"


def estado_real(estado, nota, fecha):
    """ESPN a veces deja a un jugador en "Out" cuando la nota ya dice que esta en duda para el partido de ese dia: ahi cuenta la nota.
    Tambien al reves: "Day-To-Day" con una nota que ya lo descarto para el partido de ese dia es que no juega.
    Si la nota habla de otro dia, o dice que no juega, manda el estado. fecha = el dia que se esta calculando (AAAA-MM-DD)."""
    n = (nota or "").lower()
    if estado == "Day-To-Day" and re.search(NO_JUEGA, n) and DIAS[dt.date.fromisoformat(fecha).weekday()] in n and not re.search(r"\bquestionable\b|\bprobable\b|\bdoubtful\b|game-time decision|not ruled out|n't been ruled out|yet to be ruled out", n):
        return "Out"
    if estado != "Out" or not re.search(r"\bquestionable\b|\bprobable\b|game-time decision|expected to play|will play|is available|will be available|cleared to play", n):
        return estado
    if re.search(r"\bdoubtful\b|won't|will not|not expected|isn't expected|ruled out|at least|of the season|season-ending|indefinitely", n):
        return estado
    dias = [d for d in DIAS if d in n]
    return estado if dias and DIAS[dt.date.fromisoformat(fecha).weekday()] not in dias else "Day-To-Day"


def baja_es(estado, nota, detalles=None, fecha=None):
    """-> texto corto en espanol, por ejemplo 'Rodilla · en duda' o 'Rodilla · fuera al menos 1 semana más'.
    fecha = el dia del partido: si el jugador esta en duda y la nota habla de otro dia ("ruled out for Tuesday's game"), eso ya paso y no dice nada de este."""
    d = detalles or {}
    nota = nota or ""
    par = re.search(r"\(([^)]{2,40})\)", nota)
    parte = _parte(d.get("type") if isinstance(d.get("type"), str) else "") or _parte(par.group(1) if par else "") or _parte(nota)
    n = nota.lower()
    que = None
    m = re.search(r"at least (\w+)( more)? (week|game|month|day)s?", n)
    if re.search(r"(rest|remainder|balance) of the (\S+ )?(season|campaign|year)|season-ending|out for the (\S+ )?(season|campaign|year)|miss the (entire |whole |\d{4}-\d{2} )?(season|campaign|year)", n):
        que = "fuera el resto de la temporada"
    elif m:
        k = NUM.get(m.group(1), m.group(1) if m.group(1).isdigit() else None)
        u = {"week": ("semana", "semanas"), "game": ("partido", "partidos"), "month": ("mes", "meses"), "day": ("día", "días")}[m.group(3)]
        que = f"fuera al menos {k} {u[0] if str(k) == '1' else u[1]}{' más' if m.group(2) else ''}" if k else f"fuera varios {u[1]}"
    elif re.search(r"\bdoubtful\b", n):
        que = "difícil que juegue"
    elif re.search(r"\bquestionable\b|game-time decision", n):
        que = "en duda"
    elif re.search(r"\bprobable\b|expected to play|will play|is available|will be available", n) and not re.search(r"won't|will not|not expected", n):
        que = "probable que juegue"
    elif re.search(NO_JUEGA, n):
        que = "no juega"
    if not que:
        que = "no juega" if estado == "Out" else "en duda"
    if estado == "Out" and que in ("en duda", "probable que juegue", "difícil que juegue"):
        que = "no juega"                       # el estado oficial manda sobre la nota
    dias = [k for k, d in enumerate(DIAS) if re.search(r"\b" + d, n)] if fecha else []
    if estado != "Out" and dias and que in ("no juega", "en duda", "probable que juegue", "difícil que juegue"):
        hoy = dt.date.fromisoformat(fecha).weekday()
        if hoy not in dias:
            hace = [(hoy - k) % 7 for k in dias]
            que = "en duda, no jugó el " + DIA_ES[dias[hace.index(min(hace))]] if que == "no juega" and min(hace) <= 3 else "en duda"
    return (parte[0].upper() + parte[1:] + " · " + que) if parte else que[0].upper() + que[1:]
