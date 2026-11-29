# Ficha — Copa Libertadores: explicación y simulador (para planificar)

Borrador sin commitear. Formato de tarea única de `SISTEMA.md` y `CONVENCIONES.md` §3, §4 y §6.

**Origen:** petición de Carlos el 29/11/2026, tras fusionar el bloque "CONMEBOL · Copa Libertadores · PRÓXIMAMENTE" del menú Clubes (PR #146). Cambio de alcance consciente si se mete antes de lo ya planificado; no se ha decidido fecha.

## Lo primero para decidir

**Hoy no hay ninguna tarea ejecutable de la Libertadores.** No existe módulo de datos, artículo, simulador ni ruta; solo el hueco del menú. Y lo que tendría sentido explicar y simular es la **edición 2027**, de la que este repositorio no tiene ningún dato verificado (formato, número de equipos, calendario, sorteos, clasificados). La edición 2026 ya terminó (campeón: Palmeiras, T3 de la Copa Intercontinental) y solo tendría sentido como histórico, no como simulador.

| Hecho que desbloquea cada paso | Estado |
|---|---|
| Formato y calendario de la edición 2027, publicados por CONMEBOL | sin verificar |
| Clasificados a la fase de grupos y sorteo | sin verificar; depende del calendario de CONMEBOL |
| Texto del reglamento (desempates, cabezas de serie, restricciones del sorteo) | sin verificar |

Por tanto, **la tarea 1 es de solo lectura** y no se puede fijar hasta que Carlos tenga a mano la fuente oficial. La sesión de Code no puede leer CONMEBOL.com (el proxy del entorno lo bloquea; comprobado el 29/11): los datos los pega Carlos, como en las cargas de resultados de la UEFA.

## T1 — Investigación del formato 2027 (solo lectura, sin código)

**Tarea única:** dejar redactado en `docs/borradores/libertadores-2027-formato.md` cómo funciona la Libertadores 2027, con cada dato etiquetado como 🟢 (fuente oficial de CONMEBOL), 🟡 (prensa) o 🔴 (sin verificar), al estilo de `docs/borradores/acl-elite-2026-27-formato.md`.

**Qué debe contener**
1. Fases y rondas: previas, fase de grupos y eliminatorias; número de equipos y de partidos por fase.
2. Cómo se sortean los grupos: bombos, cabezas de serie, restricciones por federación.
3. Criterios de desempate (grupos y eliminatorias: prórroga, penaltis, goles fuera de casa si aplica).
4. Calendario con fechas de cada ronda y sede de la final.
5. Quién clasifica por cada federación y qué se sabe ya de los clasificados.

**Criterio de hecho (cantidades exactas)**
- Número de equipos por fase y de grupos, con la cuenta que cuadra (equipos = grupos × equipos por grupo).
- Cada regla de desempate con su artículo del reglamento; las que no estén verificadas, marcadas 🔴, no inventadas.
- Contradicciones entre fuentes dichas en voz alta (`CONVENCIONES.md` §4).
- Gate declarado: rama, conteos, veredicto APTO o NO APTO.

**Configuración:** Opus, esfuerzo alto (investigación crítica, §6). Entrada de Carlos: el reglamento y la página de la edición 2027 de CONMEBOL, pegados o subidos como PDF.

## T2 — Módulo de datos y artículo explicativo

Solo si T1 sale APTO.

**Tarea única:** `src/data/libertadores2027.js` (módulo puro, sin React ni `App.jsx`, patrón de `copaIntercontinental2026.js`) y `src/ArticuloLibertadores.jsx`, que lee ese módulo como fuente única.

- Ruta `#/libertadores` en `src/App.jsx` (detección de la vista, hoy en torno a la línea 7958, y su render, en torno a la 8000).
- El artículo solo dice lo verificado, sin avisos de lo que falta (misma regla que la Copa Intercontinental).
- Menú: en `src/Landing.jsx` el bloque CONMEBOL pasa de `NavDropdownProximamente` a `NavDropdownEnlace` "Explicación". Más una tarjeta en la landing, en los dos sitios donde están (hoy líneas ~193 y ~364).

**Criterio de hecho:** build limpio; la ruta resuelve; en navegador, cantidades del artículo = cantidades del módulo; 0 apariciones de datos 🔴 presentados como hechos; el resto de rutas sin regresión (mismo número de rutas que resuelven antes y después); gate declarado.

**Configuración:** Sonnet, esfuerzo medio, sin extended thinking (§6), con T1 ya cerrado y los datos redactados.

## T3 — Simulador

Solo si T2 está fusionado. Es la parte grande y probablemente se parte en dos sesiones.

- **T3a:** fase de grupos: sorteo simulado con las restricciones verificadas en T1, calendario, tabla con desempates y edición manual con el patrón real/simulado/editado que usan los demás simuladores.
- **T3b:** eliminatorias hasta el campeón, con "Simular todo" y "Limpiar".
- Ruta `#/simulador-libertadores`; el menú pasa a tener "Simulador" y "Explicación" bajo CONMEBOL.
- Decisión previa: si T1 muestra un formato parecido al de la AFC Elite o al de la UEFA, **reutilizar** `useFaseLiga` o el patrón de la Copa del Rey en vez de escribir uno nuevo. Lo decide el Paso 0 de T3a leyendo `ARQUITECTURA.md` §2.

**Criterio de hecho (propuesto):** conteos exactos por ronda, 0 equipos repetidos o perdidos entre rondas, "Simular todo" ×N siempre hasta campeón con 0 sin resolver, restricciones del sorteo con 0 infracciones, rutas existentes idénticas a un build de `origin/main`, gate declarado.

**Configuración:** Opus para el Paso 0 y el diseño de datos; Sonnet para la implementación una vez definida.

## T4 — Resultados reales (durante la competición)

Cargar los resultados conforme se jueguen, con el patrón de las demás competiciones: fuente oficial de CONMEBOL pegada por Carlos, verificación aritmética y regla permanente de resultados al día de `SISTEMA.md` §8.

## Fuera de alcance

Histórico de ediciones anteriores, la Copa Sudamericana y la Recopa, estadísticas de jugadores, y cualquier otra confederación (CAF sigue en "PRÓXIMAMENTE").

## Riesgos

- **Dato sin fuente:** sin CONMEBOL pegado por Carlos no hay T1, y sin T1 no hay nada más. Un resultado solo de prensa no vale.
- **Caducidad:** si el formato 2027 cambia antes del arranque, T2 y T3 se rehacen. Conviene no empezar T3 sin el calendario cerrado.
- **Tamaño:** el simulador es la pieza que más puede crecer. No se mezcla con la explicación en la misma sesión.

## Pregunta para el viernes

¿Se agenda T1 para una sesión de lectura en cuanto Carlos tenga el reglamento 2027, y se deja T2 para la siguiente? T3 y T4 no se pueden fijar antes.
