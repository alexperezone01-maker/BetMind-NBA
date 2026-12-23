# BetMind NBA

Análisis personal de apuestas de la NBA con dinero simulado. Funciona solo: no necesita llaves ni cuentas.

- `motor/actualizar.py` — el único comando. Baja los partidos terminados, califica los picks y calcula los de hoy.
- `motor/modelo.py` + `motor/params.json` — el modelo. Aprende de cada partido nuevo al reconstruirse.
- `motor/entrenar.py` — se reentrena solo cada lunes; un juez (últimos 21 días) decide si los números nuevos se quedan. `motor/examen.py` — lo examina contra las líneas reales.
- `web/` — la página. Lee `web/datos/*.json`. Vive en la compu (más abajo); la dirección pública de GitHub está cerrada.
- `.github/workflows/actualizar.yml` — lo corre cada 20 minutos; `entrenar.yml` entrena cada lunes.
- `.github/workflows/cerrar-pagina.yml` y `cerrada/` — lo que cerró la página pública: deja ahí una página vacía. La actualización solo vuelve a publicar `web/` si existe la variable del repo `PAGINA_PUBLICA` con el valor `si`. El repo sigue siendo público: el código y los datos se pueden leer aquí.

Solo necesita Python 3.12 o más, sin instalar nada: `python -I motor/actualizar.py`

## Lo opcional (secretos del repo, en Settings → Secrets and variables → Actions)

Sin ellos todo sigue funcionando; solo se apaga esa parte.

- `ODDSPAPI_KEY` — precios de 1xBet (`motor/oddspapi_x1.py`), 2 consultas al día como mucho. El precio de 1xBet solo decide un pick en la corrida en que se acaba de leer; después se enseña con su hora.
- `AVISOS`, `AVISOS_2`, `AVISOS_3` — avisos al celular mandados desde GitHub. Solo sirven con la página pública abierta (ahí cada celular crea su llave, en Historial → Avisos); con la página en la compu los avisos salen de la compu y esto no hace falta.
  - `motor/avisos.py` decide qué avisar comparando lo publicado con lo recién calculado (pick nuevo, resultado, cierre del día, alertas) y deja en `web/datos/avisos.json` la huella de cada celular y cómo le fue a su último aviso.
  - `motor/avisos_envia.mjs` los manda al final, con la página ya publicada (Web Push, sin dependencias: Node). Solo le escribe a los servicios de avisos de los navegadores.
  - `web/sw.js` es lo que enseña el aviso en el celular. Si los avisos fallan, la actualización no se detiene.
- `motor/lectura.py` escribe la lectura de cada pick y `motor/bajas_es.py` pasa las bajas al español. Las apuestas que Alex marca con “La tomé” viven solo en su celular (o en su compu, si usa el servidor de abajo).

## En la compu: `servidor/` y `windows/`

La página vive en una compu con Windows, con dirección privada y clave, igual que la web de fútbol pero aparte de ella (otro puerto, otra tarea, otra carpeta de datos: ninguna puede tumbar a la otra). El motor sigue en GitHub.

- **Instalar**: doble clic en `windows\bajar-e-instalar.cmd` (baja el repo a `D:\BetMind-NBA` y corre el instalador) o, con el repo ya en la compu, en `windows\instalar.cmd`. Se puede repetir: no pierde nada. Pide Node 22, Git y Tailscale (los instala con winget si faltan).
- **Qué deja**: la tarea programada «BetMind NBA servidor» (arranca al entrar a Windows y se vuelve a levantar si se cae), el servidor en `127.0.0.1:8091` y su dirección https con Tailscale Funnel en el puerto 8443. La clave y los datos quedan en `%LOCALAPPDATA%\BetMindNBA`, fuera del repo.
- **Entrar desde el celular**: el instalador (y `windows\codigo.cmd`) abren una página con un código QR y un código de 8 dígitos: 15 minutos, un solo uso. La clave larga no hace falta escribirla nunca.
- **Qué hace** `servidor/nba.mjs` (Node, sin dependencias):
  - sirve `web/` solo con sesión; revisa GitHub cada minuto y medio y baja lo nuevo con `git pull --ff-only`; si llega un programa nuevo del servidor, se reinicia solo;
  - avisos con un toque (Historial → Avisos), sin secretos en GitHub: guarda los celulares en la compu y les manda lo que `motor/avisos.py` deja en `datos/avisos/cola.json` (cada aviso una sola vez y solo mientras sirve);
  - en vivo: con un partido con picks en juego mira ESPN cada 30 s, avisa en cuanto un pick ya entró o ya no puede entrar, y al terminar el partido le pide a GitHub la actualización (`gh workflow run`) para que el resultado se anote al momento;
  - guarda las apuestas de “La tomé” para que salgan igual en todos los celulares.
- `servidor/almacen.mjs` guarda los archivos de la compu; `servidor/qr.mjs` dibuja el código QR.
- **Otros**: `windows\estado.cmd` (cómo va), `windows\parar.ps1`, `windows\desinstalar.ps1` (cierra solo su puerto de Funnel; no usa `tailscale funnel reset`, que cerraría también la de fútbol).
- El servidor nunca calcula picks ni toca el registro, y no escribe nada en el repo. Con la compu apagada no hay página ni avisos; los picks y los resultados se siguen calculando y anotando en GitHub, y aparecen al prenderla.

