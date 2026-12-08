// Umbrales de aceptación de la ponderación por fuerza (clasificación EURO 2028 y Nations League).
// Fijados con Carlos el 08/12/2026 antes de implementar (U1-U9). Falla con código 1 si alguno no se cumple.
// Uso: npx vite build --config vite.sim.config.mjs && node scripts/ponderacion-umbrales.mjs
import {
  POND_CFG, rankingNLProvisionalReal, poissonTruncada, lambdasPartido, probabilidadesPartido, golesPartido,
  eliminatoriaPonderada, partidoUnicoPonderado, estadoEliminatoria, estadoPartidoUnico,
  EQ_SORTEO_REAL, eqCalendarioReal,
} from "../dist-sim/App.js";

const fallos = [];
const pct = (x) => `${(100 * x).toFixed(1)} %`;
const comprobar = (id, ok, detalle) => { console.log(`${ok ? "[OK]   " : "[FALLA]"} ${id}: ${detalle}`); if (!ok) fallos.push(id); };
const entre = (x, a, b) => x >= a && x <= b;

console.log(`Parámetros: μ=${POND_CFG.mu}, β=${POND_CFG.beta}, η=${POND_CFG.eta}, d=(pos_visitante−pos_local)/${POND_CFG.escala}, |d|≤${POND_CFG.dMax}, máx. ${POND_CFG.nMax} goles, prórroga ×${POND_CFG.factorProrroga.toFixed(4)}\n`);

// ---- Ranking provisional NL 2026/27 (fuerza) ----
const rk = rankingNLProvisionalReal();
comprobar("R1 ranking con 54 selecciones", rk.size === 54 && new Set(rk.values()).size === 54, `${rk.size} selecciones, posiciones 1-${Math.max(...rk.values())}`);
const errBombo = [];
EQ_SORTEO_REAL.forEach((g) => g.equipos.forEach((e) => {
  if (e.placeholder) e.equipos.forEach((n) => { if (rk.get(n) > 8) errBombo.push(`${n} (${rk.get(n)}) no está entre los 8 de cuartos`); });
  else if (Math.ceil(rk.get(e.nombre) / 12) !== e.bombo) errBombo.push(`${e.nombre}: puesto ${rk.get(e.nombre)}, bombo ${e.bombo}`);
}));
comprobar("R2 ranking coherente con los bombos del sorteo real", errBombo.length === 0, errBombo.length ? errBombo.join("; ") : "54 de 54 en su bombo");
console.log(`   Posiciones: España ${rk.get("España")}, Francia ${rk.get("Francia")}, Italia ${rk.get("Italia")}, Inglaterra ${rk.get("Inglaterra")}, Portugal ${rk.get("Portugal")}, Andorra ${rk.get("Andorra")}, Liechtenstein ${rk.get("Liechtenstein")}\n`);

// ---- U1-U5: partidos de referencia ----
const p = (l, v) => probabilidadesPartido(l, v);
const linea = (l, v) => { const r = p(l, v); return `${l}–${v}: d=${r.d.toFixed(3)}, λ=${r.local.toFixed(3)}/${r.visitante.toFixed(3)} · V ${pct(r.victoria)} · E ${pct(r.empate)} · D ${pct(r.derrota)}`; };
let r = p("España", "Liechtenstein");
comprobar("U1 España–Liechtenstein: V ≥ 85 %, D ≤ 5 %", r.victoria >= 0.85 && r.derrota <= 0.05, linea("España", "Liechtenstein"));
r = p("Liechtenstein", "España");
comprobar("U2 Liechtenstein–España: gana España ≥ 75 %, gana Liechtenstein ≤ 8 %", r.derrota >= 0.75 && r.victoria <= 0.08, linea("Liechtenstein", "España"));
r = p("España", "Francia");
comprobar("U3 España–Francia: V y D en 28-45 %, E en 22-30 %", entre(r.victoria, 0.28, 0.45) && entre(r.derrota, 0.28, 0.45) && entre(r.empate, 0.22, 0.30), linea("España", "Francia"));
r = p("Andorra", "Italia");
comprobar("U4 Andorra–Italia: gana Italia ≥ 65 %, gana Andorra ≤ 12 %", r.derrota >= 0.65 && r.victoria <= 0.12, linea("Andorra", "Italia"));
r = p("Inglaterra", "Portugal");
comprobar("U5 Inglaterra–Portugal (control): V local ≤ 52 %", r.victoria <= 0.52, linea("Inglaterra", "Portugal"));

// ---- U6: media de goles en los 192 partidos del calendario oficial, en las 16 combinaciones de cuartos ----
const QF = { QF1: ["Portugal", "Países Bajos"], QF2: ["Francia", "España"], QF3: ["Alemania", "Bélgica"], QF4: ["Inglaterra", "Noruega"] };
let minMedia = Infinity, maxMedia = -Infinity;
for (let mask = 0; mask < 16; mask++) {
  const gan = {}; Object.keys(QF).forEach((qf, i) => { gan[qf] = QF[qf][mask & (1 << i) ? 1 : 0]; });
  const partidos = EQ_SORTEO_REAL.flatMap((g) => {
    const res = g.equipos.map((e) => (e.placeholder ? { nombre: e.tipoQF === "ganador" ? gan[e.qf] : e.equipos.find((x) => x !== gan[e.qf]) } : e));
    return eqCalendarioReal(g.id, g.equipos, res);
  });
  const media = partidos.reduce((s, m) => s + p(m.local, m.visitante).goles, 0) / partidos.length;
  minMedia = Math.min(minMedia, media); maxMedia = Math.max(maxMedia, media);
}
comprobar("U6 media de goles en los 192 partidos, entre 2,5 y 3,2", minMedia >= 2.5 && maxMedia <= 3.2, `de ${minMedia.toFixed(3)} a ${maxMedia.toFixed(3)} en las 16 combinaciones de cuartos`);

// ---- U7-U9: monotonía, simetría y sede neutral ----
const nombres = [...rk.keys()].sort((a, b) => rk.get(a) - rk.get(b));
let noMonotonas = 0;
for (const local of nombres) {
  let anterior = -1;
  for (const vis of nombres) { if (vis === local) continue; const v = p(local, vis).victoria; if (!(v > anterior)) noMonotonas++; anterior = v; }
}
comprobar("U7 monotonía: P(V local) estrictamente creciente con el puesto del rival", noMonotonas === 0, `${noMonotonas} incumplimientos en ${54 * 53} pares`);
let maxAsim = 0;
for (const a of nombres) for (const b of nombres) { if (a === b) continue; maxAsim = Math.max(maxAsim, Math.abs(probabilidadesPartido(a, b, true).victoria - probabilidadesPartido(b, a, true).derrota)); }
comprobar("U8 simetría en sede neutral: P(V | A–B) = P(D | B–A)", maxAsim <= 1e-12, `diferencia máxima ${maxAsim.toExponential(2)} en ${54 * 53} pares`);
const igual = probabilidadesPartido("España", "España", true);
comprobar("U9 sede neutral entre iguales: P(V) = P(D)", Math.abs(igual.victoria - igual.derrota) <= 1e-12 && igual.d === 0, `V ${pct(igual.victoria)} · E ${pct(igual.empate)} · D ${pct(igual.derrota)}`);

// ---- Comprobaciones del muestreo ----
const pt = poissonTruncada(4.8);
comprobar("M1 truncado en 11 goles y renormalizado", pt.length === POND_CFG.nMax + 1 && Math.abs(pt.reduce((s, x) => s + x, 0) - 1) < 1e-12, `${pt.length} valores, suma ${pt.reduce((s, x) => s + x, 0).toFixed(15)}`);
const N = 200000;
let v = 0, e = 0, d = 0, maxGoles = 0;
for (let i = 0; i < N; i++) { const g = golesPartido("España", "Liechtenstein"); maxGoles = Math.max(maxGoles, g.gl, g.gv); if (g.gl > g.gv) v++; else if (g.gl === g.gv) e++; else d++; }
const ex = p("España", "Liechtenstein");
const dif = Math.max(Math.abs(v / N - ex.victoria), Math.abs(e / N - ex.empate), Math.abs(d / N - ex.derrota));
comprobar("M2 el muestreo reproduce las probabilidades exactas (±0,5 puntos)", dif <= 0.005 && maxGoles <= 11, `${N} partidos España–Liechtenstein: V ${pct(v / N)} · E ${pct(e / N)} · D ${pct(d / N)}; máx. ${maxGoles} goles`);
let sinResolver = 0, conPen = 0, penA = 0;
for (let i = 0; i < 50000; i++) {
  const t = eliminatoriaPonderada("España", "Francia"); const est = estadoEliminatoria(t);
  if (est.fase !== "resuelto") sinResolver++;
  if (t.penA !== undefined) { conPen++; if (t.penA > t.penB) penA++; }
  const f = partidoUnicoPonderado("España", "Francia", true); if (estadoPartidoUnico(f).fase !== "resuelto") sinResolver++;
  if (f.penA !== undefined) { conPen++; if (f.penA > f.penB) penA++; }
}
comprobar("M3 eliminatorias y partidos únicos siempre resueltos; penaltis al 50 % (45-55 %)", sinResolver === 0 && entre(penA / conPen, 0.45, 0.55), `${sinResolver} sin resolver de 100000; ${conPen} tandas, gana el lado A el ${pct(penA / conPen)}`);
comprobar("M4 sin fuerza (equipo desconocido) → motor uniforme", lambdasPartido("Equipo X", "España") === null && eliminatoriaPonderada("Equipo X", "España") === null, "lambdasPartido y eliminatoriaPonderada devuelven null");

console.log(`\nTotal de fallos: ${fallos.length}${fallos.length ? " (" + fallos.join(", ") + ")" : ""}`);
process.exit(fallos.length ? 1 : 0);
