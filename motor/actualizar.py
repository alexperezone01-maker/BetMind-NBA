"""Un solo comando que deja todo al dia, sin ayuda de nadie:
1) baja los partidos terminados que falten  2) califica los picks  3) calcula los partidos de hoy.
Uso:  python actualizar.py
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


def main():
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
    print("picks calificados:", calificar(), flush=True)
    ok2 = correr("hoy.py", hoy.isoformat())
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
