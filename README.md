# BetMind NBA

Análisis personal de apuestas de la NBA con dinero simulado. Funciona solo: no necesita llaves ni cuentas.

- `motor/actualizar.py` — el único comando. Baja los partidos terminados, califica los picks (los de un partido aplazado o cancelado se anulan) y calcula los de hoy.
- `motor/hoy.py` — los partidos del día y sus picks. La del día espera a que abran las líneas de jugadores de todos los partidos (o a 3 horas antes del primero) y cada estrella a las del suyo (o a 90 minutos antes). Al empezar un partido su pronóstico se queda como estaba.
- `motor/seguimiento.py` — cuánto vale hoy un pick ya anotado, aunque la casa haya movido su línea (se calcula con la línea nueva), y cada cuánto vale la pena actualizar.
- `motor/geminis.py` — Géminis: las dos apuestas más probables de la noche, de partidos distintos y de la misma casa, que juntas pagan 2.00 o más. Una al día, con dinero simulado. Cada una se anota como un pick (`pata` 1 y 2) y lo que cuenta es cómo quedan las dos.
- `motor/lucky.py` — Lucky: una combinada por noche que paga 60.00 o más, con dinero simulado. Una apuesta de jugador por partido, todas de la misma casa y con el modelo a favor; de todas las que se pueden armar así, la más probable. Hacen falta 5 partidos o más. Cada pata se anota como un pick (clase `lucky`, `pata` 1, 2, 3…) y lo que cuenta es cómo quedan juntas. Por qué cada número, al principio del archivo.
- `motor/semana.py` — el resumen de cada lunes (`web/datos/semanas.json`). `motor/prueba_temporada.py` — Apertura, Géminis y Lucky puestas a prueba con lo que va de la temporada, y si se cumplen los porcentajes que enseña la página (`web/datos/temporada.json`); corre después del entrenamiento.
- `motor/elite.py` — Élite: la pata más probable de la Lucky de hoy que pague 1.70 o más; sin Lucky, la misma condición sobre todas las opciones.
- `motor/noche.py` — la lectura de la noche (`web/datos/noches.json`): al calificarse el último pick del día dice qué entró, cada cuánto pasa una noche así, quién falló por jugar menos de 80% de sus minutos y, con los «grupos» de `temporada.json` (banca, titulares, los de en medio), si fue mala suerte o la regla. Solo lee: no cambia picks ni reglas. `motor/avisos.py` la manda una vez.
- `motor/repaso.py` — una vez al día, desde las 9 de la mañana de México, vuelve a bajar los partidos de la noche anterior: si la NBA corrigió una estadística, se corrige `datos/juegos` (de ahí aprende el modelo). El resultado de un pick ya calificado no cambia; en el pick queda el dato nuevo (`corregido`). Lo repasado queda en `datos/repaso.json`.
- `motor/aperturas.py` — desde cuándo está abierta cada línea. Se mira en cada vuelta y, cuando el día va terminando, también la del siguiente día con partidos: así Apertura solo toma líneas que de verdad acaban de abrir.
- `motor/modelo.py` + `motor/params.json` — el modelo. Aprende de cada partido nuevo al reconstruirse. Solo cuentan partidos entre los 30 equipos (`descargar.es_nba`): los del fin de semana del Juego de Estrellas no se pronostican ni se aprenden.
- `motor/entrenar.py` — se reentrena solo el domingo a las 10:33 p.m. (los picks del lunes lo esperan hasta las 7 a.m.); un juez (últimos 21 días) decide si los números nuevos se quedan. Cuánto pesa el modelo frente a la casa se decide con todas las líneas de la temporada (`datos/props` y `datos/previas`), 5 puntos por semana como mucho y solo si no parece suerte. Con esas mismas líneas, y con el mismo freno, corrige los “N o más” por debajo de la línea (`abajo` en `params.json`, un paso de 0.1 por semana); cada pick guarda la cuenta con la que se anotó (`k`) y se sigue midiendo con ella. Lo corre el horario de GitHub y, si falla, lo pide la primera actualización que note que falta el de la semana. `motor/examen.py` — lo examina contra las líneas reales.
- `web/` — la página. Lee `web/datos/*.json`. Vive en la compu (más abajo); la dirección pública de GitHub está cerrada.
- `.github/workflows/actualizar.yml` — la compu lo pide cada 20 minutos. Con partidos cerca, picks por calificar o líneas por abrir se hacen todas las vueltas; si no hay nada nuevo que mirar, cada 40 minutos de día y cada hora de noche: las demás terminan en su primer paso, sin guardar nada (`motor/actualizar.py --toca`). Para que corra siempre: `-f forzar=true`. `entrenar.yml` entrena cada lunes.
- `.github/workflows/cerrar-pagina.yml` y `cerrada/` — lo que cerró la página pública: deja ahí una página vacía. La actualización solo vuelve a publicar `web/` si existe la variable del repo `PAGINA_PUBLICA` con el valor `si`. El repo sigue siendo público: el código y los datos se pueden leer aquí.

Solo necesita Python 3.12 o más, sin instalar nada: `python -I motor/actualizar.py`

## Subir una actualización

1. Cambiar lo que toque y anotar qué cambió, en palabras de Alex, al principio de `web/novedades.json` (`id` nuevo, `fecha`, `ts` con la hora UTC, `t` título y `txt` en menos de 480 letras).
2. Subirlo a `main`. En un minuto y medio la compu lo baja sola. Si trae un programa nuevo del servidor lo prueba aparte antes de ponerlo (`node servidor/nba.mjs --ensayo`); si no pasa, sigue el que estaba y se avisa.
3. Ya puesta, llega un aviso al celular con ese título y ese texto (una vez), y la página abierta se recarga sola.

Los cambios de `web/datos` y `datos` que sube el motor no avisan. Para que el motor nuevo corra ya, sin esperar su turno: `gh workflow run actualizar.yml -f forzar=true`.

## Lo opcional (secretos del repo, en Settings → Secrets and variables → Actions)

Sin ellos todo sigue funcionando; solo se apaga esa parte.

- `ODDSPAPI_KEY` — precios de 1xBet (`motor/oddspapi_x1.py`), 2 consultas al día como mucho. El precio de 1xBet solo decide un pick en la corrida en que se acaba de leer; después se enseña con su hora. En esa misma vuelta se avisa lo que paga 2% o más arriba de lo justo («Tu casa paga de más»). La llave es la misma de la web de fútbol (250 consultas al mes entre las dos, se reinician el día 1): antes de gastar se mira cuántas quedan y se le dejan a fútbol 5 al día.
- `AVISOS`, `AVISOS_2`, `AVISOS_3` — avisos al celular mandados desde GitHub. Solo sirven con la página pública abierta (ahí cada celular crea su llave, en Historial → Avisos); con la página en la compu los avisos salen de la compu y esto no hace falta.
  - `motor/avisos.py` decide qué avisar comparando lo publicado con lo recién calculado (pick nuevo, una hora antes, tu casa paga de más, resultado, Géminis, Lucky, cierre del día, alertas y la semana) y deja en `web/datos/avisos.json` la huella de cada celular y cómo le fue a su último aviso.
  - `motor/avisos_envia.mjs` los manda al final, con la página ya publicada (Web Push, sin dependencias: Node). Solo le escribe a los servicios de avisos de los navegadores.
  - `web/sw.js` es lo que enseña el aviso en el celular. Si los avisos fallan, la actualización no se detiene.
- `motor/lectura.py` escribe la lectura de cada pick y `motor/bajas_es.py` pasa las bajas al español. Las apuestas que Alex marca con “La tomé” (un pick, o una Géminis o una Lucky completa: clave `fecha|geminis|juntas`, `fecha|lucky|juntas`) viven solo en su celular (o en su compu, si usa el servidor de abajo).

## En la compu: `servidor/` y `windows/`

La página vive en una compu con Windows, con dirección privada y clave, igual que la web de fútbol pero aparte de ella (otro puerto, otra tarea, otra carpeta de datos: ninguna puede tumbar a la otra). El motor sigue en GitHub.

- **Instalar**: doble clic en `windows\bajar-e-instalar.cmd` (baja el repo a `D:\BetMind-NBA` y corre el instalador) o, con el repo ya en la compu, en `windows\instalar.cmd`. Se puede repetir: no pierde nada. Pide Node 22, Git y Tailscale (los instala con winget si faltan).
- **Qué deja**: la tarea programada «BetMind NBA servidor» (arranca al entrar a Windows y se vuelve a levantar si se cae, bajando antes lo último de GitHub), el servidor en `127.0.0.1:8091` y su dirección https con Tailscale Funnel en el puerto 8443. La clave, los celulares y las apuestas quedan junto al repo, en su mismo disco (`D:\BetMind-NBA-datos`), fuera de git. Si estaban en C, de una instalación de antes, se mudan solos (`servidor/mudanza.mjs`).
- **Sin entrar a Windows** (opcional): doble clic en `windows\que-vuelva-sola.cmd` (el instalador también lo pregunta). Windows pide permiso y queda otra tarea, «BetMind NBA servidor sin sesion»: corre al prender la compu y cada 5 minutos, y si la página no contesta la levanta (así también vuelve si alguien cierra la sesión o la compu prende con el inicio rápido). Usa el usuario de siempre sin guardar su contraseña, y Tailscale se queda conectado. La describe `windows/arranque.xml`, la pone `servidor/vuelve-sola.mjs` y lo que corre es `servidor/arranque.mjs`, que cuida al servidor igual que `mantener-nba.ps1`. Recién puesta se prueba sola y lo deja dicho en la bitácora. En cuanto alguien entra, el servidor de la sesión toma su lugar; mientras tanto los datos se actualizan más lento, porque la llave de `gh` es de la sesión. Se quita con `que-vuelva-sola.cmd --quitar`.
- **La copia del repo se repara sola** (`servidor/copia.mjs`): quita los candados y rehace los archivos que deja a medias un corte de luz, y si GitHub contesta pero la copia no se deja actualizar tres veces seguidas (git dañado, o un archivo que el antivirus tiene bloqueado y que cambió), la baja otra vez y cambia una por otra. Por eso en `D:\BetMind-NBA` no se edita nada a mano.
- `windows/arranque-sin-sesion.ps1` ya no se usa. En la compu de Alex el antivirus lo bloqueó al bajarlo; **no hay que cambiarlo ni borrarlo**: git no lo puede tocar ahí y la copia tardaría unos minutos en repararse.
- **Entrar desde el celular**: el instalador (y `windows\codigo.cmd`) abren una página con un código QR y un código de 8 dígitos: 15 minutos, un solo uso. La clave larga no hace falta escribirla nunca. En iPhone el icono de la pantalla de inicio guarda su propia entrada y pide un código aparte: se saca del mismo celular, en Historial → Avisos → «Código para el icono».
- **Qué hace** `servidor/nba.mjs` (Node, sin dependencias):
  - sirve `web/` solo con sesión; revisa GitHub cada minuto y medio y baja lo nuevo con `git pull --ff-only`; si llega un programa nuevo del servidor, se reinicia solo;
  - avisos con un toque (Historial → Avisos), sin secretos en GitHub: guarda los celulares en la compu y les manda lo que `motor/avisos.py` deja en `datos/avisos/cola.json` (cada aviso una sola vez y solo mientras sirve);
  - en vivo: con un partido con picks en juego mira ESPN cada 30 s, avisa en cuanto un pick ya entró o ya no puede entrar, y al terminar el partido le pide a GitHub la actualización (`gh workflow run`) para que el resultado se anote al momento. De Lucky solo avisa cuando se cae;
  - la pestaña Vivo lee de aquí (`/api/vivo?f=AAAA-MM-DD`): la compu lee ESPN una vez cada 20 s para todos los celulares y manda el marcador y los números de los jugadores con pick, 2 o 3 KB en vez de 48 KB por partido. Si no puede, el celular lo pide directo a ESPN;
  - guarda las apuestas de “La tomé” para que salgan igual en todos los celulares;
  - avisa cada actualización que se sube (lo primero de `web/novedades.json`) cuando ya está puesta;
  - mide cada 3 horas los minutos de GitHub que van en el mes (`servidor/gasto.mjs`, con la sesión de `gh` de la compu): los repos privados gastan de los 2,000 del plan gratis, los públicos no. Sale en Historial y se queda en la compu.
  - lleva una bitácora (`servidor/bitacora.mjs`): cuándo arrancó, si la compu se durmió, qué bajó, qué avisos salieron, si se abrió la página. Queda en `.registro/` dentro de la copia del repo (git no la sube), 30 días, sin claves ni direcciones, y sale en Historial → Avisos;
  - revisa cada hora que su dirección de afuera conteste y, si deja de hacerlo, avisa al celular.
- `servidor/almacen.mjs` guarda los archivos de la compu; `servidor/qr.mjs` dibuja el código QR.
- **Otros**: `windows\estado.cmd` (cómo va), `windows\parar.ps1`, `windows\desinstalar.ps1` (cierra solo su puerto de Funnel; no usa `tailscale funnel reset`, que cerraría también la de fútbol).
- El servidor nunca calcula picks ni toca el registro, y en la copia del repo solo escribe su bitácora (`.registro/`, que git ignora). Con la compu apagada no hay página ni avisos; los picks y los resultados se siguen calculando y anotando en GitHub, y aparecen al prenderla.

