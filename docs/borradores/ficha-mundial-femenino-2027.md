# Ficha — Mundial Femenino 2027: explicación y simulador (para planificar)

Borrador del 24/12/2026. Formato de tarea única de `SISTEMA.md` y `CONVENCIONES.md` §3, §4 y §6. Referencias de código sobre `main` (`9ca0e6f`).

**Origen:** petición de Carlos el 24/12/2026. En `ESTADO.md` consta como «Mundial Femenino (simulador y explicación) sin planificar».

Convención: 🟢 fuente oficial de FIFA leída en esta sesión; 🟡 prensa o Wikipedia; 🔴 estimado, supuesto o por decidir.

## Lo primero para decidir

**Hay tarea ejecutable desde ya.** Formato, grupos, calendario, cuadro, desempates y ranking están publicados por FIFA y leídos. Solo faltan los tres ganadores de la repesca, que pueden ir como plazas provisionales, igual que los cuartos de la Nations League en la clasificación EURO 2028.

Lo que hay que diseñar es **la fuerza de los equipos**: el motor ponderado actual solo sabe leer el ranking de la Nations League.

| Fecha | Qué | Consecuencia |
|---|---|---|
| 23/02 – 06/03/2027 🟢 | Repesca: tres partidos únicos en sede única por confirmar | Se sustituyen las tres plazas provisionales |
| 24/06/2027 🟢 | Partido inaugural, Brasil – Nueva Zelanda | Fecha límite del simulador |
| 25/07/2027 🟢 | Final, Río de Janeiro | Fin de la carga de resultados |

## Datos verificados

**Formato (reglamento, arts. 12 a 14) 🟢**
- 32 selecciones en 8 grupos de 4. Liga a una vuelta: 6 partidos por grupo, 48 en total.
- Pasan los dos primeros de cada grupo (16). No hay clasificación de mejores terceros.
- Octavos (8), cuartos (4), semifinales (2), tercer puesto (1) y final (1): 16 partidos. Total: 64.
- Eliminatorias a partido único, con prórroga de 2 × 15 minutos y penaltis. El tercer puesto sigue la misma regla.
- Por el cuadro, los dos clasificados de un mismo grupo van por mitades distintas: solo pueden volver a cruzarse en la final o en el partido por el tercer puesto.

**Desempates en el grupo (art. 13) 🟢**
1. Entre las empatadas: puntos, diferencia de goles y goles marcados. Si queda un subgrupo empatado, se vuelve a aplicar solo entre ellas.
2. En todo el grupo: diferencia de goles, goles marcados y puntuación de conducta (amarilla −1; doble amarilla −3; roja directa −4; amarilla y roja directa −5).
3. Último ranking FIFA femenino publicado y, si persiste, los anteriores.

**Comprobaciones hechas**
- 48 de 48 partidos de grupo iguales en el PDF oficial de FIFA y en Wikipedia (fecha, hora, sede y cruce).
- 48 parejas distintas; cada grupo tiene sus 6, en el orden local-visitante del art. 12.5.
- 16 de 16 cruces eliminatorios del calendario iguales a los de los arts. 12.7 a 12.11.
- 35 de 35 puestos y puntos descargados del ranking FIFA del 07/12/2026 (29 clasificadas y 6 de la repesca).

El detalle está en el anexo, para no depender de la red en T2.

## Encaje en el código

| Pieza | Situación |
|---|---|
| Clasificación de grupo | `clasificacionGrupoNL` (`App.jsx:5115`) ya resuelve el enfrentamiento directo con reaplicación. **No sirve tal cual:** `nlGlobalCmp` (`5113`) sigue con victorias y goles fuera, que aquí no existen. Hace falta poder pasarle otro criterio global |
| Conducta | El simulador no tiene tarjetas. Se omite y se pasa al ranking, como ya hace `eqCriteriosCmp`. Hay que decirlo en pantalla |
| Partido único | `estadoPartidoUnico` (`2408`) reutilizable |
| Motor ponderado | `lambdasPartido` (`2470`) y `partidoUnicoPonderado` (`2508`) leen siempre `rankingNLProvisionalReal`. Hay que admitir otra fuente de fuerza sin cambiar el resultado actual de la EURO y la Nations League |
| Plazas provisionales | Patrón de `EQ_SORTEO_REAL` y `eqCalendarioReal` (`6794`) |
| Real, editado y restaurar | `useOrigenResultados`, sin cambios |
| Simular por fases | `useSimularEnCadena`, patrón del PR #165 |

## T1 — Diseño de la fuerza (sin código en `src/`)

**Tarea única:** cerrar en `docs/borradores/diseno-fuerza-mundial-femenino.md` la variable de fuerza, los parámetros y los umbrales, con las cifras calculadas por script.

**Punto de partida: puntos del ranking FIFA, no puestos.** Se han probado tres variantes con el modelo actual (β=0,80, sede neutral, |d| ≤ 3). Las filas por puesto usan los 30 partidos de los cinco grupos sin repesca. Las filas por puntos usan los 48 partidos, con las 8 combinaciones de repesca.

| Fuerza | μ | Media de goles | España–Malaui (V/E/D) | Inglaterra–Marruecos | España–Australia |
|---|---|---|---|---|---|
| Puesto FIFA / 20 | 1,30 | 3,37 | 95,9 / 3,2 / 0,9 | 95,9 / 3,2 / 0,9 | 54,7 / 23,8 / 21,5 |
| Orden entre participantes / 20 | 1,30 | 2,71 | 72,1 / 17,4 / 10,6 | 68,5 / 18,9 / 12,5 | 54,7 / 23,8 / 21,5 |
| Puntos FIFA / 250 | 1,30 | 3,03 a 3,11 | 95,9 / 3,2 / 0,9 | 91,8 / 6,1 / 2,1 | 66,4 / 19,8 / 13,8 |
| **Puntos FIFA / 250** | **1,15** | **2,68 a 2,75** | **94,5 / 4,4 / 1,1** | **89,8 / 7,8 / 2,5** | **63,8 / 22,0 / 14,2** |

Referencia real 🟡: 2,81 goles por partido en 2019 (146 en 52) y 2,56 en 2023 (164 en 64).

**Propuesta 🔴:** `d = (puntos del local − puntos del visitante) / 250`, β=0,80, μ=1,15, |d| ≤ 3, máximo 11 goles, prórroga con λ/3 y penaltis al 50 %. Solo España–Malaui llega al tope de 3. Son valores elegidos con pocos datos: T1 los confirma o los cambia.

**Umbrales propuestos 🔴.** Se han redactado viendo ya las cifras de arriba, así que no son una prueba independiente. Carlos los fija antes de T3.

| # | Umbral | Propuesta actual |
|---|---|---|
| U1 | España–Malaui: victoria ≥ 90 %, derrota ≤ 3 % | 94,5 / 1,1 |
| U2 | Inglaterra–Marruecos: victoria entre 80 y 93 % | 89,8 |
| U3 | España–Argentina: victoria entre 68 y 82 % | 75,5 |
| U4 | Estados Unidos–Suecia (control): victoria entre 38 y 50 % | 43,8 |
| U5 | Media de goles en los 48 partidos entre 2,4 y 3,0, en las 8 combinaciones de repesca | 2,68 a 2,75 |
| U6 | Partidos con \|d\| recortado: 1 como máximo | 1 |
| U7 | P(victoria) creciente al bajar los puntos del rival, salvo en el tope | 0 incumplimientos entre las 35 selecciones |
| U8 | Simetría en sede neutral, diferencia ≤ 1 × 10⁻¹² | 8,9 × 10⁻¹⁶ |

**Criterio de hecho:** los 8 umbrales respondidos sí o no con cifra; las tres decisiones de abajo cerradas; 0 ficheros de `src/` modificados; gate declarado.

**Configuración:** Opus, esfuerzo alto (§6).

## T2 — Módulo de datos y artículo explicativo

No depende de T1: el artículo no usa la fuerza.

**Tarea única:** `src/data/mundialFemenino2027.js` (módulo puro, patrón de `copaIntercontinental2026.js`) y `src/ArticuloMundialFemenino.jsx`, que lo lee como fuente única.

- Ruta `#/mundial-femenino` en `src/App.jsx`.
- Menú de selecciones y tarjeta en `src/Landing.jsx`, solo con «Explicación».
- El artículo dice solo lo 🟢. Las plazas de repesca se muestran con sus dos candidatas.

**Criterio de hecho:** 8 grupos de 4, 29 selecciones y 3 plazas provisionales, 48 + 16 = 64 partidos, 8 sedes; cantidades del artículo iguales a las del módulo; `npx vite build` limpio; el resto de rutas sin regresión; 0 px de barra horizontal a 360 y 1280 px; gate declarado.

**Configuración:** Sonnet, esfuerzo medio, sin extended thinking (§6). Los datos están en el anexo.

## T3 — Simulador

Requiere T1 y T2. Dos sesiones, cada una con su rama y su gate.

**T3a, fase de grupos:** ruta `#/simulador-mundial-femenino`, selector de ganadora en las tres repescas, calendario oficial, clasificación con los desempates del art. 13 y motor ponderado.

La rama de la vista va **antes** que la de `#/simulador` en `App.jsx`, como la de la AFC: el prefijo coincide.

**T3b, eliminatorias:** octavos a final y tercer puesto, con «Simular» y «Restaurar» por fase y para toda la competición.

**Criterio de hecho**
- 48 de 48 y 16 de 16 partidos resueltos con «Simular todo»; 1 000 simulaciones hasta campeona con 0 sin resolver.
- 0 selecciones repetidas o perdidas entre rondas; 0 cruces entre dos del mismo grupo antes de la final o del tercer puesto.
- Casos de desempate por script: empate a dos, a tres con reaplicación y a cuatro; empate total resuelto por ranking.
- Umbrales de T1 cumplidos.
- `scripts/ponderacion-umbrales.mjs` con 0 fallos: la EURO y la Nations League no cambian.
- Gate declarado.

**Configuración:** Opus para el Paso 0 y el cambio del motor; Sonnet para el resto una vez definido.

## T4 — Repesca y resultados reales

1. Tras la repesca, sustituir las tres plazas provisionales y actualizar el ranking si FIFA ha publicado otro.
2. Del 24/06 al 25/07, cargar resultados con la regla permanente de `SISTEMA.md` §8. Los empates que dependan de la conducta se resuelven con la clasificación oficial, no con el simulador.

## Decisiones de Carlos

1. **¿Ventaja de local para Brasil?** Recomendación: sí, η=0,20 solo en sus partidos; el resto, sede neutral. Las cifras de esta ficha van sin ella.
2. **¿Ranking fijo?** Recomendación: fijo, el del 07/12/2026, y una única actualización con el último publicado antes del torneo.
3. **¿Sorteo editable?** Recomendación: no. Es real y ya está hecho, igual que en la EURO 2028.

## Fuera de alcance

Simular el sorteo, tarjetas, goleadoras, fase de clasificación, ediciones anteriores, versión para incrustar (embed) y ponderar otras competiciones.

## Riesgos

- **Motor compartido:** T3a toca funciones que usan la EURO y la Nations League, ya en producción y en el embed de clientes. De ahí el criterio de 0 cambios.
- **Horarios:** FIFA avisa de que pueden cambiar. Son hora de Brasil (UTC−3); en la península son 5 horas más, y los partidos que empiezan a las 19:00 o más tarde caen ya en el día siguiente.
- **Numeración:** el orden de los números no es el cronológico (el 2 se juega después del 3 y el 4).
- **Nombres:** FIFA usa «DPR Korea», «Korea Republic» y «China PR». Aquí: Corea del Norte, Corea del Sur y China.

## Pregunta para la planificación

¿Se empieza por T2 (explicación, con datos ya cerrados) o por T1 (diseño de la fuerza)? Recomendación: T1, porque desbloquea el simulador, que es la parte grande.

## Fuentes

- Reglamento 🟢: https://digitalhub.fifa.com/asset/1b63b1c0-3612-40ed-8ef2-ab281e6f8f41/Regulations-for-the-FIFA-Women-s-World-Cup-2027_EN.pdf
- Calendario del 11/12/2026 🟢: https://digitalhub.fifa.com/asset/5e47cb18-859f-4402-8dcc-5da558f96999/FWWC27_Match_Schedule_11_12_2026.pdf
- Repesca 🟢: https://inside.fifa.com/news/fixtures-final-phase-womens-world-cup-2027-play-off-tournament-draw
- Ranking femenino del 07/12/2026 🟢: https://inside.fifa.com/fifa-world-ranking/women
- Contraste y goles de 2019 y 2023 🟡: https://en.wikipedia.org/wiki/2027_FIFA_Women%27s_World_Cup y las páginas de esas ediciones

## Anexo — Datos para T2

### A. Grupos y fuerza

Posición del sorteo, y entre paréntesis puesto y puntos del ranking FIFA del 07/12/2026.

| Grupo | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| A | Brasil (7.º, 1971) | Nueva Zelanda (33.º, 1652) | Corea del Norte (12.º, 1917) | Repesca 1 |
| B | Inglaterra (2.º, 2030) | Marruecos (65.º, 1394) | Colombia (22.º, 1780) | Dinamarca (11.º, 1920) |
| C | España (1.º, 2121) | Australia (15.º, 1831) | Malaui (99.º, 1198) | Argentina (29.º, 1699) |
| D | Canadá (8.º, 1934) | China (19.º, 1786) | Italia (14.º, 1893) | Repesca 2 |
| E | Alemania (3.º, 2025) | Repesca 3 | Corea del Sur (20.º, 1785) | Noruega (13.º, 1897) |
| F | Francia (6.º, 1983) | Islandia (16.º, 1827) | Camerún (60.º, 1435) | Jamaica (35.º, 1611) |
| G | Japón (5.º, 1994) | México (28.º, 1709) | Países Bajos (9.º, 1927) | Argelia (73.º, 1349) |
| H | Estados Unidos (4.º, 2006) | Filipinas (39.º, 1556) | Irlanda (17.º, 1796) | Suecia (10.º, 1921) |

| Repesca | Cruce |
|---|---|
| Repesca 1 | Austria (23.º, 1759) – El Salvador (77.º, 1305) |
| Repesca 2 | Venezuela (42.º, 1515) – Sudáfrica (49.º, 1486) |
| Repesca 3 | Haití (45.º, 1504) – Ghana (55.º, 1449) |

### B. Fase de grupos (48 partidos)

Hora local de Brasil. El número es el oficial de FIFA.

| N.º | Grupo | Fecha | Hora | Partido | Sede |
|---|---|---|---|---|---|
| 1 | A | 24/06 | 16:00 | Brasil – Nueva Zelanda | Río de Janeiro |
| 2 | A | 25/06 | 20:00 | Corea del Norte – Repesca 1 | Salvador |
| 3 | B | 25/06 | 13:00 | Colombia – Dinamarca | Brasilia |
| 4 | B | 25/06 | 16:00 | Inglaterra – Marruecos | São Paulo |
| 5 | C | 26/06 | 15:00 | España – Australia | Belo Horizonte |
| 6 | C | 26/06 | 18:00 | Malaui – Argentina | Porto Alegre |
| 7 | D | 26/06 | 12:30 | Italia – Repesca 2 | Fortaleza |
| 8 | D | 26/06 | 21:00 | Canadá – China | Río de Janeiro |
| 9 | E | 27/06 | 12:30 | Alemania – Repesca 3 | Recife |
| 10 | E | 27/06 | 21:00 | Corea del Sur – Noruega | Brasilia |
| 11 | F | 27/06 | 15:30 | Francia – Islandia | Salvador |
| 12 | F | 27/06 | 18:00 | Camerún – Jamaica | São Paulo |
| 13 | G | 28/06 | 15:00 | Países Bajos – Argelia | Fortaleza |
| 14 | G | 28/06 | 18:00 | Japón – México | Belo Horizonte |
| 15 | H | 28/06 | 21:00 | Estados Unidos – Filipinas | Porto Alegre |
| 16 | H | 29/06 | 16:00 | Irlanda – Suecia | Salvador |
| 17 | A | 29/06 | 13:00 | Repesca 1 – Nueva Zelanda | Recife |
| 18 | A | 29/06 | 20:00 | Brasil – Corea del Norte | São Paulo |
| 19 | B | 30/06 | 18:00 | Inglaterra – Colombia | Belo Horizonte |
| 20 | B | 30/06 | 15:00 | Dinamarca – Marruecos | Porto Alegre |
| 21 | C | 30/06 | 21:00 | Argentina – Australia | Río de Janeiro |
| 22 | C | 01/07 | 14:00 | España – Malaui | Brasilia |
| 23 | D | 01/07 | 20:00 | Repesca 2 – China | Recife |
| 24 | D | 01/07 | 17:00 | Canadá – Italia | São Paulo |
| 25 | E | 02/07 | 16:00 | Alemania – Corea del Sur | Fortaleza |
| 26 | E | 02/07 | 19:00 | Noruega – Repesca 3 | Salvador |
| 27 | F | 02/07 | 13:00 | Jamaica – Islandia | Belo Horizonte |
| 28 | F | 03/07 | 16:00 | Francia – Camerún | Porto Alegre |
| 29 | G | 03/07 | 13:00 | Argelia – México | Recife |
| 30 | G | 03/07 | 20:00 | Japón – Países Bajos | Río de Janeiro |
| 31 | H | 04/07 | 13:00 | Suecia – Filipinas | Fortaleza |
| 32 | H | 04/07 | 16:00 | Estados Unidos – Irlanda | São Paulo |
| 33 | A | 04/07 | 19:00 | Nueva Zelanda – Corea del Norte | Salvador |
| 34 | A | 04/07 | 19:00 | Repesca 1 – Brasil | Brasilia |
| 35 | B | 05/07 | 16:00 | Marruecos – Colombia | Recife |
| 36 | B | 05/07 | 16:00 | Dinamarca – Inglaterra | Río de Janeiro |
| 37 | C | 05/07 | 19:00 | Argentina – España | Belo Horizonte |
| 38 | C | 05/07 | 19:00 | Australia – Malaui | Porto Alegre |
| 39 | D | 06/07 | 20:00 | Repesca 2 – Canadá | Fortaleza |
| 40 | D | 06/07 | 20:00 | China – Italia | Brasilia |
| 41 | E | 07/07 | 14:00 | Repesca 3 – Corea del Sur | Recife |
| 42 | E | 07/07 | 14:00 | Noruega – Alemania | Belo Horizonte |
| 43 | F | 07/07 | 17:00 | Islandia – Camerún | Salvador |
| 44 | F | 07/07 | 17:00 | Jamaica – Francia | Río de Janeiro |
| 45 | G | 08/07 | 16:00 | México – Países Bajos | Fortaleza |
| 46 | G | 08/07 | 16:00 | Argelia – Japón | São Paulo |
| 47 | H | 08/07 | 21:00 | Suecia – Estados Unidos | Brasilia |
| 48 | H | 08/07 | 21:00 | Filipinas – Irlanda | Porto Alegre |

### C. Eliminatorias (16 partidos)

| N.º | Ronda | Fecha | Hora | Cruce | Sede |
|---|---|---|---|---|---|
| 49 | Octavos | 10/07 | 20:00 | 1.º A – 2.º B | Fortaleza |
| 50 | Octavos | 10/07 | 16:00 | 1.º C – 2.º D | Recife |
| 51 | Octavos | 11/07 | 13:00 | 1.º B – 2.º A | Belo Horizonte |
| 52 | Octavos | 11/07 | 17:00 | 1.º D – 2.º C | São Paulo |
| 53 | Octavos | 12/07 | 16:00 | 1.º E – 2.º F | Porto Alegre |
| 54 | Octavos | 12/07 | 20:00 | 1.º G – 2.º H | Salvador |
| 55 | Octavos | 13/07 | 14:00 | 1.º F – 2.º E | Fortaleza |
| 56 | Octavos | 13/07 | 18:00 | 1.º H – 2.º G | Brasilia |
| 57 | Cuartos | 16/07 | 20:00 | Ganador 49 – Ganador 50 | Belo Horizonte |
| 58 | Cuartos | 16/07 | 16:00 | Ganador 53 – Ganador 54 | Río de Janeiro |
| 59 | Cuartos | 17/07 | 17:00 | Ganador 51 – Ganador 52 | Fortaleza |
| 60 | Cuartos | 17/07 | 13:00 | Ganador 55 – Ganador 56 | São Paulo |
| 61 | Semifinal | 20/07 | 16:00 | Ganador 57 – Ganador 58 | São Paulo |
| 62 | Semifinal | 21/07 | 16:00 | Ganador 59 – Ganador 60 | Río de Janeiro |
| 63 | Tercer puesto | 24/07 | 16:00 | Perdedor 61 – Perdedor 62 | São Paulo |
| 64 | Final | 25/07 | 16:00 | Ganador 61 – Ganador 62 | Río de Janeiro |
