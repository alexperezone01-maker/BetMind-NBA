# BetMind NBA

Análisis personal de apuestas de la NBA con dinero simulado. Funciona solo: no necesita llaves ni cuentas.

- `motor/actualizar.py` — el único comando. Baja los partidos terminados, califica los picks y calcula los de hoy.
- `motor/modelo.py` + `motor/params.json` — el modelo. Aprende de cada partido nuevo al reconstruirse.
- `motor/entrenar.py` — se reentrena solo cada lunes; un juez (últimos 21 días) decide si los números nuevos se quedan. `motor/examen.py` — lo examina contra las líneas reales.
- `web/` — la página. Lee `web/datos/*.json`.
- `.github/workflows/actualizar.yml` — lo corre cada 20 minutos; `entrenar.yml` entrena cada lunes.

Solo necesita Python 3.12 o más, sin instalar nada: `python -I motor/actualizar.py`
