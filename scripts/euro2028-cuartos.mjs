// Comprueba las 16 combinaciones de ganadores de los cuartos de la Liga A de la Nations League
// sobre el sorteo real de la clasificación EURO 2028 (EQ_SORTEO_REAL) y su calendario oficial.
// Uso: npx vite build --config vite.sim.config.mjs && node scripts/euro2028-cuartos.mjs
import { EQ_SORTEO_REAL, eqResolverCuartos, eqCalendarioReal, eqObtenerRankingProvisional } from "../dist-sim/App.js";

// Destino esperado (prompt de Carlos del 08/12/2026, ids internos del repo).
const ESPERADO = {
  QF1: { equipos: ["Portugal", "Países Bajos"], ganador: "C", derrotado: "G" },
  QF2: { equipos: ["Francia", "España"], ganador: "A", derrotado: "B" },
  QF3: { equipos: ["Alemania", "Bélgica"], ganador: "F", derrotado: "I" },
  QF4: { equipos: ["Inglaterra", "Noruega"], ganador: "E", derrotado: "D" },
};
const ranking = eqObtenerRankingProvisional().ranking; // solo se usan los nombres (54)
const fallos = [];
const ids = Object.keys(ESPERADO);
let combos = 0;
for (let mask = 0; mask < 16; mask++) {
  combos++;
  const resultados = {};
  ids.forEach((qf, i) => {
    const [x, y] = ESPERADO[qf].equipos;
    const gan = mask & (1 << i) ? y : x;
    resultados[qf] = { ganador: gan, derrotado: gan === x ? y : x };
  });
  const sorteo = eqResolverCuartos(EQ_SORTEO_REAL, resultados, ranking);
  const nombres = sorteo.flatMap((g) => g.equipos.map((e) => e?.nombre));
  if (nombres.length !== 54 || new Set(nombres).size !== 54 || nombres.some((n) => !n)) fallos.push(`combo ${mask}: ${new Set(nombres).size} selecciones distintas de ${nombres.length}`);
  for (const qf of ids) {
    const { ganador, derrotado } = ESPERADO[qf];
    const enG = sorteo.find((g) => g.id === ganador).equipos.map((e) => e.nombre);
    const enD = sorteo.find((g) => g.id === derrotado).equipos.map((e) => e.nombre);
    if (!enG.includes(resultados[qf].ganador)) fallos.push(`combo ${mask}: ganador ${qf} (${resultados[qf].ganador}) no está en ${ganador}`);
    if (!enD.includes(resultados[qf].derrotado)) fallos.push(`combo ${mask}: derrotado ${qf} (${resultados[qf].derrotado}) no está en ${derrotado}`);
  }
  // Los demás 46 equipos no se mueven.
  EQ_SORTEO_REAL.forEach((g) => g.equipos.forEach((e, i) => {
    if (!e.placeholder && sorteo.find((x) => x.id === g.id).equipos[i].nombre !== e.nombre) fallos.push(`combo ${mask}: ${e.nombre} cambia en ${g.id}`);
  }));
  // Calendario oficial: 12 grupos, 192 partidos, y cada partido entre equipos del grupo.
  let partidos = 0;
  sorteo.forEach((g) => {
    const sin = EQ_SORTEO_REAL.find((x) => x.id === g.id).equipos;
    const cal = eqCalendarioReal(g.id, sin, g.equipos);
    if (!cal) { fallos.push(`combo ${mask}: grupo ${g.id} sin calendario oficial`); return; }
    const del = new Set(g.equipos.map((e) => e.nombre));
    cal.forEach((m) => { if (!del.has(m.local) || !del.has(m.visitante)) fallos.push(`combo ${mask}: ${m.clave} con equipo ajeno`); });
    partidos += cal.length;
  });
  if (partidos !== 192) fallos.push(`combo ${mask}: ${partidos} partidos (esperados 192)`);
}
console.log(`Combinaciones comprobadas: ${combos} de 16`);
console.log(`Fallos: ${fallos.length}`);
fallos.slice(0, 20).forEach((f) => console.log("  " + f));
process.exit(fallos.length ? 1 : 0);
