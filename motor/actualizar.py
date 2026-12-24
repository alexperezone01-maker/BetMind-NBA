"""Un solo comando que deja todo al dia, sin ayuda de nadie:
1) baja los partidos terminados que falten  2) califica los picks (y anula los de partidos aplazados), una vez al dia repasa los de anoche y, al cerrar cada dia, escribe la lectura de la noche
3) calcula los partidos de hoy
4) cuando el dia va terminando, mira desde cuando estan abiertas las lineas del siguiente dia con partidos  5) los lunes, el resumen de la semana.
Uso:  python actualizar.py
      python actualizar.py --toca     solo contesta «si» o «no»: si en esta vuelta hay algo nuevo que mirar (lo pregunta el flujo de GitHub)
"""
import subprocess, sys, os, json, datetime as dt

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
RAIZ = os.path.join(AQUI, "..")
PY = [sys.executable, "-I"]


def temporada(d):
    a = d.year if d.month >= 9 else d.year - 1
    return f"{a}-{str(a + 1)[2:]}"


def correr(*args):
    print(">", " ".join(args[0:1] + tuple(a for a in args[1:])), flush=True)
    r = subprocess.run(PY + [os.path.join(AQUI, args[0])] + list(args[1:]))
    return r.returncode == 0


def siguiente(desde, sb):
    """el siguiente dia con partidos despues de ese (hasta 8 dias: el descanso del Juego de Estrellas dura casi una semana), o None"""
    for i in range(1, 9):
        d = desde + dt.timedelta(days=i)
        if sb(d):
            return d
    return None


def fecha_de_trabajo(hoy, ya, sb):
    """El ciclo: mientras quede algo de hoy por jugarse o por bajar, se trabaja hoy. Cuando ya termino todo
    (o hoy no hay partidos), se pasa al siguiente dia con partidos para ir sacando sus picks."""
    from calificar import CAIDO
    evs = sb(hoy)
    acabo = all(e["status"]["type"]["state"] == "post" or e["status"]["type"].get("name") in CAIDO for e in evs) and all(e["id"] in ya for e in evs if e["status"]["type"].get("completed"))
    return hoy if evs and not acabo else siguiente(hoy, sb) or hoy


def ya_va_terminando(evs, ahora):
    """falta poco para pasar al siguiente dia: el ultimo partido de este empieza en menos de 5 horas, o ya empezo"""
    ini = [dt.datetime.fromisoformat(e["date"].replace("Z", "+00:00")) for e in evs]
    return bool(ini) and ahora > max(ini) - dt.timedelta(hours=5)


def pregunta():
    """imprime si o no: el flujo de GitHub se detiene ahi cuando no hay nada nuevo que mirar"""
    from seguimiento import hace_falta
    lee = lambda n, d: json.load(open(os.path.join(RAIZ, "web", "datos", n), encoding="utf-8")) if os.path.exists(os.path.join(RAIZ, "web", "datos", n)) else d
    try:
        si, por = hace_falta(dt.datetime.now(dt.timezone.utc), lee("hoy.json", None), lee("picks.json", []), lee("corridas.json", []))
    except Exception as ex:
        si, por = True, "no se pudo revisar: " + type(ex).__name__
    print("actualizar:", "si," if si else "no,", por, file=sys.stderr)
    print("si" if si else "no")


def main():
    if "--toca" in sys.argv:
        return pregunta()
    hoy = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=10)).date()      # el "dia NBA": cambia a las 10:00 UTC
    arch = os.path.join(RAIZ, "datos", "juegos", temporada(hoy) + ".jsonl")
    ult = None
    if os.path.exists(arch):
        for l in open(arch, encoding="utf-8"):
            f = json.loads(l)["fecha"][:10]
            ult = f if not ult or f > ult else ult
    ini = (dt.date.fromisoformat(ult) - dt.timedelta(days=2)) if ult else hoy - dt.timedelta(days=3)
    ok1 = correr("descargar.py", ini.isoformat(), hoy.isoformat(), arch)
    from calificar import calificar
    from descargar import pedir, partidos_de, BASE
    print("picks calificados:", calificar(pedir, BASE), flush=True)
    try:                                              # una vez al dia: ¿la NBA corrigio algun dato de anoche?
        import repaso
        repaso.main()
    except Exception as ex:
        print("no pude repasar los partidos de ayer:", type(ex).__name__, ex, flush=True)
    try:                                              # cuando queda calificado el ultimo pick de un dia: la lectura de esa noche
        import noche
        noche.main()
    except Exception as ex:
        print("no pude hacer la lectura de la noche:", type(ex).__name__, ex, flush=True)
    fecha, dias = hoy, {}

    def sb(d):
        if d not in dias:
            dias[d] = partidos_de(d)
        return dias[d]
    try:
        ya = {l[:40].split('"')[3] for l in open(arch, encoding="utf-8")} if os.path.exists(arch) else set()
        fecha = fecha_de_trabajo(hoy, ya, sb)
    except Exception as ex:
        print("no pude ver si ya termino el dia:", type(ex).__name__, flush=True)
    if fecha != hoy:
        print("el dia", hoy, "ya termino: se trabaja", fecha, flush=True)
    ok2 = correr("hoy.py", fecha.isoformat())
    try:                                              # desde cuando estan abiertas las lineas del siguiente dia: solo se anota la hora
        if ya_va_terminando(sb(fecha), dt.datetime.now(dt.timezone.utc)):
            sig = siguiente(fecha, sb)
            if sig:
                correr("aperturas.py", sig.isoformat())
    except Exception as ex:
        print("no pude mirar las lineas del siguiente dia:", type(ex).__name__, flush=True)
    try:                                              # los lunes: como fue la semana
        import semana
        semana.main()
    except Exception as ex:
        print("no pude hacer el resumen de la semana:", type(ex).__name__, ex, flush=True)
    for extra in ("ncaa.py", "euroliga.py"):          # otras ligas: si una falla, la NBA se publica igual
        try:
            correr(extra)
        except Exception as ex:
            print("fallo", extra, ex, flush=True)
    rc = os.path.join(RAIZ, "web", "datos", "corridas.json")          # para medir si el horario se cumple
    cor = json.load(open(rc)) if os.path.exists(rc) else []
    cor.append({"t": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "por": os.environ.get("GITHUB_EVENT_NAME", "manual"), "bien": bool(ok1 and ok2)})
    json.dump(cor[-400:], open(rc, "w"))
    if not (ok1 and ok2):
        sys.exit(1)


if __name__ == "__main__":
    main()
