# BetMind NBA

Análisis personal de apuestas de la NBA con dinero simulado. Funciona solo: no necesita llaves ni cuentas.

- `motor/actualizar.py` — el único comando. Baja los partidos terminados, califica los picks y calcula los de hoy.
- `motor/modelo.py` + `motor/params.json` — el modelo. Aprende de cada partido nuevo al reconstruirse.
- `motor/entrenar.py` — se reentrena solo cada lunes; un juez (últimos 21 días) decide si los números nuevos se quedan. `motor/examen.py` — lo examina contra las líneas reales.
- `web/` — la página. Lee `web/datos/*.json`.
- `.github/workflows/actualizar.yml` — lo corre cada 20 minutos; `entrenar.yml` entrena cada lunes.

Solo necesita Python 3.12 o más, sin instalar nada: `python -I motor/actualizar.py`

## Lo opcional (secretos del repo, en Settings → Secrets and variables → Actions)

Sin ellos todo sigue funcionando; solo se apaga esa parte.

- `ODDSPAPI_KEY` — precios de 1xBet (`motor/oddspapi_x1.py`), 2 consultas al día como mucho. El precio de 1xBet solo decide un pick en la corrida en que se acaba de leer; después se enseña con su hora.
- `AVISOS`, `AVISOS_2`, `AVISOS_3` — avisos al celular. Cada celular crea su llave en la página (Historial → Avisos) y se pega aquí.
  - `motor/avisos.py` decide qué avisar comparando lo publicado con lo recién calculado (pick nuevo, resultado, cierre del día, alertas) y deja en `web/datos/avisos.json` la huella de cada celular y cómo le fue a su último aviso.
  - `motor/avisos_envia.mjs` los manda al final, con la página ya publicada (Web Push, sin dependencias: Node). Solo le escribe a los servicios de avisos de los navegadores.
  - `web/sw.js` es lo que enseña el aviso en el celular. Si los avisos fallan, la actualización no se detiene.
- `motor/lectura.py` escribe la lectura de cada pick y `motor/bajas_es.py` pasa las bajas al español. Las apuestas que Alex marca con “La tomé” viven solo en su celular.

