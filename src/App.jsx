import React, { useState, useMemo, useEffect, useRef } from "react";
import Landing from "./Landing.jsx";
import Articulo from "./Articulo.jsx";
import ArticuloFaseLiga from "./ArticuloFaseLiga.jsx";
import ArticuloNationsLeague from "./ArticuloNationsLeague.jsx";
import ArticuloEuro2028 from "./ArticuloEuro2028.jsx";
import ArticuloAFCChampionsElite from "./ArticuloAFCChampionsElite.jsx";
import ArticuloProcedimientoSorteoUCL from "./ArticuloProcedimientoSorteoUCL.jsx";
import ArticuloCopaIntercontinental from "./ArticuloCopaIntercontinental.jsx";
import ArticuloCopaDelRey from "./ArticuloCopaDelRey.jsx";
import ResultadosReales from "./ResultadosReales.jsx";
import useDocumentMeta from "./useDocumentMeta.js";
import { resolverMarcaEmbed } from "./data/embedClientes.js";
import { REGLA_DESEMPATE, EQUIPOS, PLAZA_CONMEBOL, PARTIDOS } from "./data/copaIntercontinental2026.js";
import { CATEGORIAS as CATEGORIAS_REY, EQUIPOS as EQUIPOS_REY, PREVIA as PREVIA_REY, R1 as R1_REY, R1_RESULTADOS_REAL as R1_RESULTADOS_REAL_REY, R2_SORTEO_REAL as R2_SORTEO_REAL_REY, R2_RESULTADOS_REAL as R2_RESULTADOS_REAL_REY, CATEGORIA_SORTEO as CATEGORIA_SORTEO_REY, SUPERCOPA_IDS as SUPERCOPA_IDS_REY, EUROPA_REY as EUROPA_REY_DATOS, R3_SORTEO_REAL as R3_SORTEO_REAL_REY, R4_SORTEO_REAL as R4_SORTEO_REAL_REY, R5_SORTEO_REAL as R5_SORTEO_REAL_REY, SF_SORTEO_REAL as SF_SORTEO_REAL_REY, R3_RESULTADOS_REAL as R3_RESULTADOS_REAL_REY, R4_RESULTADOS_REAL as R4_RESULTADOS_REAL_REY, R5_RESULTADOS_REAL as R5_RESULTADOS_REAL_REY } from "./data/copaDelRey2026.js";
import { useResultadosReales, precargarRonda, ganadorRealR1, perdedorRealR1, sorteoRealParaPool } from "./datosReales.js";

// ============================================================
// FUNCIONES COMPARTIDAS
// ============================================================
function estadoEliminatoria(r) {
  if (!r || r.idaA === undefined || r.idaB === undefined || r.vueltaA === undefined || r.vueltaB === undefined)
    return { fase: "sin_datos", aggTied: false, etTied: false };
  let aggA = Number(r.idaA) + Number(r.vueltaA), aggB = Number(r.idaB) + Number(r.vueltaB);
  if (aggA !== aggB) return { fase: "resuelto", ganador: aggA > aggB ? "A" : "B", aggTied: false, etTied: false };
  if (r.etA === undefined || r.etB === undefined) {
    // Sin prórroga registrada: si ya hay un marcador de penaltis (dataset real sin
    // desglose de prórroga), se resuelve directo por penaltis en vez de pedir la
    // prórroga que no se puede rellenar.
    if (r.penA !== undefined && r.penB !== undefined && Number(r.penA) !== Number(r.penB)) {
      return { fase: "resuelto", ganador: Number(r.penA) > Number(r.penB) ? "A" : "B", aggTied: true, etTied: true };
    }
    return { fase: "necesita_prorroga", aggTied: true, etTied: false };
  }
  const etA = aggA + Number(r.etA), etB = aggB + Number(r.etB);
  if (etA !== etB) return { fase: "resuelto", ganador: etA > etB ? "A" : "B", aggTied: true, etTied: false };
  if (r.penA === undefined || r.penB === undefined || Number(r.penA) === Number(r.penB)) return { fase: "necesita_penaltis", aggTied: true, etTied: true };
  return { fase: "resuelto", ganador: Number(r.penA) > Number(r.penB) ? "A" : "B", aggTied: true, etTied: true };
}
// Ganador/perdedor de un cruce con lados fijos {a,b} (Ronda 1) dado un resultado
// concreto — se usa tanto sobre el resultado en vivo como sobre el resultado
// real "congelado", para poder comparar ambos y detectar cuándo una edición
// cambia quién pasa de ronda (ver cascadaInvalidez en los hooks de competición).
function ganadorTie(tie, resultado) {
  if (!tie) return null;
  const est = estadoEliminatoria(resultado);
  return est.fase === "resuelto" ? (est.ganador === "A" ? tie.a : tie.b) : null;
}
function perdedorTie(tie, resultado) {
  if (!tie) return null;
  const est = estadoEliminatoria(resultado);
  return est.fase === "resuelto" ? (est.ganador === "A" ? tie.b : tie.a) : null;
}
// "real": el resultado real ya tiene ganador (agregado no empatado). "real-incompleto":
// el dataset trae ida/vuelta reales pero el agregado quedó empatado y no hay desglose
// de prórroga/penaltis — no se bloquea (el usuario tiene que completarlo él mismo).
function estadoOrigenReal(resultado) {
  return estadoEliminatoria(resultado).fase === "resuelto" ? "real" : "real-incompleto";
}
// ¿Hay algún cruce con base real que ahora mismo no esté en su estado real (fue
// invalidado por cascada, editado, o su marcador difiere del real)? Sirve tanto
// para habilitar el botón "Restaurar todos los reales" como para calcular a
// quién le toca.
// Ronda 3 y Playoff los decide un sorteo — pero ese sorteo YA se hizo en la
// realidad. En vez de simular uno nuevo, se intenta reconstruir el sorteo real
// emparejando el pool de equipos que llega a la ronda (por ruta) contra los
// cruces reales del dataset (sorteoRealParaPool, en datosReales.js). Solo se
// usa si TODAS las rutas emparejan completo — si falta alguna (dataset
// incompleto para esa ronda, o un resultado editado que ya no corresponde a la
// realidad), no se toca nada y la ronda se sortea/simula como siempre.
// Precarga resR3/resPO a partir de un sorteo ya dado (real o restaurado), con
// el mismo sistema de origen "real"/"real-incompleto" que usan las demás rondas.
function precargarDesdeSorteo(datosReales, competicion, dsRonda, sorteo, setRes, setReal, origenHook) {
  const pre = precargarRonda(datosReales, competicion, dsRonda, sorteo.cruces.map((c) => ({ id: c.id, a: c.cabeza.nombre, b: c.rival.nombre })));
  setRes(pre); setReal(pre);
  origenHook.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
}
function intentarSorteoRealRonda(datosReales, competicion, dsRonda, poolsPorRuta, setSorteo, setRes, setReal, origenHook, setSorteoReal) {
  const rutas = Object.keys(poolsPorRuta);
  if (rutas.length === 0) return;
  let porRuta = rutas.map((ruta) => [ruta, sorteoRealParaPool(datosReales, competicion, dsRonda, poolsPorRuta[ruta])]);
  if (porRuta.some(([, r]) => !r.completo)) {
    // Algunos cruces reales no respetan la separación por ruta del sorteo
    // simulado (p. ej. en el Playoff de Europa League varios cruces mezclan
    // equipos de la Ruta Campeones con equipos de la Ruta Liga en un único
    // sorteo real). Si emparejar cada ruta por separado deja algo suelto, se
    // reintenta contra la unión de todas las plazas; cada cruce resultante
    // hereda la ruta de "cabeza" para mantener el agrupado visual.
    const union = rutas.flatMap((r) => poolsPorRuta[r]);
    const combinado = sorteoRealParaPool(datosReales, competicion, dsRonda, union);
    if (!combinado.completo) return;
    porRuta = rutas.map((ruta) => [ruta, { cruces: [], completo: true }]);
    combinado.cruces.forEach((c) => {
      const ruta = rutas.find((r) => poolsPorRuta[r].some((p) => p.nombre === c.cabeza.nombre)) || rutas[0];
      porRuta.find(([r]) => r === ruta)[1].cruces.push(c);
    });
  }
  const prefijo = dsRonda === "Q3" ? "R3" : "PO";
  const cruces = [];
  porRuta.forEach(([ruta, r]) => {
    const sufijo = ruta === "Campeones" ? "CP" : "LP";
    r.cruces.forEach((c, i) => cruces.push({ id: `${prefijo}-${sufijo}-${i + 1}`, ruta, cabeza: c.cabeza, rival: c.rival }));
  });
  const sorteo = { cruces, bloqueo: false, real: true };
  setSorteo(sorteo);
  if (setSorteoReal) setSorteoReal(sorteo);
  precargarDesdeSorteo(datosReales, competicion, dsRonda, sorteo, setRes, setReal, origenHook);
}
const CAMPOS_RESULTADO = ["idaA", "idaB", "vueltaA", "vueltaB", "etA", "etB", "penA", "penB"];
function idsDivergentesDeReal(real, resActual, origen) {
  if (!real) return [];
  return Object.keys(real).filter((id) => {
    const o = origen[id];
    if (o !== "real" && o !== "real-incompleto") return true;
    const r = resActual[id] || {};
    const b = real[id];
    return CAMPOS_RESULTADO.some((k) => b[k] !== r[k]);
  });
}
// Recalcula, para los cruces de una ronda con lados "aRef/bRef" que pueden ser
// referencias a un tie de la ronda anterior (prefijo refPrefix, p. ej. "R1-"),
// qué cruces confirmados/reales-incompletos ya no corresponden al cruce real
// (invalidar) y cuáles habían quedado invalidados pero la ronda anterior ha
// vuelto a coincidir con la realidad, así que se pueden restaurar (revalidar) —
// solo si el usuario no ha vuelto a introducir nada él mismo mientras tanto.
//
// El "ganador real" se saca del dataset (ganadorRealR1), no del resultado local
// congelado: un cruce real "incompleto" (agregado empatado sin desglose de
// prórroga/penaltis) sí tiene un ganador real conocido aunque la app no pueda
// representar el marcador completo — si se comparara contra el resultado local
// tratando "sin ganador local" como "coincide siempre", cualquier resolución que
// el usuario le diera (acertada o no) revalidaría el cruce siguiente igual.
function calcularCascadaR2(cruces, refPrefix, datosReales, competicion, resR1, tieLookupR1, origenR2, resR2, realR2) {
  const invalidos = [], revalidos = [];
  cruces.forEach((t) => {
    const refs = [t.aRef, t.bRef].filter((r) => r.startsWith(refPrefix));
    const coincide = refs.every((ref) => {
      const r1tie = tieLookupR1(ref);
      const realWinner = datosReales ? ganadorRealR1(datosReales, competicion, r1tie) : null;
      return !realWinner || realWinner === ganadorTie(r1tie, resR1[ref]);
    });
    const origenActual = origenR2[t.id];
    if ((origenActual === "real" || origenActual === "real-incompleto") && !coincide) invalidos.push(t.id);
    else if (!origenActual && resR2[t.id] === undefined && realR2 && t.id in realR2 && coincide) revalidos.push(t.id);
  });
  return { invalidos, revalidos };
}
function resumenTexto(r) {
  if (!r) return "";
  let partes = [];
  if (r.idaA !== undefined && r.idaB !== undefined) partes.push(`Ida ${r.idaA}-${r.idaB}`);
  if (r.vueltaA !== undefined && r.vueltaB !== undefined) {
    let linea = `Vuelta ${r.vueltaB}-${r.vueltaA}`;
    const extras = [];
    if (r.etA !== undefined && r.etB !== undefined) extras.push(`prórroga ${r.etB}-${r.etA}`);
    if (r.penA !== undefined && r.penB !== undefined) extras.push(`pen. ${r.penB}-${r.penA}`);
    if (extras.length) linea += ` (${extras.join(") (")})`;
    partes.push(linea);
  }
  return partes.join(" · ");
}
function validar(value) {
  if (value === "") return undefined;
  const n = parseInt(value, 10);
  if (isNaN(n) || n < 0) return "INVALIDO";
  return n;
}
function rnd5() { return Math.floor(Math.random() * 6); } // 0-5
// `fuerza` (opcional): { a, b } con los nombres de las selecciones (a juega la ida en casa, b la vuelta).
// Solo la pasan la clasificación EURO 2028 y la Nations League; sin ella, o si falta la fuerza de
// alguna de las dos, el motor uniforme de siempre.
function generarResultadoAleatorio(fuerza) {
  const ponderado = fuerza ? eliminatoriaPonderada(fuerza.a, fuerza.b) : null;
  if (ponderado) return ponderado;
  let r = { idaA: rnd5(), idaB: rnd5(), vueltaA: rnd5(), vueltaB: rnd5() };
  if (r.idaA + r.vueltaA === r.idaB + r.vueltaB) {
    r.etA = rnd5(); r.etB = rnd5();
    if (r.idaA + r.vueltaA + r.etA === r.idaB + r.vueltaB + r.etB) { r.penA = rnd5(); r.penB = r.penA === 5 ? r.penA - 1 : r.penA + 1; }
  }
  return r;
}
function shuffleCopy(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// División en bombos: bombo 1 (cabezas de serie, mejor coeficiente) y bombo 2 (resto).
// La usan tanto el sorteo automático como el editor manual, para que ambos apliquen
// exactamente el mismo criterio de bombos.
function bomboSplit(plazas) {
  const ordenadas = [...plazas].sort((a, b) => b.coef - a.coef);
  const mitad = ordenadas.length / 2;
  return { cabezas: ordenadas.slice(0, mitad), resto: ordenadas.slice(mitad) };
}
function sortear(plazas) {
  if (plazas.length < 2) return { error: `Faltan equipos (solo ${plazas.length} disponible/s).` };
  if (plazas.length % 2 !== 0) return { error: `Número impar de plazas (${plazas.length}) — revisa resultados o eliminados pendientes de otras competiciones.` };
  const { cabezas: cabezasOrdenadas, resto: restoOrdenado } = bomboSplit(plazas);
  const cabezas = shuffleCopy(cabezasOrdenadas);
  const resto = shuffleCopy(restoOrdenado);
  function backtrack(i, usados, asignacion) {
    if (i === cabezas.length) return asignacion;
    const candidatos = resto.map((_, idx) => idx).filter((idx) => !usados.has(idx) && resto[idx].pais !== cabezas[i].pais);
    for (const idx of shuffleCopy(candidatos)) {
      usados.add(idx);
      asignacion.push({ cabeza: cabezas[i], rival: resto[idx] });
      const res = backtrack(i + 1, usados, asignacion);
      if (res) return res;
      usados.delete(idx);
      asignacion.pop();
    }
    return null;
  }
  const resultado = backtrack(0, new Set(), []);
  if (resultado) return { cruces: resultado, bloqueo: false };
  const libres = [...resto];
  const cruces = cabezas.map((cabeza) => ({ cabeza, rival: libres.shift() }));
  if (cruces.some((c) => !c.rival)) return { error: "No se pudo completar el sorteo (datos insuficientes)." };
  return { cruces, bloqueo: true };
}

// ============================================================
// SORTEO A MANO / EDICIÓN DE UN SORTEO — misma regla que sortear():
// cada cabeza de serie (bombo 1) se empareja con un rival de bombo 2 de
// distinto país. El desplegable de cada fila SOLO ofrece rivales que
// cumplan la restricción, así que nunca se puede construir un sorteo
// ilegal desde la interfaz.
// ============================================================
function SorteoManualEditor({ ruta, plazas, crucesIniciales, onChange, colores }) {
  const { cabezas, resto } = useMemo(() => bomboSplit(plazas), [plazas]);
  const [asignacion, setAsignacion] = useState(() =>
    cabezas.map((cabeza) => {
      if (!crucesIniciales) return null;
      const cruce = crucesIniciales.find((c) => c.cabeza.nombre === cabeza.nombre);
      if (!cruce) return null;
      const idx = resto.findIndex((r) => r.nombre === cruce.rival.nombre);
      return idx === -1 ? null : idx;
    })
  );

  useEffect(() => {
    const completo = cabezas.length > 0 && asignacion.every((x) => x !== null);
    const cruces = completo ? cabezas.map((cabeza, i) => ({ cabeza, rival: resto[asignacion[i]] })) : null;
    onChange(ruta, cruces, completo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asignacion]);

  if (cabezas.length === 0) return null;

  const usados = new Set(asignacion.filter((x) => x !== null));
  const setRival = (i, raw) => setAsignacion((prev) => { const n = [...prev]; n[i] = raw === "" ? null : Number(raw); return n; });
  const selectStyle = { background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.texto, padding: "4px 6px", fontSize: 12, maxWidth: 260 };

  return (
    <div style={{ background: colores.tarjeta, border: `1px dashed ${colores.acento}`, borderRadius: 8, padding: 10, marginBottom: 10 }}>
      <div style={{ color: colores.acento, fontSize: 11, marginBottom: 8 }}>Ruta {ruta} — bombo 1 ({cabezas.length}) vs bombo 2 ({resto.length})</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {cabezas.map((cabeza, i) => {
          const actual = asignacion[i];
          const opciones = resto
            .map((r, idx) => ({ r, idx }))
            .filter(({ r, idx }) => (!usados.has(idx) || idx === actual) && r.pais !== cabeza.pais);
          return (
            <div key={cabeza.nombre} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ color: colores.texto, fontSize: 12, width: 190 }}>{cabeza.nombre} <span style={{ color: colores.textoSuave }}>({cabeza.pais})</span></span>
              <span style={{ color: colores.textoSuave, fontSize: 11 }}>vs</span>
              <select value={actual ?? ""} onChange={(e) => setRival(i, e.target.value)} style={selectStyle}>
                <option value="">— elegir rival —</option>
                {opciones.map(({ r, idx }) => <option key={r.nombre} value={idx}>{r.nombre} ({r.pais})</option>)}
              </select>
              {actual === null && opciones.length === 0 && (
                <span style={{ color: colores.alerta, fontSize: 11 }}>Sin rivales de otro país libres — cambia otra fila primero</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Agrupa uno o varios SorteoManualEditor (uno por ruta/bombo) y expone un único
// "confirmar" que solo se activa cuando TODAS las rutas están completas y son válidas.
function PanelSorteoManual({ pools, crucesIniciales, onConfirmar, onCancelar, colores, textoConfirmar = "Confirmar sorteo manual" }) {
  const rutas = Object.keys(pools);
  const [estado, setEstado] = useState({});
  const handleChange = (ruta, cruces, completo) => setEstado((prev) => ({ ...prev, [ruta]: { cruces, completo } }));
  const todoCompleto = rutas.every((r) => estado[r]?.completo);
  return (
    <div style={{ marginBottom: 16 }}>
      {rutas.map((ruta) => (
        <SorteoManualEditor key={ruta} ruta={ruta} plazas={pools[ruta]} crucesIniciales={crucesIniciales?.[ruta]} onChange={handleChange} colores={colores} />
      ))}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          disabled={!todoCompleto}
          onClick={() => onConfirmar(Object.fromEntries(rutas.map((r) => [r, estado[r].cruces])))}
          style={{ background: todoCompleto ? colores.acento : "#2A2A2A", color: todoCompleto ? colores.fondo : "#6A6A6A", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: todoCompleto ? "pointer" : "not-allowed" }}>
          ✓ {textoConfirmar}
        </button>
        <button onClick={onCancelar} style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 8, padding: "8px 16px", fontSize: 13, cursor: "pointer" }}>Cancelar</button>
      </div>
    </div>
  );
}

// Normaliza el formato de pools (algunos hooks devuelven array directo, otros {plazas, error}) a { ruta: plazas[] }
function extraerPlazas(pools) {
  return Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, Array.isArray(v) ? v : v.plazas]));
}

// Botonera para elegir cómo generar/editar un sorteo: automático, a mano, o editar uno ya hecho.
function ControlesSorteo({ sorteo, pools, poolsListas, onAuto, onConfirmarManual, colores, labelAuto, labelManualNuevo = "✍️ Sorteo a mano", labelEditar = "✏️ Editar sorteo", onRestaurarSorteoReal, hayCambioSobreSorteoReal }) {
  const [modo, setModo] = useState(null); // null | "manual" | "editar"
  useEffect(() => { setModo(null); }, [sorteo?.cruces]);
  if (modo === "manual" || modo === "editar") {
    const crucesIniciales = modo === "editar" && sorteo && !sorteo.error
      ? Object.fromEntries(Object.keys(pools).map((ruta) => [ruta, sorteo.cruces.filter((c) => c.ruta === ruta)]))
      : undefined;
    return (
      <PanelSorteoManual
        pools={pools}
        crucesIniciales={crucesIniciales}
        onConfirmar={(crucesPorRuta) => { onConfirmarManual(crucesPorRuta); setModo(null); }}
        onCancelar={() => setModo(null)}
        colores={colores}
        textoConfirmar={modo === "editar" ? "Guardar cambios del sorteo" : "Confirmar sorteo manual"}
      />
    );
  }
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: sorteo && !sorteo.error ? 12 : 20 }}>
      <BotonSorteo onClick={onAuto} disabled={!poolsListas} label={labelAuto} colores={colores} />
      <button onClick={() => setModo("manual")} disabled={!poolsListas}
        style={{ background: "none", border: `1px solid ${colores.acento}`, color: poolsListas ? colores.acento : "#6A6A6A", borderRadius: 8, padding: "10px 16px", fontSize: 13, fontWeight: 600, cursor: poolsListas ? "pointer" : "not-allowed" }}>
        {labelManualNuevo}
      </button>
      {sorteo && !sorteo.error && (
        <button onClick={() => setModo("editar")}
          style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 8, padding: "10px 16px", fontSize: 13, cursor: "pointer" }}>
          {labelEditar}
        </button>
      )}
      {onRestaurarSorteoReal && (
        <button onClick={onRestaurarSorteoReal} disabled={!hayCambioSobreSorteoReal}
          style={{ background: "none", border: `1px solid ${hayCambioSobreSorteoReal ? colores.acento : "#3A3A3A"}`, color: hayCambioSobreSorteoReal ? colores.acento : "#555", borderRadius: 8, padding: "10px 16px", fontSize: 13, cursor: hayCambioSobreSorteoReal ? "pointer" : "not-allowed" }}>
          ↩ Restaurar sorteo real
        </button>
      )}
    </div>
  );
}

// ============================================================
// COMPONENTES UI COMPARTIDOS
// ============================================================
// origen: undefined (resultado normal, introducido/simulado a mano) | "real" (resultado
// real del dataset, sin tocar) | "editado" (era real y el usuario lo ha modificado).
// bloqueado: true cuando origen === "real" y todavía no se ha pulsado "Modificar" —
// en ese estado el resultado se muestra de solo lectura, no hay inputs.
function TieResultInputs({ tie, resultado, onChange, onReset, definido = true, colores, origen, bloqueado, onDesbloquear, onRestaurar }) {
  if (!definido) return <div style={{ color: colores.alerta, fontSize: 12, fontStyle: "italic" }}>Rivales aún no definidos — no se puede introducir resultado</div>;

  if (bloqueado) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: "#5BBB7B", border: "1px solid #5BBB7B", borderRadius: 999, padding: "2px 8px" }}>✓ Confirmado</span>
        <span style={{ color: colores.textoSuave, fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }}>{resumenTexto(resultado)}</span>
        <button onClick={() => onDesbloquear(tie.id)} style={{ marginLeft: "auto", background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>✏️ Modificar</button>
      </div>
    );
  }

  const set = (field, raw) => { const v = validar(raw); if (v === "INVALIDO") return; onChange(tie.id, field, v); };
  const estado = estadoEliminatoria(resultado);
  const inputStyle = { width: 38, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "3px 4px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const penIgual = resultado?.penA !== undefined && resultado?.penB !== undefined && Number(resultado.penA) === Number(resultado.penB);
  const hayBaseReal = origen === "real" || origen === "editado" || origen === "real-incompleto";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {origen === "editado" && (
        <span style={{ alignSelf: "flex-start", fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.alerta, border: `1px solid ${colores.alerta}`, borderRadius: 999, padding: "2px 8px" }}>✎ Editado (resultado real modificado)</span>
      )}
      {origen === "real-incompleto" && (
        <span style={{ alignSelf: "flex-start", fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: "#D4A94C", border: "1px solid #D4A94C", borderRadius: 999, padding: "2px 8px" }}>
          ◐ {estado.fase === "sin_datos" ? "Resultado real parcial — falta la vuelta (aún no jugada)" : "Resultado real incompleto — falta prórroga/penaltis"}
        </span>
      )}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ color: colores.textoSuave, fontSize: 11, width: 30 }}>Ida</span>
        <input type="number" min="0" placeholder="A" value={resultado?.idaA ?? ""} onChange={(e) => set("idaA", e.target.value)} style={inputStyle} />
        <span style={{ color: colores.textoSuave }}>-</span>
        <input type="number" min="0" placeholder="B" value={resultado?.idaB ?? ""} onChange={(e) => set("idaB", e.target.value)} style={inputStyle} />
        {hayBaseReal
          ? <button onClick={() => onRestaurar(tie.id)} style={{ marginLeft: "auto", background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↩ Restaurar resultado real</button>
          : resultado && <button onClick={() => onReset(tie.id)} style={{ marginLeft: "auto", background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↺ reiniciar</button>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ color: colores.textoSuave, fontSize: 11, width: 30 }}>Vta</span>
        <input type="number" min="0" placeholder="B" value={resultado?.vueltaB ?? ""} onChange={(e) => set("vueltaB", e.target.value)} style={inputStyle} />
        <span style={{ color: colores.textoSuave }}>-</span>
        <input type="number" min="0" placeholder="A" value={resultado?.vueltaA ?? ""} onChange={(e) => set("vueltaA", e.target.value)} style={inputStyle} />
        {estado.aggTied && (
          <>
            <span style={{ color: colores.alerta, fontSize: 11, marginLeft: 6 }}>(prórroga)</span>
            <input type="number" min="0" placeholder="B" value={resultado?.etB ?? ""} onChange={(e) => set("etB", e.target.value)} style={inputStyle} />
            <span style={{ color: colores.textoSuave }}>-</span>
            <input type="number" min="0" placeholder="A" value={resultado?.etA ?? ""} onChange={(e) => set("etA", e.target.value)} style={inputStyle} />
          </>
        )}
        {estado.etTied && (
          <>
            <span style={{ color: colores.alerta, fontSize: 11, marginLeft: 6 }}>(pen.)</span>
            <input type="number" min="0" placeholder="B" value={resultado?.penB ?? ""} onChange={(e) => set("penB", e.target.value)} style={inputStyle} />
            <span style={{ color: colores.textoSuave }}>-</span>
            <input type="number" min="0" placeholder="A" value={resultado?.penA ?? ""} onChange={(e) => set("penA", e.target.value)} style={inputStyle} />
          </>
        )}
      </div>
      {penIgual && <div style={{ color: colores.alerta, fontSize: 11 }}>Los penaltis no pueden terminar en empate</div>}
      {resultado && <div style={{ color: colores.textoSuave, fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }}>{resumenTexto(resultado)}</div>}
    </div>
  );
}

function RutaBadge({ ruta, colores }) {
  const color = ruta === "Campeones" ? colores.rutaCampeones : ruta === "Liga" ? colores.rutaLiga : colores.rutaPrincipal;
  const texto = ruta === "Campeones" ? "RUTA CAMPEONES" : ruta === "Liga" ? "RUTA LIGA" : "RUTA PRINCIPAL";
  return <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color, border: `1px solid ${color}`, borderRadius: 4, padding: "2px 6px", whiteSpace: "nowrap" }}>{texto}</span>;
}

// Muestra a dónde va el ganador y a dónde va el perdedor de una eliminatoria ya resuelta
function DestinoEquipos({ ganador, perdedor, destinoGanador, destinoPerdedor, colores }) {
  if (!ganador) return null;
  return (
    <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 2 }}>
      <div style={{ color: colores.acento, fontSize: 12 }}>✓ {destinoGanador}: <strong>{ganador.nombre} ({ganador.pais})</strong></div>
      {perdedor && <div style={{ color: colores.textoSuave, fontSize: 12 }}>↳ {destinoPerdedor}: {perdedor.nombre} ({perdedor.pais})</div>}
    </div>
  );
}

// Lista de solo lectura (sin opción de añadir) de entrantes confirmados por temporada
function EntrantesConfirmados({ titulo, lista, colores }) {
  if (!lista || lista.length === 0) return null;
  return (
    <div style={{ background: colores.tarjeta, border: `1px dashed ${colores.acento}`, borderRadius: 8, padding: 10, marginBottom: 14 }}>
      <div style={{ color: colores.acento, fontSize: 11, marginBottom: 6 }}>{titulo}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {lista.map((e, i) => <span key={i} style={{ color: colores.texto, fontSize: 12 }}>{e.nombre} ({e.pais})</span>)}
      </div>
    </div>
  );
}

function BotonAleatorio({ onClick, label, colores }) {
  return <button onClick={onClick} style={{ background: colores.tarjeta, color: colores.acento, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>🎲 {label}</button>;
}

// ============================================================
// DATOS — CHAMPIONS LEAGUE
// ============================================================
const CL_RONDA1 = [
  { id: "R1-1", ruta: "Campeones", a: "Sabah", paisA: "AZE", b: "The New Saints", paisB: "WAL" },
  { id: "R1-2", ruta: "Campeones", a: "Floriana", paisA: "MLT", b: "Shamrock Rovers", paisB: "IRL" },
  { id: "R1-3", ruta: "Campeones", a: "Flora Tallinn", paisA: "EST", b: "Iberia Tbilisi", paisB: "GEO" },
  { id: "R1-4", ruta: "Campeones", a: "Lincoln Red Imps", paisA: "GIB", b: "Inter Escaldes", paisB: "AND", nota: "Perdedor va a CO-Q3 (reequilibrio), no a CO-Q2" },
  { id: "R1-5", ruta: "Campeones", a: "Tre Fiori", paisA: "SMR", b: "Larne", paisB: "NIR", nota: "Perdedor va a CO-Q3 (reequilibrio), no a CO-Q2" },
  { id: "R1-6", ruta: "Campeones", a: "Ararat-Armenia", paisA: "ARM", b: "Riga", paisB: "LAT" },
  { id: "R1-7", ruta: "Campeones", a: "Vardar", paisA: "MKD", b: "KuPS Kuopio", paisB: "FIN" },
  { id: "R1-8", ruta: "Campeones", a: "Kauno Žalgiris", paisA: "LTU", b: "Drita", paisB: "KOS" },
  { id: "R1-9", ruta: "Campeones", a: "Vitebsk", paisA: "BLR", b: "Universitatea Craiova", paisB: "ROU" },
  { id: "R1-10", ruta: "Campeones", a: "Petrocub", paisA: "MDA", b: "Egnatia", paisB: "ALB" },
  { id: "R1-11", ruta: "Campeones", a: "Borac", paisA: "BIH", b: "Levski Sofia", paisB: "BUL" },
  { id: "R1-12", ruta: "Campeones", a: "Víkingur Reykjavík", paisA: "ISL", b: "Győri ETO", paisB: "HUN" },
  { id: "R1-13", ruta: "Campeones", a: "Kairat Almaty", paisA: "KAZ", b: "Sutjeska", paisB: "MNE" },
  { id: "R1-14", ruta: "Campeones", a: "Klaksvík", paisA: "FRO", b: "Atert Bissen", paisB: "LUX" },
];
const CL_RONDA2 = [
  { id: "R2-1", ruta: "Campeones", aRef: "Mjällby", paisA: "SWE", bRef: "R1-4" },
  { id: "R2-2", ruta: "Campeones", aRef: "R1-5", bRef: "Crvena Zvezda", paisB: "SRB" },
  { id: "R2-3", ruta: "Campeones", aRef: "R1-1", bRef: "R1-7" },
  { id: "R2-4", ruta: "Campeones", aRef: "R1-14", bRef: "R1-8" },
  { id: "R2-5", ruta: "Campeones", aRef: "Aarhus", paisA: "DEN", bRef: "Lech Poznań", paisB: "POL" },
  { id: "R2-6", ruta: "Campeones", aRef: "R1-6", bRef: "R1-2" },
  { id: "R2-7", ruta: "Campeones", aRef: "R1-11", bRef: "R1-9" },
  { id: "R2-8", ruta: "Campeones", aRef: "Omonoia", paisA: "CYP", bRef: "R1-13" },
  { id: "R2-9", ruta: "Campeones", aRef: "Thun", paisA: "SUI", bRef: "GNK Dinamo", paisB: "CRO" },
  { id: "R2-10", ruta: "Campeones", aRef: "R1-12", bRef: "Hapoel Beer-Sheva", paisB: "ISR" },
  { id: "R2-11", ruta: "Campeones", aRef: "R1-3", bRef: "Slovan Bratislava", paisB: "SVK" },
  { id: "R2-12", ruta: "Campeones", aRef: "R1-10", bRef: "Celje", paisB: "SVN" },
  { id: "R2-13", ruta: "Liga", aRef: "Fenerbahçe", paisA: "TUR", bRef: "Górnik Zabrze", paisB: "POL" },
  { id: "R2-14", ruta: "Liga", aRef: "Sturm Graz", paisA: "AUT", bRef: "Hearts", paisB: "SCO" },
];
const CL_COEFS_INICIALES = {
  "Sabah": 6.000, "The New Saints": 9.000, "Floriana": 4.000, "Shamrock Rovers": 19.375,
  "Flora Tallinn": 10.000, "Iberia Tbilisi": 5.000, "Lincoln Red Imps": 13.500,
  "Inter Escaldes": 7.500, "Tre Fiori": 2.500, "Larne": 9.000, "Ararat-Armenia": 7.000,
  "Riga": 10.500, "Vardar": 1.551, "KuPS Kuopio": 14.000, "Kauno Žalgiris": 6.000, "Drita": 13.625,
  "Vitebsk": 1.325, "Universitatea Craiova": 10.500, "Petrocub": 9.000, "Egnatia": 4.500,
  "Borac": 13.125, "Levski Sofia": 7.000, "Víkingur Reykjavík": 11.750, "Győri ETO": 5.437,
  "Kairat Almaty": 11.000, "Sutjeska": 6.000, "Klaksvík": 10.500, "Atert Bissen": 1.325,
  "Mjällby": 5.925, "Crvena Zvezda": 46.500, "Aarhus": 8.421, "Lech Poznań": 27.250,
  "Omonoia": 21.250, "Thun": 6.940, "GNK Dinamo": 46.500, "Hapoel Beer-Sheva": 14.000,
  "Slovan Bratislava": 36.000, "Celje": 23.000, "Fenerbahçe": 57.750, "Górnik Zabrze": 9.350,
  "Sturm Graz": 28.000, "Hearts": 11.500, "Lyon": 65.750, "NEC Nijmegen": 13.585,
  "Union Saint-Gilloise": 48.000, "Sparta Praga": 38.250, "Bodø/Glimt": 64.000, "Olympiakos": 62.250,
  "Viking": 8.247, "AEK Atenas": 24.000, "LASK Linz": 21.000, "Celtic": 44.000,
};
const CL_NUEVOS_R3 = [
  { nombre: "Lyon", pais: "FRA", coef: 65.750 }, { nombre: "NEC Nijmegen", pais: "NED", coef: 13.585 },
  { nombre: "Union Saint-Gilloise", pais: "BEL", coef: 48.000 }, { nombre: "Sparta Praga", pais: "CZE", coef: 38.250 },
  { nombre: "Bodø/Glimt", pais: "NOR", coef: 64.000 }, { nombre: "Olympiakos", pais: "GRE", coef: 62.250 },
];
const CL_NUEVOS_PO = [
  { nombre: "Viking", pais: "NOR", coef: 8.247 }, { nombre: "AEK Atenas", pais: "GRE", coef: 24.000 },
  { nombre: "LASK Linz", pais: "AUT", coef: 21.000 }, { nombre: "Celtic", pais: "SCO", coef: 44.000 },
];
const CL_FECHAS = { R1: "7-8 jul (ida) · 14-15 jul (vuelta)", R2: "21-22 jul (ida) · 28-29 jul (vuelta)", R3: "4-5 ago (ida) · 11 ago (vuelta)", PO: "18-19 ago (ida) · 25-26 ago (vuelta)" };
// Los 29 clasificados directos a la fase de liga (no pasan por fase previa): posición liguera 2025/26
// de las federaciones con plazas directas, más los reequilibrios (Shakhtar por los finalistas PSG/Arsenal
// ya clasificados por liga; Sporting CP por el campeón de Europa League Aston Villa) y los dos European
// Performance Spots (Liverpool e Real Betis). Fuente: UEFA.com.
const CL_DIRECTOS_FASE_LIGA = [
  { nombre: "Arsenal", pais: "ENG" }, { nombre: "Manchester City", pais: "ENG" }, { nombre: "Manchester United", pais: "ENG" },
  { nombre: "Aston Villa", pais: "ENG" }, { nombre: "Liverpool", pais: "ENG" },
  { nombre: "Inter", pais: "ITA" }, { nombre: "Napoli", pais: "ITA" }, { nombre: "Roma", pais: "ITA" }, { nombre: "Como", pais: "ITA" },
  { nombre: "Barcelona", pais: "ESP" }, { nombre: "Real Madrid", pais: "ESP" }, { nombre: "Villarreal", pais: "ESP" },
  { nombre: "Atlético de Madrid", pais: "ESP" }, { nombre: "Real Betis", pais: "ESP" },
  { nombre: "Bayern de Múnich", pais: "GER" }, { nombre: "Borussia Dortmund", pais: "GER" }, { nombre: "RB Leipzig", pais: "GER" }, { nombre: "VfB Stuttgart", pais: "GER" },
  { nombre: "Paris Saint-Germain", pais: "FRA" }, { nombre: "Lens", pais: "FRA" }, { nombre: "Lille", pais: "FRA" },
  { nombre: "PSV Eindhoven", pais: "NED" }, { nombre: "Feyenoord", pais: "NED" },
  { nombre: "Porto", pais: "POR" }, { nombre: "Sporting CP", pais: "POR" },
  { nombre: "Club Brugge", pais: "BEL" },
  { nombre: "Slavia Praga", pais: "CZE" },
  { nombre: "Galatasaray", pais: "TUR" },
  { nombre: "Shakhtar Donetsk", pais: "UKR" },
];

// ============================================================
// DATOS — EUROPA LEAGUE
// ============================================================
const EL_RONDA1 = [
  { id: "EL1-1", a: "Qarabağ", paisA: "AZE", b: "Vestri", paisB: "ISL" },
  { id: "EL1-2", a: "Dynamo Kyiv", paisA: "UKR", b: "Universitatea Cluj", paisB: "ROU" },
  { id: "EL1-3", a: "Sheriff", paisA: "MDA", b: "Aluminij", paisB: "SVN" },
  { id: "EL1-4", a: "CSKA Sofia", paisA: "BUL", b: "Derry", paisB: "IRL" },
  { id: "EL1-5", a: "Hajduk Split", paisA: "CRO", b: "Žilina", paisB: "SVK" },
  { id: "EL1-6", a: "Vojvodina", paisA: "SRB", b: "Ferencváros", paisB: "HUN" },
];
const EL_RONDA2 = [
  { id: "EL2-1", aRef: "Hammarby", paisA: "SWE", bRef: "Anderlecht", paisB: "BEL" },
  { id: "EL2-2", aRef: "EL1-1", bRef: "EL1-4" },
  { id: "EL2-3", aRef: "Tromsø", paisA: "NOR", bRef: "Hradec Králové", paisB: "CZE" },
  { id: "EL2-4", aRef: "Twente", paisA: "NED", bRef: "EL1-6" },
  { id: "EL2-5", aRef: "Beşiktaş", paisA: "TUR", bRef: "Midtjylland", paisB: "DEN" },
  { id: "EL2-6", aRef: "EL1-5", bRef: "Pafos", paisB: "CYP" },
  { id: "EL2-7", aRef: "EL1-3", bRef: "Maccabi Tel-Aviv", paisB: "ISR" },
  { id: "EL2-8", aRef: "St. Gallen", paisA: "SUI", bRef: "Benfica", paisB: "POR" },
  { id: "EL2-9", aRef: "EL1-2", bRef: "PAOK", paisB: "GRE" },
];
const EL_COEFS_INICIALES = {
  "Qarabağ": 42.750, "Vestri": 3.304, "Dynamo Kyiv": 17.500, "Universitatea Cluj": 5.050,
  "Sheriff": 20.000, "Aluminij": 4.893, "CSKA Sofia": 6.500, "Derry": 4.000,
  "Hajduk Split": 10.000, "Žilina": 5.500, "Vojvodina": 5.500, "Ferencváros": 51.250,
  "Hammarby": 5.925, "Anderlecht": 30.750, "Tromsø": 8.247, "Hradec Králové": 9.705,
  "Twente": 13.585, "Beşiktaş": 15.500, "Midtjylland": 48.250, "Pafos": 24.125,
  "Maccabi Tel-Aviv": 32.500, "St. Gallen": 6.940, "Benfica": 90.000, "PAOK": 48.250,
  "Salzburgo": 45.000, "Rangers": 59.250, "Jagiellonia Białystok": 22.000,
  "Sint-Truidense": 12.450, "Lillestrøm": 8.247, "Viktoria Plzeň": 50.500, "OFI Creta": 9.682, "Trabzonspor": 11.000, // Viktoria Plzeň sustituye a Karviná (excluida por amaño de partidos, 2 jul 2026)
  // Equipos de Champions League que pueden caer aquí (Ronda 2 y Ronda 3, ambas rutas)
  "Sabah": 6.000, "The New Saints": 9.000, "Floriana": 4.000, "Shamrock Rovers": 19.375,
  "Flora Tallinn": 10.000, "Iberia Tbilisi": 5.000, "Lincoln Red Imps": 13.500, "Inter Escaldes": 7.500,
  "Tre Fiori": 2.500, "Larne": 9.000, "Ararat-Armenia": 7.000, "Riga": 10.500,
  "Vardar": 1.551, "KuPS Kuopio": 14.000, "Kauno Žalgiris": 6.000, "Drita": 13.625,
  "Vitebsk": 1.325, "Universitatea Craiova": 10.500, "Petrocub": 9.000, "Egnatia": 4.500,
  "Borac": 13.125, "Levski Sofia": 7.000, "Víkingur Reykjavík": 11.750, "Győri ETO": 5.437,
  "Kairat Almaty": 11.000, "Sutjeska": 6.000, "Klaksvík": 10.500, "Atert Bissen": 1.325,
  "Mjällby": 5.925, "Crvena Zvezda": 46.500, "Aarhus": 8.421, "Lech Poznań": 27.250,
  "Omonoia": 21.250, "Thun": 6.940, "GNK Dinamo": 46.500, "Hapoel Beer-Sheva": 14.000,
  "Slovan Bratislava": 36.000, "Celje": 23.000, "Fenerbahçe": 57.750, "Górnik Zabrze": 9.350,
  "Sturm Graz": 28.000, "Hearts": 11.500, "Lyon": 65.750, "NEC Nijmegen": 13.585,
  "Union Saint-Gilloise": 48.000, "Sparta Praga": 38.250, "Bodø/Glimt": 64.000, "Olympiakos": 62.250,
  "Viking": 8.247, "AEK Atenas": 24.000, "LASK Linz": 21.000, "Celtic": 44.000,
};
const EL_NUEVOS_R3 = [
  { nombre: "Salzburgo", pais: "AUT", coef: 45.000 }, { nombre: "Rangers", pais: "SCO", coef: 59.250 },
  { nombre: "Jagiellonia Białystok", pais: "POL", coef: 22.000 },
];
const EL_NUEVOS_PO = [
  { nombre: "Sint-Truidense", pais: "BEL", coef: 12.450 }, { nombre: "Lillestrøm", pais: "NOR", coef: 8.247 },
  { nombre: "Viktoria Plzeň", pais: "CZE", coef: 50.500 }, { nombre: "OFI Creta", pais: "GRE", coef: 9.682 },
  { nombre: "Trabzonspor", pais: "TUR", coef: 11.000 },
];
const EL_FECHAS = { R1: "9 jul (ida) · 16 jul (vuelta)", R2: "23 jul (ida) · 30 jul (vuelta)", R3: "6 ago (ida) · 13 ago (vuelta)", PO: "20 ago (ida) · 27 ago (vuelta)" };
// Los 13 clasificados directos a la fase de liga: 12 por posición liguera/copa nacional + 1 (Crystal
// Palace) como campeón de la Conference League 2025/26. Fuente: UEFA.com.
const EL_DIRECTOS_FASE_LIGA = [
  { nombre: "Crystal Palace", pais: "ENG" }, { nombre: "Bournemouth", pais: "ENG" }, { nombre: "Sunderland", pais: "ENG" },
  { nombre: "Milan", pais: "ITA" }, { nombre: "Juventus", pais: "ITA" },
  { nombre: "Real Sociedad", pais: "ESP" }, { nombre: "Celta de Vigo", pais: "ESP" },
  { nombre: "TSG Hoffenheim", pais: "GER" }, { nombre: "Bayer Leverkusen", pais: "GER" },
  { nombre: "Marsella", pais: "FRA" }, { nombre: "Rennes", pais: "FRA" },
  { nombre: "AZ Alkmaar", pais: "NED" },
  { nombre: "Torreense", pais: "POR" },
];

// ============================================================
// DATOS — CONFERENCE LEAGUE
// ============================================================
const CO_RONDA1 = [
  { id: "CO1-1", a: "Velež Mostar", paisA: "BIH", b: "Milsami Orhei", paisB: "MDA" },
  { id: "CO1-2", a: "Bohemian FC", paisA: "IRL", b: "St Joseph's FC", paisB: "GIB" },
  { id: "CO1-3", a: "Dinamo City", paisA: "ALB", b: "Astana", paisB: "KAZ" },
  { id: "CO1-4", a: "Connah's Quay Nomads", paisA: "WAL", b: "Ballkani", paisB: "KOS" },
  { id: "CO1-5", a: "Zira", paisA: "AZE", b: "Torpedo Kutaisi", paisB: "GEO" },
  { id: "CO1-6", a: "Differdange 03", paisA: "LUX", b: "Ilves Tampere", paisB: "FIN" },
  { id: "CO1-7", a: "Dinamo-Minsk", paisA: "BLR", b: "Sileks", paisB: "MKD" },
  { id: "CO1-8", a: "Liepāja", paisA: "LVA", b: "Dečić", paisB: "MNE" },
  { id: "CO1-9", a: "Elbasani", paisA: "ALB", b: "BATE Borisov", paisB: "BLR" },
  { id: "CO1-10", a: "Glentoran", paisA: "NIR", b: "RFS", paisB: "LVA" },
  { id: "CO1-11", a: "Atlètic Club d'Escaldes", paisA: "AND", b: "Mornar", paisB: "MNE" },
  { id: "CO1-12", a: "Mondorf-les-Bains", paisA: "LUX", b: "Dinamo Tbilisi", paisB: "GEO" },
  { id: "CO1-13", a: "Petrovac", paisA: "MNE", b: "Žalgiris Vilnius", paisB: "LTU" },
  { id: "CO1-14", a: "Caernarfon Town", paisA: "WAL", b: "Levadia Tallinn", paisB: "EST" },
  { id: "CO1-15", a: "Marsaxlokk", paisA: "MLT", b: "Pyunik", paisB: "ARM" },
  { id: "CO1-16", a: "Hegelmann", paisA: "LTU", b: "Paide Linnameeskond", paisB: "EST" },
  { id: "CO1-17", a: "Alashkert", paisA: "ARM", b: "Yelimay", paisB: "KAZ" },
  { id: "CO1-18", a: "Stjarnan", paisA: "ISL", b: "Víkingur", paisB: "FRO" },
  { id: "CO1-19", a: "Dila Gori", paisA: "GEO", b: "Virtus 1964", paisB: "SMR" },
  { id: "CO1-20", a: "Sarajevo", paisA: "BIH", b: "Inter Turku", paisB: "FIN" },
  { id: "CO1-21", a: "Europa FC", paisA: "GIB", b: "Shkëndija", paisB: "MKD" },
  { id: "CO1-22", a: "Nõmme Kalju", paisA: "EST", b: "Linfield", paisB: "NIR" },
  { id: "CO1-23", a: "Penybont", paisA: "WAL", b: "Santa Coloma", paisB: "AND" },
  { id: "CO1-24", a: "NSÍ Runavík", paisA: "FRO", b: "Hamrun Spartans", paisB: "MLT" },
  { id: "CO1-25", a: "UNA Strassen", paisA: "LUX", b: "La Fiorita", paisB: "SMR" },
  { id: "CO1-26", a: "Vllaznia", paisA: "ALB", b: "Malisheva", paisB: "KOS" },
];
const CO_RONDA2_CAMPEONES = [
  { id: "CO2C-1", ext1tie: "R1-11", ext2tie: "R1-10" },
  { id: "CO2C-2", ext1tie: "R1-14", ext2tie: "R1-12" },
  { id: "CO2C-3", ext1tie: "R1-9", ext2tie: "R1-13" },
  { id: "CO2C-4", ext1tie: "R1-3", ext2tie: "R1-1" },
  { id: "CO2C-5", ext1tie: "R1-2", ext2tie: "R1-8" },
  { id: "CO2C-6", ext1tie: "R1-7", ext2tie: "R1-6" },
];
const CL_R1_INFO = {
  "R1-1": [{ n: "Sabah", p: "AZE" }, { n: "The New Saints", p: "WAL" }],
  "R1-2": [{ n: "Floriana", p: "MLT" }, { n: "Shamrock Rovers", p: "IRL" }],
  "R1-3": [{ n: "Flora Tallinn", p: "EST" }, { n: "Iberia Tbilisi", p: "GEO" }],
  "R1-6": [{ n: "Ararat-Armenia", p: "ARM" }, { n: "Riga", p: "LAT" }],
  "R1-7": [{ n: "Vardar", p: "MKD" }, { n: "KuPS Kuopio", p: "FIN" }],
  "R1-8": [{ n: "Kauno Žalgiris", p: "LTU" }, { n: "Drita", p: "KOS" }],
  "R1-9": [{ n: "Vitebsk", p: "BLR" }, { n: "Universitatea Craiova", p: "ROU" }],
  "R1-10": [{ n: "Petrocub", p: "MDA" }, { n: "Egnatia", p: "ALB" }],
  "R1-11": [{ n: "Borac", p: "BIH" }, { n: "Levski Sofia", p: "BUL" }],
  "R1-12": [{ n: "Víkingur Reykjavík", p: "ISL" }, { n: "Győri ETO", p: "HUN" }],
  "R1-13": [{ n: "Kairat Almaty", p: "KAZ" }, { n: "Sutjeska", p: "MNE" }],
  "R1-14": [{ n: "Klaksvík", p: "FRO" }, { n: "Atert Bissen", p: "LUX" }],
};
const EL_R1_INFO = {
  "EL1-1": [{ n: "Qarabağ", p: "AZE" }, { n: "Vestri", p: "ISL" }],
  "EL1-2": [{ n: "Dynamo Kyiv", p: "UKR" }, { n: "Universitatea Cluj", p: "ROU" }],
  "EL1-3": [{ n: "Sheriff", p: "MDA" }, { n: "Aluminij", p: "SVN" }],
  "EL1-4": [{ n: "CSKA Sofia", p: "BUL" }, { n: "Derry", p: "IRL" }],
  "EL1-5": [{ n: "Hajduk Split", p: "CRO" }, { n: "Žilina", p: "SVK" }],
  "EL1-6": [{ n: "Vojvodina", p: "SRB" }, { n: "Ferencváros", p: "HUN" }],
};
const L = (nombre, pais) => ({ tipo: "literal", nombre, pais });
const I = (ref) => ({ tipo: "interno", ref });
const XEL = (tieId) => ({ tipo: "externo-el", tieId });

const CO_RONDA2_PRINCIPAL = [
  { id: "CO2P-1", a: L("Rijeka", "CRO"), b: XEL("EL1-4") },
  { id: "CO2P-2", a: L("Başakşehir", "TUR"), b: I("CO1-20") },
  { id: "CO2P-3", a: L("Lugano", "SUI"), b: L("Dukagjini", "KOS") },
  { id: "CO2P-4", a: L("HJK", "FIN"), b: L("Coleraine", "NIR") },
  { id: "CO2P-5", a: L("FCSB", "ROU"), b: L("Auda", "LAT") },
  { id: "CO2P-6", a: I("CO1-10"), b: XEL("EL1-1") },
  { id: "CO2P-7", a: L("Raków", "POL"), b: L("Valletta", "MLT") },
  { id: "CO2P-8", a: I("CO1-8"), b: L("Austria Wien", "AUT") },
  { id: "CO2P-9", a: L("Debrecen", "HUN"), b: I("CO1-15") },
  { id: "CO2P-10", a: L("GAIS", "SWE"), b: L("Nordsjælland", "DEN") },
  { id: "CO2P-11", a: L("Göteborg", "SWE"), b: I("CO1-14") },
  { id: "CO2P-12", a: XEL("EL1-5"), b: L("Katowice", "POL") },
  { id: "CO2P-13", a: L("Varaždin", "CRO"), b: L("Jablonec", "CZE") },
  { id: "CO2P-14", a: I("CO1-19"), b: L("Apollon", "CYP") },
  { id: "CO2P-15", a: L("Bravo", "SVN"), b: I("CO1-21") },
  { id: "CO2P-16", a: XEL("EL1-2"), b: L("Brann", "NOR") },
  { id: "CO2P-17", a: L("Shelbourne", "IRL"), b: I("CO1-22") },
  { id: "CO2P-18", a: L("Valur", "ISL"), b: L("Zrinjski", "BIH") },
  { id: "CO2P-19", a: L("Zimbru", "MDA"), b: L("Noah", "ARM") },
  { id: "CO2P-20", a: I("CO1-12"), b: I("CO1-13") },
  { id: "CO2P-21", a: XEL("EL1-3"), b: I("CO1-3") },
  { id: "CO2P-22", a: L("DAC 1904", "SVK"), b: I("CO1-1") },
  { id: "CO2P-23", a: I("CO1-9"), b: L("Sion", "SUI") },
  { id: "CO2P-24", a: I("CO1-18"), b: I("CO1-6") },
  { id: "CO2P-25", a: L("Motherwell", "SCO"), b: L("Havnar Bóltfelag", "FRO") },
  { id: "CO2P-26", a: L("Panevėžys", "LTU"), b: L("Tobol", "KAZ") },
  { id: "CO2P-27", a: I("CO1-26"), b: L("Hibernian", "SCO") },
  { id: "CO2P-28", a: L("Neftchi", "AZE"), b: I("CO1-7") },
  { id: "CO2P-29", a: L("Paksi", "HUN"), b: L("Panathinaikos", "GRE") },
  { id: "CO2P-30", a: L("Železničar Pančevo", "SRB"), b: L("Braga", "POR") },
  { id: "CO2P-31", a: XEL("EL1-6"), b: L("Ajax", "NED") },
  { id: "CO2P-32", a: L("Polissya", "UKR"), b: L("Copenhagen", "DEN") },
  { id: "CO2P-33", a: L("LNZ Cherkasy", "UKR"), b: L("Gent", "BEL") },
  { id: "CO2P-34", a: I("CO1-23"), b: L("SK Rapid", "AUT") },
  { id: "CO2P-35", a: L("Hapoel Tel-Aviv", "ISR"), b: L("Ludogorets", "BUL") },
  { id: "CO2P-36", a: I("CO1-17"), b: L("CFR Cluj", "ROU") },
  { id: "CO2P-37", a: I("CO1-2"), b: I("CO1-4") },
  { id: "CO2P-38", a: I("CO1-16"), b: I("CO1-5") },
  { id: "CO2P-39", a: L("Vaduz", "LIE"), b: I("CO1-11") },
  { id: "CO2P-40", a: L("Spartak Trnava", "SVK"), b: L("CSKA 1948", "BUL") },
  { id: "CO2P-41", a: I("CO1-24"), b: L("Koper", "SVN") },
  { id: "CO2P-42", a: L("AEK Larnaca", "CYP"), b: L("Beitar", "ISR") },
  { id: "CO2P-43", a: L("Partizan", "SRB"), b: I("CO1-25") },
];
const CO_COEFS_INICIALES = {
  "Velež Mostar": 4.500, "Milsami Orhei": 7.500, "Bohemian FC": 3.468, "St Joseph's FC": 5.000,
  "Dinamo City": 2.500, "Astana": 12.500, "Connah's Quay Nomads": 3.500, "Ballkani": 10.000,
  "Zira": 5.500, "Torpedo Kutaisi": 4.500, "Differdange 03": 6.500, "Ilves Tampere": 3.500,
  "Dinamo-Minsk": 6.500, "Sileks": 2.000, "Dečić": 5.500, "Liepāja": 4.000,
  "Elbasani": 1.625, "BATE Borisov": 5.500, "Glentoran": 2.000, "RFS": 12.500,
  "Mornar": 2.000, "Atlètic Club d'Escaldes": 5.000, "Mondorf-les-Bains": 1.325, "Dinamo Tbilisi": 5.000,
  "Petrovac": 1.316, "Žalgiris Vilnius": 12.000, "Caernarfon Town": 1.500, "Levadia Tallinn": 7.500,
  "Marsaxlokk": 1.800, "Pyunik": 10.000, "Hegelmann": 2.000, "Paide Linnameeskond": 7.500,
  "Alashkert": 5.000, "Yelimay": 2.750, "Víkingur": 6.000, "Stjarnan": 3.304,
  "Dila Gori": 5.500, "Virtus 1964": 4.000, "Sarajevo": 5.000, "Inter Turku": 2.800,
  "Europa FC": 3.000, "Shkëndija": 10.875, "Nõmme Kalju": 1.641, "Linfield": 9.500,
  "Penybont": 2.000, "Santa Coloma": 5.000, "NSÍ Runavík": 2.000, "Hamrun Spartans": 8.500,
  "UNA Strassen": 2.500, "La Fiorita": 6.000, "Vllaznia": 6.500, "Malisheva": 2.797,
  "Rijeka": 18.625, "Başakşehir": 19.500, "Lugano": 21.250, "Dukagjini": 2.797,
  "HJK": 14.000, "Coleraine": 1.450, "FCSB": 25.500, "Auda": 4.500,
  "Raków": 22.250, "Valletta": 1.800, "Austria Wien": 9.500, "Debrecen": 5.437,
  "GAIS": 5.925, "Nordsjælland": 8.421, "Göteborg": 5.925, "Katowice": 9.350,
  "Varaždin": 5.631, "Apollon": 7.138, "Bravo": 4.893, "Brann": 12.250, "Jablonec": 9.705,
  "Shelbourne": 4.000, "Valur": 4.500, "Zrinjski": 13.250, "Zimbru": 4.500,
  "Noah": 10.750, "Sion": 6.940, "Motherwell": 6.410, "Havnar Bóltfelag": 7.000,
  "Panevėžys": 6.500, "Tobol": 8.000, "Hibernian": 7.000, "Neftchi": 6.500,
  "Paksi": 5.437, "Panathinaikos": 29.250, "Železničar Pančevo": 5.150, "Braga": 63.750,
  "Ajax": 58.250, "Polissya": 5.182, "Copenhagen": 54.375, "Gent": 39.000, "LNZ Cherkasy": 5.182,
  "SK Rapid": 29.750, "Hapoel Tel-Aviv": 5.500, "Ludogorets": 28.750, "CFR Cluj": 17.500,
  "Vaduz": 8.500, "Spartak Trnava": 10.500, "CSKA 1948": 4.212, "Koper": 4.893,
  "AEK Larnaca": 20.250, "Beitar": 5.500, "Partizan": 22.000, "DAC 1904": 6.000,
  "Borac": 13.125, "Levski Sofia": 7.000, "Petrocub": 9.000, "Egnatia": 4.500,
  "Klaksvík": 10.500, "Atert Bissen": 1.325, "Víkingur Reykjavík": 11.750, "Győri ETO": 5.437,
  "Vitebsk": 1.325, "Universitatea Craiova": 10.500, "Kairat Almaty": 11.000, "Sutjeska": 6.000,
  "Flora Tallinn": 10.000, "Iberia Tbilisi": 5.000, "Sabah": 6.000, "The New Saints": 9.000,
  "Floriana": 4.000, "Shamrock Rovers": 19.375, "Kauno Žalgiris": 6.000, "Drita": 13.625,
  "Vardar": 1.551, "KuPS Kuopio": 14.000, "Ararat-Armenia": 7.000, "Riga": 10.500,
  "CSKA Sofia": 6.500, "Derry": 4.000, "Qarabağ": 42.750, "Vestri": 3.304,
  "Dynamo Kyiv": 17.500, "Universitatea Cluj": 5.050, "Sheriff": 20.000, "Aluminij": 4.893,
  "Hajduk Split": 10.000, "Žilina": 5.500, "Vojvodina": 5.500, "Ferencváros": 51.250,
  "Hammarby": 5.925, "Anderlecht": 30.750, "Tromsø": 8.247, "Hradec Králové": 9.705,
  "Twente": 13.585, "Beşiktaş": 15.500, "Midtjylland": 48.250, "Pafos": 24.125,
  "Maccabi Tel-Aviv": 32.500, "St. Gallen": 6.940, "Benfica": 90.000, "PAOK": 48.250,
  "Salzburgo": 45.000, "Rangers": 59.250, "Jagiellonia Białystok": 22.000,
  "Lincoln Red Imps": 13.500, "Inter Escaldes": 7.500, "Tre Fiori": 2.500, "Larne": 9.000,
  "Mjällby": 5.925, "Crvena Zvezda": 46.500, "Aarhus": 8.421, "Lech Poznań": 27.250,
  "Omonoia": 21.250, "Thun": 6.940, "GNK Dinamo": 46.500, "Hapoel Beer-Sheva": 14.000,
  "Slovan Bratislava": 36.000, "Celje": 23.000, "Fenerbahçe": 57.750, "Górnik Zabrze": 9.350,
  "Sturm Graz": 28.000, "Hearts": 11.500, "Lyon": 65.750, "NEC Nijmegen": 13.585,
  "Union Saint-Gilloise": 48.000, "Sparta Praga": 38.250, "Bodø/Glimt": 64.000, "Olympiakos": 62.250,
  "Viking": 8.247, "AEK Atenas": 24.000, "LASK Linz": 21.000, "Celtic": 44.000,
  "Brighton & Hove Albion": 23.903, "Atalanta": 84.000, "Getafe": 19.409, "Friburgo": 56.500, "Mónaco": 56.000,
};
const CO_FECHAS = { R1: "7-9 jul (ida) · 14-16 jul (vuelta)", R2: "23 jul (ida) · 30 jul (vuelta)", R3: "6 ago (ida) · 13 ago (vuelta)", PO: "20 ago (ida) · 27 ago (vuelta)" };
const CO_NUEVOS_PO_LIGA = [
  { nombre: "Brighton & Hove Albion", pais: "ENG", coef: 23.903 },
  { nombre: "Atalanta", pais: "ITA", coef: 84.000 },
  { nombre: "Getafe", pais: "ESP", coef: 19.409 },
  { nombre: "Friburgo", pais: "GER", coef: 56.500 },
  { nombre: "Mónaco", pais: "FRA", coef: 56.000 },
];

// ============================================================
// FASE LIGA — DATOS Y MOTOR DE SORTEO
// Según Art. 16 ("Draw system – league phase") de los reglamentos UEFA
// de cada competición. Investigación completa con fuentes en
// docs/investigacion-sorteo-fase-liga.md
// ============================================================
// El campeón vigente ocupa la posición 1 del Bombo 1 (solo en Champions).
// PSG ganó la final 2025/26 al Arsenal (1-1, 4-3 en penaltis, Budapest).
const CL_CAMPEON_VIGENTE = "Paris Saint-Germain";

// Coeficientes UEFA 2026 (cierre de la temporada 2025/26) de los equipos que
// entran directos a las fases de liga y no pasan por la fase previa.
// Fuente: kassiesa.net (seeding 2026/27) y UEFA.com. Los marcados con
// "estimado" no aparecían en las fuentes consultadas y son aproximaciones
// razonadas — corrígelos cuando salga el listado oficial del sorteo.
const FL_COEFS_DIRECTOS = {
  // Champions League — 29 directos
  "Arsenal": 119.000, "Manchester City": 125.500, "Manchester United": 76.500,
  "Aston Villa": 83.000, "Liverpool": 130.000,
  "Inter": 127.000, "Napoli": 63.000, "Roma": 97.750, "Como": 19.989,
  "Barcelona": 113.250, "Real Madrid": 144.500, "Villarreal": 59.000,
  "Atlético de Madrid": 104.750, "Real Betis": 74.500,
  "Bayern de Múnich": 147.500, "Borussia Dortmund": 100.750, "RB Leipzig": 61.000, "VfB Stuttgart": 27.500,
  "Paris Saint-Germain": 132.000, "Lens": 14.000 /* estimado */, "Lille": 68.750,
  "PSV Eindhoven": 71.250, "Feyenoord": 71.000,
  "Porto": 80.750, "Sporting CP": 84.000,
  "Club Brugge": 75.250, "Slavia Praga": 44.000,
  "Galatasaray": 51.000 /* estimado */, "Shakhtar Donetsk": 38.000 /* estimado */,
  // Europa League — 13 directos
  "Crystal Palace": 23.903, "Bournemouth": 23.903, "Sunderland": 23.903,
  "Milan": 66.000, "Juventus": 72.250,
  "Real Sociedad": 42.000 /* estimado */, "Celta de Vigo": 21.000 /* estimado */,
  "TSG Hoffenheim": 15.000 /* estimado */, "Bayer Leverkusen": 105.000,
  "Marsella": 54.000, "Rennes": 26.000 /* estimado */,
  "AZ Alkmaar": 47.000 /* estimado */, "Torreense": 11.166 /* estimado */,
};
// Búsqueda de coeficiente unificada para las fases de liga: primero los
// directos (valores finales 2026), después los mapas de la fase previa.
const coefFaseLiga = (nombre) =>
  FL_COEFS_DIRECTOS[nombre] ?? CO_COEFS_INICIALES[nombre] ?? EL_COEFS_INICIALES[nombre] ?? CL_COEFS_INICIALES[nombre];

// Configuración por competición (Art. 16 de cada reglamento):
// UCL/UEL: 4 bombos de 9, 2 rivales por bombo (1 casa + 1 fuera) → 8 partidos.
// UECL: 6 bombos de 6, 1 rival por bombo; los bombos se emparejan (1-2, 3-4,
// 5-6) y dentro de cada par se juega un partido en casa y otro fuera → 6 partidos.
// AFC Elite (por región): 4 bombos de 4, rejilla de columnas (no biyección
// bombo-contra-bombo) — cada equipo juega en casa contra toda la columna a su
// derecha y fuera contra la de su izquierda, cíclico → 8 partidos. Verificado
// contra el sorteo real del 18/08/2026 (es.wikipedia.org).
const FL_CFG_UCL = { bombos: 4, porBombo: 9, dobleRival: true, campeon: CL_CAMPEON_VIGENTE };
const FL_CFG_UEL = { bombos: 4, porBombo: 9, dobleRival: true };
const FL_CFG_UECL = { bombos: 6, porBombo: 6, dobleRival: false, paresBombos: true };
const FL_CFG_AFC = { bombos: 4, porBombo: 4, rejilla: true };

// AFC Champions League Elite 2026/27 — Fase de liga, Región Oeste: 16 equipos
// (14 directos + 2 clasificados de la previa del 11/08/2026: Al-Ittihad 4-1
// Al-Jazira, Pakhtakor 3-0 Al-Hussein Irbid). No hay ranking de clubes AFC
// público comparable al coeficiente UEFA, así que "coef" aquí no es un
// coeficiente real: es el bombo real del sorteo del 18/08/2026 codificado como
// rango (16-13 bombo 1 ... 4-1 bombo 4) para que repartirBombos lo reproduzca
// tal cual. Fuente: es.wikipedia.org (confirmado 25/08/2026).
const AFC_OESTE = [
  // Bombo 1
  { nombre: "Al-Ain", pais: "UAE", coef: 16 }, { nombre: "Esteghlal", pais: "IRN", coef: 15 },
  { nombre: "Al-Sadd", pais: "QAT", coef: 14 }, { nombre: "Al-Ahli", pais: "KSA", coef: 13 },
  // Bombo 2
  { nombre: "Shabab Al-Ahli", pais: "UAE", coef: 12 }, { nombre: "Al-Nassr", pais: "KSA", coef: 11 },
  { nombre: "Neftchi", pais: "UZB", coef: 10 }, { nombre: "Al-Quwa Al-Jawiya", pais: "IRQ", coef: 9 },
  // Bombo 3
  { nombre: "Al-Gharafa", pais: "QAT", coef: 8 }, { nombre: "Tractor", pais: "IRN", coef: 7 },
  { nombre: "Al-Wasl", pais: "UAE", coef: 6 }, { nombre: "Al-Hilal", pais: "KSA", coef: 5 },
  // Bombo 4
  { nombre: "Pakhtakor", pais: "UZB", coef: 4 }, { nombre: "Al-Qadisiyah", pais: "KSA", coef: 3 },
  { nombre: "Al-Shamal", pais: "QAT", coef: 2 }, { nombre: "Al-Ittihad", pais: "KSA", coef: 1 },
];

// AFC Champions League Elite 2026/27 — Fase de liga, Región Este: 16 equipos
// (14 directos + 2 clasificados de la previa del 11/08/2026: Gamba Osaka 1-0
// Gangwon, Cong An Ha Noi 2-0 Adelaide United). Mismo criterio de "coef" que
// AFC_OESTE. Fuente: es.wikipedia.org (confirmado 25/08/2026).
const AFC_ESTE = [
  // Bombo 1
  { nombre: "Buriram United", pais: "THA", coef: 16 }, { nombre: "Kashima Antlers", pais: "JPN", coef: 15 },
  { nombre: "Jeonbuk Hyundai Motors", pais: "KOR", coef: 14 }, { nombre: "Shanghai Port", pais: "CHN", coef: 13 },
  // Bombo 2
  { nombre: "Daejeon Hana Citizen", pais: "KOR", coef: 12 }, { nombre: "Vissel Kobe", pais: "JPN", coef: 11 },
  { nombre: "Newcastle United Jets", pais: "AUS", coef: 10 }, { nombre: "Johor Darul Takzim", pais: "MAS", coef: 9 },
  // Bombo 3
  { nombre: "Port", pais: "THA", coef: 8 }, { nombre: "Beijing Guoan", pais: "CHN", coef: 7 },
  { nombre: "Pohang Steelers", pais: "KOR", coef: 6 }, { nombre: "Kashiwa Reysol", pais: "JPN", coef: 5 },
  // Bombo 4
  { nombre: "Cong An Ha Noi", pais: "VIE", coef: 4 }, { nombre: "Kyoto Sanga", pais: "JPN", coef: 3 },
  { nombre: "Ratchaburi", pais: "THA", coef: 2 }, { nombre: "Gamba Osaka", pais: "JPN", coef: 1 },
];

function repartirBombos(plazas, cfg) {
  const orden = [...plazas].sort((a, b) => b.coef - a.coef);
  if (cfg.campeon) {
    const i = orden.findIndex((e) => e.nombre === cfg.campeon);
    if (i > 0) orden.unshift(orden.splice(i, 1)[0]);
  }
  const bombos = [];
  for (let b = 0; b < cfg.bombos; b++) bombos.push(orden.slice(b * cfg.porBombo, (b + 1) * cfg.porBombo));
  return bombos;
}

// Motor del sorteo de fase liga. Restricciones comunes: nunca contra un club
// de la propia federación y máximo 2 rivales de una misma federación ajena.
// Igual que el software oficial (AE Live/EY), comprueba viabilidad: si una
// asignación aleatoria se bloquea, se reintenta el sorteo completo.
function sortearFaseLiga(plazas, cfg) {
  const total = cfg.bombos * cfg.porBombo;
  if (plazas.length !== total) return { error: `Se necesitan ${total} equipos y hay ${plazas.length} — completa las rondas previas.` };
  const sinCoef = plazas.filter((e) => e.coef === undefined || e.coef === null);
  if (sinCoef.length) return { error: `Faltan coeficientes de: ${sinCoef.map((e) => e.nombre).join(", ")}` };
  // Un mismo club no puede ocupar dos plazas. Pasa si se re-simulan rondas
  // anteriores sin volver a sortear las intermedias: los clasificados quedan
  // desincronizados entre competiciones.
  const vistos = new Set();
  const duplicados = plazas.filter((e) => (vistos.has(e.nombre) ? true : (vistos.add(e.nombre), false)));
  if (duplicados.length) return { error: `Equipos duplicados (${[...new Set(duplicados.map((e) => e.nombre))].join(", ")}) — has re-simulado rondas anteriores; vuelve a sortear Ronda 3 y Playoff en las competiciones afectadas.` };
  const bombos = repartirBombos(plazas, cfg);
  const equipos = bombos.flat();
  const bomboDe = equipos.map((_, i) => Math.floor(i / cfg.porBombo));
  const miembros = bombos.map((b, p) => b.map((_, k) => p * cfg.porBombo + k));
  const par = (p) => Math.floor(p / 2);

  // Estado compartido de un intento de sorteo, con registro reversible para
  // poder hacer backtracking dentro de cada bloque bombo-contra-bombo.
  const nuevoEstado = () => {
    const paisCount = equipos.map(() => ({}));
    const emparejados = new Set();
    const partidos = [];
    const clave = (i, j) => (i < j ? `${i}-${j}` : `${j}-${i}`);
    const compatible = (i, j) =>
      i !== j && equipos[i].pais !== equipos[j].pais && !emparejados.has(clave(i, j)) &&
      (paisCount[i][equipos[j].pais] || 0) < 2 && (paisCount[j][equipos[i].pais] || 0) < 2;
    const registrar = (local, visitante) => {
      partidos.push({ local: equipos[local], visitante: equipos[visitante], bomboLocal: bomboDe[local], bomboVisitante: bomboDe[visitante] });
      emparejados.add(clave(local, visitante));
      paisCount[local][equipos[visitante].pais] = (paisCount[local][equipos[visitante].pais] || 0) + 1;
      paisCount[visitante][equipos[local].pais] = (paisCount[visitante][equipos[local].pais] || 0) + 1;
    };
    const quitar = (local, visitante) => {
      partidos.pop();
      emparejados.delete(clave(local, visitante));
      paisCount[local][equipos[visitante].pais]--;
      paisCount[visitante][equipos[local].pais]--;
    };
    return { paisCount, partidos, compatible, registrar, quitar };
  };

  const intentoDoble = () => {
    // UCL/UEL: por cada par de bombos (p,q), dos "bloques": una biyección de
    // locales p→q y otra q→p (y dentro del propio bombo, cada equipo recibe
    // 1 partido en casa y 1 fuera). El backtracking es por bloque; si un
    // bloque no tiene solución con lo ya sorteado, se reinicia el intento.
    const st = nuevoEstado();
    let pasos = 0;
    const biyeccion = (filas, columnas) => {
      const orden = shuffleCopy(filas);
      const usados = new Set();
      const bt = (k) => {
        if (k === orden.length) return true;
        if (++pasos > 200000) return false;
        for (const j of shuffleCopy(columnas)) {
          if (usados.has(j) || !st.compatible(orden[k], j)) continue;
          st.registrar(orden[k], j);
          usados.add(j);
          if (bt(k + 1)) return true;
          st.quitar(orden[k], j);
          usados.delete(j);
        }
        return false;
      };
      return bt(0);
    };
    for (let p = 0; p < cfg.bombos; p++) {
      // dentro del propio bombo: biyección local→visitante sin parejas repetidas
      if (!biyeccion(miembros[p], miembros[p])) return null;
      for (let q = p + 1; q < cfg.bombos; q++) {
        if (!biyeccion(miembros[p], miembros[q])) return null;
        if (!biyeccion(miembros[q], miembros[p])) return null;
      }
    }
    return st.partidos;
  };

  const intentoConPares = () => {
    // UECL: 1 rival por bombo; casa/fuera se equilibra dentro de cada par de
    // bombos (1-2, 3-4, 5-6): un partido en casa y otro fuera por par.
    const st = nuevoEstado();
    const vH = equipos.map(() => Array(cfg.bombos / 2).fill(1));
    const vA = equipos.map(() => Array(cfg.bombos / 2).fill(1));
    let pasos = 0;
    const aplicar = (i, j, iEsLocal) => {
      const parI = par(bomboDe[j]), parJ = par(bomboDe[i]);
      if (iEsLocal) { st.registrar(i, j); vH[i][parI]--; vA[j][parJ]--; }
      else { st.registrar(j, i); vA[i][parI]--; vH[j][parJ]--; }
    };
    const revertir = (i, j, iEsLocal) => {
      const parI = par(bomboDe[j]), parJ = par(bomboDe[i]);
      if (iEsLocal) { st.quitar(i, j); vH[i][parI]++; vA[j][parJ]++; }
      else { st.quitar(j, i); vA[i][parI]++; vH[j][parJ]++; }
    };
    const orientaciones = (i, j) => {
      const parI = par(bomboDe[j]), parJ = par(bomboDe[i]);
      const ops = [];
      if (vH[i][parI] > 0 && vA[j][parJ] > 0) ops.push(true);
      if (vA[i][parI] > 0 && vH[j][parJ] > 0) ops.push(false);
      return shuffleCopy(ops);
    };
    // emparejamiento dentro del propio bombo (3 partidos entre los 6)
    const matchingPropio = (lista) => {
      if (!lista.length) return true;
      if (++pasos > 200000) return false;
      const i = lista[0];
      for (const j of shuffleCopy(lista.slice(1))) {
        if (!st.compatible(i, j)) continue;
        for (const iEsLocal of orientaciones(i, j)) {
          aplicar(i, j, iEsLocal);
          if (matchingPropio(lista.filter((x) => x !== i && x !== j))) return true;
          revertir(i, j, iEsLocal);
        }
      }
      return false;
    };
    // emparejamiento entre dos bombos distintos (6 partidos, uno por equipo)
    const matchingCruzado = (filas, columnas) => {
      const orden = shuffleCopy(filas);
      const usados = new Set();
      const bt = (k) => {
        if (k === orden.length) return true;
        if (++pasos > 200000) return false;
        for (const j of shuffleCopy(columnas)) {
          if (usados.has(j) || !st.compatible(orden[k], j)) continue;
          for (const iEsLocal of orientaciones(orden[k], j)) {
            aplicar(orden[k], j, iEsLocal);
            usados.add(j);
            if (bt(k + 1)) return true;
            usados.delete(j);
            revertir(orden[k], j, iEsLocal);
          }
        }
        return false;
      };
      return bt(0);
    };
    for (let p = 0; p < cfg.bombos; p++) {
      if (!matchingPropio([...miembros[p]])) return null;
      for (let q = p + 1; q < cfg.bombos; q++) {
        if (!matchingCruzado(miembros[p], miembros[q])) return null;
      }
    }
    return st.partidos;
  };

  const intentoRejilla = () => {
    // AFC Elite: no hay biyección bombo-contra-bombo. Cada bombo reparte un
    // equipo por columna (tantas columnas como equipos por bombo); cada
    // equipo juega en casa contra TODA la columna a su derecha y fuera contra
    // TODA la columna a su izquierda, cíclico (última columna con la
    // primera). Verificado contra el sorteo real del 18/08/2026: columnas
    // adyacentes nunca comparten federación, pero columnas opuestas sí
    // pueden (nunca se enfrentan, así que no hace falta evitarlo).
    const numCol = cfg.porBombo;
    const columnas = Array.from({ length: numCol }, () => []);
    const paisesCol = Array.from({ length: numCol }, () => ({}));
    const izq = (c) => (c - 1 + numCol) % numCol;
    const der = (c) => (c + 1) % numCol;
    const compatibleCol = (equipo, c) => !paisesCol[izq(c)][equipo.pais] && !paisesCol[der(c)][equipo.pais];
    const colocar = (equipo, c) => { columnas[c].push(equipo); paisesCol[c][equipo.pais] = (paisesCol[c][equipo.pais] || 0) + 1; };
    const quitar = (equipo, c) => { columnas[c].pop(); paisesCol[c][equipo.pais]--; };
    let pasos = 0;
    const asignarBombo = (equiposBombo) => {
      const orden = shuffleCopy(equiposBombo);
      const usadas = new Set();
      const bt = (k) => {
        if (k === orden.length) return true;
        if (++pasos > 200000) return false;
        for (const c of shuffleCopy(Array.from({ length: numCol }, (_, i) => i))) {
          if (usadas.has(c) || !compatibleCol(orden[k], c)) continue;
          colocar(orden[k], c);
          usadas.add(c);
          if (bt(k + 1)) return true;
          quitar(orden[k], c);
          usadas.delete(c);
        }
        return false;
      };
      return bt(0);
    };
    for (const equiposBombo of bombos) if (!asignarBombo(equiposBombo)) return null;
    const bomboDeEquipo = new Map(equipos.map((e, i) => [e, bomboDe[i]]));
    const partidos = [];
    for (let c = 0; c < numCol; c++) {
      columnas[c].forEach((local) => {
        columnas[der(c)].forEach((visitante) => {
          partidos.push({ local, visitante, bomboLocal: bomboDeEquipo.get(local), bomboVisitante: bomboDeEquipo.get(visitante) });
        });
      });
    }
    return partidos;
  };

  for (let intento = 0; intento < 1000; intento++) {
    const partidos = cfg.rejilla ? intentoRejilla() : cfg.dobleRival ? intentoDoble() : intentoConPares();
    if (!partidos) continue;
    const numJornadas = cfg.rejilla ? cfg.bombos * 2 : cfg.dobleRival ? 8 : 6;
    if (!repartirJornadas(partidos, numJornadas)) continue;
    partidos.forEach((m) => { m.clave = `${m.local.nombre}|${m.visitante.nombre}`; });
    return { bombos, partidos, numJornadas };
  }
  return { error: `No se encontró una combinación válida tras 1000 intentos — las restricciones de federación no dejan solución con estos ${total} equipos.` };
}

// Reparte los partidos en jornadas: cada equipo juega exactamente una vez por
// jornada (18 partidos por jornada). Es una descomposición en emparejamientos
// perfectos, con backtracking y reintentos. Anota m.jornada y devuelve true/false.
function repartirJornadas(partidos, numJornadas) {
  const nombres = [...new Set(partidos.flatMap((m) => [m.local.nombre, m.visitante.nombre]))];
  const porJornada = nombres.length / 2;
  const porEquipo = new Map(nombres.map((n) => [n, []]));
  partidos.forEach((m, i) => { porEquipo.get(m.local.nombre).push(i); porEquipo.get(m.visitante.nombre).push(i); });
  const rivalEn = (i, n) => (partidos[i].local.nombre === n ? partidos[i].visitante.nombre : partidos[i].local.nombre);
  for (let intento = 0; intento < 400; intento++) {
    const asignada = Array(partidos.length).fill(-1);
    let ok = true;
    for (let j = 0; j < numJornadas && ok; j++) {
      const ocupados = new Set();
      let colocados = 0;
      let pasos = 0;
      const bt = () => {
        if (colocados === porJornada) return true;
        if (++pasos > 50000) return false;
        // el equipo libre con menos opciones primero (falla pronto si hay bloqueo)
        let mejor = null;
        for (const n of nombres) {
          if (ocupados.has(n)) continue;
          const ops = porEquipo.get(n).filter((i) => asignada[i] === -1 && !ocupados.has(rivalEn(i, n)));
          if (!ops.length) return false;
          if (!mejor || ops.length < mejor.length) mejor = ops;
          if (ops.length === 1) break;
        }
        for (const i of shuffleCopy(mejor)) {
          asignada[i] = j; ocupados.add(partidos[i].local.nombre); ocupados.add(partidos[i].visitante.nombre); colocados++;
          if (bt()) return true;
          asignada[i] = -1; ocupados.delete(partidos[i].local.nombre); ocupados.delete(partidos[i].visitante.nombre); colocados--;
        }
        return false;
      };
      if (!bt()) ok = false;
    }
    if (ok) {
      partidos.forEach((m, i) => { m.jornada = asignada[i]; });
      return true;
    }
  }
  return false;
}

// Sorteo real (no simulado) de la fase de liga del AFC Elite, del 18/08/2026.
// AFC_OESTE/AFC_ESTE codifican el bombo real de cada equipo con el mismo orden
// en que cayó cada uno en su columna ese día (ver el comentario de esas
// constantes) — así que la columna real de cada equipo es sencillamente su
// posición dentro de su bombo, sin sortear nada. No reproduce el reparto real
// de jornadas (no está publicado con ese nivel de detalle): las jornadas se
// asignan igual que en un sorteo simulado.
function sorteoRealFaseLigaAFC(plazas, cfg) {
  const bombos = repartirBombos(plazas, cfg);
  const numCol = cfg.porBombo;
  const columnas = Array.from({ length: numCol }, (_, c) => bombos.map((bombo) => bombo[c]));
  const equipos = bombos.flat();
  const bomboDeEquipo = new Map(equipos.map((e, i) => [e, Math.floor(i / cfg.porBombo)]));
  const der = (c) => (c + 1) % numCol;
  const partidos = [];
  for (let c = 0; c < numCol; c++) {
    columnas[c].forEach((local) => {
      columnas[der(c)].forEach((visitante) => {
        partidos.push({ local, visitante, bomboLocal: bomboDeEquipo.get(local), bomboVisitante: bomboDeEquipo.get(visitante) });
      });
    });
  }
  const numJornadas = cfg.bombos * 2;
  if (!repartirJornadas(partidos, numJornadas)) return { error: "No se pudo repartir el sorteo real en jornadas — no debería ocurrir con una rejilla completa." };
  partidos.forEach((m) => { m.clave = `${m.local.nombre}|${m.visitante.nombre}`; });
  return { bombos, partidos, numJornadas, real: true };
}

// Sorteo real (no simulado) de la fase de liga de la Champions League 2026/27,
// celebrado el 27/08/2026 — a diferencia del AFC Elite (rejilla derivable del
// bombo), este es un sorteo biyectivo genuino: no se puede reconstruir por
// posición de bombo, así que los 144 emparejamientos (36 equipos x 8 partidos
// / 2) están codificados a mano en UCL_PARTIDOS_REAL tal y como se produjeron
// (local, visitante), con los nombres canónicos del simulador (los mismos
// que usan CL_DIRECTOS_FASE_LIGA y los clasificados del Playoff).
// Verificado contra las restricciones del Art. 16 (ninguna federación repetida
// como rival, máximo 2 rivales por federación ajena) antes de cargarlo.
// El reparto real en jornadas (con fecha) se publicó después del sorteo y está
// cargado en UCL_JORNADA_REAL / UCL_FECHAS_JORNADA (calendario oficial, sesión
// del 30/08/2026). Nota: el intercambio manual de visitantes (aplicarIntercambio)
// sigue regenerando el reparto de jornadas con el algoritmo genérico
// (repartirJornadas), no con el calendario real — tras un intercambio, la fecha
// mostrada junto a cada jornada deja de corresponder con exactitud a los
// partidos que contiene. Aparcado, ver ESTADO.md §7.
const UCL_POT_REAL = {
  // Bombo 1
  "Barcelona": 1, "Manchester City": 1, "Arsenal": 1, "Atlético de Madrid": 1, "Inter": 1,
  "Liverpool": 1, "Real Madrid": 1, "Paris Saint-Germain": 1, "Bayern de Múnich": 1,
  // Bombo 2
  "Roma": 2, "Aston Villa": 2, "Real Betis": 2, "Manchester United": 2, "PSV Eindhoven": 2,
  "Porto": 2, "Club Brugge": 2, "Borussia Dortmund": 2, "Sporting CP": 2,
  // Bombo 3
  "Galatasaray": 3, "Villarreal": 3, "Bodø/Glimt": 3, "Lille": 3, "RB Leipzig": 3,
  "Shakhtar Donetsk": 3, "Fenerbahçe": 3, "Feyenoord": 3, "Napoli": 3,
  // Bombo 4
  "Slovan Bratislava": 4, "Como": 4, "Slavia Praga": 4, "Viking": 4, "LASK Linz": 4,
  "AEK Atenas": 4, "Lens": 4, "VfB Stuttgart": 4, "Sabah": 4,
};
// País de los 7 clasificados del Playoff (los 29 directos ya tienen país en
// CL_DIRECTOS_FASE_LIGA). Mismos códigos que CL_RONDA1/CL_NUEVOS_PO.
const UCL_PAIS_PLAYOFF = {
  "Sabah": "AZE", "Slovan Bratislava": "SVK", "Fenerbahçe": "TUR", "Bodø/Glimt": "NOR",
  "Viking": "NOR", "AEK Atenas": "GRE", "LASK Linz": "AUT",
};
const UCL_PARTIDOS_REAL = [
  ["AEK Atenas", "Galatasaray"], ["AEK Atenas", "LASK Linz"], ["AEK Atenas", "Real Madrid"], ["AEK Atenas", "Roma"],
  ["Arsenal", "Borussia Dortmund"], ["Arsenal", "Lille"], ["Arsenal", "Real Madrid"], ["Arsenal", "Sabah"],
  ["Aston Villa", "Borussia Dortmund"], ["Aston Villa", "Fenerbahçe"], ["Aston Villa", "Paris Saint-Germain"], ["Aston Villa", "Viking"],
  ["Atlético de Madrid", "Bayern de Múnich"], ["Atlético de Madrid", "Fenerbahçe"], ["Atlético de Madrid", "Manchester United"], ["Atlético de Madrid", "Viking"],
  ["Barcelona", "Aston Villa"], ["Barcelona", "Como"], ["Barcelona", "Feyenoord"], ["Barcelona", "Manchester City"],
  ["Bayern de Múnich", "Arsenal"], ["Bayern de Múnich", "Bodø/Glimt"], ["Bayern de Múnich", "Real Betis"], ["Bayern de Múnich", "Slavia Praga"],
  ["Bodø/Glimt", "Atlético de Madrid"], ["Bodø/Glimt", "Borussia Dortmund"], ["Bodø/Glimt", "LASK Linz"], ["Bodø/Glimt", "Lille"],
  ["Borussia Dortmund", "AEK Atenas"], ["Borussia Dortmund", "Inter"], ["Borussia Dortmund", "Real Betis"], ["Borussia Dortmund", "Villarreal"],
  ["Club Brugge", "Aston Villa"], ["Club Brugge", "Bodø/Glimt"], ["Club Brugge", "Lens"], ["Club Brugge", "Liverpool"],
  ["Como", "AEK Atenas"], ["Como", "Manchester United"], ["Como", "Paris Saint-Germain"], ["Como", "RB Leipzig"],
  ["Fenerbahçe", "Liverpool"], ["Fenerbahçe", "Roma"], ["Fenerbahçe", "Slavia Praga"], ["Fenerbahçe", "Villarreal"],
  ["Feyenoord", "Como"], ["Feyenoord", "Inter"], ["Feyenoord", "Porto"], ["Feyenoord", "RB Leipzig"],
  ["Galatasaray", "Aston Villa"], ["Galatasaray", "Barcelona"], ["Galatasaray", "Feyenoord"], ["Galatasaray", "VfB Stuttgart"],
  ["Inter", "Club Brugge"], ["Inter", "Liverpool"], ["Inter", "Shakhtar Donetsk"], ["Inter", "VfB Stuttgart"],
  ["LASK Linz", "Fenerbahçe"], ["LASK Linz", "Liverpool"], ["LASK Linz", "Porto"], ["LASK Linz", "Slovan Bratislava"],
  ["Lens", "Bodø/Glimt"], ["Lens", "Como"], ["Lens", "Manchester City"], ["Lens", "Sporting CP"],
  ["Lille", "Bayern de Múnich"], ["Lille", "Galatasaray"], ["Lille", "Real Betis"], ["Lille", "Slovan Bratislava"],
  ["Liverpool", "Atlético de Madrid"], ["Liverpool", "Lens"], ["Liverpool", "Porto"], ["Liverpool", "Villarreal"],
  ["Manchester City", "AEK Atenas"], ["Manchester City", "Napoli"], ["Manchester City", "Paris Saint-Germain"], ["Manchester City", "Sporting CP"],
  ["Manchester United", "Bayern de Múnich"], ["Manchester United", "RB Leipzig"], ["Manchester United", "Roma"], ["Manchester United", "Sabah"],
  ["Napoli", "Arsenal"], ["Napoli", "Bodø/Glimt"], ["Napoli", "Club Brugge"], ["Napoli", "Viking"],
  ["PSV Eindhoven", "Atlético de Madrid"], ["PSV Eindhoven", "Club Brugge"], ["PSV Eindhoven", "Shakhtar Donetsk"], ["PSV Eindhoven", "VfB Stuttgart"],
  ["Paris Saint-Germain", "Barcelona"], ["Paris Saint-Germain", "Galatasaray"], ["Paris Saint-Germain", "Roma"], ["Paris Saint-Germain", "Slovan Bratislava"],
  ["Porto", "Manchester City"], ["Porto", "Napoli"], ["Porto", "PSV Eindhoven"], ["Porto", "Slavia Praga"],
  ["RB Leipzig", "Lens"], ["RB Leipzig", "Manchester City"], ["RB Leipzig", "PSV Eindhoven"], ["RB Leipzig", "Shakhtar Donetsk"],
  ["Real Betis", "Arsenal"], ["Real Betis", "Como"], ["Real Betis", "Feyenoord"], ["Real Betis", "Porto"],
  ["Real Madrid", "Inter"], ["Real Madrid", "LASK Linz"], ["Real Madrid", "PSV Eindhoven"], ["Real Madrid", "RB Leipzig"],
  ["Roma", "Lille"], ["Roma", "Real Madrid"], ["Roma", "Slovan Bratislava"], ["Roma", "Sporting CP"],
  ["Sabah", "Barcelona"], ["Sabah", "Borussia Dortmund"], ["Sabah", "Napoli"], ["Sabah", "Slavia Praga"],
  ["Shakhtar Donetsk", "AEK Atenas"], ["Shakhtar Donetsk", "Fenerbahçe"], ["Shakhtar Donetsk", "Real Madrid"], ["Shakhtar Donetsk", "Sporting CP"],
  ["Slavia Praga", "Arsenal"], ["Slavia Praga", "Aston Villa"], ["Slavia Praga", "Lens"], ["Slavia Praga", "Villarreal"],
  ["Slovan Bratislava", "Inter"], ["Slovan Bratislava", "Real Betis"], ["Slovan Bratislava", "Shakhtar Donetsk"], ["Slovan Bratislava", "VfB Stuttgart"],
  ["Sporting CP", "Barcelona"], ["Sporting CP", "Galatasaray"], ["Sporting CP", "LASK Linz"], ["Sporting CP", "Manchester United"],
  ["VfB Stuttgart", "Atlético de Madrid"], ["VfB Stuttgart", "Club Brugge"], ["VfB Stuttgart", "Lille"], ["VfB Stuttgart", "Viking"],
  ["Viking", "Bayern de Múnich"], ["Viking", "Feyenoord"], ["Viking", "PSV Eindhoven"], ["Viking", "Sabah"],
  ["Villarreal", "Manchester United"], ["Villarreal", "Napoli"], ["Villarreal", "Paris Saint-Germain"], ["Villarreal", "Sabah"],
];
// Calendario real de jornadas de la fase de liga UCL 2026/27, publicado por la
// UEFA tras el sorteo del 27/08/2026 (pegado directamente en sesión). Verificado
// contra UCL_PARTIDOS_REAL: las 144 parejas del calendario (local y visitante)
// coinciden exactamente, sin duplicados, sin inversiones, con 8 apariciones por
// equipo (una por jornada) — no se ha introducido ningún emparejamiento nuevo,
// solo se fija en qué jornada cae cada uno ya cargado y su fecha.
const UCL_JORNADA_REAL = {
  "AEK Atenas|Galatasaray": 6, "AEK Atenas|LASK Linz": 1, "AEK Atenas|Real Madrid": 4, "AEK Atenas|Roma": 7,
  "Arsenal|Borussia Dortmund": 5, "Arsenal|Lille": 2, "Arsenal|Real Madrid": 6, "Arsenal|Sabah": 8,
  "Aston Villa|Borussia Dortmund": 7, "Aston Villa|Fenerbahçe": 2, "Aston Villa|Paris Saint-Germain": 6, "Aston Villa|Viking": 3,
  "Atlético de Madrid|Bayern de Múnich": 4, "Atlético de Madrid|Fenerbahçe": 8, "Atlético de Madrid|Manchester United": 2, "Atlético de Madrid|Viking": 5,
  "Barcelona|Aston Villa": 4, "Barcelona|Como": 8, "Barcelona|Feyenoord": 1, "Barcelona|Manchester City": 6,
  "Bayern de Múnich|Arsenal": 3, "Bayern de Múnich|Bodø/Glimt": 1, "Bayern de Múnich|Real Betis": 8, "Bayern de Múnich|Slavia Praga": 6,
  "Bodø/Glimt|Atlético de Madrid": 7, "Bodø/Glimt|Borussia Dortmund": 2, "Bodø/Glimt|LASK Linz": 5, "Bodø/Glimt|Lille": 4,
  "Borussia Dortmund|AEK Atenas": 8, "Borussia Dortmund|Inter": 6, "Borussia Dortmund|Real Betis": 4, "Borussia Dortmund|Villarreal": 1,
  "Club Brugge|Aston Villa": 1, "Club Brugge|Bodø/Glimt": 8, "Club Brugge|Lens": 3, "Club Brugge|Liverpool": 5,
  "Como|AEK Atenas": 5, "Como|Manchester United": 3, "Como|Paris Saint-Germain": 7, "Como|RB Leipzig": 1,
  "Fenerbahçe|Liverpool": 4, "Fenerbahçe|Roma": 1, "Fenerbahçe|Slavia Praga": 3, "Fenerbahçe|Villarreal": 7,
  "Feyenoord|Como": 2, "Feyenoord|Inter": 4, "Feyenoord|Porto": 5, "Feyenoord|RB Leipzig": 8,
  "Galatasaray|Aston Villa": 5, "Galatasaray|Barcelona": 2, "Galatasaray|Feyenoord": 7, "Galatasaray|VfB Stuttgart": 4,
  "Inter|Club Brugge": 2, "Inter|Liverpool": 7, "Inter|Shakhtar Donetsk": 3, "Inter|VfB Stuttgart": 5,
  "LASK Linz|Fenerbahçe": 6, "LASK Linz|Liverpool": 2, "LASK Linz|Porto": 8, "LASK Linz|Slovan Bratislava": 4,
  "Lens|Bodø/Glimt": 6, "Lens|Como": 4, "Lens|Manchester City": 7, "Lens|Sporting CP": 2,
  "Lille|Bayern de Múnich": 5, "Lille|Galatasaray": 3, "Lille|Real Betis": 1, "Lille|Slovan Bratislava": 7,
  "Liverpool|Atlético de Madrid": 1, "Liverpool|Lens": 8, "Liverpool|Porto": 6, "Liverpool|Villarreal": 3,
  "Manchester City|AEK Atenas": 3, "Manchester City|Napoli": 5, "Manchester City|Paris Saint-Germain": 2, "Manchester City|Sporting CP": 8,
  "Manchester United|Bayern de Múnich": 7, "Manchester United|RB Leipzig": 6, "Manchester United|Roma": 4, "Manchester United|Sabah": 1,
  "Napoli|Arsenal": 1, "Napoli|Bodø/Glimt": 3, "Napoli|Club Brugge": 6, "Napoli|Viking": 8,
  "PSV Eindhoven|Atlético de Madrid": 6, "PSV Eindhoven|Club Brugge": 4, "PSV Eindhoven|Shakhtar Donetsk": 1, "PSV Eindhoven|VfB Stuttgart": 8,
  "Paris Saint-Germain|Barcelona": 3, "Paris Saint-Germain|Galatasaray": 8, "Paris Saint-Germain|Roma": 5, "Paris Saint-Germain|Slovan Bratislava": 1,
  "Porto|Manchester City": 1, "Porto|Napoli": 4, "Porto|PSV Eindhoven": 3, "Porto|Slavia Praga": 7,
  "RB Leipzig|Lens": 5, "RB Leipzig|Manchester City": 4, "RB Leipzig|PSV Eindhoven": 2, "RB Leipzig|Shakhtar Donetsk": 7,
  "Real Betis|Arsenal": 7, "Real Betis|Como": 6, "Real Betis|Feyenoord": 3, "Real Betis|Porto": 2,
  "Real Madrid|Inter": 1, "Real Madrid|LASK Linz": 7, "Real Madrid|PSV Eindhoven": 5, "Real Madrid|RB Leipzig": 3,
  "Roma|Lille": 8, "Roma|Real Madrid": 2, "Roma|Slovan Bratislava": 3, "Roma|Sporting CP": 6,
  "Sabah|Barcelona": 5, "Sabah|Borussia Dortmund": 3, "Sabah|Napoli": 7, "Sabah|Slavia Praga": 2,
  "Shakhtar Donetsk|AEK Atenas": 2, "Shakhtar Donetsk|Fenerbahçe": 5, "Shakhtar Donetsk|Real Madrid": 8, "Shakhtar Donetsk|Sporting CP": 4,
  "Slavia Praga|Arsenal": 4, "Slavia Praga|Aston Villa": 8, "Slavia Praga|Lens": 1, "Slavia Praga|Villarreal": 5,
  "Slovan Bratislava|Inter": 8, "Slovan Bratislava|Real Betis": 5, "Slovan Bratislava|Shakhtar Donetsk": 6, "Slovan Bratislava|VfB Stuttgart": 2,
  "Sporting CP|Barcelona": 7, "Sporting CP|Galatasaray": 1, "Sporting CP|LASK Linz": 3, "Sporting CP|Manchester United": 5,
  "VfB Stuttgart|Atlético de Madrid": 3, "VfB Stuttgart|Club Brugge": 7, "VfB Stuttgart|Lille": 6, "VfB Stuttgart|Viking": 1,
  "Viking|Bayern de Múnich": 2, "Viking|Feyenoord": 6, "Viking|PSV Eindhoven": 7, "Viking|Sabah": 4,
  "Villarreal|Manchester United": 8, "Villarreal|Napoli": 2, "Villarreal|Paris Saint-Germain": 4, "Villarreal|Sabah": 6,
};
// Fechas reales de cada jornada (fuente: calendario oficial UEFA pegado en
// sesión). La jornada 8 se juega en una sola fecha (todos los partidos
// simultáneos, como marca el reglamento para la última jornada).
const UCL_FECHAS_JORNADA = [
  "Martes 8 – jueves 10 de septiembre de 2026",
  "Martes 13 – miércoles 14 de octubre de 2026",
  "Martes 20 – miércoles 21 de octubre de 2026",
  "Martes 3 – miércoles 4 de noviembre de 2026",
  "Martes 24 – miércoles 25 de noviembre de 2026",
  "Martes 8 – miércoles 9 de diciembre de 2026",
  "Martes 19 – miércoles 20 de enero de 2027",
  "Miércoles 27 de enero de 2027",
];
// Horarios reales por partido (calendario oficial UEFA, sesión 31/08/2026).
// Por defecto 21:00 CET salvo que se indique otra hora explícita.
const UCL_HORA_REAL = {
  "AEK Atenas|Galatasaray": "21:00", "AEK Atenas|LASK Linz": "18:45", "AEK Atenas|Real Madrid": "18:45",
  "AEK Atenas|Roma": "21:00", "Arsenal|Borussia Dortmund": "21:00", "Arsenal|Lille": "21:00",
  "Arsenal|Real Madrid": "21:00", "Arsenal|Sabah": "21:00", "Aston Villa|Borussia Dortmund": "21:00",
  "Aston Villa|Fenerbahçe": "21:00", "Aston Villa|Paris Saint-Germain": "21:00", "Aston Villa|Viking": "21:00",
  "Atlético de Madrid|Bayern de Múnich": "21:00", "Atlético de Madrid|Fenerbahçe": "21:00", "Atlético de Madrid|Manchester United": "21:00",
  "Atlético de Madrid|Viking": "21:00", "Barcelona|Aston Villa": "21:00", "Barcelona|Como": "21:00",
  "Barcelona|Feyenoord": "18:45", "Barcelona|Manchester City": "21:00", "Bayern de Múnich|Arsenal": "21:00",
  "Bayern de Múnich|Bodø/Glimt": "21:00", "Bayern de Múnich|Real Betis": "21:00", "Bayern de Múnich|Slavia Praga": "21:00",
  "Bodø/Glimt|Atlético de Madrid": "18:45", "Bodø/Glimt|Borussia Dortmund": "21:00", "Bodø/Glimt|LASK Linz": "18:45",
  "Bodø/Glimt|Lille": "21:00", "Borussia Dortmund|AEK Atenas": "21:00", "Borussia Dortmund|Inter": "21:00",
  "Borussia Dortmund|Real Betis": "21:00", "Borussia Dortmund|Villarreal": "21:00", "Club Brugge|Aston Villa": "18:45",
  "Club Brugge|Bodø/Glimt": "21:00", "Club Brugge|Lens": "21:00", "Club Brugge|Liverpool": "21:00",
  "Como|AEK Atenas": "21:00", "Como|Manchester United": "18:45", "Como|Paris Saint-Germain": "21:00",
  "Como|RB Leipzig": "21:00", "Fenerbahçe|Liverpool": "18:45", "Fenerbahçe|Roma": "18:45",
  "Fenerbahçe|Slavia Praga": "18:45", "Fenerbahçe|Villarreal": "18:45", "Feyenoord|Como": "18:45",
  "Feyenoord|Inter": "21:00", "Feyenoord|Porto": "21:00", "Feyenoord|RB Leipzig": "21:00",
  "Galatasaray|Aston Villa": "18:45", "Galatasaray|Barcelona": "21:00", "Galatasaray|Feyenoord": "18:45",
  "Galatasaray|VfB Stuttgart": "18:45", "Inter|Club Brugge": "21:00", "Inter|Liverpool": "21:00",
  "Inter|Shakhtar Donetsk": "21:00", "Inter|VfB Stuttgart": "21:00", "LASK Linz|Fenerbahçe": "21:00",
  "LASK Linz|Liverpool": "18:45", "LASK Linz|Porto": "21:00", "LASK Linz|Slovan Bratislava": "21:00",
  "Lens|Bodø/Glimt": "21:00", "Lens|Como": "21:00", "Lens|Manchester City": "21:00",
  "Lens|Sporting CP": "18:45", "Lille|Bayern de Múnich": "21:00", "Lille|Galatasaray": "18:45",
  "Lille|Real Betis": "21:00", "Lille|Slovan Bratislava": "21:00", "Liverpool|Atlético de Madrid": "21:00",
  "Liverpool|Lens": "21:00", "Liverpool|Porto": "21:00", "Liverpool|Villarreal": "21:00",
  "Manchester City|AEK Atenas": "21:00", "Manchester City|Napoli": "21:00", "Manchester City|Paris Saint-Germain": "21:00",
  "Manchester City|Sporting CP": "21:00", "Manchester United|Bayern de Múnich": "21:00", "Manchester United|RB Leipzig": "21:00",
  "Manchester United|Roma": "21:00", "Manchester United|Sabah": "21:00", "Napoli|Arsenal": "21:00",
  "Napoli|Bodø/Glimt": "21:00", "Napoli|Club Brugge": "21:00", "Napoli|Viking": "21:00",
  "PSV Eindhoven|Atlético de Madrid": "21:00", "PSV Eindhoven|Club Brugge": "21:00", "PSV Eindhoven|Shakhtar Donetsk": "18:45",
  "PSV Eindhoven|VfB Stuttgart": "21:00", "Paris Saint-Germain|Barcelona": "21:00", "Paris Saint-Germain|Galatasaray": "21:00",
  "Paris Saint-Germain|Roma": "21:00", "Paris Saint-Germain|Slovan Bratislava": "21:00", "Porto|Manchester City": "21:00",
  "Porto|Napoli": "21:00", "Porto|PSV Eindhoven": "21:00", "Porto|Slavia Praga": "21:00",
  "RB Leipzig|Lens": "21:00", "RB Leipzig|Manchester City": "21:00", "RB Leipzig|PSV Eindhoven": "21:00",
  "RB Leipzig|Shakhtar Donetsk": "21:00", "Real Betis|Arsenal": "21:00", "Real Betis|Como": "18:45",
  "Real Betis|Feyenoord": "21:00", "Real Betis|Porto": "21:00", "Real Madrid|Inter": "21:00",
  "Real Madrid|LASK Linz": "21:00", "Real Madrid|PSV Eindhoven": "21:00", "Real Madrid|RB Leipzig": "21:00",
  "Roma|Lille": "21:00", "Roma|Real Madrid": "21:00", "Roma|Slovan Bratislava": "21:00",
  "Roma|Sporting CP": "21:00", "Sabah|Barcelona": "18:45", "Sabah|Borussia Dortmund": "18:45",
  "Sabah|Napoli": "18:45", "Sabah|Slavia Praga": "18:45", "Shakhtar Donetsk|AEK Atenas": "21:00",
  "Shakhtar Donetsk|Fenerbahçe": "21:00", "Shakhtar Donetsk|Real Madrid": "21:00", "Shakhtar Donetsk|Sporting CP": "18:45",
  "Slavia Praga|Arsenal": "21:00", "Slavia Praga|Aston Villa": "21:00", "Slavia Praga|Lens": "21:00",
  "Slavia Praga|Villarreal": "18:45", "Slovan Bratislava|Inter": "21:00", "Slovan Bratislava|Real Betis": "21:00",
  "Slovan Bratislava|Shakhtar Donetsk": "18:45", "Slovan Bratislava|VfB Stuttgart": "21:00", "Sporting CP|Barcelona": "21:00",
  "Sporting CP|Galatasaray": "21:00", "Sporting CP|LASK Linz": "21:00", "Sporting CP|Manchester United": "21:00",
  "VfB Stuttgart|Atlético de Madrid": "21:00", "VfB Stuttgart|Club Brugge": "21:00", "VfB Stuttgart|Lille": "21:00",
  "VfB Stuttgart|Viking": "18:45", "Viking|Bayern de Múnich": "21:00", "Viking|Feyenoord": "18:45",
  "Viking|PSV Eindhoven": "21:00", "Viking|Sabah": "21:00", "Villarreal|Manchester United": "21:00",
  "Villarreal|Napoli": "21:00", "Villarreal|Paris Saint-Germain": "21:00", "Villarreal|Sabah": "18:45",
};
// Día concreto de cada partido (abreviado: no repite el mes, ya está en
// UCL_FECHAS_JORNADA). Solo aporta información nueva en las jornadas que se
// juegan en más de un día (la mayoría, martes+miércoles, alguna con jueves).
const UCL_DIA_REAL = {
  "AEK Atenas|Galatasaray": "Mar 8", "AEK Atenas|LASK Linz": "Mar 8", "AEK Atenas|Real Madrid": "Mié 4",
  "AEK Atenas|Roma": "Mar 19", "Arsenal|Borussia Dortmund": "Mar 24", "Arsenal|Lille": "Mar 13",
  "Arsenal|Real Madrid": "Mié 9", "Arsenal|Sabah": "Mié 27", "Aston Villa|Borussia Dortmund": "Mar 19",
  "Aston Villa|Fenerbahçe": "Mié 14", "Aston Villa|Paris Saint-Germain": "Mar 8", "Aston Villa|Viking": "Mié 21",
  "Atlético de Madrid|Bayern de Múnich": "Mar 3", "Atlético de Madrid|Fenerbahçe": "Mié 27", "Atlético de Madrid|Manchester United": "Mar 13",
  "Atlético de Madrid|Viking": "Mié 25", "Barcelona|Aston Villa": "Mar 3", "Barcelona|Como": "Mié 27",
  "Barcelona|Feyenoord": "Mié 9", "Barcelona|Manchester City": "Mar 8", "Bayern de Múnich|Arsenal": "Mié 21",
  "Bayern de Múnich|Bodø/Glimt": "Jue 10", "Bayern de Múnich|Real Betis": "Mié 27", "Bayern de Múnich|Slavia Praga": "Mar 8",
  "Bodø/Glimt|Atlético de Madrid": "Mar 19", "Bodø/Glimt|Borussia Dortmund": "Mié 14", "Bodø/Glimt|LASK Linz": "Mar 24",
  "Bodø/Glimt|Lille": "Mar 3", "Borussia Dortmund|AEK Atenas": "Mié 27", "Borussia Dortmund|Inter": "Mié 9",
  "Borussia Dortmund|Real Betis": "Mié 4", "Borussia Dortmund|Villarreal": "Mar 8", "Club Brugge|Aston Villa": "Mar 8",
  "Club Brugge|Bodø/Glimt": "Mié 27", "Club Brugge|Lens": "Mié 21", "Club Brugge|Liverpool": "Mié 25",
  "Como|AEK Atenas": "Mar 24", "Como|Manchester United": "Mié 21", "Como|Paris Saint-Germain": "Mié 20",
  "Como|RB Leipzig": "Jue 10", "Fenerbahçe|Liverpool": "Mié 4", "Fenerbahçe|Roma": "Jue 10",
  "Fenerbahçe|Slavia Praga": "Mar 20", "Fenerbahçe|Villarreal": "Mié 20", "Feyenoord|Como": "Mié 14",
  "Feyenoord|Inter": "Mar 3", "Feyenoord|Porto": "Mar 24", "Feyenoord|RB Leipzig": "Mié 27",
  "Galatasaray|Aston Villa": "Mar 24", "Galatasaray|Barcelona": "Mar 13", "Galatasaray|Feyenoord": "Mar 19",
  "Galatasaray|VfB Stuttgart": "Mar 3", "Inter|Club Brugge": "Mar 13", "Inter|Liverpool": "Mar 19",
  "Inter|Shakhtar Donetsk": "Mié 21", "Inter|VfB Stuttgart": "Mié 25", "LASK Linz|Fenerbahçe": "Mié 9",
  "LASK Linz|Liverpool": "Mié 14", "LASK Linz|Porto": "Mié 27", "LASK Linz|Slovan Bratislava": "Mar 3",
  "Lens|Bodø/Glimt": "Mié 9", "Lens|Como": "Mié 4", "Lens|Manchester City": "Mié 20",
  "Lens|Sporting CP": "Mar 13", "Lille|Bayern de Múnich": "Mié 25", "Lille|Galatasaray": "Mié 21",
  "Lille|Real Betis": "Mar 8", "Lille|Slovan Bratislava": "Mar 19", "Liverpool|Atlético de Madrid": "Mié 9",
  "Liverpool|Lens": "Mié 27", "Liverpool|Porto": "Mié 9", "Liverpool|Villarreal": "Mar 20",
  "Manchester City|AEK Atenas": "Mar 20", "Manchester City|Napoli": "Mar 24", "Manchester City|Paris Saint-Germain": "Mié 14",
  "Manchester City|Sporting CP": "Mié 27", "Manchester United|Bayern de Múnich": "Mié 20", "Manchester United|RB Leipzig": "Mar 8",
  "Manchester United|Roma": "Mar 3", "Manchester United|Sabah": "Jue 10", "Napoli|Arsenal": "Mié 9",
  "Napoli|Bodø/Glimt": "Mar 20", "Napoli|Club Brugge": "Mar 8", "Napoli|Viking": "Mié 27",
  "PSV Eindhoven|Atlético de Madrid": "Mié 9", "PSV Eindhoven|Club Brugge": "Mié 4", "PSV Eindhoven|Shakhtar Donetsk": "Jue 10",
  "PSV Eindhoven|VfB Stuttgart": "Mié 27", "Paris Saint-Germain|Barcelona": "Mar 20", "Paris Saint-Germain|Galatasaray": "Mié 27",
  "Paris Saint-Germain|Roma": "Mié 25", "Paris Saint-Germain|Slovan Bratislava": "Mié 9", "Porto|Manchester City": "Mar 8",
  "Porto|Napoli": "Mié 4", "Porto|PSV Eindhoven": "Mar 20", "Porto|Slavia Praga": "Mar 19",
  "RB Leipzig|Lens": "Mar 24", "RB Leipzig|Manchester City": "Mié 4", "RB Leipzig|PSV Eindhoven": "Mar 13",
  "RB Leipzig|Shakhtar Donetsk": "Mié 20", "Real Betis|Arsenal": "Mié 20", "Real Betis|Como": "Mié 9",
  "Real Betis|Feyenoord": "Mié 21", "Real Betis|Porto": "Mié 14", "Real Madrid|Inter": "Mar 8",
  "Real Madrid|LASK Linz": "Mar 19", "Real Madrid|PSV Eindhoven": "Mar 24", "Real Madrid|RB Leipzig": "Mié 21",
  "Roma|Lille": "Mié 27", "Roma|Real Madrid": "Mié 14", "Roma|Slovan Bratislava": "Mar 20",
  "Roma|Sporting CP": "Mar 8", "Sabah|Barcelona": "Mié 25", "Sabah|Borussia Dortmund": "Mar 20",
  "Sabah|Napoli": "Mié 20", "Sabah|Slavia Praga": "Mar 13", "Shakhtar Donetsk|AEK Atenas": "Mié 14",
  "Shakhtar Donetsk|Fenerbahçe": "Mié 25", "Shakhtar Donetsk|Real Madrid": "Mié 27", "Shakhtar Donetsk|Sporting CP": "Mar 3",
  "Slavia Praga|Arsenal": "Mié 4", "Slavia Praga|Aston Villa": "Mié 27", "Slavia Praga|Lens": "Jue 10",
  "Slavia Praga|Villarreal": "Mié 25", "Slovan Bratislava|Inter": "Mié 27", "Slovan Bratislava|Real Betis": "Mar 24",
  "Slovan Bratislava|Shakhtar Donetsk": "Mié 9", "Slovan Bratislava|VfB Stuttgart": "Mié 14", "Sporting CP|Barcelona": "Mié 20",
  "Sporting CP|Galatasaray": "Mié 9", "Sporting CP|LASK Linz": "Mié 21", "Sporting CP|Manchester United": "Mié 25",
  "VfB Stuttgart|Atlético de Madrid": "Mar 20", "VfB Stuttgart|Club Brugge": "Mar 19", "VfB Stuttgart|Lille": "Mié 9",
  "VfB Stuttgart|Viking": "Mié 9", "Viking|Bayern de Múnich": "Mar 13", "Viking|Feyenoord": "Mar 8",
  "Viking|PSV Eindhoven": "Mié 20", "Viking|Sabah": "Mié 4", "Villarreal|Manchester United": "Mié 27",
  "Villarreal|Napoli": "Mar 13", "Villarreal|Paris Saint-Germain": "Mar 3", "Villarreal|Sabah": "Mar 8",
};
function sorteoRealFaseLigaUCL() {
  const paisDe = (nombre) => CL_DIRECTOS_FASE_LIGA.find((e) => e.nombre === nombre)?.pais ?? UCL_PAIS_PLAYOFF[nombre];
  const equipoDe = new Map(Object.keys(UCL_POT_REAL).map((nombre) => [nombre, { nombre, pais: paisDe(nombre), coef: coefFaseLiga(nombre) }]));
  const bombos = [1, 2, 3, 4].map((p) => {
    const ordenado = Object.keys(UCL_POT_REAL).filter((n) => UCL_POT_REAL[n] === p)
      .sort((a, b) => equipoDe.get(b).coef - equipoDe.get(a).coef);
    if (p === 1) {
      const i = ordenado.findIndex((n) => n === CL_CAMPEON_VIGENTE);
      if (i > 0) ordenado.unshift(ordenado.splice(i, 1)[0]);
    }
    return ordenado.map((n) => equipoDe.get(n));
  });
  const bomboDeNombre = new Map();
  bombos.forEach((bombo, p) => bombo.forEach((e) => bomboDeNombre.set(e.nombre, p)));
  const partidos = UCL_PARTIDOS_REAL.map(([local, visitante]) => ({
    local: equipoDe.get(local), visitante: equipoDe.get(visitante),
    bomboLocal: bomboDeNombre.get(local), bomboVisitante: bomboDeNombre.get(visitante),
    clave: `${local}|${visitante}`,
    jornada: UCL_JORNADA_REAL[`${local}|${visitante}`] - 1,
    hora: UCL_HORA_REAL[`${local}|${visitante}`],
    dia: UCL_DIA_REAL[`${local}|${visitante}`],
  }));
  const numJornadas = FL_CFG_UCL.bombos * 2;
  return { bombos, partidos, numJornadas, real: true, fechasJornada: UCL_FECHAS_JORNADA };
}
const UCL_SORTEO_REAL = sorteoRealFaseLigaUCL();
// Resultados reales de la Jornada 1 de la fase de liga UCL 2026/27, jugada el
// 8-10 de septiembre de 2026 (fuente: UEFA.com, corroborado por ESPN, NBC
// Sports y prensa deportiva independiente — 🟢 confirmado). Claves = las
// mismas de UCL_JORNADA_REAL (local|visitante); los 18 partidos son
// exactamente los que UCL_JORNADA_REAL marca como jornada 1 (verificado por
// script, 0 discrepancias). Se cargan con el mismo mecanismo de origen por
// campo (real/editado) que useOrigenResultados usa para las rondas previas,
// aplicado aquí a nivel de partido de fase de liga en vez de eliminatoria.
const UCL_RESULTADOS_JORNADA1_REAL = {
  "AEK Atenas|LASK Linz": { gl: 1, gv: 0 },
  "Club Brugge|Aston Villa": { gl: 2, gv: 3 },
  "Borussia Dortmund|Villarreal": { gl: 3, gv: 2 },
  "Porto|Manchester City": { gl: 0, gv: 2 },
  "Lille|Real Betis": { gl: 2, gv: 3 },
  "Real Madrid|Inter": { gl: 2, gv: 1 },
  "Barcelona|Feyenoord": { gl: 5, gv: 1 },
  "VfB Stuttgart|Viking": { gl: 3, gv: 1 },
  "Liverpool|Atlético de Madrid": { gl: 2, gv: 1 },
  "Paris Saint-Germain|Slovan Bratislava": { gl: 6, gv: 1 },
  "Sporting CP|Galatasaray": { gl: 3, gv: 1 },
  "Napoli|Arsenal": { gl: 0, gv: 1 },
  "Fenerbahçe|Roma": { gl: 1, gv: 1 },
  "PSV Eindhoven|Shakhtar Donetsk": { gl: 1, gv: 1 },
  "Como|RB Leipzig": { gl: 4, gv: 1 },
  "Bayern de Múnich|Bodø/Glimt": { gl: 5, gv: 0 },
  "Manchester United|Sabah": { gl: 4, gv: 0 },
  "Slavia Praga|Lens": { gl: 2, gv: 3 },
};
// Resultados reales de la Jornada 2 de la fase de liga UCL 2026/27, jugada el
// 13-14 de octubre de 2026 (fuente: UEFA.com, contrastada con al menos una
// fuente independiente por partido). Mismo formato y mecanismo que la Jornada 1;
// los 18 partidos son exactamente los que UCL_JORNADA_REAL marca como jornada 2
// (verificado por script, 0 discrepancias).
const UCL_RESULTADOS_JORNADA2_REAL = {
  "Lens|Sporting CP": { gl: 0, gv: 2 },
  "Sabah|Slavia Praga": { gl: 2, gv: 0 },
  "Arsenal|Lille": { gl: 3, gv: 0 },
  "Atlético de Madrid|Manchester United": { gl: 2, gv: 0 },
  "Inter|Club Brugge": { gl: 3, gv: 4 },
  "Galatasaray|Barcelona": { gl: 1, gv: 4 },
  "RB Leipzig|PSV Eindhoven": { gl: 1, gv: 0 },
  "Viking|Bayern de Múnich": { gl: 3, gv: 3 },
  "Villarreal|Napoli": { gl: 3, gv: 1 },
  "Feyenoord|Como": { gl: 3, gv: 2 },
  "LASK Linz|Liverpool": { gl: 3, gv: 6 },
  "Roma|Real Madrid": { gl: 3, gv: 4 },
  "Aston Villa|Fenerbahçe": { gl: 6, gv: 0 },
  "Shakhtar Donetsk|AEK Atenas": { gl: 3, gv: 1 },
  "Bodø/Glimt|Borussia Dortmund": { gl: 1, gv: 0 },
  "Manchester City|Paris Saint-Germain": { gl: 2, gv: 4 },
  "Real Betis|Porto": { gl: 3, gv: 2 },
  "Slovan Bratislava|VfB Stuttgart": { gl: 0, gv: 3 },
};
// Resultados reales de la Jornada 3 de la fase de liga UCL 2026/27, jugada el
// 20-21 de octubre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que las
// jornadas 1 y 2; los 18 partidos son exactamente los que UCL_JORNADA_REAL marca
// como jornada 3 (verificado por script).
const UCL_RESULTADOS_JORNADA3_REAL = {
  "Fenerbahçe|Slavia Praga": { gl: 2, gv: 2 },
  "Sabah|Borussia Dortmund": { gl: 1, gv: 2 },
  "Paris Saint-Germain|Barcelona": { gl: 4, gv: 2 },
  "Liverpool|Villarreal": { gl: 4, gv: 3 },
  "Manchester City|AEK Atenas": { gl: 5, gv: 1 },
  "Roma|Slovan Bratislava": { gl: 4, gv: 0 },
  "Porto|PSV Eindhoven": { gl: 0, gv: 1 },
  "Napoli|Bodø/Glimt": { gl: 4, gv: 3 },
  "VfB Stuttgart|Atlético de Madrid": { gl: 1, gv: 1 },
  "Lille|Galatasaray": { gl: 2, gv: 4 },
  "Como|Manchester United": { gl: 4, gv: 1 },
  "Bayern de Múnich|Arsenal": { gl: 2, gv: 2 },
  "Real Madrid|RB Leipzig": { gl: 4, gv: 1 },
  "Inter|Shakhtar Donetsk": { gl: 1, gv: 0 },
  "Sporting CP|LASK Linz": { gl: 2, gv: 3 },
  "Aston Villa|Viking": { gl: 3, gv: 1 },
  "Club Brugge|Lens": { gl: 3, gv: 0 },
  "Real Betis|Feyenoord": { gl: 1, gv: 0 },
};
// Resultados reales de la Jornada 4 de la fase de liga UCL 2026/27, jugada el
// 3-4 de noviembre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que las
// jornadas anteriores; los 18 partidos son exactamente los que UCL_JORNADA_REAL
// marca como jornada 4 (verificado por script).
const UCL_RESULTADOS_JORNADA4_REAL = {
  "Shakhtar Donetsk|Sporting CP": { gl: 0, gv: 1 },
  "Galatasaray|VfB Stuttgart": { gl: 2, gv: 0 },
  "Barcelona|Aston Villa": { gl: 3, gv: 0 },
  "Atlético de Madrid|Bayern de Múnich": { gl: 0, gv: 2 },
  "Manchester United|Roma": { gl: 3, gv: 2 },
  "Feyenoord|Inter": { gl: 0, gv: 3 },
  "Bodø/Glimt|Lille": { gl: 0, gv: 0 },
  "Villarreal|Paris Saint-Germain": { gl: 0, gv: 6 },
  "LASK Linz|Slovan Bratislava": { gl: 4, gv: 0 },
  "Fenerbahçe|Liverpool": { gl: 3, gv: 2 },
  "AEK Atenas|Real Madrid": { gl: 2, gv: 3 },
  "Borussia Dortmund|Real Betis": { gl: 2, gv: 1 },
  "Porto|Napoli": { gl: 4, gv: 1 },
  "PSV Eindhoven|Club Brugge": { gl: 1, gv: 2 },
  "RB Leipzig|Manchester City": { gl: 2, gv: 3 },
  "Slavia Praga|Arsenal": { gl: 1, gv: 2 },
  "Lens|Como": { gl: 1, gv: 9 },
  "Viking|Sabah": { gl: 4, gv: 1 },
};
// Resultados reales de la Jornada 5 de la fase de liga UCL 2026/27, jugada el
// 24-25 de noviembre de 2026 (fuente: resultados pegados por Carlos el 27/11/2026,
// copiados de la web de la UEFA). Mismo formato y mecanismo que las jornadas
// anteriores; los 18 partidos son exactamente los que UCL_JORNADA_REAL marca como
// jornada 5 (verificado por script).
const UCL_RESULTADOS_JORNADA5_REAL = {
  "Bodø/Glimt|LASK Linz": { gl: 1, gv: 0 },
  "Galatasaray|Aston Villa": { gl: 1, gv: 0 },
  "Real Madrid|PSV Eindhoven": { gl: 5, gv: 1 },
  "Manchester City|Napoli": { gl: 2, gv: 2 },
  "Arsenal|Borussia Dortmund": { gl: 1, gv: 1 },
  "Feyenoord|Porto": { gl: 0, gv: 1 },
  "RB Leipzig|Lens": { gl: 3, gv: 1 },
  "Slovan Bratislava|Real Betis": { gl: 0, gv: 2 },
  "Como|AEK Atenas": { gl: 1, gv: 0 },
  "Slavia Praga|Villarreal": { gl: 0, gv: 1 },
  "Sabah|Barcelona": { gl: 1, gv: 4 },
  "Paris Saint-Germain|Roma": { gl: 2, gv: 2 },
  "Inter|VfB Stuttgart": { gl: 2, gv: 0 },
  "Atlético de Madrid|Viking": { gl: 2, gv: 0 },
  "Sporting CP|Manchester United": { gl: 2, gv: 2 },
  "Club Brugge|Liverpool": { gl: 0, gv: 3 },
  "Lille|Bayern de Múnich": { gl: 2, gv: 1 },
  "Shakhtar Donetsk|Fenerbahçe": { gl: 0, gv: 1 },
};
// Resultados reales de la Jornada 6 de la fase de liga UCL 2026/27, jugada el
// 8-9 de diciembre de 2026 (fuente: uefa.com, consultada el 12/12/2026 desde el Project técnico).
// 18 de 18, exactamente los que UCL_JORNADA_REAL marca como jornada 6 (verificado por script).
const UCL_RESULTADOS_JORNADA6_REAL = {
  "Viking|Feyenoord": { gl: 3, gv: 2 },
  "Villarreal|Sabah": { gl: 4, gv: 2 },
  "AEK Atenas|Galatasaray": { gl: 3, gv: 3 },
  "Roma|Sporting CP": { gl: 0, gv: 0 },
  "Aston Villa|Paris Saint-Germain": { gl: 1, gv: 1 },
  "Barcelona|Manchester City": { gl: 2, gv: 1 },
  "Bayern de Múnich|Slavia Praga": { gl: 3, gv: 5 },
  "Manchester United|RB Leipzig": { gl: 1, gv: 1 },
  "Napoli|Club Brugge": { gl: 2, gv: 1 },
  "Real Betis|Como": { gl: 0, gv: 0 },
  "Slovan Bratislava|Shakhtar Donetsk": { gl: 0, gv: 3 },
  "Arsenal|Real Madrid": { gl: 2, gv: 4 },
  "Borussia Dortmund|Inter": { gl: 2, gv: 1 },
  "LASK Linz|Fenerbahçe": { gl: 2, gv: 2 },
  "Liverpool|Porto": { gl: 1, gv: 2 },
  "Lens|Bodø/Glimt": { gl: 4, gv: 0 },
  "PSV Eindhoven|Atlético de Madrid": { gl: 1, gv: 1 },
  "VfB Stuttgart|Lille": { gl: 0, gv: 1 },
};
const UCL_RESULTADOS_REAL = { ...UCL_RESULTADOS_JORNADA1_REAL, ...UCL_RESULTADOS_JORNADA2_REAL, ...UCL_RESULTADOS_JORNADA3_REAL, ...UCL_RESULTADOS_JORNADA4_REAL, ...UCL_RESULTADOS_JORNADA5_REAL, ...UCL_RESULTADOS_JORNADA6_REAL };

// Sorteo real (no simulado) de la fase de liga de la Europa League 2026/27.
// A diferencia de la Champions, el reparto de bombos NO se pudo derivar del
// coeficiente interno del simulador (25/36 equipos no encajaban en el patrón
// "2 rivales por bombo" al ordenar por ese coeficiente — varios están marcados
// como /* estimado */, no son el coeficiente oficial real que usó la UEFA para
// el sorteo). Los 4 bombos de 9 (UEL_POT_REAL) y los 144 emparejamientos
// (UEL_PARTIDOS_REAL) están tal y como los aportó Carlos, verificados por
// script: sin duplicados, 36 equipos con 8 partidos cada uno (2 por bombo, uno
// en casa y otro fuera), sin infracciones de federación. El calendario de
// jornadas (UEL_JORNADA_REAL / UEL_FECHAS_JORNADA) viene del calendario
// oficial UEFA adjuntado en sesión (30/08/2026).
const UEL_PAIS_REAL = {
  "Crystal Palace": "ENG", "Bournemouth": "ENG", "Sunderland": "ENG", "Milan": "ITA", "Juventus": "ITA",
  "Real Sociedad": "ESP", "Celta de Vigo": "ESP", "TSG Hoffenheim": "GER", "Bayer Leverkusen": "GER",
  "Marsella": "FRA", "Rennes": "FRA", "AZ Alkmaar": "NED", "Torreense": "POR",
  "OFI Creta": "GRE", "Beşiktaş": "TUR", "Ferencváros": "HUN", "Benfica": "POR", "Jagiellonia Białystok": "POL",
  "Omonoia": "CYP", "Anderlecht": "BEL", "Salzburgo": "AUT", "Lillestrøm": "NOR", "Viktoria Plzeň": "CZE",
  "Ararat-Armenia": "ARM", "Lech Poznań": "POL",
  "Celje": "SVN", "Hapoel Beer-Sheva": "ISR", "GNK Dinamo": "CRO", "Levski Sofia": "BUL", "Celtic": "SCO",
  "Lyon": "FRA", "NEC Nijmegen": "NED", "Sturm Graz": "AUT", "Sparta Praga": "CZE", "Olympiakos": "GRE",
  "Union Saint-Gilloise": "BEL",
};
const UEL_POT_REAL = {
  "Bayer Leverkusen": 1, "Benfica": 1, "Juventus": 1, "Milan": 1, "Lyon": 1, "AZ Alkmaar": 1, "Olympiakos": 1, "Real Sociedad": 1, "Marsella": 1,
  "Ferencváros": 2, "Viktoria Plzeň": 2, "Union Saint-Gilloise": 2, "GNK Dinamo": 2, "Salzburgo": 2, "Celtic": 2, "Sparta Praga": 2, "Rennes": 2, "Anderlecht": 2,
  "Sturm Graz": 3, "Lech Poznań": 3, "Crystal Palace": 3, "Bournemouth": 3, "Sunderland": 3, "Celje": 3, "Jagiellonia Białystok": 3, "Omonoia": 3, "Celta de Vigo": 3,
  "TSG Hoffenheim": 4, "Beşiktaş": 4, "Torreense": 4, "Hapoel Beer-Sheva": 4, "NEC Nijmegen": 4, "OFI Creta": 4, "Lillestrøm": 4, "Levski Sofia": 4, "Ararat-Armenia": 4,
};
const UEL_PARTIDOS_REAL = [
  ["AZ Alkmaar", "GNK Dinamo"], ["AZ Alkmaar", "Hapoel Beer-Sheva"], ["AZ Alkmaar", "Juventus"], ["AZ Alkmaar", "Sturm Graz"],
  ["Anderlecht", "Lyon"], ["Anderlecht", "Salzburgo"], ["Anderlecht", "Sunderland"], ["Anderlecht", "TSG Hoffenheim"],
  ["Ararat-Armenia", "AZ Alkmaar"], ["Ararat-Armenia", "Celje"], ["Ararat-Armenia", "NEC Nijmegen"], ["Ararat-Armenia", "Sparta Praga"],
  ["Bayer Leverkusen", "Beşiktaş"], ["Bayer Leverkusen", "Celje"], ["Bayer Leverkusen", "Marsella"], ["Bayer Leverkusen", "Salzburgo"],
  ["Benfica", "AZ Alkmaar"], ["Benfica", "Celtic"], ["Benfica", "Lech Poznań"], ["Benfica", "OFI Creta"],
  ["Beşiktaş", "Crystal Palace"], ["Beşiktaş", "Hapoel Beer-Sheva"], ["Beşiktaş", "Marsella"], ["Beşiktaş", "Union Saint-Gilloise"],
  ["Bournemouth", "Hapoel Beer-Sheva"], ["Bournemouth", "Milan"], ["Bournemouth", "Sturm Graz"], ["Bournemouth", "Viktoria Plzeň"],
  ["Celje", "NEC Nijmegen"], ["Celje", "Olympiakos"], ["Celje", "Omonoia"], ["Celje", "Salzburgo"],
  ["Celta de Vigo", "Bournemouth"], ["Celta de Vigo", "Juventus"], ["Celta de Vigo", "Lillestrøm"], ["Celta de Vigo", "Union Saint-Gilloise"],
  ["Celtic", "Beşiktaş"], ["Celtic", "Celta de Vigo"], ["Celtic", "Ferencváros"], ["Celtic", "Marsella"],
  ["Crystal Palace", "Lech Poznań"], ["Crystal Palace", "Real Sociedad"], ["Crystal Palace", "Sparta Praga"], ["Crystal Palace", "TSG Hoffenheim"],
  ["Ferencváros", "Celje"], ["Ferencváros", "Juventus"], ["Ferencváros", "Torreense"], ["Ferencváros", "Viktoria Plzeň"],
  ["GNK Dinamo", "Anderlecht"], ["GNK Dinamo", "Bayer Leverkusen"], ["GNK Dinamo", "NEC Nijmegen"], ["GNK Dinamo", "Sturm Graz"],
  ["Hapoel Beer-Sheva", "Celta de Vigo"], ["Hapoel Beer-Sheva", "GNK Dinamo"], ["Hapoel Beer-Sheva", "Juventus"], ["Hapoel Beer-Sheva", "OFI Creta"],
  ["Jagiellonia Białystok", "Anderlecht"], ["Jagiellonia Białystok", "Ararat-Armenia"], ["Jagiellonia Białystok", "Crystal Palace"], ["Jagiellonia Białystok", "Lyon"],
  ["Juventus", "NEC Nijmegen"], ["Juventus", "Omonoia"], ["Juventus", "Real Sociedad"], ["Juventus", "Rennes"],
  ["Lech Poznań", "Bayer Leverkusen"], ["Lech Poznań", "Ferencváros"], ["Lech Poznań", "Sunderland"], ["Lech Poznań", "Torreense"],
  ["Levski Sofia", "Jagiellonia Białystok"], ["Levski Sofia", "Lillestrøm"], ["Levski Sofia", "Milan"], ["Levski Sofia", "Salzburgo"],
  ["Lillestrøm", "Bournemouth"], ["Lillestrøm", "Real Sociedad"], ["Lillestrøm", "Torreense"], ["Lillestrøm", "Viktoria Plzeň"],
  ["Lyon", "Bayer Leverkusen"], ["Lyon", "Crystal Palace"], ["Lyon", "Lillestrøm"], ["Lyon", "Union Saint-Gilloise"],
  ["Marsella", "Anderlecht"], ["Marsella", "Celta de Vigo"], ["Marsella", "Levski Sofia"], ["Marsella", "Olympiakos"],
  ["Milan", "Ararat-Armenia"], ["Milan", "Benfica"], ["Milan", "Ferencváros"], ["Milan", "Sunderland"],
  ["NEC Nijmegen", "Benfica"], ["NEC Nijmegen", "Levski Sofia"], ["NEC Nijmegen", "Omonoia"], ["NEC Nijmegen", "Rennes"],
  ["OFI Creta", "Anderlecht"], ["OFI Creta", "Bayer Leverkusen"], ["OFI Creta", "Lech Poznań"], ["OFI Creta", "TSG Hoffenheim"],
  ["Olympiakos", "Jagiellonia Białystok"], ["Olympiakos", "Milan"], ["Olympiakos", "Sparta Praga"], ["Olympiakos", "TSG Hoffenheim"],
  ["Omonoia", "Benfica"], ["Omonoia", "Beşiktaş"], ["Omonoia", "Celta de Vigo"], ["Omonoia", "Celtic"],
  ["Real Sociedad", "Bournemouth"], ["Real Sociedad", "Lyon"], ["Real Sociedad", "Torreense"], ["Real Sociedad", "Viktoria Plzeň"],
  ["Rennes", "GNK Dinamo"], ["Rennes", "OFI Creta"], ["Rennes", "Olympiakos"], ["Rennes", "Omonoia"],
  ["Salzburgo", "Ararat-Armenia"], ["Salzburgo", "Crystal Palace"], ["Salzburgo", "Milan"], ["Salzburgo", "Sparta Praga"],
  ["Sparta Praga", "AZ Alkmaar"], ["Sparta Praga", "Bournemouth"], ["Sparta Praga", "Lillestrøm"], ["Sparta Praga", "Rennes"],
  ["Sturm Graz", "Celje"], ["Sturm Graz", "Marsella"], ["Sturm Graz", "OFI Creta"], ["Sturm Graz", "Rennes"],
  ["Sunderland", "AZ Alkmaar"], ["Sunderland", "GNK Dinamo"], ["Sunderland", "Jagiellonia Białystok"], ["Sunderland", "Levski Sofia"],
  ["TSG Hoffenheim", "Beşiktaş"], ["TSG Hoffenheim", "Ferencváros"], ["TSG Hoffenheim", "Lyon"], ["TSG Hoffenheim", "Sturm Graz"],
  ["Torreense", "Ararat-Armenia"], ["Torreense", "Celtic"], ["Torreense", "Olympiakos"], ["Torreense", "Sunderland"],
  ["Union Saint-Gilloise", "Celtic"], ["Union Saint-Gilloise", "Hapoel Beer-Sheva"], ["Union Saint-Gilloise", "Lech Poznań"], ["Union Saint-Gilloise", "Real Sociedad"],
  ["Viktoria Plzeň", "Benfica"], ["Viktoria Plzeň", "Jagiellonia Białystok"], ["Viktoria Plzeň", "Levski Sofia"], ["Viktoria Plzeň", "Union Saint-Gilloise"],
];
const UEL_JORNADA_REAL = {
  "AZ Alkmaar|GNK Dinamo": 7, "AZ Alkmaar|Hapoel Beer-Sheva": 2, "AZ Alkmaar|Juventus": 4, "AZ Alkmaar|Sturm Graz": 6,
  "Anderlecht|Lyon": 1, "Anderlecht|Salzburgo": 4, "Anderlecht|Sunderland": 7, "Anderlecht|TSG Hoffenheim": 6,
  "Ararat-Armenia|AZ Alkmaar": 3, "Ararat-Armenia|Celje": 7, "Ararat-Armenia|NEC Nijmegen": 6, "Ararat-Armenia|Sparta Praga": 1,
  "Bayer Leverkusen|Beşiktaş": 6, "Bayer Leverkusen|Celje": 1, "Bayer Leverkusen|Marsella": 4, "Bayer Leverkusen|Salzburgo": 7,
  "Benfica|AZ Alkmaar": 8, "Benfica|Celtic": 2, "Benfica|Lech Poznań": 4, "Benfica|OFI Creta": 6,
  "Beşiktaş|Crystal Palace": 3, "Beşiktaş|Hapoel Beer-Sheva": 5, "Beşiktaş|Marsella": 1, "Beşiktaş|Union Saint-Gilloise": 7,
  "Bournemouth|Hapoel Beer-Sheva": 8, "Bournemouth|Milan": 3, "Bournemouth|Sturm Graz": 2, "Bournemouth|Viktoria Plzeň": 6,
  "Celje|NEC Nijmegen": 8, "Celje|Olympiakos": 6, "Celje|Omonoia": 2, "Celje|Salzburgo": 3,
  "Celta de Vigo|Bournemouth": 5, "Celta de Vigo|Juventus": 2, "Celta de Vigo|Lillestrøm": 8, "Celta de Vigo|Union Saint-Gilloise": 4,
  "Celtic|Beşiktaş": 4, "Celtic|Celta de Vigo": 3, "Celtic|Ferencváros": 1, "Celtic|Marsella": 7,
  "Crystal Palace|Lech Poznań": 1, "Crystal Palace|Real Sociedad": 5, "Crystal Palace|Sparta Praga": 7, "Crystal Palace|TSG Hoffenheim": 4,
  "Ferencváros|Celje": 5, "Ferencváros|Juventus": 7, "Ferencváros|Torreense": 3, "Ferencváros|Viktoria Plzeň": 2,
  "GNK Dinamo|Anderlecht": 2, "GNK Dinamo|Bayer Leverkusen": 5, "GNK Dinamo|NEC Nijmegen": 3, "GNK Dinamo|Sturm Graz": 8,
  "Hapoel Beer-Sheva|Celta de Vigo": 7, "Hapoel Beer-Sheva|GNK Dinamo": 1, "Hapoel Beer-Sheva|Juventus": 6, "Hapoel Beer-Sheva|OFI Creta": 4,
  "Jagiellonia Białystok|Anderlecht": 3, "Jagiellonia Białystok|Ararat-Armenia": 2, "Jagiellonia Białystok|Crystal Palace": 6, "Jagiellonia Białystok|Lyon": 7,
  "Juventus|NEC Nijmegen": 1, "Juventus|Omonoia": 5, "Juventus|Real Sociedad": 8, "Juventus|Rennes": 3,
  "Lech Poznań|Bayer Leverkusen": 2, "Lech Poznań|Ferencváros": 6, "Lech Poznań|Sunderland": 3, "Lech Poznań|Torreense": 7,
  "Levski Sofia|Jagiellonia Białystok": 4, "Levski Sofia|Lillestrøm": 6, "Levski Sofia|Milan": 7, "Levski Sofia|Salzburgo": 1,
  "Lillestrøm|Bournemouth": 7, "Lillestrøm|Real Sociedad": 3, "Lillestrøm|Torreense": 1, "Lillestrøm|Viktoria Plzeň": 4,
  "Lyon|Bayer Leverkusen": 8, "Lyon|Crystal Palace": 2, "Lyon|Lillestrøm": 5, "Lyon|Union Saint-Gilloise": 6,
  "Marsella|Anderlecht": 8, "Marsella|Celta de Vigo": 6, "Marsella|Levski Sofia": 5, "Marsella|Olympiakos": 2,
  "Milan|Ararat-Armenia": 8, "Milan|Benfica": 1, "Milan|Ferencváros": 4, "Milan|Sunderland": 6,
  "NEC Nijmegen|Benfica": 7, "NEC Nijmegen|Levski Sofia": 2, "NEC Nijmegen|Omonoia": 4, "NEC Nijmegen|Rennes": 5,
  "OFI Creta|Anderlecht": 5, "OFI Creta|Bayer Leverkusen": 3, "OFI Creta|Lech Poznań": 8, "OFI Creta|TSG Hoffenheim": 1,
  "Olympiakos|Jagiellonia Białystok": 1, "Olympiakos|Milan": 5, "Olympiakos|Sparta Praga": 3, "Olympiakos|TSG Hoffenheim": 7,
  "Omonoia|Benfica": 3, "Omonoia|Beşiktaş": 8, "Omonoia|Celta de Vigo": 1, "Omonoia|Celtic": 6,
  "Real Sociedad|Bournemouth": 1, "Real Sociedad|Lyon": 4, "Real Sociedad|Torreense": 6, "Real Sociedad|Viktoria Plzeň": 7,
  "Rennes|GNK Dinamo": 6, "Rennes|OFI Creta": 2, "Rennes|Olympiakos": 4, "Rennes|Omonoia": 7,
  "Salzburgo|Ararat-Armenia": 5, "Salzburgo|Crystal Palace": 8, "Salzburgo|Milan": 2, "Salzburgo|Sparta Praga": 6,
  "Sparta Praga|AZ Alkmaar": 5, "Sparta Praga|Bournemouth": 4, "Sparta Praga|Lillestrøm": 2, "Sparta Praga|Rennes": 8,
  "Sturm Graz|Celje": 4, "Sturm Graz|Marsella": 3, "Sturm Graz|OFI Creta": 7, "Sturm Graz|Rennes": 1,
  "Sunderland|AZ Alkmaar": 1, "Sunderland|GNK Dinamo": 4, "Sunderland|Jagiellonia Białystok": 5, "Sunderland|Levski Sofia": 8,
  "TSG Hoffenheim|Beşiktaş": 2, "TSG Hoffenheim|Ferencváros": 8, "TSG Hoffenheim|Lyon": 3, "TSG Hoffenheim|Sturm Graz": 5,
  "Torreense|Ararat-Armenia": 4, "Torreense|Celtic": 5, "Torreense|Olympiakos": 8, "Torreense|Sunderland": 2,
  "Union Saint-Gilloise|Celtic": 8, "Union Saint-Gilloise|Hapoel Beer-Sheva": 3, "Union Saint-Gilloise|Lech Poznań": 5, "Union Saint-Gilloise|Real Sociedad": 2,
  "Viktoria Plzeň|Benfica": 5, "Viktoria Plzeň|Jagiellonia Białystok": 8, "Viktoria Plzeň|Levski Sofia": 3, "Viktoria Plzeň|Union Saint-Gilloise": 1,
};
const UEL_FECHAS_JORNADA = [
  "Miércoles 16 – jueves 17 de septiembre de 2026",
  "Jueves 15 de octubre de 2026",
  "Jueves 22 de octubre de 2026",
  "Jueves 5 de noviembre de 2026",
  "Jueves 26 de noviembre de 2026",
  "Jueves 10 de diciembre de 2026",
  "Jueves 21 de enero de 2027",
  "Jueves 28 de enero de 2027",
];
// Horarios reales por partido (calendario oficial UEFA, sesión 31/08/2026).
// Por defecto 21:00 CET salvo que se indique otra hora explícita.
const UEL_HORA_REAL = {
  "AZ Alkmaar|GNK Dinamo": "21:00", "AZ Alkmaar|Hapoel Beer-Sheva": "18:45", "AZ Alkmaar|Juventus": "21:00",
  "AZ Alkmaar|Sturm Graz": "18:45", "Anderlecht|Lyon": "21:00", "Anderlecht|Salzburgo": "18:45",
  "Anderlecht|Sunderland": "21:00", "Anderlecht|TSG Hoffenheim": "18:45", "Ararat-Armenia|AZ Alkmaar": "18:45",
  "Ararat-Armenia|Celje": "18:45", "Ararat-Armenia|NEC Nijmegen": "18:45", "Ararat-Armenia|Sparta Praga": "18:45",
  "Bayer Leverkusen|Beşiktaş": "21:00", "Bayer Leverkusen|Celje": "21:00", "Bayer Leverkusen|Marsella": "21:00",
  "Bayer Leverkusen|Salzburgo": "21:00", "Benfica|AZ Alkmaar": "21:00", "Benfica|Celtic": "21:00",
  "Benfica|Lech Poznań": "21:00", "Benfica|OFI Creta": "21:00", "Beşiktaş|Crystal Palace": "21:00",
  "Beşiktaş|Hapoel Beer-Sheva": "18:45", "Beşiktaş|Marsella": "21:00", "Beşiktaş|Union Saint-Gilloise": "18:45",
  "Bournemouth|Hapoel Beer-Sheva": "21:00", "Bournemouth|Milan": "21:00", "Bournemouth|Sturm Graz": "21:00",
  "Bournemouth|Viktoria Plzeň": "21:00", "Celje|NEC Nijmegen": "21:00", "Celje|Olympiakos": "21:00",
  "Celje|Omonoia": "18:45", "Celje|Salzburgo": "21:00", "Celta de Vigo|Bournemouth": "18:45",
  "Celta de Vigo|Juventus": "21:00", "Celta de Vigo|Lillestrøm": "21:00", "Celta de Vigo|Union Saint-Gilloise": "21:00",
  "Celtic|Beşiktaş": "21:00", "Celtic|Celta de Vigo": "21:00", "Celtic|Ferencváros": "21:00",
  "Celtic|Marsella": "21:00", "Crystal Palace|Lech Poznań": "21:00", "Crystal Palace|Real Sociedad": "21:00",
  "Crystal Palace|Sparta Praga": "21:00", "Crystal Palace|TSG Hoffenheim": "18:45", "Ferencváros|Celje": "21:00",
  "Ferencváros|Juventus": "18:45", "Ferencváros|Torreense": "18:45", "Ferencváros|Viktoria Plzeň": "21:00",
  "GNK Dinamo|Anderlecht": "21:00", "GNK Dinamo|Bayer Leverkusen": "18:45", "GNK Dinamo|NEC Nijmegen": "18:45",
  "GNK Dinamo|Sturm Graz": "21:00", "Hapoel Beer-Sheva|Celta de Vigo": "21:00", "Hapoel Beer-Sheva|GNK Dinamo": "21:00",
  "Hapoel Beer-Sheva|Juventus": "18:45", "Hapoel Beer-Sheva|OFI Creta": "21:00", "Jagiellonia Białystok|Anderlecht": "21:00",
  "Jagiellonia Białystok|Ararat-Armenia": "21:00", "Jagiellonia Białystok|Crystal Palace": "18:45", "Jagiellonia Białystok|Lyon": "18:45",
  "Juventus|NEC Nijmegen": "21:00", "Juventus|Omonoia": "21:00", "Juventus|Real Sociedad": "21:00",
  "Juventus|Rennes": "18:45", "Lech Poznań|Bayer Leverkusen": "18:45", "Lech Poznań|Ferencváros": "21:00",
  "Lech Poznań|Sunderland": "18:45", "Lech Poznań|Torreense": "21:00", "Levski Sofia|Jagiellonia Białystok": "18:45",
  "Levski Sofia|Lillestrøm": "21:00", "Levski Sofia|Milan": "21:00", "Levski Sofia|Salzburgo": "18:45",
  "Lillestrøm|Bournemouth": "18:45", "Lillestrøm|Real Sociedad": "21:00", "Lillestrøm|Torreense": "21:00",
  "Lillestrøm|Viktoria Plzeň": "18:45", "Lyon|Bayer Leverkusen": "21:00", "Lyon|Crystal Palace": "18:45",
  "Lyon|Lillestrøm": "21:00", "Lyon|Union Saint-Gilloise": "21:00", "Marsella|Anderlecht": "21:00",
  "Marsella|Celta de Vigo": "18:45", "Marsella|Levski Sofia": "18:45", "Marsella|Olympiakos": "21:00",
  "Milan|Ararat-Armenia": "21:00", "Milan|Benfica": "21:00", "Milan|Ferencváros": "18:45",
  "Milan|Sunderland": "21:00", "NEC Nijmegen|Benfica": "18:45", "NEC Nijmegen|Levski Sofia": "21:00",
  "NEC Nijmegen|Omonoia": "18:45", "NEC Nijmegen|Rennes": "21:00", "OFI Creta|Anderlecht": "21:00",
  "OFI Creta|Bayer Leverkusen": "18:45", "OFI Creta|Lech Poznań": "21:00", "OFI Creta|TSG Hoffenheim": "18:45",
  "Olympiakos|Jagiellonia Białystok": "21:00", "Olympiakos|Milan": "18:45", "Olympiakos|Sparta Praga": "21:00",
  "Olympiakos|TSG Hoffenheim": "18:45", "Omonoia|Benfica": "21:00", "Omonoia|Beşiktaş": "21:00",
  "Omonoia|Celta de Vigo": "18:45", "Omonoia|Celtic": "18:45", "Real Sociedad|Bournemouth": "21:00",
  "Real Sociedad|Lyon": "18:45", "Real Sociedad|Torreense": "21:00", "Real Sociedad|Viktoria Plzeň": "18:45",
  "Rennes|GNK Dinamo": "18:45", "Rennes|OFI Creta": "21:00", "Rennes|Olympiakos": "18:45",
  "Rennes|Omonoia": "21:00", "Salzburgo|Ararat-Armenia": "18:45", "Salzburgo|Crystal Palace": "21:00",
  "Salzburgo|Milan": "18:45", "Salzburgo|Sparta Praga": "21:00", "Sparta Praga|AZ Alkmaar": "21:00",
  "Sparta Praga|Bournemouth": "18:45", "Sparta Praga|Lillestrøm": "18:45", "Sparta Praga|Rennes": "21:00",
  "Sturm Graz|Celje": "21:00", "Sturm Graz|Marsella": "18:45", "Sturm Graz|OFI Creta": "18:45",
  "Sturm Graz|Rennes": "21:00", "Sunderland|AZ Alkmaar": "21:00", "Sunderland|GNK Dinamo": "21:00",
  "Sunderland|Jagiellonia Białystok": "21:00", "Sunderland|Levski Sofia": "21:00", "TSG Hoffenheim|Beşiktaş": "21:00",
  "TSG Hoffenheim|Ferencváros": "21:00", "TSG Hoffenheim|Lyon": "21:00", "TSG Hoffenheim|Sturm Graz": "21:00",
  "Torreense|Ararat-Armenia": "21:00", "Torreense|Celtic": "21:00", "Torreense|Olympiakos": "21:00",
  "Torreense|Sunderland": "18:45", "Union Saint-Gilloise|Celtic": "21:00", "Union Saint-Gilloise|Hapoel Beer-Sheva": "18:45",
  "Union Saint-Gilloise|Lech Poznań": "18:45", "Union Saint-Gilloise|Real Sociedad": "18:45", "Viktoria Plzeň|Benfica": "18:45",
  "Viktoria Plzeň|Jagiellonia Białystok": "21:00", "Viktoria Plzeň|Levski Sofia": "21:00", "Viktoria Plzeň|Union Saint-Gilloise": "21:00",
};
// Día concreto de cada partido (abreviado: no repite el mes, ya está en
// UEL_FECHAS_JORNADA). Solo aporta información nueva en la jornada 1
// (miércoles + jueves); el resto se juegan en un único día (jueves).
const UEL_DIA_REAL = {
  "AZ Alkmaar|GNK Dinamo": "Jue 21", "AZ Alkmaar|Hapoel Beer-Sheva": "Jue 15", "AZ Alkmaar|Juventus": "Jue 5",
  "AZ Alkmaar|Sturm Graz": "Jue 10", "Anderlecht|Lyon": "Mié 16", "Anderlecht|Salzburgo": "Jue 5",
  "Anderlecht|Sunderland": "Jue 21", "Anderlecht|TSG Hoffenheim": "Jue 10", "Ararat-Armenia|AZ Alkmaar": "Jue 22",
  "Ararat-Armenia|Celje": "Jue 21", "Ararat-Armenia|NEC Nijmegen": "Jue 10", "Ararat-Armenia|Sparta Praga": "Mié 16",
  "Bayer Leverkusen|Beşiktaş": "Jue 10", "Bayer Leverkusen|Celje": "Mié 16", "Bayer Leverkusen|Marsella": "Jue 5",
  "Bayer Leverkusen|Salzburgo": "Jue 21", "Benfica|AZ Alkmaar": "Jue 28", "Benfica|Celtic": "Jue 15",
  "Benfica|Lech Poznań": "Jue 5", "Benfica|OFI Creta": "Jue 10", "Beşiktaş|Crystal Palace": "Jue 22",
  "Beşiktaş|Hapoel Beer-Sheva": "Jue 26", "Beşiktaş|Marsella": "Jue 17", "Beşiktaş|Union Saint-Gilloise": "Jue 21",
  "Bournemouth|Hapoel Beer-Sheva": "Jue 28", "Bournemouth|Milan": "Jue 22", "Bournemouth|Sturm Graz": "Jue 15",
  "Bournemouth|Viktoria Plzeň": "Jue 10", "Celje|NEC Nijmegen": "Jue 28", "Celje|Olympiakos": "Jue 10",
  "Celje|Omonoia": "Jue 15", "Celje|Salzburgo": "Jue 22", "Celta de Vigo|Bournemouth": "Jue 26",
  "Celta de Vigo|Juventus": "Jue 15", "Celta de Vigo|Lillestrøm": "Jue 28", "Celta de Vigo|Union Saint-Gilloise": "Jue 5",
  "Celtic|Beşiktaş": "Jue 5", "Celtic|Celta de Vigo": "Jue 22", "Celtic|Ferencváros": "Jue 17",
  "Celtic|Marsella": "Jue 21", "Crystal Palace|Lech Poznań": "Jue 17", "Crystal Palace|Real Sociedad": "Jue 26",
  "Crystal Palace|Sparta Praga": "Jue 21", "Crystal Palace|TSG Hoffenheim": "Jue 5", "Ferencváros|Celje": "Jue 26",
  "Ferencváros|Juventus": "Jue 21", "Ferencváros|Torreense": "Jue 22", "Ferencváros|Viktoria Plzeň": "Jue 15",
  "GNK Dinamo|Anderlecht": "Jue 15", "GNK Dinamo|Bayer Leverkusen": "Jue 26", "GNK Dinamo|NEC Nijmegen": "Jue 22",
  "GNK Dinamo|Sturm Graz": "Jue 28", "Hapoel Beer-Sheva|Celta de Vigo": "Jue 21", "Hapoel Beer-Sheva|GNK Dinamo": "Mié 16",
  "Hapoel Beer-Sheva|Juventus": "Jue 10", "Hapoel Beer-Sheva|OFI Creta": "Jue 5", "Jagiellonia Białystok|Anderlecht": "Jue 22",
  "Jagiellonia Białystok|Ararat-Armenia": "Jue 15", "Jagiellonia Białystok|Crystal Palace": "Jue 10", "Jagiellonia Białystok|Lyon": "Jue 21",
  "Juventus|NEC Nijmegen": "Jue 17", "Juventus|Omonoia": "Jue 26", "Juventus|Real Sociedad": "Jue 28",
  "Juventus|Rennes": "Jue 22", "Lech Poznań|Bayer Leverkusen": "Jue 15", "Lech Poznań|Ferencváros": "Jue 10",
  "Lech Poznań|Sunderland": "Jue 22", "Lech Poznań|Torreense": "Jue 21", "Levski Sofia|Jagiellonia Białystok": "Jue 5",
  "Levski Sofia|Lillestrøm": "Jue 10", "Levski Sofia|Milan": "Jue 21", "Levski Sofia|Salzburgo": "Jue 17",
  "Lillestrøm|Bournemouth": "Jue 21", "Lillestrøm|Real Sociedad": "Jue 22", "Lillestrøm|Torreense": "Jue 17",
  "Lillestrøm|Viktoria Plzeň": "Jue 5", "Lyon|Bayer Leverkusen": "Jue 28", "Lyon|Crystal Palace": "Jue 15",
  "Lyon|Lillestrøm": "Jue 26", "Lyon|Union Saint-Gilloise": "Jue 10", "Marsella|Anderlecht": "Jue 28",
  "Marsella|Celta de Vigo": "Jue 10", "Marsella|Levski Sofia": "Jue 26", "Marsella|Olympiakos": "Jue 15",
  "Milan|Ararat-Armenia": "Jue 28", "Milan|Benfica": "Mié 16", "Milan|Ferencváros": "Jue 5",
  "Milan|Sunderland": "Jue 10", "NEC Nijmegen|Benfica": "Jue 21", "NEC Nijmegen|Levski Sofia": "Jue 15",
  "NEC Nijmegen|Omonoia": "Jue 5", "NEC Nijmegen|Rennes": "Jue 26", "OFI Creta|Anderlecht": "Jue 26",
  "OFI Creta|Bayer Leverkusen": "Jue 22", "OFI Creta|Lech Poznań": "Jue 28", "OFI Creta|TSG Hoffenheim": "Jue 17",
  "Olympiakos|Jagiellonia Białystok": "Mié 16", "Olympiakos|Milan": "Jue 26", "Olympiakos|Sparta Praga": "Jue 22",
  "Olympiakos|TSG Hoffenheim": "Jue 21", "Omonoia|Benfica": "Jue 22", "Omonoia|Beşiktaş": "Jue 28",
  "Omonoia|Celta de Vigo": "Mié 16", "Omonoia|Celtic": "Jue 10", "Real Sociedad|Bournemouth": "Jue 17",
  "Real Sociedad|Lyon": "Jue 5", "Real Sociedad|Torreense": "Jue 10", "Real Sociedad|Viktoria Plzeň": "Jue 21",
  "Rennes|GNK Dinamo": "Jue 10", "Rennes|OFI Creta": "Jue 15", "Rennes|Olympiakos": "Mié 4",
  "Rennes|Omonoia": "Jue 21", "Salzburgo|Ararat-Armenia": "Jue 26", "Salzburgo|Crystal Palace": "Jue 28",
  "Salzburgo|Milan": "Jue 15", "Salzburgo|Sparta Praga": "Jue 10", "Sparta Praga|AZ Alkmaar": "Jue 26",
  "Sparta Praga|Bournemouth": "Jue 5", "Sparta Praga|Lillestrøm": "Jue 15", "Sparta Praga|Rennes": "Jue 28",
  "Sturm Graz|Celje": "Jue 5", "Sturm Graz|Marsella": "Jue 22", "Sturm Graz|OFI Creta": "Jue 21",
  "Sturm Graz|Rennes": "Mié 16", "Sunderland|AZ Alkmaar": "Mié 16", "Sunderland|GNK Dinamo": "Jue 5",
  "Sunderland|Jagiellonia Białystok": "Jue 26", "Sunderland|Levski Sofia": "Jue 28", "TSG Hoffenheim|Beşiktaş": "Jue 15",
  "TSG Hoffenheim|Ferencváros": "Jue 28", "TSG Hoffenheim|Lyon": "Jue 22", "TSG Hoffenheim|Sturm Graz": "Jue 26",
  "Torreense|Ararat-Armenia": "Jue 5", "Torreense|Celtic": "Jue 26", "Torreense|Olympiakos": "Jue 28",
  "Torreense|Sunderland": "Jue 15", "Union Saint-Gilloise|Celtic": "Jue 28", "Union Saint-Gilloise|Hapoel Beer-Sheva": "Jue 22",
  "Union Saint-Gilloise|Lech Poznań": "Jue 26", "Union Saint-Gilloise|Real Sociedad": "Jue 15", "Viktoria Plzeň|Benfica": "Jue 26",
  "Viktoria Plzeň|Jagiellonia Białystok": "Jue 28", "Viktoria Plzeň|Levski Sofia": "Jue 22", "Viktoria Plzeň|Union Saint-Gilloise": "Jue 17",
};
function sorteoRealFaseLigaEL() {
  const equipoDe = new Map(Object.keys(UEL_POT_REAL).map((nombre) => [nombre, { nombre, pais: UEL_PAIS_REAL[nombre], coef: coefFaseLiga(nombre) }]));
  const bombos = [1, 2, 3, 4].map((p) => Object.keys(UEL_POT_REAL).filter((n) => UEL_POT_REAL[n] === p)
    .sort((a, b) => equipoDe.get(b).coef - equipoDe.get(a).coef).map((n) => equipoDe.get(n)));
  const bomboDeNombre = new Map();
  bombos.forEach((bombo, p) => bombo.forEach((e) => bomboDeNombre.set(e.nombre, p)));
  const partidos = UEL_PARTIDOS_REAL.map(([local, visitante]) => ({
    local: equipoDe.get(local), visitante: equipoDe.get(visitante),
    bomboLocal: bomboDeNombre.get(local), bomboVisitante: bomboDeNombre.get(visitante),
    clave: `${local}|${visitante}`,
    jornada: UEL_JORNADA_REAL[`${local}|${visitante}`] - 1,
    hora: UEL_HORA_REAL[`${local}|${visitante}`],
    dia: UEL_DIA_REAL[`${local}|${visitante}`],
  }));
  const numJornadas = FL_CFG_UEL.bombos * 2;
  return { bombos, partidos, numJornadas, real: true, fechasJornada: UEL_FECHAS_JORNADA };
}
const UEL_SORTEO_REAL = sorteoRealFaseLigaEL();
// Resultados reales de la Jornada 1 de la fase de liga UEL 2026/27, jugada el
// 16-17 de septiembre de 2026 (fuente: UEFA.com — 🟢 confirmado). Claves = las
// mismas de UEL_JORNADA_REAL (local|visitante); los 18 partidos son
// exactamente los que UEL_JORNADA_REAL marca como jornada 1 (verificado por
// script, 0 discrepancias). Mismo mecanismo real/editado por partido que
// UCL_RESULTADOS_JORNADA1_REAL (sesión 11/09).
const UEL_RESULTADOS_JORNADA1_REAL = {
  "Omonoia|Celta de Vigo": { gl: 1, gv: 0 },
  "Ararat-Armenia|Sparta Praga": { gl: 1, gv: 4 },
  "Olympiakos|Jagiellonia Białystok": { gl: 2, gv: 1 },
  "Anderlecht|Lyon": { gl: 1, gv: 2 },
  "Bayer Leverkusen|Celje": { gl: 2, gv: 0 },
  "Sunderland|AZ Alkmaar": { gl: 1, gv: 0 },
  "Milan|Benfica": { gl: 0, gv: 2 },
  "Sturm Graz|Rennes": { gl: 0, gv: 0 },
  "Hapoel Beer-Sheva|GNK Dinamo": { gl: 0, gv: 0 },
  "Levski Sofia|Salzburgo": { gl: 0, gv: 1 },
  "OFI Creta|TSG Hoffenheim": { gl: 2, gv: 0 },
  "Celtic|Ferencváros": { gl: 1, gv: 3 },
  "Juventus|NEC Nijmegen": { gl: 5, gv: 0 },
  "Viktoria Plzeň|Union Saint-Gilloise": { gl: 0, gv: 3 },
  "Beşiktaş|Marsella": { gl: 4, gv: 1 },
  "Lillestrøm|Torreense": { gl: 1, gv: 2 },
  "Crystal Palace|Lech Poznań": { gl: 4, gv: 0 },
  "Real Sociedad|Bournemouth": { gl: 1, gv: 2 },
};
// Resultados reales de la Jornada 2 de la fase de liga UEL 2026/27, jugada el
// jueves 15 de octubre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que
// la Jornada 1; los 18 partidos son exactamente los que UEL_JORNADA_REAL marca
// como jornada 2 (verificado por script, 0 discrepancias).
const UEL_RESULTADOS_JORNADA2_REAL = {
  "Lyon|Crystal Palace": { gl: 3, gv: 2 },
  "AZ Alkmaar|Hapoel Beer-Sheva": { gl: 2, gv: 1 },
  "Union Saint-Gilloise|Real Sociedad": { gl: 1, gv: 1 },
  "Salzburgo|Milan": { gl: 0, gv: 4 },
  "Sparta Praga|Lillestrøm": { gl: 1, gv: 1 },
  "Lech Poznań|Bayer Leverkusen": { gl: 0, gv: 4 },
  "Celje|Omonoia": { gl: 0, gv: 3 },
  "Torreense|Sunderland": { gl: 1, gv: 2 },
  "Benfica|Celtic": { gl: 4, gv: 1 },
  "Marsella|Olympiakos": { gl: 0, gv: 1 },
  "Ferencváros|Viktoria Plzeň": { gl: 2, gv: 1 },
  "GNK Dinamo|Anderlecht": { gl: 1, gv: 0 },
  "Rennes|OFI Creta": { gl: 2, gv: 1 },
  "Bournemouth|Sturm Graz": { gl: 3, gv: 0 },
  "Jagiellonia Białystok|Ararat-Armenia": { gl: 3, gv: 1 },
  "Celta de Vigo|Juventus": { gl: 1, gv: 2 },
  "TSG Hoffenheim|Beşiktaş": { gl: 2, gv: 3 },
  "NEC Nijmegen|Levski Sofia": { gl: 1, gv: 1 },
};
// Resultados reales de la Jornada 3 de la fase de liga UEL 2026/27, jugada el
// jueves 22 de octubre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que
// las jornadas 1 y 2; los 18 partidos son exactamente los que UEL_JORNADA_REAL
// marca como jornada 3 (verificado por script, 0 discrepancias).
const UEL_RESULTADOS_JORNADA3_REAL = {
  "Juventus|Rennes": { gl: 2, gv: 2 },
  "Ferencváros|Torreense": { gl: 4, gv: 1 },
  "Union Saint-Gilloise|Hapoel Beer-Sheva": { gl: 4, gv: 0 },
  "GNK Dinamo|NEC Nijmegen": { gl: 2, gv: 4 },
  "Sturm Graz|Marsella": { gl: 1, gv: 0 },
  "Lech Poznań|Sunderland": { gl: 1, gv: 1 },
  "OFI Creta|Bayer Leverkusen": { gl: 0, gv: 2 },
  "Ararat-Armenia|AZ Alkmaar": { gl: 0, gv: 4 },
  "Olympiakos|Sparta Praga": { gl: 1, gv: 0 },
  "Viktoria Plzeň|Levski Sofia": { gl: 1, gv: 2 },
  "Celtic|Celta de Vigo": { gl: 1, gv: 2 },
  "Bournemouth|Milan": { gl: 3, gv: 0 },
  "Celje|Salzburgo": { gl: 2, gv: 2 },
  "Jagiellonia Białystok|Anderlecht": { gl: 0, gv: 3 },
  "Omonoia|Benfica": { gl: 1, gv: 4 },
  "TSG Hoffenheim|Lyon": { gl: 3, gv: 0 },
  "Beşiktaş|Crystal Palace": { gl: 2, gv: 2 },
  "Lillestrøm|Real Sociedad": { gl: 0, gv: 6 },
};
// Resultados reales de la Jornada 4 de la fase de liga UEL 2026/27, jugada el
// jueves 5 de noviembre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que
// las jornadas anteriores; los 18 partidos son exactamente los que UEL_JORNADA_REAL
// marca como jornada 4 (verificado por script).
const UEL_RESULTADOS_JORNADA4_REAL = {
  "Milan|Ferencváros": { gl: 0, gv: 2 },
  "Real Sociedad|Lyon": { gl: 1, gv: 1 },
  "Sparta Praga|Bournemouth": { gl: 1, gv: 3 },
  "Anderlecht|Salzburgo": { gl: 2, gv: 0 },
  "Crystal Palace|TSG Hoffenheim": { gl: 1, gv: 1 },
  "NEC Nijmegen|Omonoia": { gl: 3, gv: 1 },
  "Lillestrøm|Viktoria Plzeň": { gl: 0, gv: 1 },
  "Levski Sofia|Jagiellonia Białystok": { gl: 1, gv: 0 },
  "Bayer Leverkusen|Marsella": { gl: 0, gv: 1 },
  "Benfica|Lech Poznań": { gl: 3, gv: 1 },
  "AZ Alkmaar|Juventus": { gl: 1, gv: 2 },
  "Celtic|Beşiktaş": { gl: 3, gv: 2 },
  "Sturm Graz|Celje": { gl: 2, gv: 3 },
  "Sunderland|GNK Dinamo": { gl: 0, gv: 2 },
  "Celta de Vigo|Union Saint-Gilloise": { gl: 1, gv: 2 },
  "Torreense|Ararat-Armenia": { gl: 3, gv: 2 },
  "Hapoel Beer-Sheva|OFI Creta": { gl: 0, gv: 2 },
  "Rennes|Olympiakos": { gl: 0, gv: 0 },
};
// Resultados reales de la Jornada 5 de la fase de liga UEL 2026/27, jugada el
// jueves 26 de noviembre de 2026 (fuente: resultados pegados por Carlos el 27/11/2026,
// copiados de la web de la UEFA). 18 de 18, exactamente los que UEL_JORNADA_REAL marca como jornada 5 (verificado por script).
const UEL_RESULTADOS_JORNADA5_REAL = {
  "Olympiakos|Milan": { gl: 2, gv: 4 },
  "Marsella|Levski Sofia": { gl: 1, gv: 0 },
  "Viktoria Plzeň|Benfica": { gl: 4, gv: 0 },
  "Union Saint-Gilloise|Lech Poznań": { gl: 2, gv: 2 },
  "GNK Dinamo|Bayer Leverkusen": { gl: 0, gv: 2 },
  "Salzburgo|Ararat-Armenia": { gl: 2, gv: 0 },
  "Celta de Vigo|Bournemouth": { gl: 1, gv: 2 },
  "Beşiktaş|Hapoel Beer-Sheva": { gl: 2, gv: 1 },
  "Juventus|Omonoia": { gl: 4, gv: 1 },
  "Lyon|Lillestrøm": { gl: 0, gv: 0 },
  "Ferencváros|Celje": { gl: 0, gv: 0 },
  "Sparta Praga|AZ Alkmaar": { gl: 2, gv: 4 },
  "Crystal Palace|Real Sociedad": { gl: 2, gv: 1 },
  "Sunderland|Jagiellonia Białystok": { gl: 1, gv: 1 },
  "TSG Hoffenheim|Sturm Graz": { gl: 3, gv: 1 },
  "Torreense|Celtic": { gl: 1, gv: 2 },
  "NEC Nijmegen|Rennes": { gl: 3, gv: 1 },
  "OFI Creta|Anderlecht": { gl: 1, gv: 3 },
};
// Resultados reales de la Jornada 6 de la fase de liga UEL 2026/27, jugada el
// jueves 10 de diciembre de 2026 (fuente: uefa.com, consultada el 12/12/2026 desde el Project técnico).
// 18 de 18, exactamente los que UEL_JORNADA_REAL marca como jornada 6 (verificado por script).
const UEL_RESULTADOS_JORNADA6_REAL = {
  "AZ Alkmaar|Sturm Graz": { gl: 1, gv: 0 },
  "Ararat-Armenia|NEC Nijmegen": { gl: 2, gv: 3 },
  "Hapoel Beer-Sheva|Juventus": { gl: 1, gv: 5 },
  "Jagiellonia Białystok|Crystal Palace": { gl: 2, gv: 2 },
  "Marsella|Celta de Vigo": { gl: 1, gv: 1 },
  "Omonoia|Celtic": { gl: 2, gv: 3 },
  "Anderlecht|TSG Hoffenheim": { gl: 1, gv: 4 },
  "Rennes|GNK Dinamo": { gl: 2, gv: 1 },
  "Celje|Olympiakos": { gl: 1, gv: 1 },
  "Milan|Sunderland": { gl: 3, gv: 0 },
  "Bournemouth|Viktoria Plzeň": { gl: 2, gv: 3 },
  "Bayer Leverkusen|Beşiktaş": { gl: 4, gv: 0 },
  "Salzburgo|Sparta Praga": { gl: 1, gv: 0 },
  "Lech Poznań|Ferencváros": { gl: 2, gv: 1 },
  "Lyon|Union Saint-Gilloise": { gl: 2, gv: 2 },
  "Levski Sofia|Lillestrøm": { gl: 3, gv: 3 },
  "Real Sociedad|Torreense": { gl: 3, gv: 2 },
  "Benfica|OFI Creta": { gl: 6, gv: 1 },
};
const UEL_RESULTADOS_REAL = { ...UEL_RESULTADOS_JORNADA1_REAL, ...UEL_RESULTADOS_JORNADA2_REAL, ...UEL_RESULTADOS_JORNADA3_REAL, ...UEL_RESULTADOS_JORNADA4_REAL, ...UEL_RESULTADOS_JORNADA5_REAL, ...UEL_RESULTADOS_JORNADA6_REAL };

// Sorteo real (no simulado) de la fase de liga de la Conference League 2026/27.
// Mismo motivo que en Europa League: los 6 bombos de 6 (UECL_POT_REAL) y los
// 108 emparejamientos (UECL_PARTIDOS_REAL) vienen dados por Carlos, no
// derivados del coeficiente interno (10/36 equipos no encajaban al ordenar
// por ese coeficiente). Verificado por script: sin duplicados, 36 equipos con
// 6 partidos cada uno (1 por bombo, con reparto casa/fuera por pares de
// bombos 1-2/3-4/5-6), sin infracciones de federación. Calendario de jornadas
// (UECL_JORNADA_REAL / UECL_FECHAS_JORNADA) del texto oficial pegado en sesión.
const UECL_PAIS_REAL = {
  "Borac": "BIH", "Riga": "LAT", "Inter Escaldes": "AND", "Lincoln Red Imps": "GIB", "KuPS Kuopio": "FIN", "Midtjylland": "DEN",
  "Copenhagen": "DEN", "Lugano": "SUI", "Friburgo": "GER", "Pafos": "CYP", "Jablonec": "CZE", "Hajduk Split": "CRO",
  "Braga": "POR", "Nordsjælland": "DEN", "Gent": "BEL", "Atalanta": "ITA", "Brann": "NOR", "Ajax": "NED",
  "Twente": "NED", "Getafe": "ESP", "Panathinaikos": "GRE", "Hearts": "SCO", "Brighton & Hove Albion": "ENG", "Mónaco": "FRA",
  "CSKA Sofia": "BUL", "Kauno Žalgiris": "LTU", "Trabzonspor": "TUR", "Aarhus": "DEN", "Iberia Tbilisi": "GEO",
  "Sint-Truidense": "BEL", "Kairat Almaty": "KAZ", "Mjällby": "SWE", "Egnatia": "ALB", "Crvena Zvezda": "SRB",
  "Universitatea Craiova": "ROU", "Thun": "SUI",
};
const UECL_POT_REAL = {
  "Atalanta": 1, "Braga": 1, "Ajax": 1, "Friburgo": 1, "Mónaco": 1, "Copenhagen": 1,
  "Midtjylland": 2, "Crvena Zvezda": 2, "Gent": 2, "Panathinaikos": 2, "Pafos": 2, "Brighton & Hove Albion": 2,
  "Lugano": 3, "Getafe": 3, "KuPS Kuopio": 3, "Twente": 3, "Lincoln Red Imps": 3, "Borac": 3,
  "Sint-Truidense": 4, "Brann": 4, "Hearts": 4, "Kairat Almaty": 4, "Trabzonspor": 4, "Universitatea Craiova": 4,
  "Riga": 5, "Hajduk Split": 5, "Jablonec": 5, "Nordsjælland": 5, "Aarhus": 5, "Inter Escaldes": 5,
  "Thun": 6, "CSKA Sofia": 6, "Kauno Žalgiris": 6, "Mjällby": 6, "Iberia Tbilisi": 6, "Egnatia": 6,
};
const UECL_PARTIDOS_REAL = [
  ["Aarhus", "Braga"], ["Aarhus", "Egnatia"], ["Aarhus", "Twente"], ["Ajax", "Atalanta"],
  ["Ajax", "Getafe"], ["Ajax", "Thun"], ["Atalanta", "Kairat Almaty"], ["Atalanta", "Mjällby"],
  ["Atalanta", "Pafos"], ["Borac", "Atalanta"], ["Borac", "KuPS Kuopio"], ["Borac", "Riga"],
  ["Braga", "Egnatia"], ["Braga", "Gent"], ["Braga", "KuPS Kuopio"], ["Brann", "Aarhus"],
  ["Brann", "Braga"], ["Brann", "Lincoln Red Imps"], ["Brighton & Hove Albion", "Kauno Žalgiris"], ["Brighton & Hove Albion", "Mónaco"],
  ["Brighton & Hove Albion", "Universitatea Craiova"], ["CSKA Sofia", "Mónaco"], ["CSKA Sofia", "Thun"], ["CSKA Sofia", "Trabzonspor"],
  ["Copenhagen", "Braga"], ["Copenhagen", "Iberia Tbilisi"], ["Copenhagen", "Lugano"], ["Crvena Zvezda", "Copenhagen"],
  ["Crvena Zvezda", "Inter Escaldes"], ["Crvena Zvezda", "Trabzonspor"], ["Egnatia", "Kauno Žalgiris"], ["Egnatia", "Lincoln Red Imps"],
  ["Egnatia", "Midtjylland"], ["Friburgo", "Jablonec"], ["Friburgo", "Panathinaikos"], ["Friburgo", "Twente"],
  ["Gent", "Aarhus"], ["Gent", "Brann"], ["Gent", "Crvena Zvezda"], ["Getafe", "Brighton & Hove Albion"],
  ["Getafe", "Inter Escaldes"], ["Getafe", "Lugano"], ["Hajduk Split", "Ajax"], ["Hajduk Split", "Nordsjælland"],
  ["Hajduk Split", "Sint-Truidense"], ["Hearts", "Borac"], ["Hearts", "Mónaco"], ["Hearts", "Nordsjælland"],
  ["Iberia Tbilisi", "Crvena Zvezda"], ["Iberia Tbilisi", "Getafe"], ["Iberia Tbilisi", "Mjällby"], ["Inter Escaldes", "Aarhus"],
  ["Inter Escaldes", "Copenhagen"], ["Inter Escaldes", "Universitatea Craiova"], ["Jablonec", "Brighton & Hove Albion"], ["Jablonec", "Iberia Tbilisi"],
  ["Jablonec", "Lugano"], ["Kairat Almaty", "Mjällby"], ["Kairat Almaty", "Panathinaikos"], ["Kairat Almaty", "Universitatea Craiova"],
  ["Kauno Žalgiris", "Brann"], ["Kauno Žalgiris", "Friburgo"], ["Kauno Žalgiris", "Riga"], ["KuPS Kuopio", "CSKA Sofia"],
  ["KuPS Kuopio", "Gent"], ["KuPS Kuopio", "Trabzonspor"], ["Lincoln Red Imps", "Hajduk Split"], ["Lincoln Red Imps", "Midtjylland"],
  ["Lincoln Red Imps", "Twente"], ["Lugano", "Crvena Zvezda"], ["Lugano", "Kauno Žalgiris"], ["Lugano", "Sint-Truidense"],
  ["Midtjylland", "Ajax"], ["Midtjylland", "Hajduk Split"], ["Midtjylland", "Sint-Truidense"], ["Mjällby", "Borac"],
  ["Mjällby", "Inter Escaldes"], ["Mjällby", "Pafos"], ["Mónaco", "Friburgo"], ["Mónaco", "Lincoln Red Imps"],
  ["Mónaco", "Nordsjælland"], ["Nordsjælland", "CSKA Sofia"], ["Nordsjælland", "KuPS Kuopio"], ["Nordsjælland", "Panathinaikos"],
  ["Pafos", "Hearts"], ["Pafos", "Midtjylland"], ["Pafos", "Riga"], ["Panathinaikos", "Borac"],
  ["Panathinaikos", "Brighton & Hove Albion"], ["Panathinaikos", "CSKA Sofia"], ["Riga", "Atalanta"], ["Riga", "Jablonec"],
  ["Riga", "Kairat Almaty"], ["Sint-Truidense", "Ajax"], ["Sint-Truidense", "Brann"], ["Sint-Truidense", "Iberia Tbilisi"],
  ["Thun", "Gent"], ["Thun", "Hajduk Split"], ["Thun", "Hearts"], ["Trabzonspor", "Friburgo"],
  ["Trabzonspor", "Hearts"], ["Trabzonspor", "Jablonec"], ["Twente", "Kairat Almaty"], ["Twente", "Pafos"],
  ["Twente", "Thun"], ["Universitatea Craiova", "Copenhagen"], ["Universitatea Craiova", "Egnatia"], ["Universitatea Craiova", "Getafe"],
];
const UECL_JORNADA_REAL = {
  "Aarhus|Braga": 3, "Aarhus|Egnatia": 2, "Aarhus|Twente": 5, "Ajax|Atalanta": 2,
  "Ajax|Getafe": 6, "Ajax|Thun": 4, "Atalanta|Kairat Almaty": 3, "Atalanta|Mjällby": 6,
  "Atalanta|Pafos": 1, "Borac|Atalanta": 4, "Borac|KuPS Kuopio": 2, "Borac|Riga": 6,
  "Braga|Egnatia": 6, "Braga|Gent": 2, "Braga|KuPS Kuopio": 4, "Brann|Aarhus": 4,
  "Brann|Braga": 5, "Brann|Lincoln Red Imps": 1, "Brighton & Hove Albion|Kauno Žalgiris": 1, "Brighton & Hove Albion|Mónaco": 5,
  "Brighton & Hove Albion|Universitatea Craiova": 4, "CSKA Sofia|Mónaco": 1, "CSKA Sofia|Thun": 6, "CSKA Sofia|Trabzonspor": 4,
  "Copenhagen|Braga": 1, "Copenhagen|Iberia Tbilisi": 3, "Copenhagen|Lugano": 5, "Crvena Zvezda|Copenhagen": 2,
  "Crvena Zvezda|Inter Escaldes": 3, "Crvena Zvezda|Trabzonspor": 6, "Egnatia|Kauno Žalgiris": 5, "Egnatia|Lincoln Red Imps": 4,
  "Egnatia|Midtjylland": 1, "Friburgo|Jablonec": 1, "Friburgo|Panathinaikos": 5, "Friburgo|Twente": 4,
  "Gent|Aarhus": 1, "Gent|Brann": 6, "Gent|Crvena Zvezda": 4, "Getafe|Brighton & Hove Albion": 3,
  "Getafe|Inter Escaldes": 5, "Getafe|Lugano": 2, "Hajduk Split|Ajax": 1, "Hajduk Split|Nordsjælland": 5,
  "Hajduk Split|Sint-Truidense": 4, "Hearts|Borac": 5, "Hearts|Mónaco": 4, "Hearts|Nordsjælland": 1,
  "Iberia Tbilisi|Crvena Zvezda": 5, "Iberia Tbilisi|Getafe": 4, "Iberia Tbilisi|Mjällby": 2, "Inter Escaldes|Aarhus": 6,
  "Inter Escaldes|Copenhagen": 4, "Inter Escaldes|Universitatea Craiova": 2, "Jablonec|Brighton & Hove Albion": 2, "Jablonec|Iberia Tbilisi": 6,
  "Jablonec|Lugano": 4, "Kairat Almaty|Mjällby": 4, "Kairat Almaty|Panathinaikos": 2, "Kairat Almaty|Universitatea Craiova": 5,
  "Kauno Žalgiris|Brann": 2, "Kauno Žalgiris|Friburgo": 6, "Kauno Žalgiris|Riga": 4, "KuPS Kuopio|CSKA Sofia": 5,
  "KuPS Kuopio|Gent": 3, "KuPS Kuopio|Trabzonspor": 1, "Lincoln Red Imps|Hajduk Split": 3, "Lincoln Red Imps|Midtjylland": 5,
  "Lincoln Red Imps|Twente": 2, "Lugano|Crvena Zvezda": 1, "Lugano|Kauno Žalgiris": 3, "Lugano|Sint-Truidense": 6,
  "Midtjylland|Ajax": 3, "Midtjylland|Hajduk Split": 6, "Midtjylland|Sint-Truidense": 2, "Mjällby|Borac": 3,
  "Mjällby|Inter Escaldes": 1, "Mjällby|Pafos": 5, "Mónaco|Friburgo": 2, "Mónaco|Lincoln Red Imps": 6,
  "Mónaco|Nordsjælland": 3, "Nordsjælland|CSKA Sofia": 2, "Nordsjælland|KuPS Kuopio": 6, "Nordsjælland|Panathinaikos": 4,
  "Pafos|Hearts": 6, "Pafos|Midtjylland": 4, "Pafos|Riga": 2, "Panathinaikos|Borac": 1,
  "Panathinaikos|Brighton & Hove Albion": 6, "Panathinaikos|CSKA Sofia": 3, "Riga|Atalanta": 5, "Riga|Jablonec": 3,
  "Riga|Kairat Almaty": 1, "Sint-Truidense|Ajax": 5, "Sint-Truidense|Brann": 3, "Sint-Truidense|Iberia Tbilisi": 1,
  "Thun|Gent": 5, "Thun|Hajduk Split": 2, "Thun|Hearts": 3, "Trabzonspor|Friburgo": 3,
  "Trabzonspor|Hearts": 2, "Trabzonspor|Jablonec": 5, "Twente|Kairat Almaty": 6, "Twente|Pafos": 3,
  "Twente|Thun": 1, "Universitatea Craiova|Copenhagen": 6, "Universitatea Craiova|Egnatia": 3, "Universitatea Craiova|Getafe": 1,
};
const UECL_FECHAS_JORNADA = [
  "Jueves 15 de octubre de 2026",
  "Jueves 22 de octubre de 2026",
  "Jueves 5 de noviembre de 2026",
  "Jueves 26 de noviembre de 2026",
  "Jueves 10 de diciembre de 2026",
  "Jueves 17 de diciembre de 2026",
];
// Horarios reales por partido (calendario oficial UEFA, sesión 31/08/2026).
// Por defecto 21:00 CET salvo que se indique otra hora explícita.
const UECL_HORA_REAL = {
  "Aarhus|Braga": "18:45", "Aarhus|Egnatia": "21:00", "Aarhus|Twente": "21:00",
  "Ajax|Atalanta": "21:00", "Ajax|Getafe": "21:00", "Ajax|Thun": "18:45",
  "Atalanta|Kairat Almaty": "18:45", "Atalanta|Mjällby": "21:00", "Atalanta|Pafos": "21:00",
  "Borac|Atalanta": "21:00", "Borac|KuPS Kuopio": "21:00", "Borac|Riga": "21:00",
  "Braga|Egnatia": "21:00", "Braga|Gent": "21:00", "Braga|KuPS Kuopio": "21:00",
  "Brann|Aarhus": "18:45", "Brann|Braga": "18:45", "Brann|Lincoln Red Imps": "21:00",
  "Brighton & Hove Albion|Kauno Žalgiris": "21:00", "Brighton & Hove Albion|Mónaco": "21:00", "Brighton & Hove Albion|Universitatea Craiova": "18:45",
  "CSKA Sofia|Mónaco": "18:45", "CSKA Sofia|Thun": "21:00", "CSKA Sofia|Trabzonspor": "21:00",
  "Copenhagen|Braga": "21:00", "Copenhagen|Iberia Tbilisi": "21:00", "Copenhagen|Lugano": "18:45",
  "Crvena Zvezda|Copenhagen": "18:45", "Crvena Zvezda|Inter Escaldes": "18:45", "Crvena Zvezda|Trabzonspor": "21:00",
  "Egnatia|Kauno Žalgiris": "21:00", "Egnatia|Lincoln Red Imps": "18:45", "Egnatia|Midtjylland": "18:45",
  "Friburgo|Jablonec": "21:00", "Friburgo|Panathinaikos": "18:45", "Friburgo|Twente": "21:00",
  "Gent|Aarhus": "18:45", "Gent|Brann": "21:00", "Gent|Crvena Zvezda": "21:00",
  "Getafe|Brighton & Hove Albion": "21:00", "Getafe|Inter Escaldes": "18:45", "Getafe|Lugano": "18:45",
  "Hajduk Split|Ajax": "18:45", "Hajduk Split|Nordsjælland": "21:00", "Hajduk Split|Sint-Truidense": "21:00",
  "Hearts|Borac": "21:00", "Hearts|Mónaco": "18:45", "Hearts|Nordsjælland": "21:00",
  "Iberia Tbilisi|Crvena Zvezda": "18:45", "Iberia Tbilisi|Getafe": "18:45", "Iberia Tbilisi|Mjällby": "18:45",
  "Inter Escaldes|Aarhus": "21:00", "Inter Escaldes|Copenhagen": "21:00", "Inter Escaldes|Universitatea Craiova": "18:45",
  "Jablonec|Brighton & Hove Albion": "18:45", "Jablonec|Iberia Tbilisi": "21:00", "Jablonec|Lugano": "18:45",
  "Kairat Almaty|Mjällby": "16:30", "Kairat Almaty|Panathinaikos": "16:30", "Kairat Almaty|Universitatea Craiova": "16:30",
  "Kauno Žalgiris|Brann": "18:45", "Kauno Žalgiris|Friburgo": "21:00", "Kauno Žalgiris|Riga": "18:45",
  "KuPS Kuopio|CSKA Sofia": "18:45", "KuPS Kuopio|Gent": "18:45", "KuPS Kuopio|Trabzonspor": "18:45",
  "Lincoln Red Imps|Hajduk Split": "18:45", "Lincoln Red Imps|Midtjylland": "18:45", "Lincoln Red Imps|Twente": "21:00",
  "Lugano|Crvena Zvezda": "18:45", "Lugano|Kauno Žalgiris": "21:00", "Lugano|Sint-Truidense": "21:00",
  "Midtjylland|Ajax": "18:45", "Midtjylland|Hajduk Split": "21:00", "Midtjylland|Sint-Truidense": "21:00",
  "Mjällby|Borac": "18:45", "Mjällby|Inter Escaldes": "18:45", "Mjällby|Pafos": "21:00",
  "Mónaco|Friburgo": "21:00", "Mónaco|Lincoln Red Imps": "21:00", "Mónaco|Nordsjælland": "21:00",
  "Nordsjælland|CSKA Sofia": "18:45", "Nordsjælland|KuPS Kuopio": "21:00", "Nordsjælland|Panathinaikos": "21:00",
  "Pafos|Hearts": "21:00", "Pafos|Midtjylland": "18:45", "Pafos|Riga": "18:45",
  "Panathinaikos|Borac": "18:45", "Panathinaikos|Brighton & Hove Albion": "21:00", "Panathinaikos|CSKA Sofia": "21:00",
  "Riga|Atalanta": "18:45", "Riga|Jablonec": "21:00", "Riga|Kairat Almaty": "18:45",
  "Sint-Truidense|Ajax": "21:00", "Sint-Truidense|Brann": "21:00", "Sint-Truidense|Iberia Tbilisi": "21:00",
  "Thun|Gent": "21:00", "Thun|Hajduk Split": "21:00", "Thun|Hearts": "18:45",
  "Trabzonspor|Friburgo": "18:45", "Trabzonspor|Hearts": "18:45", "Trabzonspor|Jablonec": "18:45",
  "Twente|Kairat Almaty": "21:00", "Twente|Pafos": "21:00", "Twente|Thun": "21:00",
  "Universitatea Craiova|Copenhagen": "21:00", "Universitatea Craiova|Egnatia": "21:00", "Universitatea Craiova|Getafe": "18:45",
};
// Día concreto de cada partido (abreviado: no repite el mes, ya está en
// UECL_FECHAS_JORNADA). Todas las jornadas de Conference League se juegan en
// un único día (jueves), así que coincide siempre con la fecha de cabecera.
const UECL_DIA_REAL = {
  "Aarhus|Braga": "Jue 5", "Aarhus|Egnatia": "Jue 22", "Aarhus|Twente": "Jue 10",
  "Ajax|Atalanta": "Jue 22", "Ajax|Getafe": "Jue 17", "Ajax|Thun": "Jue 26",
  "Atalanta|Kairat Almaty": "Jue 5", "Atalanta|Mjällby": "Jue 17", "Atalanta|Pafos": "Jue 15",
  "Borac|Atalanta": "Jue 26", "Borac|KuPS Kuopio": "Jue 22", "Borac|Riga": "Jue 17",
  "Braga|Egnatia": "Jue 17", "Braga|Gent": "Jue 22", "Braga|KuPS Kuopio": "Jue 26",
  "Brann|Aarhus": "Jue 26", "Brann|Braga": "Jue 10", "Brann|Lincoln Red Imps": "Jue 15",
  "Brighton & Hove Albion|Kauno Žalgiris": "Jue 15", "Brighton & Hove Albion|Mónaco": "Jue 10", "Brighton & Hove Albion|Universitatea Craiova": "Jue 26",
  "CSKA Sofia|Mónaco": "Jue 15", "CSKA Sofia|Thun": "Jue 17", "CSKA Sofia|Trabzonspor": "Jue 26",
  "Copenhagen|Braga": "Jue 15", "Copenhagen|Iberia Tbilisi": "Jue 5", "Copenhagen|Lugano": "Jue 10",
  "Crvena Zvezda|Copenhagen": "Jue 22", "Crvena Zvezda|Inter Escaldes": "Jue 5", "Crvena Zvezda|Trabzonspor": "Jue 17",
  "Egnatia|Kauno Žalgiris": "Jue 10", "Egnatia|Lincoln Red Imps": "Jue 26", "Egnatia|Midtjylland": "Jue 15",
  "Friburgo|Jablonec": "Jue 15", "Friburgo|Panathinaikos": "Jue 10", "Friburgo|Twente": "Jue 26",
  "Gent|Aarhus": "Jue 15", "Gent|Brann": "Jue 17", "Gent|Crvena Zvezda": "Jue 26",
  "Getafe|Brighton & Hove Albion": "Jue 5", "Getafe|Inter Escaldes": "Jue 10", "Getafe|Lugano": "Jue 22",
  "Hajduk Split|Ajax": "Jue 15", "Hajduk Split|Nordsjælland": "Jue 10", "Hajduk Split|Sint-Truidense": "Jue 26",
  "Hearts|Borac": "Jue 10", "Hearts|Mónaco": "Jue 26", "Hearts|Nordsjælland": "Jue 15",
  "Iberia Tbilisi|Crvena Zvezda": "Jue 10", "Iberia Tbilisi|Getafe": "Jue 26", "Iberia Tbilisi|Mjällby": "Jue 22",
  "Inter Escaldes|Aarhus": "Jue 17", "Inter Escaldes|Copenhagen": "Jue 26", "Inter Escaldes|Universitatea Craiova": "Jue 22",
  "Jablonec|Brighton & Hove Albion": "Jue 22", "Jablonec|Iberia Tbilisi": "Jue 17", "Jablonec|Lugano": "Jue 26",
  "Kairat Almaty|Mjällby": "Jue 26", "Kairat Almaty|Panathinaikos": "Jue 22", "Kairat Almaty|Universitatea Craiova": "Jue 10",
  "Kauno Žalgiris|Brann": "Jue 22", "Kauno Žalgiris|Friburgo": "Jue 17", "Kauno Žalgiris|Riga": "Jue 26",
  "KuPS Kuopio|CSKA Sofia": "Jue 10", "KuPS Kuopio|Gent": "Jue 5", "KuPS Kuopio|Trabzonspor": "Jue 15",
  "Lincoln Red Imps|Hajduk Split": "Jue 5", "Lincoln Red Imps|Midtjylland": "Jue 10", "Lincoln Red Imps|Twente": "Jue 22",
  "Lugano|Crvena Zvezda": "Jue 15", "Lugano|Kauno Žalgiris": "Jue 5", "Lugano|Sint-Truidense": "Jue 17",
  "Midtjylland|Ajax": "Jue 5", "Midtjylland|Hajduk Split": "Jue 17", "Midtjylland|Sint-Truidense": "Jue 22",
  "Mjällby|Borac": "Jue 5", "Mjällby|Inter Escaldes": "Jue 15", "Mjällby|Pafos": "Jue 10",
  "Mónaco|Friburgo": "Jue 22", "Mónaco|Lincoln Red Imps": "Jue 17", "Mónaco|Nordsjælland": "Jue 5",
  "Nordsjælland|CSKA Sofia": "Jue 22", "Nordsjælland|KuPS Kuopio": "Jue 17", "Nordsjælland|Panathinaikos": "Jue 26",
  "Pafos|Hearts": "Jue 17", "Pafos|Midtjylland": "Jue 26", "Pafos|Riga": "Jue 22",
  "Panathinaikos|Borac": "Jue 15", "Panathinaikos|Brighton & Hove Albion": "Jue 17", "Panathinaikos|CSKA Sofia": "Jue 5",
  "Riga|Atalanta": "Jue 10", "Riga|Jablonec": "Jue 5", "Riga|Kairat Almaty": "Jue 15",
  "Sint-Truidense|Ajax": "Jue 10", "Sint-Truidense|Brann": "Jue 5", "Sint-Truidense|Iberia Tbilisi": "Jue 15",
  "Thun|Gent": "Jue 10", "Thun|Hajduk Split": "Jue 22", "Thun|Hearts": "Jue 5",
  "Trabzonspor|Friburgo": "Jue 5", "Trabzonspor|Hearts": "Jue 22", "Trabzonspor|Jablonec": "Jue 10",
  "Twente|Kairat Almaty": "Jue 17", "Twente|Pafos": "Jue 5", "Twente|Thun": "Jue 15",
  "Universitatea Craiova|Copenhagen": "Jue 17", "Universitatea Craiova|Egnatia": "Jue 5", "Universitatea Craiova|Getafe": "Jue 15",
};
function sorteoRealFaseLigaUECL() {
  const equipoDe = new Map(Object.keys(UECL_POT_REAL).map((nombre) => [nombre, { nombre, pais: UECL_PAIS_REAL[nombre], coef: coefFaseLiga(nombre) }]));
  const bombos = [1, 2, 3, 4, 5, 6].map((p) => Object.keys(UECL_POT_REAL).filter((n) => UECL_POT_REAL[n] === p)
    .sort((a, b) => equipoDe.get(b).coef - equipoDe.get(a).coef).map((n) => equipoDe.get(n)));
  const bomboDeNombre = new Map();
  bombos.forEach((bombo, p) => bombo.forEach((e) => bomboDeNombre.set(e.nombre, p)));
  const partidos = UECL_PARTIDOS_REAL.map(([local, visitante]) => ({
    local: equipoDe.get(local), visitante: equipoDe.get(visitante),
    bomboLocal: bomboDeNombre.get(local), bomboVisitante: bomboDeNombre.get(visitante),
    clave: `${local}|${visitante}`,
    jornada: UECL_JORNADA_REAL[`${local}|${visitante}`] - 1,
    hora: UECL_HORA_REAL[`${local}|${visitante}`],
    dia: UECL_DIA_REAL[`${local}|${visitante}`],
  }));
  const numJornadas = FL_CFG_UECL.bombos;
  return { bombos, partidos, numJornadas, real: true, fechasJornada: UECL_FECHAS_JORNADA };
}
const UECL_SORTEO_REAL = sorteoRealFaseLigaUECL();
// Resultados reales de la Jornada 1 de la fase de liga UECL 2026/27, jugada el
// jueves 15 de octubre de 2026 (fuente: UEFA.com). Claves = las mismas de
// UECL_JORNADA_REAL (local|visitante); los 18 partidos son exactamente los que
// UECL_JORNADA_REAL marca como jornada 1 (verificado por script, 0
// discrepancias). Mismo mecanismo real/editado por partido que
// UCL_RESULTADOS_JORNADA1_REAL (sesión 11/09).
const UECL_RESULTADOS_JORNADA1_REAL = {
  "Gent|Aarhus": { gl: 1, gv: 0 },
  "Panathinaikos|Borac": { gl: 2, gv: 1 },
  "Lugano|Crvena Zvezda": { gl: 3, gv: 2 },
  "KuPS Kuopio|Trabzonspor": { gl: 2, gv: 4 },
  "Universitatea Craiova|Getafe": { gl: 1, gv: 1 },
  "Riga|Kairat Almaty": { gl: 1, gv: 1 },
  "Hajduk Split|Ajax": { gl: 2, gv: 1 },
  "CSKA Sofia|Mónaco": { gl: 1, gv: 2 },
  "Mjällby|Inter Escaldes": { gl: 2, gv: 0 },
  "Egnatia|Midtjylland": { gl: 1, gv: 1 },
  "Atalanta|Pafos": { gl: 3, gv: 1 },
  "Friburgo|Jablonec": { gl: 3, gv: 2 },
  "Copenhagen|Braga": { gl: 3, gv: 0 },
  "Brighton & Hove Albion|Kauno Žalgiris": { gl: 4, gv: 0 },
  "Twente|Thun": { gl: 1, gv: 0 },
  "Sint-Truidense|Iberia Tbilisi": { gl: 2, gv: 0 },
  "Brann|Lincoln Red Imps": { gl: 2, gv: 1 },
  "Hearts|Nordsjælland": { gl: 1, gv: 1 },
};
// Resultados reales de la Jornada 2 de la fase de liga UECL 2026/27, jugada el
// jueves 22 de octubre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que
// la Jornada 1; los 18 partidos son exactamente los que UECL_JORNADA_REAL marca
// como jornada 2 (verificado por script, 0 discrepancias).
const UECL_RESULTADOS_JORNADA2_REAL = {
  "Kairat Almaty|Panathinaikos": { gl: 1, gv: 5 },
  "Crvena Zvezda|Copenhagen": { gl: 2, gv: 2 },
  "Pafos|Riga": { gl: 1, gv: 1 },
  "Getafe|Lugano": { gl: 2, gv: 5 },
  "Trabzonspor|Hearts": { gl: 2, gv: 0 },
  "Jablonec|Brighton & Hove Albion": { gl: 0, gv: 0 },
  "Nordsjælland|CSKA Sofia": { gl: 2, gv: 2 },
  "Inter Escaldes|Universitatea Craiova": { gl: 1, gv: 3 },
  "Kauno Žalgiris|Brann": { gl: 1, gv: 4 },
  "Iberia Tbilisi|Mjällby": { gl: 1, gv: 1 },
  "Braga|Gent": { gl: 2, gv: 0 },
  "Ajax|Atalanta": { gl: 2, gv: 0 },
  "Mónaco|Friburgo": { gl: 3, gv: 0 },
  "Midtjylland|Sint-Truidense": { gl: 0, gv: 1 },
  "Lincoln Red Imps|Twente": { gl: 1, gv: 4 },
  "Borac|KuPS Kuopio": { gl: 2, gv: 0 },
  "Aarhus|Egnatia": { gl: 1, gv: 1 },
  "Thun|Hajduk Split": { gl: 0, gv: 1 },
};
// Resultados reales de la Jornada 3 de la fase de liga UECL 2026/27, jugada el
// jueves 5 de noviembre de 2026 (fuente: UEFA.com). Mismo formato y mecanismo que
// las jornadas anteriores; los 18 partidos son exactamente los que UECL_JORNADA_REAL
// marca como jornada 3 (verificado por script).
const UECL_RESULTADOS_JORNADA3_REAL = {
  "Atalanta|Kairat Almaty": { gl: 1, gv: 1 },
  "Midtjylland|Ajax": { gl: 1, gv: 6 },
  "Crvena Zvezda|Inter Escaldes": { gl: 2, gv: 1 },
  "KuPS Kuopio|Gent": { gl: 0, gv: 0 },
  "Lincoln Red Imps|Hajduk Split": { gl: 1, gv: 0 },
  "Trabzonspor|Friburgo": { gl: 0, gv: 1 },
  "Aarhus|Braga": { gl: 0, gv: 0 },
  "Thun|Hearts": { gl: 3, gv: 1 },
  "Mjällby|Borac": { gl: 2, gv: 0 },
  "Mónaco|Nordsjælland": { gl: 2, gv: 0 },
  "Copenhagen|Iberia Tbilisi": { gl: 2, gv: 1 },
  "Panathinaikos|CSKA Sofia": { gl: 2, gv: 1 },
  "Lugano|Kauno Žalgiris": { gl: 3, gv: 0 },
  "Getafe|Brighton & Hove Albion": { gl: 0, gv: 1 },
  "Twente|Pafos": { gl: 3, gv: 1 },
  "Sint-Truidense|Brann": { gl: 1, gv: 1 },
  "Universitatea Craiova|Egnatia": { gl: 2, gv: 0 },
  "Riga|Jablonec": { gl: 1, gv: 1 },
};
// Resultados reales de la Jornada 4 de la fase de liga UECL 2026/27, jugada el
// jueves 26 de noviembre de 2026 (fuente: resultados pegados por Carlos el 27/11/2026,
// copiados de la web de la UEFA). 18 de 18 (Kauno Žalgiris–Riga 2-0 y Gent–Crvena Zvezda 1-1
// confirmados por Carlos tras un texto pegado ambiguo). Verificado por script contra UECL_JORNADA_REAL.
const UECL_RESULTADOS_JORNADA4_REAL = {
  "Kauno Žalgiris|Riga": { gl: 2, gv: 0 },
  "Gent|Crvena Zvezda": { gl: 1, gv: 1 },
  "Kairat Almaty|Mjällby": { gl: 1, gv: 0 },
  "Ajax|Thun": { gl: 4, gv: 0 },
  "Pafos|Midtjylland": { gl: 0, gv: 2 },
  "Brighton & Hove Albion|Universitatea Craiova": { gl: 4, gv: 0 },
  "Brann|Aarhus": { gl: 1, gv: 4 },
  "Hearts|Mónaco": { gl: 2, gv: 3 },
  "Jablonec|Lugano": { gl: 2, gv: 0 },
  "Iberia Tbilisi|Getafe": { gl: 1, gv: 0 },
  "Egnatia|Lincoln Red Imps": { gl: 2, gv: 1 },
  "Braga|KuPS Kuopio": { gl: 4, gv: 0 },
  "Friburgo|Twente": { gl: 2, gv: 1 },
  "Borac|Atalanta": { gl: 2, gv: 3 },
  "Hajduk Split|Sint-Truidense": { gl: 0, gv: 2 },
  "Nordsjælland|Panathinaikos": { gl: 3, gv: 2 },
  "Inter Escaldes|Copenhagen": { gl: 2, gv: 0 },
  "CSKA Sofia|Trabzonspor": { gl: 1, gv: 2 },
};
// Resultados reales de la Jornada 5 de la fase de liga UECL 2026/27, jugada el
// jueves 10 de diciembre de 2026 (fuente: uefa.com, consultada el 12/12/2026 desde el Project técnico).
// 18 de 18, exactamente los que UECL_JORNADA_REAL marca como jornada 5 (verificado por script).
const UECL_RESULTADOS_JORNADA5_REAL = {
  "Kairat Almaty|Universitatea Craiova": { gl: 0, gv: 3 },
  "Copenhagen|Lugano": { gl: 1, gv: 1 },
  "Iberia Tbilisi|Crvena Zvezda": { gl: 0, gv: 1 },
  "Getafe|Inter Escaldes": { gl: 4, gv: 1 },
  "KuPS Kuopio|CSKA Sofia": { gl: 0, gv: 1 },
  "Lincoln Red Imps|Midtjylland": { gl: 0, gv: 4 },
  "Riga|Atalanta": { gl: 1, gv: 6 },
  "Friburgo|Panathinaikos": { gl: 2, gv: 1 },
  "Brann|Braga": { gl: 1, gv: 0 },
  "Trabzonspor|Jablonec": { gl: 2, gv: 0 },
  "Aarhus|Twente": { gl: 1, gv: 0 },
  "Brighton & Hove Albion|Mónaco": { gl: 2, gv: 2 },
  "Thun|Gent": { gl: 2, gv: 3 },
  "Hearts|Borac": { gl: 1, gv: 0 },
  "Hajduk Split|Nordsjælland": { gl: 0, gv: 4 },
  "Sint-Truidense|Ajax": { gl: 2, gv: 0 },
  "Egnatia|Kauno Žalgiris": { gl: 3, gv: 1 },
  "Mjällby|Pafos": { gl: 0, gv: 1 },
};
// Resultados reales de la Jornada 6 (última) de la fase de liga UECL 2026/27, jugada el
// jueves 17 de diciembre de 2026. Fuente: prensa (uefa.com no se pudo leer desde la sesión); lista de 18 marcadores
// confirmada por Carlos el 18/12/2026 (🟡: pendiente de contrastar con uefa.com). 18 de 18, exactamente los que
// UECL_JORNADA_REAL marca como jornada 6 (verificado por script).
const UECL_RESULTADOS_JORNADA6_REAL = {
  "Ajax|Getafe": { gl: 1, gv: 2 },
  "Mónaco|Lincoln Red Imps": { gl: 6, gv: 0 },
  "Atalanta|Mjällby": { gl: 4, gv: 0 },
  "CSKA Sofia|Thun": { gl: 4, gv: 1 },
  "Lugano|Sint-Truidense": { gl: 2, gv: 0 },
  "Midtjylland|Hajduk Split": { gl: 0, gv: 0 },
  "Nordsjælland|KuPS Kuopio": { gl: 5, gv: 1 },
  "Twente|Kairat Almaty": { gl: 1, gv: 0 },
  "Borac|Riga": { gl: 0, gv: 6 },
  "Crvena Zvezda|Trabzonspor": { gl: 2, gv: 1 },
  "Jablonec|Iberia Tbilisi": { gl: 1, gv: 0 },
  "Kauno Žalgiris|Friburgo": { gl: 0, gv: 3 },
  "Inter Escaldes|Aarhus": { gl: 0, gv: 0 },
  "Gent|Brann": { gl: 2, gv: 0 },
  "Pafos|Hearts": { gl: 0, gv: 2 },
  "Panathinaikos|Brighton & Hove Albion": { gl: 1, gv: 1 },
  "Braga|Egnatia": { gl: 4, gv: 2 },
  "Universitatea Craiova|Copenhagen": { gl: 0, gv: 3 },
};
const UECL_RESULTADOS_REAL = { ...UECL_RESULTADOS_JORNADA1_REAL, ...UECL_RESULTADOS_JORNADA2_REAL, ...UECL_RESULTADOS_JORNADA3_REAL, ...UECL_RESULTADOS_JORNADA4_REAL, ...UECL_RESULTADOS_JORNADA5_REAL, ...UECL_RESULTADOS_JORNADA6_REAL };

// ---- Edición tras el sorteo: intercambio de visitantes entre dos partidos ----
// Intercambiar los visitantes de dos partidos del mismo "bloque" (mismo bombo
// del local y mismo bombo del visitante) conserva todas las cuotas del Art. 16
// (rivales por bombo y sedes); solo hay que revalidar las reglas de federación.
// Las transposiciones dentro de cada bloque permiten alcanzar cualquier sorteo válido.
function candidatosIntercambio(sorteo, claveA) {
  const a = sorteo.partidos.find((m) => m.clave === claveA);
  if (!a) return [];
  const rivalesDe = new Map();
  sorteo.partidos.forEach((m) => {
    if (!rivalesDe.has(m.local.nombre)) rivalesDe.set(m.local.nombre, []);
    if (!rivalesDe.has(m.visitante.nombre)) rivalesDe.set(m.visitante.nombre, []);
    rivalesDe.get(m.local.nombre).push(m.visitante);
    rivalesDe.get(m.visitante.nombre).push(m.local);
  });
  const cuentaPais = (nombre, pais, excluir) =>
    rivalesDe.get(nombre).filter((r) => r.pais === pais && r.nombre !== excluir).length;
  const yaRivales = (x, y) => rivalesDe.get(x.nombre).some((r) => r.nombre === y.nombre);
  return sorteo.partidos.filter((b) => {
    if (b.clave === a.clave || b.bomboLocal !== a.bomboLocal || b.bomboVisitante !== a.bomboVisitante) return false;
    // parejas nuevas: (localA, visitanteB) y (localB, visitanteA); cada equipo
    // pierde a su rival actual (se excluye del recuento de federaciones)
    const nuevas = [
      { x: a.local, y: b.visitante, exX: a.visitante.nombre, exY: b.local.nombre },
      { x: b.local, y: a.visitante, exX: b.visitante.nombre, exY: a.local.nombre },
    ];
    for (const { x, y, exX, exY } of nuevas) {
      if (x.nombre === y.nombre || x.pais === y.pais || yaRivales(x, y)) return false;
      if (cuentaPais(x.nombre, y.pais, exX) >= 2) return false;
      if (cuentaPais(y.nombre, x.pais, exY) >= 2) return false;
    }
    return true;
  });
}
function aplicarIntercambio(sorteo, claveA, claveB) {
  const partidos = sorteo.partidos.map((m) => ({ ...m }));
  const a = partidos.find((m) => m.clave === claveA);
  const b = partidos.find((m) => m.clave === claveB);
  if (!a || !b) return null;
  [a.visitante, b.visitante] = [b.visitante, a.visitante];
  a.clave = `${a.local.nombre}|${a.visitante.nombre}`;
  b.clave = `${b.local.nombre}|${b.visitante.nombre}`;
  // el intercambio puede romper la regla "un partido por equipo y jornada":
  // se regenera el reparto de jornadas (los resultados se conservan por pareja)
  if (!repartirJornadas(partidos, sorteo.numJornadas)) return null;
  return { ...sorteo, partidos };
}

// ---- Clasificación (Art. 17 del reglamento UEFA) ----
// Desempates de la fase liga (no hay enfrentamiento directo): 1. puntos,
// 2. diferencia de goles, 3. goles a favor, 4. goles a favor fuera,
// 5. victorias, 6. victorias fuera, 7. coeficiente de club.
function clasificacionFaseLiga(plazas, partidos, resultados, hastaJornada) {
  const filas = new Map(plazas.map((e) => [e.nombre, { equipo: e, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0, gfFuera: 0, vFuera: 0 }]));
  for (const m of partidos) {
    if (hastaJornada !== undefined && m.jornada > hastaJornada) continue;
    const r = resultados[m.clave];
    if (!r || r.gl === undefined || r.gv === undefined) continue;
    const L = filas.get(m.local.nombre), V = filas.get(m.visitante.nombre);
    const gl = Number(r.gl), gv = Number(r.gv);
    L.pj++; V.pj++; L.gf += gl; L.gc += gv; V.gf += gv; V.gc += gl; V.gfFuera += gv;
    if (gl > gv) { L.g++; L.pts += 3; V.p++; }
    else if (gl < gv) { V.g++; V.pts += 3; V.vFuera++; L.p++; }
    else { L.e++; V.e++; L.pts++; V.pts++; }
  }
  return [...filas.values()].sort((a, b) =>
    b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf ||
    b.gfFuera - a.gfFuera || b.g - a.g || b.vFuera - a.vFuera ||
    b.equipo.coef - a.equipo.coef);
}

// ---- Sorteo de eliminatorias (Art. 19 del reglamento UEFA) ----
// 1º-8º pasan directos a octavos; 9º-24º juegan el playoff; 25º-36º eliminados.
// Bloques del playoff: 9/10 vs 23/24 (su ganador visita al 7º/8º), 11/12 vs
// 21/22 (→5º/6º), 13/14 vs 19/20 (→3º/4º), 15/16 vs 17/18 (→1º/2º). El sorteo
// decide el cruce concreto dentro de cada bloque. El cuadro es fijo desde
// octavos: cuartos 1-8, 3-5, 2-7 y 4-6 (plantilla oficial del bracket UEFA).
function sortearEliminatorias(clasificacion) {
  const eq = (pos) => clasificacion[pos - 1].equipo;
  const bloques = [
    { seeds: [9, 10], rivales: [23, 24], octavos: [7, 8] },
    { seeds: [11, 12], rivales: [21, 22], octavos: [5, 6] },
    { seeds: [13, 14], rivales: [19, 20], octavos: [3, 4] },
    { seeds: [15, 16], rivales: [17, 18], octavos: [1, 2] },
  ];
  const po = [];
  const poDeOctavo = {};
  bloques.forEach((b) => {
    const rivales = shuffleCopy(b.rivales);
    const octavos = shuffleCopy(b.octavos);
    b.seeds.forEach((sPos, k) => {
      const id = `PO-${po.length + 1}`;
      po.push({ id, seedPos: sPos, seed: eq(sPos), rivalPos: rivales[k], rival: eq(rivales[k]), destinoPos: octavos[k], destino: eq(octavos[k]) });
      poDeOctavo[octavos[k]] = id;
    });
  });
  const octavos = [];
  for (let pos = 1; pos <= 8; pos++) octavos.push({ id: `OF-${pos}`, seedPos: pos, seed: eq(pos), rivalRef: poDeOctavo[pos] });
  const cuartos = [
    { id: "QF-1", a: "OF-1", b: "OF-8" }, { id: "QF-2", a: "OF-3", b: "OF-5" },
    { id: "QF-3", a: "OF-2", b: "OF-7" }, { id: "QF-4", a: "OF-4", b: "OF-6" },
  ];
  const semis = [{ id: "SF-1", a: "QF-1", b: "QF-2" }, { id: "SF-2", a: "QF-3", b: "QF-4" }];
  return { po, octavos, cuartos, semis };
}

// ---- Resultados de las eliminatorias ----
// Playoff, octavos, cuartos y semifinales son a doble partido (se reutiliza
// estadoEliminatoria). La final es a partido único en sede neutral: si acaba
// en empate hay prórroga y, si persiste, penaltis.
function estadoPartidoUnico(r) {
  if (!r || r.gA === undefined || r.gB === undefined) return { fase: "sin_datos", empate: false, etTied: false };
  const gA = Number(r.gA), gB = Number(r.gB);
  if (gA !== gB) return { fase: "resuelto", ganador: gA > gB ? "A" : "B", empate: false, etTied: false };
  if (r.etA === undefined || r.etB === undefined) return { fase: "necesita_prorroga", empate: true, etTied: false };
  const eA = gA + Number(r.etA), eB = gB + Number(r.etB);
  if (eA !== eB) return { fase: "resuelto", ganador: eA > eB ? "A" : "B", empate: true, etTied: false };
  if (r.penA === undefined || r.penB === undefined || Number(r.penA) === Number(r.penB)) return { fase: "necesita_penaltis", empate: true, etTied: true };
  return { fase: "resuelto", ganador: Number(r.penA) > Number(r.penB) ? "A" : "B", empate: true, etTied: true };
}
// `fuerza` (opcional): { a, b, neutral } con los nombres (a = local salvo sede neutral). Ver generarResultadoAleatorio.
function generarFinalAleatoria(fuerza) {
  const ponderado = fuerza ? partidoUnicoPonderado(fuerza.a, fuerza.b, !!fuerza.neutral) : null;
  if (ponderado) return ponderado;
  const r = { gA: rnd5(), gB: rnd5() };
  if (r.gA === r.gB) {
    r.etA = Math.floor(Math.random() * 2); r.etB = Math.floor(Math.random() * 2);
    if (r.etA === r.etB) { r.penA = rnd5(); r.penB = r.penA === 5 ? r.penA - 1 : r.penA + 1; }
  }
  return r;
}

// ============================================================
// PONDERACIÓN POR FUERZA — solo clasificación EURO 2028 y Nations League
// (docs/borradores/diseno-ponderacion-motor.md, con los cambios aprobados por Carlos el 08/12/2026)
// Goles de Poisson independientes: λ_local = μ·exp(η/2 + β·d/2), λ_visitante = μ·exp(−η/2 − β·d/2),
// con d = (posición del visitante − posición del local) / escala, recortado a ±dMax, en el ranking
// provisional NL 2026/27 (fijo, calculado con los resultados reales). Cada marcador se trunca en nMax
// y se renormaliza. Sede neutral: η = 0. Prórroga: λ × factorProrroga (30 de 90 minutos), en la sede
// de la vuelta. Penaltis: mismo formato de marcador, ganador al 50 %.
// Las demás competiciones siguen con el motor uniforme (rnd5).
// ============================================================
const POND_CFG = { mu: 1.3, beta: 0.8, eta: 0.2, escala: 20, dMax: 3, nMax: 11, factorProrroga: 1 / 3 };
let rankingNLRealCache = null;
// Posición (1-54) de cada selección en el ranking provisional NL 2026/27 calculado con NL_RESULTADOS_REAL.
// Fijo: no cambia aunque se editen resultados en el simulador. Map vacío si la fase de liga real no está completa.
function rankingNLProvisionalReal() {
  if (rankingNLRealCache) return rankingNLRealCache;
  const grupos = [];
  for (const liga of ["A", "B", "C", "D"]) {
    for (const [gid, nombres] of Object.entries(NL_GRUPOS[liga])) {
      grupos.push({ liga, id: gid, equipos: nombres.map((nombre) => ({ nombre, rank: NL_RANK.get(nombre) })), partidos: nlFixturesGrupo(gid) });
    }
  }
  const completa = grupos.every((g) => g.partidos.every((m) => NL_RESULTADOS_REAL[m.clave]));
  rankingNLRealCache = completa
    ? new Map(eqRankingProvisional(grupos, new Map(grupos.map((g) => [g.id, clasificacionGrupoNL(g.equipos, g.partidos, NL_RESULTADOS_REAL)]))).map((e, i) => [e.nombre, i + 1]))
    : new Map();
  return rankingNLRealCache;
}
function poissonTruncada(lambda, nMax = POND_CFG.nMax) {
  const p = []; let v = Math.exp(-lambda), suma = 0;
  for (let k = 0; k <= nMax; k++) { if (k > 0) v *= lambda / k; p.push(v); suma += v; }
  return p.map((x) => x / suma);
}
function muestraPoisson(lambda) {
  const p = poissonTruncada(lambda);
  let u = Math.random();
  for (let k = 0; k < p.length; k++) { u -= p[k]; if (u < 0) return k; }
  return p.length - 1;
}
// λ de local y visitante por nombre; null si falta la posición de alguno (→ motor uniforme).
function lambdasPartido(local, visitante, neutral = false, cfg = POND_CFG) {
  const rk = rankingNLProvisionalReal();
  const pl = rk.get(local), pv = rk.get(visitante);
  if (!pl || !pv) return null;
  const d = Math.max(-cfg.dMax, Math.min(cfg.dMax, (pv - pl) / cfg.escala));
  const eta = neutral ? 0 : cfg.eta;
  return { d, local: cfg.mu * Math.exp(eta / 2 + (cfg.beta * d) / 2), visitante: cfg.mu * Math.exp(-eta / 2 - (cfg.beta * d) / 2) };
}
// Probabilidades exactas (victoria local, empate, derrota local) y goles esperados del modelo truncado.
function probabilidadesPartido(local, visitante, neutral = false, cfg = POND_CFG) {
  const l = lambdasPartido(local, visitante, neutral, cfg);
  if (!l) return null;
  const a = poissonTruncada(l.local, cfg.nMax), b = poissonTruncada(l.visitante, cfg.nMax);
  let victoria = 0, empate = 0, derrota = 0, goles = 0;
  a.forEach((pa, i) => b.forEach((pb, j) => { const q = pa * pb; if (i > j) victoria += q; else if (i === j) empate += q; else derrota += q; goles += q * (i + j); }));
  return { ...l, victoria, empate, derrota, goles };
}
// Partido de liga o de grupo: { gl, gv }. Si falta la fuerza, el motor uniforme.
function golesPartido(local, visitante) {
  const l = lambdasPartido(local, visitante);
  return l ? { gl: muestraPoisson(l.local), gv: muestraPoisson(l.visitante) } : { gl: rnd5(), gv: rnd5() };
}
function penaltisAlAzar() {
  const n = rnd5(), otro = n === 5 ? 4 : n + 1;
  return Math.random() < 0.5 ? { penA: Math.max(n, otro), penB: Math.min(n, otro) } : { penA: Math.min(n, otro), penB: Math.max(n, otro) };
}
// Eliminatoria a ida y vuelta: a juega la ida en casa, b la vuelta (y la prórroga) en casa.
function eliminatoriaPonderada(a, b) {
  const ida = lambdasPartido(a, b), vuelta = lambdasPartido(b, a);
  if (!ida || !vuelta) return null;
  const r = { idaA: muestraPoisson(ida.local), idaB: muestraPoisson(ida.visitante), vueltaB: muestraPoisson(vuelta.local), vueltaA: muestraPoisson(vuelta.visitante) };
  if (r.idaA + r.vueltaA === r.idaB + r.vueltaB) {
    r.etB = muestraPoisson(vuelta.local * POND_CFG.factorProrroga); r.etA = muestraPoisson(vuelta.visitante * POND_CFG.factorProrroga);
    if (r.etA === r.etB) Object.assign(r, penaltisAlAzar());
  }
  return r;
}
// Partido único (repesca: a en casa; Final a Cuatro: sede neutral).
function partidoUnicoPonderado(a, b, neutral) {
  const l = lambdasPartido(a, b, neutral);
  if (!l) return null;
  const r = { gA: muestraPoisson(l.local), gB: muestraPoisson(l.visitante) };
  if (r.gA === r.gB) {
    r.etA = muestraPoisson(l.local * POND_CFG.factorProrroga); r.etB = muestraPoisson(l.visitante * POND_CFG.factorProrroga);
    if (r.etA === r.etB) Object.assign(r, penaltisAlAzar());
  }
  return r;
}

// Resuelve el cuadro completo a partir del sorteo KO y los resultados.
// Sedes: en playoff y octavos el mejor clasificado juega la vuelta en casa
// (Art. 19); en cuartos y semis se aplica el mismo criterio con la posición
// de la fase liga. El lado B de cada cruce es siempre quien cierra en casa.
function resolverCuadro(ko, resKO, posiciones) {
  const pos = (e) => posiciones.get(e.nombre);
  const win2 = (id, a, b) => {
    if (!a || !b) return null;
    const est = estadoEliminatoria(resKO[id]);
    return est.fase === "resuelto" ? (est.ganador === "A" ? a : b) : null;
  };
  const g = {};
  const po = ko.po.map((t) => {
    const a = t.rival, b = t.seed;
    g[t.id] = win2(t.id, a, b);
    return { id: t.id, a, b, etiquetaA: null, etiquetaB: null, ganador: g[t.id], destino: t.destino, destinoPos: t.destinoPos };
  });
  const octavos = ko.octavos.map((t) => {
    const a = g[t.rivalRef] || null, b = t.seed;
    g[t.id] = win2(t.id, a, b);
    return { id: t.id, a, b, etiquetaA: a ? null : `Ganador ${t.rivalRef}`, etiquetaB: null, ganador: g[t.id] };
  });
  const doble = (t) => {
    let a = g[t.a] || null, b = g[t.b] || null;
    const etiquetaA = a ? null : `Ganador ${t.a}`, etiquetaB = b ? null : `Ganador ${t.b}`;
    if (a && b && pos(a) < pos(b)) [a, b] = [b, a];
    g[t.id] = win2(t.id, a, b);
    return { id: t.id, a, b, etiquetaA, etiquetaB, ganador: g[t.id] };
  };
  const cuartos = ko.cuartos.map(doble);
  const semis = ko.semis.map(doble);
  const fA = g["SF-1"] || null, fB = g["SF-2"] || null;
  const estF = fA && fB ? estadoPartidoUnico(resKO["FINAL"]) : { fase: "sin_datos" };
  const final = {
    id: "FINAL", a: fA, b: fB,
    etiquetaA: fA ? null : "Ganador SF-1", etiquetaB: fB ? null : "Ganador SF-2",
    ganador: estF.fase === "resuelto" ? (estF.ganador === "A" ? fA : fB) : null,
  };
  return { po, octavos, cuartos, semis, final, campeon: final.ganador };
}

// ---- Estado de la fase liga de una competición (compartido por las 3) ----
// sorteoReal (opcional): sorteo ya conocido (no simulado) que se precarga en
// vez de arrancar vacío, con opción de volver a él tras simular. Lo usan el
// AFC Elite (sorteo del 18/08/2026) y la Champions League (sorteo de la fase
// de liga del 27/08/2026) — UEL/UECL todavía no tienen su sorteo real cargado
// y siguen arrancando vacíos, como siempre.
function useFaseLiga(poolLiga, cfg, sorteoReal, resultadosReales) {
  const [sorteoLiga, setSorteoLiga] = useState(sorteoReal ?? null);
  const [resLiga, setResLiga] = useState(() => (sorteoReal && resultadosReales ? { ...resultadosReales } : {}));
  const [sorteoKO, setSorteoKO] = useState(null);
  const oLiga = useOrigenResultados();
  useEffect(() => {
    setSorteoLiga(sorteoReal ?? null);
    setResLiga(sorteoReal && resultadosReales ? { ...resultadosReales } : {});
    setSorteoKO(null);
    oLiga.reiniciar();
    if (sorteoReal && resultadosReales) oLiga.marcarOrigen(Object.fromEntries(Object.keys(resultadosReales).map((clave) => [clave, "real"])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolLiga, sorteoReal, resultadosReales]);
  const sortear = () => { setSorteoLiga(sortearFaseLiga(poolLiga.plazas, cfg)); setResLiga({}); setSorteoKO(null); oLiga.reiniciar(); };
  const restaurarSorteoReal = () => {
    if (!sorteoReal) return;
    setSorteoLiga(sorteoReal);
    setResLiga(resultadosReales ? { ...resultadosReales } : {});
    setSorteoKO(null);
    oLiga.reiniciar();
    if (resultadosReales) oLiga.marcarOrigen(Object.fromEntries(Object.keys(resultadosReales).map((clave) => [clave, "real"])));
  };
  const esSorteoReal = sorteoReal ? sorteoLiga === sorteoReal : false;
  const cambiarResultado = (clave, campo, raw) => {
    const v = validar(raw);
    if (v === "INVALIDO") return;
    setResLiga((p) => ({ ...p, [clave]: { ...p[clave], [campo]: v } }));
    oLiga.marcarEditado(clave);
    setSorteoKO(null);
  };
  const reiniciarPartido = (clave) => { setResLiga((p) => { const n = { ...p }; delete n[clave]; return n; }); oLiga.marcarEditado(clave); setSorteoKO(null); };
  const restaurarPartido = (clave) => {
    if (!resultadosReales || !(clave in resultadosReales)) return;
    setResLiga((p) => ({ ...p, [clave]: { ...resultadosReales[clave] } }));
    oLiga.restaurar(clave, "real");
    setSorteoKO(null);
  };
  const simularJornada = (j) => {
    if (!sorteoLiga || sorteoLiga.error) return;
    setResLiga((p) => {
      const n = { ...p };
      sorteoLiga.partidos.filter((m) => m.jornada === j && !oLiga.tieneBaseReal(m.clave)).forEach((m) => { n[m.clave] = { gl: rnd5(), gv: rnd5() }; });
      return n;
    });
    setSorteoKO(null);
  };
  const intercambiar = (claveA, claveB) => {
    if (!sorteoLiga || sorteoLiga.error) return;
    const nuevo = aplicarIntercambio(sorteoLiga, claveA, claveB);
    if (!nuevo) return;
    setSorteoLiga(nuevo);
    setResLiga((p) => { const n = { ...p }; delete n[claveA]; delete n[claveB]; return n; });
    oLiga.invalidar([claveA, claveB]);
    setSorteoKO(null);
  };
  const clasificacion = useMemo(
    () => (sorteoLiga && !sorteoLiga.error ? clasificacionFaseLiga(sorteoLiga.bombos.flat(), sorteoLiga.partidos, resLiga) : null),
    [sorteoLiga, resLiga]
  );
  const clasificacionHasta = (j) =>
    sorteoLiga && !sorteoLiga.error ? clasificacionFaseLiga(sorteoLiga.bombos.flat(), sorteoLiga.partidos, resLiga, j) : null;
  const completa = useMemo(
    () => !!(sorteoLiga && !sorteoLiga.error && sorteoLiga.partidos.every((m) => { const r = resLiga[m.clave]; return r && r.gl !== undefined && r.gv !== undefined; })),
    [sorteoLiga, resLiga]
  );
  const jugados = useMemo(
    () => (sorteoLiga && !sorteoLiga.error ? sorteoLiga.partidos.filter((m) => { const r = resLiga[m.clave]; return r && r.gl !== undefined && r.gv !== undefined; }).length : 0),
    [sorteoLiga, resLiga]
  );
  const sortearKO = () => { if (completa && clasificacion) { setSorteoKO(sortearEliminatorias(clasificacion)); setResKO({}); } };
  const [resKO, setResKO] = useState({});
  const cambiarKO = (id, campo, raw) => {
    const v = validar(raw);
    if (v === "INVALIDO") return;
    setResKO((p) => ({ ...p, [id]: { ...p[id], [campo]: v } }));
  };
  const reiniciarKO = (id) => setResKO((p) => { const n = { ...p }; delete n[id]; return n; });
  const posiciones = useMemo(() => (clasificacion ? new Map(clasificacion.map((f, i) => [f.equipo.nombre, i + 1])) : null), [clasificacion]);
  const cuadro = useMemo(() => (sorteoKO && posiciones ? resolverCuadro(sorteoKO, resKO, posiciones) : null), [sorteoKO, resKO, posiciones]);
  const simularRondaKO = (items) => {
    // solo rellena cruces con ambos equipos ya definidos
    setResKO((p) => {
      const n = { ...p };
      items.filter((t) => t.a && t.b).forEach((t) => { n[t.id] = t.id === "FINAL" ? generarFinalAleatoria() : generarResultadoAleatorio(); });
      return n;
    });
  };
  // Toda la fase de liga (todas las jornadas): vuelve a simular todo lo que no es un resultado real.
  const simularFase = () => {
    if (!sorteoLiga || sorteoLiga.error) return;
    setResLiga((p) => {
      const n = { ...p };
      sorteoLiga.partidos.filter((m) => !oLiga.tieneBaseReal(m.clave)).forEach((m) => { n[m.clave] = { gl: rnd5(), gv: rnd5() }; });
      return n;
    });
    setSorteoKO(null);
  };
  // Restaurar la fase de liga: sorteo y resultados reales (sin sorteo real, sin sortear) y sin eliminatorias.
  const restaurarFase = () => {
    if (sorteoReal) restaurarSorteoReal();
    else { setSorteoLiga(null); setResLiga({}); setSorteoKO(null); oLiga.reiniciar(); }
    setResKO({});
  };
  // Todas las eliminatorias de una vez, ronda a ronda sobre el cuadro ya sorteado.
  const simularKO = () => {
    if (!sorteoKO || !posiciones) return;
    const r = {};
    ["po", "octavos", "cuartos", "semis", "final"].forEach((ronda) => {
      const c = resolverCuadro(sorteoKO, r, posiciones);
      (ronda === "final" ? [c.final] : c[ronda]).filter((t) => t.a && t.b).forEach((t) => { r[t.id] = t.id === "FINAL" ? generarFinalAleatoria() : generarResultadoAleatorio(); });
    });
    setResKO(r);
  };
  // Restaurar las eliminatorias: aún no se han sorteado en la realidad, así que vuelven a estar sin sortear.
  const restaurarKO = () => { setSorteoKO(null); setResKO({}); };
  return {
    simularFase, restaurarFase, simularKO, restaurarKO,
    sorteoLiga, resLiga, sorteoKO, sortear, cambiarResultado, reiniciarPartido, simularJornada, intercambiar, clasificacion, clasificacionHasta, completa, jugados, sortearKO, resKO, cambiarKO, reiniciarKO, posiciones, cuadro, simularRondaKO, restaurarSorteoReal: sorteoReal ? restaurarSorteoReal : undefined, esSorteoReal,
    origenLiga: oLiga.origen, bloqueadoPartido: oLiga.esBloqueado, desbloquearPartido: oLiga.desbloquear, restaurarPartido: resultadosReales ? restaurarPartido : undefined,
  };
}

// Calendario individual: para cada equipo, sus rivales ordenados por bombo.
function fixturesFaseLiga(sorteo) {
  const map = new Map();
  sorteo.bombos.flat().forEach((e) => map.set(e.nombre, { equipo: e, rivales: [] }));
  sorteo.partidos.forEach((m) => {
    map.get(m.local.nombre).rivales.push({ rival: m.visitante, casa: true, bombo: m.bomboVisitante });
    map.get(m.visitante.nombre).rivales.push({ rival: m.local, casa: false, bombo: m.bomboLocal });
  });
  map.forEach((v) => v.rivales.sort((a, b) => a.bombo - b.bombo || (a.casa === b.casa ? 0 : a.casa ? -1 : 1)));
  return map;
}

// ============================================================
// LÓGICA — AFC CHAMPIONS LEAGUE ELITE (Capa 1: solo fase de liga)
// Dos regiones independientes, cada una con su propio useFaseLiga. Sin cadena
// useChampions→useEuropa→useConference: el AFC Elite es una única competición,
// no hay descenso entre competiciones que enlazar.
// ============================================================
const AFC_POOL_OESTE = { plazas: AFC_OESTE, error: null };
const AFC_POOL_ESTE = { plazas: AFC_ESTE, error: null };
// El sorteo del 18/08/2026 ya se produjo — se precarga en vez de arrancar
// vacío. Se calcula una sola vez (constante de módulo) para que la referencia
// sea estable entre renders: useFaseLiga la usa para saber si el usuario sigue
// en el sorteo real o se ha desviado a uno simulado.
// Resultados reales de la fase de liga AFC Champions League Elite 2026/27 (jugados hasta el 08/12/2026). Fuente: página de la fase de liga de
// Wikipedia (en.wikipedia.org), leída el 18/12/2026, porque the-afc.com no se pudo leer desde la sesión (🟡: pendiente de contrastar con the-afc.com).
// Clave `local|visitante` con los nombres del código; MDn = jornada de la AFC (no coincide con el reparto de jornadas del simulador).
// Oeste: 47 de 64 (jornadas 1, 2, 4, 5 y 6 completas y 7 de 8 de la 3.ª; Al-Nassr–Al-Wasl, aplazado al 27/12, sin jugar).
const AFC_RESULTADOS_OESTE_REAL = {
  "Neftchi|Al-Quwa Al-Jawiya": { gl: 1, gv: 0 }, // MD1
  "Shabab Al-Ahli|Tractor": { gl: 1, gv: 0 }, // MD1
  "Al-Shamal|Al-Ittihad": { gl: 1, gv: 1 }, // MD1
  "Al-Ahli|Pakhtakor": { gl: 1, gv: 1 }, // MD1
  "Esteghlal|Al-Sadd": { gl: 3, gv: 0 }, // MD1
  "Al-Qadisiyah|Al-Wasl": { gl: 2, gv: 1 }, // MD1
  "Al-Ain|Al-Nassr": { gl: 4, gv: 0 }, // MD1
  "Al-Hilal|Al-Gharafa": { gl: 2, gv: 1 }, // MD1
  "Pakhtakor|Al-Qadisiyah": { gl: 1, gv: 1 }, // MD2
  "Tractor|Al-Shamal": { gl: 0, gv: 0 }, // MD2
  "Al-Wasl|Al-Ahli": { gl: 1, gv: 3 }, // MD2
  "Al-Quwa Al-Jawiya|Al-Ain": { gl: 1, gv: 4 }, // MD2
  "Al-Gharafa|Esteghlal": { gl: 1, gv: 2 }, // MD2
  "Al-Nassr|Neftchi": { gl: 3, gv: 1 }, // MD2
  "Al-Sadd|Al-Hilal": { gl: 0, gv: 2 }, // MD2
  "Al-Ittihad|Shabab Al-Ahli": { gl: 1, gv: 2 }, // MD2
  "Neftchi|Al-Ittihad": { gl: 1, gv: 2 }, // MD3
  "Al-Ahli|Al-Gharafa": { gl: 2, gv: 1 }, // MD3
  "Al-Ain|Tractor": { gl: 2, gv: 1 }, // MD3
  "Al-Quwa Al-Jawiya|Pakhtakor": { gl: 1, gv: 0 }, // MD3
  "Al-Qadisiyah|Al-Sadd": { gl: 1, gv: 1 }, // MD3
  "Shabab Al-Ahli|Esteghlal": { gl: 2, gv: 0 }, // MD3
  "Al-Shamal|Al-Hilal": { gl: 3, gv: 1 }, // MD3
  "Pakhtakor|Al-Nassr": { gl: 2, gv: 6 }, // MD4
  "Tractor|Neftchi": { gl: 2, gv: 2 }, // MD4
  "Al-Wasl|Al-Quwa Al-Jawiya": { gl: 4, gv: 3 }, // MD4
  "Al-Sadd|Al-Ahli": { gl: 0, gv: 0 }, // MD4
  "Al-Ittihad|Al-Ain": { gl: 1, gv: 4 }, // MD4
  "Al-Gharafa|Al-Qadisiyah": { gl: 0, gv: 5 }, // MD4
  "Esteghlal|Al-Shamal": { gl: 1, gv: 0 }, // MD4
  "Al-Hilal|Shabab Al-Ahli": { gl: 2, gv: 0 }, // MD4
  "Neftchi|Al-Hilal": { gl: 2, gv: 2 }, // MD5
  "Al-Ain|Esteghlal": { gl: 1, gv: 1 }, // MD5
  "Tractor|Al-Wasl": { gl: 1, gv: 5 }, // MD5
  "Al-Shamal|Al-Ahli": { gl: 3, gv: 2 }, // MD5
  "Al-Ittihad|Pakhtakor": { gl: 2, gv: 0 }, // MD5
  "Al-Quwa Al-Jawiya|Al-Gharafa": { gl: 2, gv: 1 }, // MD5
  "Shabab Al-Ahli|Al-Qadisiyah": { gl: 1, gv: 5 }, // MD5
  "Al-Nassr|Al-Sadd": { gl: 2, gv: 1 }, // MD5
  "Pakhtakor|Tractor": { gl: 3, gv: 2 }, // MD6
  "Al-Wasl|Al-Ittihad": { gl: 4, gv: 2 }, // MD6
  "Al-Qadisiyah|Al-Shamal": { gl: 3, gv: 2 }, // MD6
  "Esteghlal|Neftchi": { gl: 1, gv: 1 }, // MD6
  "Al-Hilal|Al-Ain": { gl: 1, gv: 0 }, // MD6
  "Al-Sadd|Al-Quwa Al-Jawiya": { gl: 6, gv: 1 }, // MD6
  "Al-Gharafa|Al-Nassr": { gl: 1, gv: 3 }, // MD6
  "Al-Ahli|Shabab Al-Ahli": { gl: 4, gv: 0 }, // MD6
};
// Este: 48 de 64 (jornadas 1 a 6 completas).
const AFC_RESULTADOS_ESTE_REAL = {
  "Kashima Antlers|Newcastle United Jets": { gl: 7, gv: 1 }, // MD1
  "Daejeon Hana Citizen|Kyoto Sanga": { gl: 1, gv: 0 }, // MD1
  "Gamba Osaka|Cong An Ha Noi": { gl: 4, gv: 1 }, // MD1
  "Ratchaburi|Shanghai Port": { gl: 4, gv: 6 }, // MD1
  "Johor Darul Takzim|Buriram United": { gl: 1, gv: 1 }, // MD1
  "Beijing Guoan|Pohang Steelers": { gl: 3, gv: 1 }, // MD1
  "Jeonbuk Hyundai Motors|Kashiwa Reysol": { gl: 2, gv: 1 }, // MD1
  "Port|Vissel Kobe": { gl: 1, gv: 2 }, // MD1
  "Newcastle United Jets|Gamba Osaka": { gl: 1, gv: 3 }, // MD2
  "Kyoto Sanga|Ratchaburi": { gl: 1, gv: 0 }, // MD2
  "Pohang Steelers|Johor Darul Takzim": { gl: 0, gv: 2 }, // MD2
  "Shanghai Port|Daejeon Hana Citizen": { gl: 1, gv: 1 }, // MD2
  "Buriram United|Beijing Guoan": { gl: 0, gv: 1 }, // MD2
  "Cong An Ha Noi|Kashima Antlers": { gl: 0, gv: 1 }, // MD2
  "Vissel Kobe|Jeonbuk Hyundai Motors": { gl: 2, gv: 0 }, // MD2
  "Kashiwa Reysol|Port": { gl: 5, gv: 1 }, // MD2
  "Shanghai Port|Cong An Ha Noi": { gl: 2, gv: 3 }, // MD3
  "Johor Darul Takzim|Port": { gl: 3, gv: 0 }, // MD3
  "Daejeon Hana Citizen|Vissel Kobe": { gl: 0, gv: 1 }, // MD3
  "Kyoto Sanga|Newcastle United Jets": { gl: 5, gv: 2 }, // MD3
  "Beijing Guoan|Jeonbuk Hyundai Motors": { gl: 2, gv: 2 }, // MD3
  "Ratchaburi|Kashiwa Reysol": { gl: 0, gv: 0 }, // MD3
  "Kashima Antlers|Pohang Steelers": { gl: 3, gv: 0 }, // MD3
  "Gamba Osaka|Buriram United": { gl: 1, gv: 1 }, // MD3
  "Newcastle United Jets|Shanghai Port": { gl: 2, gv: 4 }, // MD4
  "Jeonbuk Hyundai Motors|Johor Darul Takzim": { gl: 2, gv: 0 }, // MD4
  "Vissel Kobe|Ratchaburi": { gl: 3, gv: 2 }, // MD4
  "Kashiwa Reysol|Daejeon Hana Citizen": { gl: 2, gv: 0 }, // MD4
  "Port|Beijing Guoan": { gl: 7, gv: 4 }, // MD4
  "Cong An Ha Noi|Kyoto Sanga": { gl: 0, gv: 0 }, // MD4
  "Pohang Steelers|Gamba Osaka": { gl: 3, gv: 3 }, // MD4
  "Buriram United|Kashima Antlers": { gl: 0, gv: 0 }, // MD4
  "Newcastle United Jets|Kashiwa Reysol": { gl: 1, gv: 2 }, // MD5
  "Daejeon Hana Citizen|Beijing Guoan": { gl: 3, gv: 2 }, // MD5
  "Kyoto Sanga|Pohang Steelers": { gl: 1, gv: 0 }, // MD5
  "Shanghai Port|Buriram United": { gl: 3, gv: 1 }, // MD5
  "Ratchaburi|Johor Darul Takzim": { gl: 1, gv: 1 }, // MD5
  "Cong An Ha Noi|Vissel Kobe": { gl: 3, gv: 1 }, // MD5
  "Kashima Antlers|Jeonbuk Hyundai Motors": { gl: 3, gv: 0 }, // MD5
  "Gamba Osaka|Port": { gl: 2, gv: 0 }, // MD5
  "Vissel Kobe|Newcastle United Jets": { gl: 1, gv: 0 }, // MD6
  "Kashiwa Reysol|Cong An Ha Noi": { gl: 5, gv: 0 }, // MD6
  "Pohang Steelers|Shanghai Port": { gl: 2, gv: 1 }, // MD6
  "Johor Darul Takzim|Daejeon Hana Citizen": { gl: 3, gv: 1 }, // MD6
  "Beijing Guoan|Ratchaburi": { gl: 0, gv: 1 }, // MD6
  "Buriram United|Kyoto Sanga": { gl: 1, gv: 0 }, // MD6
  "Jeonbuk Hyundai Motors|Gamba Osaka": { gl: 1, gv: 0 }, // MD6
  "Port|Kashima Antlers": { gl: 1, gv: 1 }, // MD6
};
const AFC_SORTEO_REAL_OESTE = sorteoRealFaseLigaAFC(AFC_OESTE, FL_CFG_AFC);
const AFC_SORTEO_REAL_ESTE = sorteoRealFaseLigaAFC(AFC_ESTE, FL_CFG_AFC);
function useAFCChampionsElite() {
  const oeste = useFaseLiga(AFC_POOL_OESTE, FL_CFG_AFC, AFC_SORTEO_REAL_OESTE, AFC_RESULTADOS_OESTE_REAL);
  const este = useFaseLiga(AFC_POOL_ESTE, FL_CFG_AFC, AFC_SORTEO_REAL_ESTE, AFC_RESULTADOS_ESTE_REAL);
  // Toda la competición = las fases de liga de las dos regiones (las eliminatorias aún no están en el simulador).
  const restaurarCompeticion = () => { oeste.restaurarFase(); este.restaurarFase(); };
  const iniciarCadena = useSimularEnCadena(() => {
    const pendiente = [oeste, este].find((l) => l.sorteoLiga && !l.sorteoLiga.error && !l.completa);
    if (!pendiente) return false;
    pendiente.simularFase();
    return true;
  });
  return { oeste, este, restaurarCompeticion, simularCompeticion: () => { restaurarCompeticion(); iniciarCadena(); } };
}

// ============================================================
// LÓGICA — CHAMPIONS LEAGUE
// ============================================================
// Lleva el origen de cada resultado de una ronda: undefined (introducido/simulado
// a mano, comportamiento de siempre), "real" (viene del dataset, bloqueado hasta
// que se pulse "Modificar") o "editado" (era real y el usuario lo ha cambiado).
// Se instancia una vez por ronda con datos reales (R1 y R2 de cada competición).
function useOrigenResultados() {
  const [origen, setOrigen] = useState({});
  const [desbloqueados, setDesbloqueados] = useState(() => new Set());
  // mapa: { id: "real" | "real-incompleto" }
  const marcarOrigen = (mapa) => setOrigen((p) => ({ ...p, ...mapa }));
  const desbloquear = (id) => setDesbloqueados((p) => new Set(p).add(id));
  const marcarEditado = (id) => {
    setOrigen((p) => (p[id] === "real" ? { ...p, [id]: "editado" } : p));
    setDesbloqueados((p) => { if (!p.has(id)) return p; const n = new Set(p); n.delete(id); return n; });
  };
  // Un cruce "real-incompleto" (ida real sin vuelta, o agregado real sin
  // desglose) puede pasar a estar resuelto en cuanto el usuario termina de
  // rellenarlo — sube a "real" para que se vea como cualquier otro confirmado,
  // en vez de seguir avisando de que falta un dato que ya no falta.
  const revisarCompletado = (id, resultado) => {
    setOrigen((p) => (p[id] === "real-incompleto" && estadoEliminatoria(resultado).fase === "resuelto" ? { ...p, [id]: "real" } : p));
  };
  const restaurar = (id, estado) => {
    setOrigen((p) => ({ ...p, [id]: estado }));
    setDesbloqueados((p) => { if (!p.has(id)) return p; const n = new Set(p); n.delete(id); return n; });
  };
  // Igual que restaurar pero para varios cruces a la vez (botón "Restaurar todos").
  const restaurarTodos = (mapa) => {
    setOrigen((p) => ({ ...p, ...mapa }));
    const ids = Object.keys(mapa);
    setDesbloqueados((p) => { if (!ids.some((id) => p.has(id))) return p; const n = new Set(p); ids.forEach((id) => n.delete(id)); return n; });
  };
  // Un sorteo nuevo (manual o simulado) reutiliza los mismos ids (R3-CP-1...)
  // para cruces que ya no son los mismos equipos — hay que olvidar por completo
  // el seguimiento anterior, o un cruce nuevo heredaría el badge "Confirmado"
  // de un cruce real que ya no tiene nada que ver.
  const reiniciar = () => { setOrigen({}); setDesbloqueados(new Set()); };
  // Cuando un cambio en una ronda anterior hace que un cruce ya no corresponda
  // al cruce real (cambia quién avanza de ruta), el resultado precargado deja
  // de ser válido: se retira del seguimiento (vuelve a comportarse como un
  // resultado normal, sin badge ni bloqueo — solo se puede simular/introducir).
  const invalidar = (ids) => {
    if (!ids.length) return;
    setOrigen((p) => { const n = { ...p }; let cambio = false; ids.forEach((id) => { if (id in n) { delete n[id]; cambio = true; } }); return cambio ? n : p; });
    setDesbloqueados((p) => { if (!ids.some((id) => p.has(id))) return p; const n = new Set(p); ids.forEach((id) => n.delete(id)); return n; });
  };
  const esBloqueado = (id) => origen[id] === "real" && !desbloqueados.has(id);
  const tieneBaseReal = (id) => origen[id] === "real" || origen[id] === "real-incompleto";
  return { origen, marcarOrigen, marcarEditado, revisarCompletado, desbloquear, restaurar, restaurarTodos, reiniciar, invalidar, esBloqueado, tieneBaseReal };
}

// "Simular toda la competición": tras restaurarla, cada render (con el estado derivado ya recalculado) completa
// la primera fase pendiente; `siguientePaso` hace una acción y devuelve true, o false cuando no queda nada que
// simular. Si el efecto de otro hook deshace un paso, el siguiente render lo vuelve a hacer. Tope contra bucles.
// Va al final de cada hook de competición, para que sus efectos corran después de los del resto del hook.
function useSimularEnCadena(siguientePaso) {
  const [tick, setTick] = useState(0); // 0 = parado
  const pasos = useRef(0);
  useEffect(() => {
    if (!tick) return;
    if (pasos.current++ >= 300 || !siguientePaso()) { setTick(0); return; }
    setTick((t) => t + 1);
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return () => { pasos.current = 0; setTick(1); };
}

// Simular / restaurar toda una competición UEFA de clubes: rondas previas, sorteos, fase de liga y eliminatorias.
// Restaurar deja solo lo real (resultados reales de cada ronda, sorteos reales y la fase de liga real). Simular
// restaura y luego completa en cadena lo que falta; un sorteo sin sorteo real se simula, pero antes se espera un
// render por si el efecto que carga el sorteo real lo pone.
function useCompeticionClubes(h) {
  const esperas = useRef({});
  const esperar = (clave) => { if (esperas.current[clave]) return false; esperas.current[clave] = true; return true; };
  const origenes = (real) => Object.fromEntries(Object.keys(real ?? {}).map((id) => [id, estadoOrigenReal(real[id])]));
  const restaurarCompeticion = () => {
    h.setResR1({ ...(h.realR1 ?? {}) }); h.oR1.reiniciar(); h.oR1.marcarOrigen(origenes(h.realR1));
    h.setResR2({ ...(h.realR2 ?? {}) }); h.oR2.reiniciar(); h.oR2.marcarOrigen(origenes(h.realR2));
    if (h.sorteoRealR3) h.restaurarSorteoR3(); else { h.setSorteoR3(null); h.setResR3({}); h.oR3.reiniciar(); }
    if (h.sorteoRealPO) h.restaurarSorteoPO(); else { h.setSorteoPO(null); h.setResPO({}); h.oPO.reiniciar(); }
    h.liga.restaurarFase();
  };
  const { liga } = h;
  const iniciarCadena = useSimularEnCadena(() => {
    if (!h.datosReales) return false;
    if (!h.ronda1.every((t) => estadoEliminatoria(h.resR1[t.id]).fase === "resuelto")) { h.rellenarR1(); return true; }
    if (!h.r2Completa) { h.rellenarR2(); return true; }
    if (!h.sorteoR3) { if (!esperar("R3")) h.simularR3(); return true; }
    if (h.sorteoR3.error) return false;
    if (!h.r3Completa) { h.rellenarR3(); return true; }
    if (!h.sorteoPO) { if (!esperar("PO")) h.simularPlayoff(); return true; }
    if (h.sorteoPO.error) return false;
    if (!h.clasificados) { h.rellenarPO(); return true; }
    if (!liga.sorteoLiga) { if (!esperar("liga")) liga.sortear(); return true; }
    if (liga.sorteoLiga.error) return false;
    if (!liga.completa) { liga.simularFase(); return true; }
    if (!liga.sorteoKO) { liga.sortearKO(); return true; }
    if (!liga.cuadro?.campeon) { liga.simularKO(); return true; }
    return false;
  });
  return { restaurarCompeticion, simularCompeticion: () => { esperas.current = {}; restaurarCompeticion(); iniciarCadena(); } };
}

function useChampions(datosReales) {
  const [coefs] = useState(CL_COEFS_INICIALES);
  const [resR1, setResR1] = useState({});
  const [resR2, setResR2] = useState({});
  const [realR1, setRealR1] = useState(null); // resultado real "congelado" de Q1, para poder restaurarlo y para detectar cascadas
  const [realR2, setRealR2] = useState(null);
  const [realR3, setRealR3] = useState(null);
  const [realPO, setRealPO] = useState(null);
  const [sorteoRealR3, setSorteoRealR3] = useState(null); // sorteo real "congelado" de Ronda 3, para poder restaurarlo tras un sorteo alternativo
  const [sorteoRealPO, setSorteoRealPO] = useState(null);
  const oR1 = useOrigenResultados();
  const oR2 = useOrigenResultados();
  const oR3 = useOrigenResultados();
  const oPO = useOrigenResultados();

  // Precarga Q1/Q2 con los resultados reales del dataset estático (bracket fijo,
  // coincide siempre con el emparejamiento real — ver src/datosReales.js). No
  // toca nada si el usuario ya ha introducido algo.
  const precargadoRef = useRef(false);
  useEffect(() => {
    if (!datosReales || precargadoRef.current) return;
    precargadoRef.current = true;
    if (Object.keys(resR1).length === 0) {
      const pre = precargarRonda(datosReales, "UCL", "Q1", CL_RONDA1);
      setResR1(pre); setRealR1(pre);
      oR1.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
    }
    if (Object.keys(resR2).length === 0) {
      const cruces = CL_RONDA2.map((t) => {
        const a = t.aRef.startsWith("R1-") ? ganadorRealR1(datosReales, "UCL", CL_RONDA1.find((r) => r.id === t.aRef)) : t.aRef;
        const b = t.bRef.startsWith("R1-") ? ganadorRealR1(datosReales, "UCL", CL_RONDA1.find((r) => r.id === t.bRef)) : t.bRef;
        return a && b ? { id: t.id, a, b } : null;
      }).filter(Boolean);
      const pre = precargarRonda(datosReales, "UCL", "Q2", cruces);
      setResR2(pre); setRealR2(pre);
      oR2.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
    }
  }, [datosReales]);

  // Si una edición en Q1 cambia quién gana un cruce, cualquier resultado real de
  // Q2 que dependiera de ese cruce deja de aplicar (se retira). Si luego se
  // restaura Q1 y vuelve a coincidir con lo real, el cruce de Q2 se recupera —
  // siempre que el usuario no haya introducido ya algo suyo en su lugar.
  useEffect(() => {
    if (!datosReales) return;
    const { invalidos, revalidos } = calcularCascadaR2(
      CL_RONDA2, "R1-", datosReales, "UCL", resR1, (ref) => CL_RONDA1.find((r) => r.id === ref), oR2.origen, resR2, realR2
    );
    if (invalidos.length) {
      setResR2((p) => { const n = { ...p }; invalidos.forEach((id) => delete n[id]); return n; });
      oR2.invalidar(invalidos);
    }
    if (revalidos.length) {
      setResR2((p) => { const n = { ...p }; revalidos.forEach((id) => { n[id] = realR2[id]; }); return n; });
      oR2.marcarOrigen(Object.fromEntries(revalidos.map((id) => [id, estadoOrigenReal(realR2[id])])));
    }
  }, [resR1, oR2.origen, datosReales, realR2, resR2]);

  const [sorteoR3, setSorteoR3] = useState(null);
  const [resR3, setResR3] = useState({});
  const [sorteoPO, setSorteoPO] = useState(null);
  const [resPO, setResPO] = useState({});

  const changeR1 = (id, field, value) => { const nuevo = { ...resR1[id], [field]: value }; setResR1((p) => ({ ...p, [id]: nuevo })); oR1.marcarEditado(id); oR1.revisarCompletado(id, nuevo); };
  const changeR2 = (id, field, value) => { const nuevo = { ...resR2[id], [field]: value }; setResR2((p) => ({ ...p, [id]: nuevo })); oR2.marcarEditado(id); oR2.revisarCompletado(id, nuevo); };
  const changeR3 = (id, field, value) => { const nuevo = { ...resR3[id], [field]: value }; setResR3((p) => ({ ...p, [id]: nuevo })); oR3.marcarEditado(id); oR3.revisarCompletado(id, nuevo); };
  const changePO = (id, field, value) => { const nuevo = { ...resPO[id], [field]: value }; setResPO((p) => ({ ...p, [id]: nuevo })); oPO.marcarEditado(id); oPO.revisarCompletado(id, nuevo); };
  const resetR1 = (id) => setResR1((p) => { const n = { ...p }; delete n[id]; return n; });
  const resetR2 = (id) => setResR2((p) => { const n = { ...p }; delete n[id]; return n; });
  const restaurarR1 = (id) => { if (realR1 && id in realR1) { setResR1((p) => ({ ...p, [id]: realR1[id] })); oR1.restaurar(id, estadoOrigenReal(realR1[id])); } };
  const restaurarR2 = (id) => { if (realR2 && id in realR2) { setResR2((p) => ({ ...p, [id]: realR2[id] })); oR2.restaurar(id, estadoOrigenReal(realR2[id])); } };
  const divergentesR1 = useMemo(() => idsDivergentesDeReal(realR1, resR1, oR1.origen), [realR1, resR1, oR1.origen]);
  const divergentesR2 = useMemo(() => idsDivergentesDeReal(realR2, resR2, oR2.origen), [realR2, resR2, oR2.origen]);
  const restaurarTodoR1 = () => {
    if (!divergentesR1.length) return;
    setResR1((p) => { const n = { ...p }; divergentesR1.forEach((id) => { n[id] = realR1[id]; }); return n; });
    oR1.restaurarTodos(Object.fromEntries(divergentesR1.map((id) => [id, estadoOrigenReal(realR1[id])])));
  };
  const restaurarTodoR2 = () => {
    if (!divergentesR2.length) return;
    setResR2((p) => { const n = { ...p }; divergentesR2.forEach((id) => { n[id] = realR2[id]; }); return n; });
    oR2.restaurarTodos(Object.fromEntries(divergentesR2.map((id) => [id, estadoOrigenReal(realR2[id])])));
  };
  const resetR3 = (id) => setResR3((p) => { const n = { ...p }; delete n[id]; return n; });
  const resetPO = (id) => setResPO((p) => { const n = { ...p }; delete n[id]; return n; });

  const allTeams = useMemo(() => {
    const set = new Set();
    CL_RONDA1.forEach((r) => { set.add(r.a); set.add(r.b); });
    CL_RONDA2.forEach((r) => { if (!r.aRef.startsWith("R1-")) set.add(r.aRef); if (!r.bRef.startsWith("R1-")) set.add(r.bRef); });
    CL_NUEVOS_R3.forEach((e) => set.add(e.nombre));
    CL_NUEVOS_PO.forEach((e) => set.add(e.nombre));
    return Array.from(set).sort((a, b) => (coefs[b] ?? -1) - (coefs[a] ?? -1));
  }, [coefs]);

  const resolverR1 = (tieId) => {
    const tie = CL_RONDA1.find((t) => t.id === tieId);
    if (!tie) return null;
    const est = estadoEliminatoria(resR1[tieId]);
    if (est.fase === "resuelto") {
      const nombre = est.ganador === "A" ? tie.a : tie.b;
      const perdedor = est.ganador === "A" ? tie.b : tie.a;
      const pais = est.ganador === "A" ? tie.paisA : tie.paisB;
      const paisPerdedor = est.ganador === "A" ? tie.paisB : tie.paisA;
      return { nombre, pais, coef: coefs[nombre], esReal: true, perdedor, paisPerdedor };
    }
    return { esReal: false };
  };
  const resolverLadoR2 = (ref, paisFijo) => {
    if (ref.startsWith("R1-")) {
      const r = resolverR1(ref);
      if (!r || !r.esReal) return { texto: `Ganador ${ref} (pendiente)`, coef: undefined, esReal: false };
      return { texto: `${r.nombre} (${r.pais})`, nombreBase: r.nombre, pais: r.pais, coef: r.coef, esReal: true };
    }
    return { texto: `${ref} (${paisFijo})`, nombreBase: ref, pais: paisFijo, coef: coefs[ref], esReal: true };
  };
  const resolverR2 = (tieId) => {
    const tie = CL_RONDA2.find((t) => t.id === tieId);
    if (!tie) return null;
    const ladoA = resolverLadoR2(tie.aRef, tie.paisA), ladoB = resolverLadoR2(tie.bRef, tie.paisB);
    if (!ladoA.esReal || !ladoB.esReal) return null;
    const est = estadoEliminatoria(resR2[tieId]);
    if (est.fase !== "resuelto") return null;
    const g = est.ganador === "A" ? ladoA : ladoB;
    const p = est.ganador === "A" ? ladoB : ladoA;
    return { nombre: g.nombreBase, pais: g.pais, coef: g.coef, perdedorNombre: p.nombreBase, perdedorPais: p.pais };
  };
  const resolverGenerico = (cruces, resultados, tieId) => {
    const tie = cruces.find((t) => t.id === tieId);
    if (!tie) return null;
    const est = estadoEliminatoria(resultados[tieId]);
    if (est.fase !== "resuelto") return null;
    return { ganador: est.ganador === "A" ? tie.cabeza : tie.rival, perdedor: est.ganador === "A" ? tie.rival : tie.cabeza };
  };

  const r2Completa = useMemo(() => CL_RONDA2.every((t) => {
    const ladoA = resolverLadoR2(t.aRef, t.paisA), ladoB = resolverLadoR2(t.bRef, t.paisB);
    return ladoA.esReal && ladoB.esReal && estadoEliminatoria(resR2[t.id]).fase === "resuelto";
  }), [resR1, resR2, coefs]);

  const poolsR3 = () => ({
    Campeones: CL_RONDA2.filter((t) => t.ruta === "Campeones").map((t) => resolverR2(t.id)).filter(Boolean), // 0 nuevos en Ruta Campeones
    Liga: [...CL_RONDA2.filter((t) => t.ruta === "Liga").map((t) => resolverR2(t.id)).filter(Boolean), ...CL_NUEVOS_R3.map((e) => ({ nombre: e.nombre, pais: e.pais, coef: e.coef }))],
  });
  const confirmarR3 = (crucesPorRuta, bloqueo = false) => {
    const cruces = [
      ...crucesPorRuta.Campeones.map((c, i) => ({ id: `R3-CP-${i + 1}`, ruta: "Campeones", cabeza: c.cabeza, rival: c.rival })),
      ...crucesPorRuta.Liga.map((c, i) => ({ id: `R3-LP-${i + 1}`, ruta: "Liga", cabeza: c.cabeza, rival: c.rival })),
    ];
    setSorteoR3({ cruces, bloqueo });
    setResR3({}); setSorteoPO(null); setResPO({});
    oR3.reiniciar(); oPO.reiniciar();
  };
  const simularR3 = () => {
    const { Campeones, Liga } = poolsR3();
    const resCP = sortear(Campeones), resLP = sortear(Liga);
    if (resCP.error || resLP.error) { setSorteoR3({ error: `Ruta Campeones: ${resCP.error || "OK"} · Ruta Liga: ${resLP.error || "OK"}` }); return; }
    confirmarR3({ Campeones: resCP.cruces, Liga: resLP.cruces }, resCP.bloqueo || resLP.bloqueo);
  };
  const r3Completa = useMemo(() => sorteoR3 && !sorteoR3.error && sorteoR3.cruces.every((t) => estadoEliminatoria(resR3[t.id]).fase === "resuelto"), [sorteoR3, resR3]);

  const poolsPO = () => {
    if (!sorteoR3 || sorteoR3.error) return { Campeones: [], Liga: [] };
    const g = sorteoR3.cruces.map((t) => { const r = resolverGenerico(sorteoR3.cruces, resR3, t.id); return r ? { ...r.ganador, ruta: t.ruta } : null; }).filter(Boolean);
    return {
      Campeones: [...g.filter((x) => x.ruta === "Campeones"), ...CL_NUEVOS_PO.map((e) => ({ nombre: e.nombre, pais: e.pais, coef: e.coef }))],
      Liga: g.filter((x) => x.ruta === "Liga"), // 0 nuevos en Ruta Liga del Playoff
    };
  };
  const confirmarPO = (crucesPorRuta, bloqueo = false) => {
    const cruces = [
      ...crucesPorRuta.Campeones.map((c, i) => ({ id: `PO-CP-${i + 1}`, ruta: "Campeones", cabeza: c.cabeza, rival: c.rival })),
      ...crucesPorRuta.Liga.map((c, i) => ({ id: `PO-LP-${i + 1}`, ruta: "Liga", cabeza: c.cabeza, rival: c.rival })),
    ];
    setSorteoPO({ cruces, bloqueo });
    setResPO({});
    oPO.reiniciar();
  };
  const simularPlayoff = () => {
    const { Campeones, Liga } = poolsPO();
    const resCP = sortear(Campeones), resLP = sortear(Liga);
    if (resCP.error || resLP.error) { setSorteoPO({ error: `Ruta Campeones: ${resCP.error || "OK"} · Ruta Liga: ${resLP.error || "OK"}` }); return; }
    confirmarPO({ Campeones: resCP.cruces, Liga: resLP.cruces }, resCP.bloqueo || resLP.bloqueo);
  };
  const clasificados = useMemo(() => {
    if (!sorteoPO || sorteoPO.error) return null;
    if (!sorteoPO.cruces.every((t) => estadoEliminatoria(resPO[t.id]).fase === "resuelto")) return null;
    return sorteoPO.cruces.map((t) => resolverGenerico(sorteoPO.cruces, resPO, t.id).ganador);
  }, [sorteoPO, resPO]);

  // En cuanto la Ronda 2 está completa, se intenta usar el sorteo real de Ronda 3
  // (ver intentarSorteoRealRonda) en vez de esperar a que el usuario sortee/simule.
  useEffect(() => {
    if (!datosReales || sorteoR3 || !r2Completa) return;
    intentarSorteoRealRonda(datosReales, "UCL", "Q3", poolsR3(), setSorteoR3, setResR3, setRealR3, oR3, setSorteoRealR3);
  }, [datosReales, r2Completa, resR1, resR2, sorteoR3]);
  useEffect(() => {
    if (!datosReales || sorteoPO || !r3Completa) return;
    intentarSorteoRealRonda(datosReales, "UCL", "PO", poolsPO(), setSorteoPO, setResPO, setRealPO, oPO, setSorteoRealPO);
  }, [datosReales, r3Completa, sorteoR3, resR3, sorteoPO]);
  const restaurarR3 = (id) => { if (realR3 && id in realR3) { setResR3((p) => ({ ...p, [id]: realR3[id] })); oR3.restaurar(id, estadoOrigenReal(realR3[id])); } };
  const restaurarPO = (id) => { if (realPO && id in realPO) { setResPO((p) => ({ ...p, [id]: realPO[id] })); oPO.restaurar(id, estadoOrigenReal(realPO[id])); } };
  const restaurarSorteoR3 = () => { if (!sorteoRealR3) return; setSorteoR3(sorteoRealR3); oR3.reiniciar(); precargarDesdeSorteo(datosReales, "UCL", "Q3", sorteoRealR3, setResR3, setRealR3, oR3); };
  const restaurarSorteoPO = () => { if (!sorteoRealPO) return; setSorteoPO(sorteoRealPO); oPO.reiniciar(); precargarDesdeSorteo(datosReales, "UCL", "PO", sorteoRealPO, setResPO, setRealPO, oPO); };
  const divergentesR3 = useMemo(() => idsDivergentesDeReal(realR3, resR3, oR3.origen), [realR3, resR3, oR3.origen]);
  const divergentesPO = useMemo(() => idsDivergentesDeReal(realPO, resPO, oPO.origen), [realPO, resPO, oPO.origen]);
  const restaurarTodoR3 = () => {
    if (!divergentesR3.length) return;
    setResR3((p) => { const n = { ...p }; divergentesR3.forEach((id) => { n[id] = realR3[id]; }); return n; });
    oR3.restaurarTodos(Object.fromEntries(divergentesR3.map((id) => [id, estadoOrigenReal(realR3[id])])));
  };
  const restaurarTodoPO = () => {
    if (!divergentesPO.length) return;
    setResPO((p) => { const n = { ...p }; divergentesPO.forEach((id) => { n[id] = realPO[id]; }); return n; });
    oPO.restaurarTodos(Object.fromEntries(divergentesPO.map((id) => [id, estadoOrigenReal(realPO[id])])));
  };

  // "Simular ronda" respeta los resultados con base real (confirmados o
  // reales-incompletos) — solo rellena al azar lo que no tiene ese respaldo.
  const rellenarR1 = () => { setResR1((p) => { const n = { ...p }; CL_RONDA1.forEach((t) => { if (!oR1.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarR2 = () => { setResR2((p) => { const n = { ...p }; CL_RONDA2.forEach((t) => { if (!oR2.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarR3 = () => { if (!sorteoR3 || sorteoR3.error) return; setResR3((p) => { const n = { ...p }; sorteoR3.cruces.forEach((t) => { if (!oR3.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarPO = () => { if (!sorteoPO || sorteoPO.error) return; setResPO((p) => { const n = { ...p }; sorteoPO.cruces.forEach((t) => { if (!oPO.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };

  // ---- Derivados que consumen Europa League y Conference League en directo (sin guardar/recargar) ----
  const perdedoresR1 = useMemo(() => CL_RONDA1.map((t) => {
    const r = resolverR1(t.id);
    return r && r.esReal ? { tie: t.id, perdedor: r.perdedor, pais: r.paisPerdedor, ruta: t.ruta, reequilibrio: !!t.nota } : null;
  }).filter(Boolean), [resR1, coefs]);

  const perdedoresR2 = useMemo(() => CL_RONDA2.map((tie) => {
    const r = resolverR2(tie.id);
    return r ? { tie: tie.id, perdedor: r.perdedorNombre, pais: r.perdedorPais, ruta: tie.ruta } : null;
  }).filter(Boolean), [resR1, resR2, coefs]);

  const perdedoresR3 = useMemo(() => {
    if (!sorteoR3 || sorteoR3.error) return [];
    return sorteoR3.cruces.map((t) => { const r = resolverGenerico(sorteoR3.cruces, resR3, t.id); return r ? { tie: t.id, perdedor: r.perdedor.nombre, pais: r.perdedor.pais, ruta: t.ruta } : null; }).filter(Boolean);
  }, [sorteoR3, resR3]);

  const perdedoresPO = useMemo(() => {
    if (!sorteoPO || sorteoPO.error) return [];
    return sorteoPO.cruces.map((t) => { const r = resolverGenerico(sorteoPO.cruces, resPO, t.id); return r ? { tie: t.id, perdedor: r.perdedor.nombre, pais: r.perdedor.pais, ruta: t.ruta } : null; }).filter(Boolean);
  }, [sorteoPO, resPO]);

  // ---- Fase liga: 29 directos + 7 ganadores del playoff ----
  const poolLiga = useMemo(() => {
    if (!clasificados) return { plazas: [], error: "Resuelve el Playoff para conocer a los 7 clasificados que completan los 36 (29 entran directos)." };
    const plazas = [
      ...CL_DIRECTOS_FASE_LIGA.map((e) => ({ nombre: e.nombre, pais: e.pais, coef: coefFaseLiga(e.nombre) })),
      ...clasificados.map((c) => ({ nombre: c.nombre, pais: c.pais, coef: c.coef ?? coefFaseLiga(c.nombre) })),
    ];
    return { plazas, error: null };
  }, [clasificados]);
  const liga = useFaseLiga(poolLiga, FL_CFG_UCL, UCL_SORTEO_REAL, UCL_RESULTADOS_REAL);

  const competicion = useCompeticionClubes({
    datosReales, ronda1: CL_RONDA1, resR1, setResR1, realR1, oR1, setResR2, realR2, oR2, r2Completa, rellenarR1, rellenarR2,
    sorteoR3, setSorteoR3, setResR3, oR3, sorteoRealR3, restaurarSorteoR3, simularR3, r3Completa, rellenarR3,
    sorteoPO, setSorteoPO, setResPO, oPO, sorteoRealPO, restaurarSorteoPO, simularPlayoff, rellenarPO, clasificados, liga,
  });

  return {
    ...competicion,
    coefs, allTeams,
    resR1, changeR1, resetR1, resolverR1, realR1,
    origenR1: oR1.origen, bloqueadoR1: oR1.esBloqueado, desbloquearR1: oR1.desbloquear, restaurarR1, restaurarTodoR1, hayDivergenciaR1: divergentesR1.length > 0,
    resR2, changeR2, resetR2, resolverLadoR2, resolverR2, r2Completa,
    origenR2: oR2.origen, bloqueadoR2: oR2.esBloqueado, desbloquearR2: oR2.desbloquear, restaurarR2, restaurarTodoR2, hayDivergenciaR2: divergentesR2.length > 0,
    sorteoR3, resR3, changeR3, resetR3, r3Completa, simularR3, poolsR3, confirmarR3,
    origenR3: oR3.origen, bloqueadoR3: oR3.esBloqueado, desbloquearR3: oR3.desbloquear, restaurarR3, restaurarTodoR3, hayDivergenciaR3: divergentesR3.length > 0,
    sorteoRealR3, restaurarSorteoR3,
    sorteoPO, resPO, changePO, resetPO, simularPlayoff, poolsPO, confirmarPO,
    origenPO: oPO.origen, bloqueadoPO: oPO.esBloqueado, desbloquearPO: oPO.desbloquear, restaurarPO, restaurarTodoPO, hayDivergenciaPO: divergentesPO.length > 0,
    sorteoRealPO, restaurarSorteoPO,
    clasificados, resolverGenerico,
    rellenarR1, rellenarR2, rellenarR3, rellenarPO,
    perdedoresR1, perdedoresR2, perdedoresR3, perdedoresPO,
    liga, poolLiga,
  };
}

// ============================================================
// LÓGICA — EUROPA LEAGUE (recibe datos de Champions League en directo)
// ============================================================
function useEuropa(cl, datosReales) {
  const [coefs] = useState(EL_COEFS_INICIALES);
  const [resR1, setResR1] = useState({});
  const [resR2, setResR2] = useState({});
  const [realR1, setRealR1] = useState(null);
  const [realR2, setRealR2] = useState(null);
  const [realR3, setRealR3] = useState(null);
  const [realPO, setRealPO] = useState(null);
  const [sorteoRealR3, setSorteoRealR3] = useState(null); // sorteo real "congelado" de Ronda 3, para poder restaurarlo tras un sorteo alternativo
  const [sorteoRealPO, setSorteoRealPO] = useState(null);
  const oR1 = useOrigenResultados();
  const oR2 = useOrigenResultados();
  const oR3 = useOrigenResultados();
  const oPO = useOrigenResultados();

  const precargadoRef = useRef(false);
  useEffect(() => {
    if (!datosReales || precargadoRef.current) return;
    precargadoRef.current = true;
    if (Object.keys(resR1).length === 0) {
      const pre = precargarRonda(datosReales, "UEL", "Q1", EL_RONDA1);
      setResR1(pre); setRealR1(pre);
      oR1.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
    }
    if (Object.keys(resR2).length === 0) {
      const cruces = EL_RONDA2.map((t) => {
        const a = t.aRef.startsWith("EL1-") ? ganadorRealR1(datosReales, "UEL", EL_RONDA1.find((r) => r.id === t.aRef)) : t.aRef;
        const b = t.bRef.startsWith("EL1-") ? ganadorRealR1(datosReales, "UEL", EL_RONDA1.find((r) => r.id === t.bRef)) : t.bRef;
        return a && b ? { id: t.id, a, b } : null;
      }).filter(Boolean);
      const pre = precargarRonda(datosReales, "UEL", "Q2", cruces);
      setResR2(pre); setRealR2(pre);
      oR2.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
    }
  }, [datosReales]);

  useEffect(() => {
    if (!datosReales) return;
    const { invalidos, revalidos } = calcularCascadaR2(
      EL_RONDA2, "EL1-", datosReales, "UEL", resR1, (ref) => EL_RONDA1.find((r) => r.id === ref), oR2.origen, resR2, realR2
    );
    if (invalidos.length) {
      setResR2((p) => { const n = { ...p }; invalidos.forEach((id) => delete n[id]); return n; });
      oR2.invalidar(invalidos);
    }
    if (revalidos.length) {
      setResR2((p) => { const n = { ...p }; revalidos.forEach((id) => { n[id] = realR2[id]; }); return n; });
      oR2.marcarOrigen(Object.fromEntries(revalidos.map((id) => [id, estadoOrigenReal(realR2[id])])));
    }
  }, [resR1, oR2.origen, datosReales, realR2, resR2]);

  const [sorteoR3, setSorteoR3] = useState(null);
  const [resR3, setResR3] = useState({});
  const [sorteoPO, setSorteoPO] = useState(null);
  const [resPO, setResPO] = useState({});

  const changeR1 = (id, field, value) => { const nuevo = { ...resR1[id], [field]: value }; setResR1((p) => ({ ...p, [id]: nuevo })); oR1.marcarEditado(id); oR1.revisarCompletado(id, nuevo); };
  const changeR2 = (id, field, value) => { const nuevo = { ...resR2[id], [field]: value }; setResR2((p) => ({ ...p, [id]: nuevo })); oR2.marcarEditado(id); oR2.revisarCompletado(id, nuevo); };
  const changeR3 = (id, field, value) => { const nuevo = { ...resR3[id], [field]: value }; setResR3((p) => ({ ...p, [id]: nuevo })); oR3.marcarEditado(id); oR3.revisarCompletado(id, nuevo); };
  const changePO = (id, field, value) => { const nuevo = { ...resPO[id], [field]: value }; setResPO((p) => ({ ...p, [id]: nuevo })); oPO.marcarEditado(id); oPO.revisarCompletado(id, nuevo); };
  const resetR1 = (id) => setResR1((p) => { const n = { ...p }; delete n[id]; return n; });
  const resetR2 = (id) => setResR2((p) => { const n = { ...p }; delete n[id]; return n; });
  const restaurarR1 = (id) => { if (realR1 && id in realR1) { setResR1((p) => ({ ...p, [id]: realR1[id] })); oR1.restaurar(id, estadoOrigenReal(realR1[id])); } };
  const restaurarR2 = (id) => { if (realR2 && id in realR2) { setResR2((p) => ({ ...p, [id]: realR2[id] })); oR2.restaurar(id, estadoOrigenReal(realR2[id])); } };
  const divergentesR1 = useMemo(() => idsDivergentesDeReal(realR1, resR1, oR1.origen), [realR1, resR1, oR1.origen]);
  const divergentesR2 = useMemo(() => idsDivergentesDeReal(realR2, resR2, oR2.origen), [realR2, resR2, oR2.origen]);
  const restaurarTodoR1 = () => {
    if (!divergentesR1.length) return;
    setResR1((p) => { const n = { ...p }; divergentesR1.forEach((id) => { n[id] = realR1[id]; }); return n; });
    oR1.restaurarTodos(Object.fromEntries(divergentesR1.map((id) => [id, estadoOrigenReal(realR1[id])])));
  };
  const restaurarTodoR2 = () => {
    if (!divergentesR2.length) return;
    setResR2((p) => { const n = { ...p }; divergentesR2.forEach((id) => { n[id] = realR2[id]; }); return n; });
    oR2.restaurarTodos(Object.fromEntries(divergentesR2.map((id) => [id, estadoOrigenReal(realR2[id])])));
  };
  const resetR3 = (id) => setResR3((p) => { const n = { ...p }; delete n[id]; return n; });
  const resetPO = (id) => setResPO((p) => { const n = { ...p }; delete n[id]; return n; });

  const allTeams = useMemo(() => {
    const set = new Set();
    EL_RONDA1.forEach((r) => { set.add(r.a); set.add(r.b); });
    EL_RONDA2.forEach((r) => { if (!r.aRef.startsWith("EL1-")) set.add(r.aRef); if (!r.bRef.startsWith("EL1-")) set.add(r.bRef); });
    EL_NUEVOS_R3.forEach((e) => set.add(e.nombre));
    EL_NUEVOS_PO.forEach((e) => set.add(e.nombre));
    return Array.from(set).sort((a, b) => (coefs[b] ?? -1) - (coefs[a] ?? -1));
  }, [coefs]);

  const resolverR1 = (tieId) => {
    const tie = EL_RONDA1.find((t) => t.id === tieId);
    if (!tie) return null;
    const est = estadoEliminatoria(resR1[tieId]);
    if (est.fase === "resuelto") {
      const nombre = est.ganador === "A" ? tie.a : tie.b;
      const perdedor = est.ganador === "A" ? tie.b : tie.a;
      const pais = est.ganador === "A" ? tie.paisA : tie.paisB;
      const paisPerdedor = est.ganador === "A" ? tie.paisB : tie.paisA;
      return { nombre, pais, coef: coefs[nombre], esReal: true, perdedor, paisPerdedor };
    }
    return { esReal: false };
  };
  const resolverLadoR2 = (ref, paisFijo) => {
    if (ref.startsWith("EL1-")) {
      const r = resolverR1(ref);
      if (!r || !r.esReal) return { texto: `Ganador ${ref} (pendiente)`, coef: undefined, esReal: false };
      return { texto: `${r.nombre} (${r.pais})`, nombreBase: r.nombre, pais: r.pais, coef: r.coef, esReal: true };
    }
    return { texto: `${ref} (${paisFijo})`, nombreBase: ref, pais: paisFijo, coef: coefs[ref], esReal: true };
  };
  const resolverR2 = (tieId) => {
    const tie = EL_RONDA2.find((t) => t.id === tieId);
    if (!tie) return null;
    const ladoA = resolverLadoR2(tie.aRef, tie.paisA), ladoB = resolverLadoR2(tie.bRef, tie.paisB);
    if (!ladoA.esReal || !ladoB.esReal) return null;
    const est = estadoEliminatoria(resR2[tieId]);
    if (est.fase !== "resuelto") return null;
    const g = est.ganador === "A" ? ladoA : ladoB;
    const p = est.ganador === "A" ? ladoB : ladoA;
    return { nombre: g.nombreBase, pais: g.pais, coef: g.coef, perdedorNombre: p.nombreBase, perdedorPais: p.pais };
  };
  const resolverGenerico = (cruces, resultados, tieId) => {
    const tie = cruces.find((t) => t.id === tieId);
    if (!tie) return null;
    const est = estadoEliminatoria(resultados[tieId]);
    if (est.fase !== "resuelto") return null;
    return { ganador: est.ganador === "A" ? tie.cabeza : tie.rival, perdedor: est.ganador === "A" ? tie.rival : tie.cabeza };
  };

  const r2Completa = useMemo(() => EL_RONDA2.every((t) => {
    const ladoA = resolverLadoR2(t.aRef, t.paisA), ladoB = resolverLadoR2(t.bRef, t.paisB);
    return ladoA.esReal && ladoB.esReal && estadoEliminatoria(resR2[t.id]).fase === "resuelto";
  }), [resR1, resR2, coefs]);

  const poolsR3 = () => {
    const propiosLiga = EL_RONDA2.map((t) => resolverR2(t.id)).filter(Boolean);
    const clR2 = cl.perdedoresR2;
    const clLiga = clR2.filter((p) => p.ruta === "Liga").map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const clCampeones = clR2.filter((p) => p.ruta === "Campeones").map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const plazasLiga = [...propiosLiga, ...EL_NUEVOS_R3.map((e) => ({ nombre: e.nombre, pais: e.pais, coef: e.coef })), ...clLiga];
    return {
      Liga: { plazas: plazasLiga, error: plazasLiga.length === 14 ? null : `${plazasLiga.length}/14 (faltan ${14 - plazasLiga.length} perdedores de Champions Ruta Liga Ronda 2 — resuélvela allí primero)` },
      Campeones: { plazas: clCampeones, error: clCampeones.length === 12 ? null : `${clCampeones.length}/12 de Ruta Campeones (vienen de Champions Ronda 2 — resuélvela allí primero)` },
    };
  };
  const poolsR3Listas = useMemo(() => { const p = poolsR3(); return !p.Liga.error && !p.Campeones.error; }, [resR1, resR2, coefs, cl.perdedoresR2]);
  const confirmarR3 = (crucesPorRuta, bloqueo = false) => {
    const cruces = [
      ...crucesPorRuta.Campeones.map((c, i) => ({ id: `R3-CP-${i + 1}`, ruta: "Campeones", cabeza: c.cabeza, rival: c.rival })),
      ...crucesPorRuta.Liga.map((c, i) => ({ id: `R3-LP-${i + 1}`, ruta: "Liga", cabeza: c.cabeza, rival: c.rival })),
    ];
    setSorteoR3({ cruces, bloqueo });
    setResR3({}); setSorteoPO(null); setResPO({});
    oR3.reiniciar(); oPO.reiniciar();
  };
  const simularR3 = () => {
    const pools = poolsR3();
    if (pools.Liga.error || pools.Campeones.error) { setSorteoR3({ error: `Ruta Liga: ${pools.Liga.error || "OK"} · Ruta Campeones: ${pools.Campeones.error || "OK"}` }); return; }
    const resLiga = sortear(pools.Liga.plazas), resCampeones = sortear(pools.Campeones.plazas);
    if (resLiga.error || resCampeones.error) { setSorteoR3({ error: `Ruta Liga: ${resLiga.error || "OK"} · Ruta Campeones: ${resCampeones.error || "OK"}` }); return; }
    confirmarR3({ Campeones: resCampeones.cruces, Liga: resLiga.cruces }, resLiga.bloqueo || resCampeones.bloqueo);
  };
  const r3Completa = useMemo(() => sorteoR3 && !sorteoR3.error && sorteoR3.cruces.every((t) => estadoEliminatoria(resR3[t.id]).fase === "resuelto"), [sorteoR3, resR3]);

  const poolsPO = () => {
    if (!sorteoR3 || sorteoR3.error) return { Liga: { plazas: [], error: "Ronda 3 pendiente" }, Campeones: { plazas: [], error: "Ronda 3 pendiente" } };
    const g = sorteoR3.cruces.map((t) => { const r = resolverGenerico(sorteoR3.cruces, resR3, t.id); return r ? { ...r.ganador, ruta: t.ruta } : null; }).filter(Boolean);
    const propiosLiga = g.filter((x) => x.ruta === "Liga");
    const propiosCampeones = g.filter((x) => x.ruta === "Campeones");
    const clR3Campeones = cl.perdedoresR3.filter((p) => p.ruta === "Campeones").map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const plazasLiga = [...propiosLiga, ...EL_NUEVOS_PO.map((e) => ({ nombre: e.nombre, pais: e.pais, coef: e.coef }))];
    const plazasCampeones = [...propiosCampeones, ...clR3Campeones];
    return {
      Liga: { plazas: plazasLiga, error: null },
      Campeones: { plazas: plazasCampeones, error: plazasCampeones.length === 12 ? null : `${plazasCampeones.length}/12 (faltan ${12 - plazasCampeones.length} perdedores de Champions Ruta Campeones Ronda 3 — resuélvela allí primero)` },
    };
  };
  const poolsPOListas = useMemo(() => { const p = poolsPO(); return !p.Liga.error && !p.Campeones.error; }, [sorteoR3, resR3, cl.perdedoresR3, coefs]);
  const confirmarPO = (crucesPorRuta, bloqueo = false) => {
    const cruces = [
      ...crucesPorRuta.Campeones.map((c, i) => ({ id: `PO-CP-${i + 1}`, ruta: "Campeones", cabeza: c.cabeza, rival: c.rival })),
      ...crucesPorRuta.Liga.map((c, i) => ({ id: `PO-LP-${i + 1}`, ruta: "Liga", cabeza: c.cabeza, rival: c.rival })),
    ];
    setSorteoPO({ cruces, bloqueo });
    setResPO({});
    oPO.reiniciar();
  };
  const simularPlayoff = () => {
    const pools = poolsPO();
    if (pools.Liga.error || pools.Campeones.error) { setSorteoPO({ error: `Ruta Liga: ${pools.Liga.error || "OK"} · Ruta Campeones: ${pools.Campeones.error || "OK"}` }); return; }
    const resLiga = sortear(pools.Liga.plazas), resCampeones = sortear(pools.Campeones.plazas);
    if (resLiga.error || resCampeones.error) { setSorteoPO({ error: `Ruta Liga: ${resLiga.error || "OK"} · Ruta Campeones: ${resCampeones.error || "OK"}` }); return; }
    confirmarPO({ Campeones: resCampeones.cruces, Liga: resLiga.cruces }, resLiga.bloqueo || resCampeones.bloqueo);
  };
  const clasificados = useMemo(() => {
    if (!sorteoPO || sorteoPO.error) return null;
    if (!sorteoPO.cruces.every((t) => estadoEliminatoria(resPO[t.id]).fase === "resuelto")) return null;
    return sorteoPO.cruces.map((t) => resolverGenerico(sorteoPO.cruces, resPO, t.id).ganador);
  }, [sorteoPO, resPO]);

  useEffect(() => {
    if (!datosReales || sorteoR3 || !poolsR3Listas) return;
    intentarSorteoRealRonda(datosReales, "UEL", "Q3", extraerPlazas(poolsR3()), setSorteoR3, setResR3, setRealR3, oR3, setSorteoRealR3);
  }, [datosReales, poolsR3Listas, resR1, resR2, sorteoR3]);
  useEffect(() => {
    if (!datosReales || sorteoPO || !poolsPOListas) return;
    intentarSorteoRealRonda(datosReales, "UEL", "PO", extraerPlazas(poolsPO()), setSorteoPO, setResPO, setRealPO, oPO, setSorteoRealPO);
  }, [datosReales, poolsPOListas, sorteoR3, resR3, sorteoPO]);
  const restaurarR3 = (id) => { if (realR3 && id in realR3) { setResR3((p) => ({ ...p, [id]: realR3[id] })); oR3.restaurar(id, estadoOrigenReal(realR3[id])); } };
  const restaurarPO = (id) => { if (realPO && id in realPO) { setResPO((p) => ({ ...p, [id]: realPO[id] })); oPO.restaurar(id, estadoOrigenReal(realPO[id])); } };
  const restaurarSorteoR3 = () => { if (!sorteoRealR3) return; setSorteoR3(sorteoRealR3); oR3.reiniciar(); precargarDesdeSorteo(datosReales, "UEL", "Q3", sorteoRealR3, setResR3, setRealR3, oR3); };
  const restaurarSorteoPO = () => { if (!sorteoRealPO) return; setSorteoPO(sorteoRealPO); oPO.reiniciar(); precargarDesdeSorteo(datosReales, "UEL", "PO", sorteoRealPO, setResPO, setRealPO, oPO); };
  const divergentesR3 = useMemo(() => idsDivergentesDeReal(realR3, resR3, oR3.origen), [realR3, resR3, oR3.origen]);
  const divergentesPO = useMemo(() => idsDivergentesDeReal(realPO, resPO, oPO.origen), [realPO, resPO, oPO.origen]);
  const restaurarTodoR3 = () => {
    if (!divergentesR3.length) return;
    setResR3((p) => { const n = { ...p }; divergentesR3.forEach((id) => { n[id] = realR3[id]; }); return n; });
    oR3.restaurarTodos(Object.fromEntries(divergentesR3.map((id) => [id, estadoOrigenReal(realR3[id])])));
  };
  const restaurarTodoPO = () => {
    if (!divergentesPO.length) return;
    setResPO((p) => { const n = { ...p }; divergentesPO.forEach((id) => { n[id] = realPO[id]; }); return n; });
    oPO.restaurarTodos(Object.fromEntries(divergentesPO.map((id) => [id, estadoOrigenReal(realPO[id])])));
  };

  const rellenarR1 = () => { setResR1((p) => { const n = { ...p }; EL_RONDA1.forEach((t) => { if (!oR1.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarR2 = () => { setResR2((p) => { const n = { ...p }; EL_RONDA2.forEach((t) => { if (!oR2.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarR3 = () => { if (!sorteoR3 || sorteoR3.error) return; setResR3((p) => { const n = { ...p }; sorteoR3.cruces.forEach((t) => { if (!oR3.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarPO = () => { if (!sorteoPO || sorteoPO.error) return; setResPO((p) => { const n = { ...p }; sorteoPO.cruces.forEach((t) => { if (!oPO.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };

  const perdedoresR1 = useMemo(() => EL_RONDA1.map((t) => {
    const r = resolverR1(t.id);
    return r && r.esReal ? { tie: t.id, perdedor: r.perdedor, pais: r.paisPerdedor } : null;
  }).filter(Boolean), [resR1, coefs]);

  const perdedoresR2 = useMemo(() => EL_RONDA2.map((tie) => {
    const r = resolverR2(tie.id);
    return r ? { tie: tie.id, perdedor: r.perdedorNombre, pais: r.perdedorPais } : null;
  }).filter(Boolean), [resR1, resR2, coefs]);

  const perdedoresR3 = useMemo(() => {
    if (!sorteoR3 || sorteoR3.error) return [];
    return sorteoR3.cruces.map((t) => { const r = resolverGenerico(sorteoR3.cruces, resR3, t.id); return r ? { tie: t.id, perdedor: r.perdedor.nombre, pais: r.perdedor.pais, ruta: t.ruta } : null; }).filter(Boolean);
  }, [sorteoR3, resR3]);

  const perdedoresPO = useMemo(() => {
    if (!sorteoPO || sorteoPO.error) return [];
    return sorteoPO.cruces.map((t) => { const r = resolverGenerico(sorteoPO.cruces, resPO, t.id); return r ? { tie: t.id, perdedor: r.perdedor.nombre, pais: r.perdedor.pais, ruta: t.ruta } : null; }).filter(Boolean);
  }, [sorteoPO, resPO]);

  // ---- Fase liga: 13 directos + 12 del playoff propio + 11 caídos de Champions
  // (7 perdedores del Playoff + 4 perdedores de Ronda 3 Ruta Liga) ----
  const poolLiga = useMemo(() => {
    const directos = EL_DIRECTOS_FASE_LIGA.map((e) => ({ nombre: e.nombre, pais: e.pais, coef: coefFaseLiga(e.nombre) }));
    const propios = (clasificados ?? []).map((c) => ({ nombre: c.nombre, pais: c.pais, coef: c.coef ?? coefFaseLiga(c.nombre) }));
    const deCL = [...cl.perdedoresPO, ...cl.perdedoresR3.filter((p) => p.ruta === "Liga")]
      .map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefFaseLiga(p.perdedor) }));
    const plazas = [...directos, ...propios, ...deCL];
    if (plazas.length !== 36) {
      const faltan = [];
      if (!clasificados) faltan.push("los 12 del playoff propio");
      if (deCL.length < 11) faltan.push(`${11 - deCL.length} perdedores de Champions (Playoff y Ronda 3 Ruta Liga)`);
      return { plazas, error: `${plazas.length}/36 — faltan ${faltan.join(" y ")}.` };
    }
    return { plazas, error: null };
  }, [clasificados, cl.perdedoresPO, cl.perdedoresR3]);
  const liga = useFaseLiga(poolLiga, FL_CFG_UEL, UEL_SORTEO_REAL, UEL_RESULTADOS_REAL);

  const competicion = useCompeticionClubes({
    datosReales, ronda1: EL_RONDA1, resR1, setResR1, realR1, oR1, setResR2, realR2, oR2, r2Completa, rellenarR1, rellenarR2,
    sorteoR3, setSorteoR3, setResR3, oR3, sorteoRealR3, restaurarSorteoR3, simularR3, r3Completa, rellenarR3,
    sorteoPO, setSorteoPO, setResPO, oPO, sorteoRealPO, restaurarSorteoPO, simularPlayoff, rellenarPO, clasificados, liga,
  });

  return {
    ...competicion,
    coefs, allTeams,
    resR1, changeR1, resetR1, resolverR1, realR1,
    origenR1: oR1.origen, bloqueadoR1: oR1.esBloqueado, desbloquearR1: oR1.desbloquear, restaurarR1, restaurarTodoR1, hayDivergenciaR1: divergentesR1.length > 0,
    resR2, changeR2, resetR2, resolverLadoR2, resolverR2, r2Completa,
    origenR2: oR2.origen, bloqueadoR2: oR2.esBloqueado, desbloquearR2: oR2.desbloquear, restaurarR2, restaurarTodoR2, hayDivergenciaR2: divergentesR2.length > 0,
    sorteoR3, resR3, changeR3, resetR3, r3Completa, simularR3, poolsR3, poolsR3Listas, confirmarR3,
    origenR3: oR3.origen, bloqueadoR3: oR3.esBloqueado, desbloquearR3: oR3.desbloquear, restaurarR3, restaurarTodoR3, hayDivergenciaR3: divergentesR3.length > 0,
    sorteoRealR3, restaurarSorteoR3,
    sorteoPO, resPO, changePO, resetPO, simularPlayoff, poolsPO, poolsPOListas, confirmarPO,
    origenPO: oPO.origen, bloqueadoPO: oPO.esBloqueado, desbloquearPO: oPO.desbloquear, restaurarPO, restaurarTodoPO, hayDivergenciaPO: divergentesPO.length > 0,
    sorteoRealPO, restaurarSorteoPO,
    clasificados, resolverGenerico,
    rellenarR1, rellenarR2, rellenarR3, rellenarPO,
    perdedoresR1, perdedoresR2, perdedoresR3, perdedoresPO,
    liga, poolLiga,
  };
}

// ============================================================
// LÓGICA — CONFERENCE LEAGUE (recibe datos de Champions y Europa en directo)
// ============================================================
function useConference(cl, el, datosReales) {
  const [coefs] = useState(CO_COEFS_INICIALES);
  const [resR1, setResR1] = useState({});
  const [resR2, setResR2] = useState({});
  const [realR1, setRealR1] = useState(null);
  const [realR2, setRealR2] = useState(null);
  const [realR3, setRealR3] = useState(null);
  const [realPO, setRealPO] = useState(null);
  const [sorteoRealR3, setSorteoRealR3] = useState(null); // sorteo real "congelado" de Ronda 3, para poder restaurarlo tras un sorteo alternativo
  const [sorteoRealPO, setSorteoRealPO] = useState(null);
  const oR1 = useOrigenResultados();
  const oR2 = useOrigenResultados();
  const oR3 = useOrigenResultados();
  const oPO = useOrigenResultados();

  const precargadoRef = useRef(false);
  useEffect(() => {
    if (!datosReales || precargadoRef.current) return;
    precargadoRef.current = true;
    if (Object.keys(resR1).length === 0) {
      const pre = precargarRonda(datosReales, "UECL", "Q1", CO_RONDA1);
      setResR1(pre); setRealR1(pre);
      oR1.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
    }
    if (Object.keys(resR2).length === 0) {
      const crucesCampeones = CO_RONDA2_CAMPEONES.map((t) => {
        const a = perdedorRealR1(datosReales, "UCL", CL_RONDA1.find((r) => r.id === t.ext1tie));
        const b = perdedorRealR1(datosReales, "UCL", CL_RONDA1.find((r) => r.id === t.ext2tie));
        return a && b ? { id: t.id, a, b } : null;
      }).filter(Boolean);
      const resolverLadoReal = (lado) => {
        if (lado.tipo === "literal") return lado.nombre;
        if (lado.tipo === "interno") return ganadorRealR1(datosReales, "UECL", CO_RONDA1.find((r) => r.id === lado.ref));
        if (lado.tipo === "externo-el") return perdedorRealR1(datosReales, "UEL", EL_RONDA1.find((r) => r.id === lado.tieId));
        return null;
      };
      const crucesPrincipal = CO_RONDA2_PRINCIPAL.map((t) => {
        const a = resolverLadoReal(t.a), b = resolverLadoReal(t.b);
        return a && b ? { id: t.id, a, b } : null;
      }).filter(Boolean);
      const pre = precargarRonda(datosReales, "UECL", "Q2", [...crucesCampeones, ...crucesPrincipal]);
      setResR2(pre); setRealR2(pre);
      oR2.marcarOrigen(Object.fromEntries(Object.keys(pre).map((id) => [id, estadoOrigenReal(pre[id])])));
    }
  }, [datosReales]);

  // Cascada de invalidación/revalidación de Q2: cubre tanto el bracket propio
  // (CO1 → CO2 "interno") como las dependencias externas (perdedores de Q1 de
  // Champions/Europa League que "reequilibran" hacia Conference). Si cualquiera
  // de esas fuentes deja de coincidir con lo real, el cruce de Q2 que dependía de
  // ella se invalida; si vuelve a coincidir (p. ej. tras restaurar), se recupera
  // — salvo que el usuario ya haya introducido algo suyo en su lugar.
  useEffect(() => {
    const invalidos = [], revalidos = [];
    CO_RONDA2_CAMPEONES.forEach((t) => {
      if (!datosReales) return;
      const t1 = CL_RONDA1.find((r) => r.id === t.ext1tie), t2 = CL_RONDA1.find((r) => r.id === t.ext2tie);
      const realA = perdedorRealR1(datosReales, "UCL", t1), realB = perdedorRealR1(datosReales, "UCL", t2);
      const liveA = perdedorTie(t1, cl.resR1[t.ext1tie]), liveB = perdedorTie(t2, cl.resR1[t.ext2tie]);
      const coincide = (!realA || realA === liveA) && (!realB || realB === liveB);
      const origenActual = oR2.origen[t.id];
      if ((origenActual === "real" || origenActual === "real-incompleto") && !coincide) invalidos.push(t.id);
      else if (!origenActual && resR2[t.id] === undefined && realR2 && t.id in realR2 && coincide) revalidos.push(t.id);
    });
    const ladoCoincide = (lado) => {
      if (lado.tipo === "interno") {
        if (!datosReales) return true;
        const tie1 = CO_RONDA1.find((r) => r.id === lado.ref);
        const realW = ganadorRealR1(datosReales, "UECL", tie1);
        return !realW || realW === ganadorTie(tie1, resR1[lado.ref]);
      }
      if (lado.tipo === "externo-el") {
        if (!datosReales) return true;
        const tie1 = EL_RONDA1.find((r) => r.id === lado.tieId);
        const realL = perdedorRealR1(datosReales, "UEL", tie1);
        return !realL || realL === perdedorTie(tie1, el.resR1[lado.tieId]);
      }
      return true;
    };
    CO_RONDA2_PRINCIPAL.forEach((t) => {
      const coincide = ladoCoincide(t.a) && ladoCoincide(t.b);
      const origenActual = oR2.origen[t.id];
      if ((origenActual === "real" || origenActual === "real-incompleto") && !coincide) invalidos.push(t.id);
      else if (!origenActual && resR2[t.id] === undefined && realR2 && t.id in realR2 && coincide) revalidos.push(t.id);
    });
    if (invalidos.length) {
      setResR2((p) => { const n = { ...p }; invalidos.forEach((id) => delete n[id]); return n; });
      oR2.invalidar(invalidos);
    }
    if (revalidos.length) {
      setResR2((p) => { const n = { ...p }; revalidos.forEach((id) => { n[id] = realR2[id]; }); return n; });
      oR2.marcarOrigen(Object.fromEntries(revalidos.map((id) => [id, estadoOrigenReal(realR2[id])])));
    }
  }, [resR1, oR2.origen, datosReales, realR2, resR2, cl.resR1, el.resR1]);

  const [sorteoR3, setSorteoR3] = useState(null);
  const [resR3, setResR3] = useState({});
  const [sorteoPO, setSorteoPO] = useState(null);
  const [resPO, setResPO] = useState({});

  const changeR1 = (id, field, value) => { const nuevo = { ...resR1[id], [field]: value }; setResR1((p) => ({ ...p, [id]: nuevo })); oR1.marcarEditado(id); oR1.revisarCompletado(id, nuevo); };
  const changeR2 = (id, field, value) => { const nuevo = { ...resR2[id], [field]: value }; setResR2((p) => ({ ...p, [id]: nuevo })); oR2.marcarEditado(id); oR2.revisarCompletado(id, nuevo); };
  const changeR3 = (id, field, value) => { const nuevo = { ...resR3[id], [field]: value }; setResR3((p) => ({ ...p, [id]: nuevo })); oR3.marcarEditado(id); oR3.revisarCompletado(id, nuevo); };
  const changePO = (id, field, value) => { const nuevo = { ...resPO[id], [field]: value }; setResPO((p) => ({ ...p, [id]: nuevo })); oPO.marcarEditado(id); oPO.revisarCompletado(id, nuevo); };
  const resetR1 = (id) => setResR1((p) => { const n = { ...p }; delete n[id]; return n; });
  const resetR2 = (id) => setResR2((p) => { const n = { ...p }; delete n[id]; return n; });
  const restaurarR1 = (id) => { if (realR1 && id in realR1) { setResR1((p) => ({ ...p, [id]: realR1[id] })); oR1.restaurar(id, estadoOrigenReal(realR1[id])); } };
  const restaurarR2 = (id) => { if (realR2 && id in realR2) { setResR2((p) => ({ ...p, [id]: realR2[id] })); oR2.restaurar(id, estadoOrigenReal(realR2[id])); } };
  const divergentesR1 = useMemo(() => idsDivergentesDeReal(realR1, resR1, oR1.origen), [realR1, resR1, oR1.origen]);
  const divergentesR2 = useMemo(() => idsDivergentesDeReal(realR2, resR2, oR2.origen), [realR2, resR2, oR2.origen]);
  const restaurarTodoR1 = () => {
    if (!divergentesR1.length) return;
    setResR1((p) => { const n = { ...p }; divergentesR1.forEach((id) => { n[id] = realR1[id]; }); return n; });
    oR1.restaurarTodos(Object.fromEntries(divergentesR1.map((id) => [id, estadoOrigenReal(realR1[id])])));
  };
  const restaurarTodoR2 = () => {
    if (!divergentesR2.length) return;
    setResR2((p) => { const n = { ...p }; divergentesR2.forEach((id) => { n[id] = realR2[id]; }); return n; });
    oR2.restaurarTodos(Object.fromEntries(divergentesR2.map((id) => [id, estadoOrigenReal(realR2[id])])));
  };
  const resetR3 = (id) => setResR3((p) => { const n = { ...p }; delete n[id]; return n; });
  const resetPO = (id) => setResPO((p) => { const n = { ...p }; delete n[id]; return n; });

  const allTeams = useMemo(() => Object.keys(coefs).sort((a, b) => (coefs[b] ?? -1) - (coefs[a] ?? -1)), [coefs]);

  const resolverR1 = (tieId) => {
    const tie = CO_RONDA1.find((t) => t.id === tieId);
    if (!tie) return null;
    const est = estadoEliminatoria(resR1[tieId]);
    if (est.fase === "resuelto") {
      const nombre = est.ganador === "A" ? tie.a : tie.b;
      const pais = est.ganador === "A" ? tie.paisA : tie.paisB;
      return { nombre, pais, coef: coefs[nombre], esReal: true };
    }
    return { esReal: false };
  };
  // Perdedor de Champions R1 (Ruta Campeones, o el reequilibrio directo a R3)
  const resolverExternoCL = (tieId) => {
    const info = CL_R1_INFO[tieId];
    const dato = cl.perdedoresR1.find((p) => p.tie === tieId);
    if (dato) return { nombre: dato.perdedor, nombreBase: dato.perdedor, pais: dato.pais, coef: coefs[dato.perdedor], definido: true, texto: `${dato.perdedor} (${dato.pais})` };
    return { texto: `Perdedor ${tieId} (${info[0].n} o ${info[1].n}, pendiente de Champions League)`, pais: undefined, coef: undefined, definido: false };
  };
  const resolverExternoEL = (tieId) => {
    const info = EL_R1_INFO[tieId];
    const dato = el.perdedoresR1.find((p) => p.tie === tieId);
    if (dato) return { nombre: dato.perdedor, nombreBase: dato.perdedor, pais: dato.pais, coef: coefs[dato.perdedor], definido: true, texto: `${dato.perdedor} (${dato.pais})` };
    return { texto: `Perdedor ${tieId} (${info[0].n} o ${info[1].n}, pendiente de Europa League)`, pais: undefined, coef: undefined, definido: false };
  };
  const resolverLado = (lado) => {
    if (lado.tipo === "literal") return { nombre: lado.nombre, nombreBase: lado.nombre, pais: lado.pais, coef: coefs[lado.nombre], definido: true, texto: `${lado.nombre} (${lado.pais})` };
    if (lado.tipo === "interno") {
      const r = resolverR1(lado.ref);
      if (!r || !r.esReal) return { texto: `Ganador ${lado.ref} (pendiente)`, pais: undefined, coef: undefined, definido: false };
      return { nombre: r.nombre, nombreBase: r.nombre, pais: r.pais, coef: r.coef, definido: true, texto: `${r.nombre} (${r.pais})` };
    }
    if (lado.tipo === "externo-el") return resolverExternoEL(lado.tieId);
    return null;
  };
  const resolverR2 = (tie, ladoA, ladoB) => {
    if (!ladoA.definido || !ladoB.definido) return null;
    const est = estadoEliminatoria(resR2[tie.id]);
    if (est.fase !== "resuelto") return null;
    const g = est.ganador === "A" ? ladoA : ladoB;
    const p = est.ganador === "A" ? ladoB : ladoA;
    return { nombre: g.nombreBase, pais: g.pais, coef: g.coef, perdedorNombre: p.nombreBase, perdedorPais: p.pais };
  };
  const resolverGenerico = (cruces, resultados, tieId) => {
    const tie = cruces.find((t) => t.id === tieId);
    if (!tie) return null;
    const est = estadoEliminatoria(resultados[tieId]);
    if (est.fase !== "resuelto") return null;
    return { ganador: est.ganador === "A" ? tie.cabeza : tie.rival, perdedor: est.ganador === "A" ? tie.rival : tie.cabeza };
  };

  const r2Completa = useMemo(() => {
    const campeonesOk = CO_RONDA2_CAMPEONES.every((t) => {
      const ladoA = resolverExternoCL(t.ext1tie), ladoB = resolverExternoCL(t.ext2tie);
      return ladoA.definido && ladoB.definido && estadoEliminatoria(resR2[t.id]).fase === "resuelto";
    });
    const principalOk = CO_RONDA2_PRINCIPAL.every((t) => {
      const ladoA = resolverLado(t.a), ladoB = resolverLado(t.b);
      return ladoA.definido && ladoB.definido && estadoEliminatoria(resR2[t.id]).fase === "resuelto";
    });
    return campeonesOk && principalOk;
  }, [resR1, resR2, coefs, cl.perdedoresR1, el.perdedoresR1]);

  const poolsR3 = () => {
    const propiosCampeones = CO_RONDA2_CAMPEONES.map((tie) => {
      const ladoA = resolverExternoCL(tie.ext1tie), ladoB = resolverExternoCL(tie.ext2tie);
      const r = resolverR2(tie, ladoA, ladoB);
      return r ? { nombre: r.nombre, pais: r.pais, coef: r.coef } : null;
    }).filter(Boolean);
    const reequilibrioCL = cl.perdedoresR1.filter((p) => p.reequilibrio)
      .map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const propiosLiga = CO_RONDA2_PRINCIPAL.map((tie) => {
      const ladoA = resolverLado(tie.a), ladoB = resolverLado(tie.b);
      const r = resolverR2(tie, ladoA, ladoB);
      return r ? { nombre: r.nombre, pais: r.pais, coef: r.coef } : null;
    }).filter(Boolean);
    const perdedoresELr2 = el.perdedoresR2.map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const poolCampeones = [...propiosCampeones, ...reequilibrioCL];
    const poolLiga = [...propiosLiga, ...perdedoresELr2];
    return {
      Campeones: { plazas: poolCampeones, error: poolCampeones.length === 8 ? null : `${poolCampeones.length}/8 (faltan ${8 - poolCampeones.length} del reequilibrio de Champions Ronda 1 — resuélvela allí primero)` },
      Liga: { plazas: poolLiga, error: poolLiga.length === 52 ? null : `${poolLiga.length}/52 (faltan ${52 - poolLiga.length} perdedores de Europa League Ronda 2 — resuélvela allí primero)` },
    };
  };
  const poolsR3Listas = useMemo(() => { const p = poolsR3(); return !p.Campeones.error && !p.Liga.error; }, [resR1, resR2, coefs, cl.perdedoresR1, el.perdedoresR2]);
  const confirmarR3 = (crucesPorRuta, bloqueo = false) => {
    const cruces = [
      ...crucesPorRuta.Campeones.map((c, i) => ({ id: `R3-CP-${i + 1}`, ruta: "Campeones", cabeza: c.cabeza, rival: c.rival })),
      ...crucesPorRuta.Liga.map((c, i) => ({ id: `R3-LP-${i + 1}`, ruta: "Liga", cabeza: c.cabeza, rival: c.rival })),
    ];
    setSorteoR3({ cruces, bloqueo });
    setResR3({}); setSorteoPO(null); setResPO({});
    oR3.reiniciar(); oPO.reiniciar();
  };
  const simularR3 = () => {
    const pools = poolsR3();
    if (pools.Campeones.error || pools.Liga.error) { setSorteoR3({ error: `Ruta Campeones: ${pools.Campeones.error || "OK"} · Ruta Liga: ${pools.Liga.error || "OK"}` }); return; }
    const resCampeones = sortear(pools.Campeones.plazas), resLiga = sortear(pools.Liga.plazas);
    if (resCampeones.error || resLiga.error) { setSorteoR3({ error: `Ruta Campeones: ${resCampeones.error || "OK"} · Ruta Liga: ${resLiga.error || "OK"}` }); return; }
    confirmarR3({ Campeones: resCampeones.cruces, Liga: resLiga.cruces }, resCampeones.bloqueo || resLiga.bloqueo);
  };
  const r3Completa = useMemo(() => sorteoR3 && !sorteoR3.error && sorteoR3.cruces.every((t) => estadoEliminatoria(resR3[t.id]).fase === "resuelto"), [sorteoR3, resR3]);

  const poolsPO = () => {
    if (!sorteoR3 || sorteoR3.error) return { Campeones: { plazas: [], error: "Ronda 3 pendiente" }, Liga: { plazas: [], error: "Ronda 3 pendiente" } };
    const g = sorteoR3.cruces.map((t) => { const r = resolverGenerico(sorteoR3.cruces, resR3, t.id); return r ? { ...r.ganador, ruta: t.ruta } : null; }).filter(Boolean);
    const propiosCampeones = g.filter((x) => x.ruta === "Campeones");
    const propiosLiga = g.filter((x) => x.ruta === "Liga");
    const perdedoresELr3Campeones = el.perdedoresR3.filter((p) => p.ruta === "Campeones").map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const perdedoresELr3Liga = el.perdedoresR3.filter((p) => p.ruta === "Liga").map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefs[p.perdedor] })).filter((p) => p.coef !== undefined);
    const poolCampeones = [...propiosCampeones, ...perdedoresELr3Campeones];
    const poolLiga = [...propiosLiga, ...CO_NUEVOS_PO_LIGA, ...perdedoresELr3Liga]; // confirmado: UEFA access list oficial
    return {
      Campeones: { plazas: poolCampeones, error: poolCampeones.length === 10 ? null : `${poolCampeones.length}/10 (faltan ${10 - poolCampeones.length} perdedores de Europa League Ronda 3 Ruta Campeones — resuélvela allí primero)` },
      Liga: { plazas: poolLiga, error: poolLiga.length === 38 ? null : `${poolLiga.length}/38 — faltan los 5 equipos de 6º puesto sin nombre confirmado (ver aviso arriba) más los que falten de Europa League Ronda 3 Ruta Liga` },
    };
  };
  const poolsPOListas = useMemo(() => { const p = poolsPO(); return !p.Campeones.error && !p.Liga.error; }, [sorteoR3, resR3, el.perdedoresR3, coefs]);
  const confirmarPO = (crucesPorRuta, bloqueo = false) => {
    const cruces = [
      ...crucesPorRuta.Campeones.map((c, i) => ({ id: `PO-CP-${i + 1}`, ruta: "Campeones", cabeza: c.cabeza, rival: c.rival })),
      ...crucesPorRuta.Liga.map((c, i) => ({ id: `PO-LP-${i + 1}`, ruta: "Liga", cabeza: c.cabeza, rival: c.rival })),
    ];
    setSorteoPO({ cruces, bloqueo });
    setResPO({});
    oPO.reiniciar();
  };
  const simularPlayoff = () => {
    const pools = poolsPO();
    if (pools.Campeones.error || pools.Liga.error) { setSorteoPO({ error: `Ruta Campeones: ${pools.Campeones.error || "OK"} · Ruta Liga: ${pools.Liga.error || "OK"}` }); return; }
    const resCampeones = sortear(pools.Campeones.plazas), resLiga = sortear(pools.Liga.plazas);
    if (resCampeones.error || resLiga.error) { setSorteoPO({ error: `Ruta Campeones: ${resCampeones.error || "OK"} · Ruta Liga: ${resLiga.error || "OK"}` }); return; }
    confirmarPO({ Campeones: resCampeones.cruces, Liga: resLiga.cruces }, resCampeones.bloqueo || resLiga.bloqueo);
  };
  const clasificados = useMemo(() => {
    if (!sorteoPO || sorteoPO.error) return null;
    if (!sorteoPO.cruces.every((t) => estadoEliminatoria(resPO[t.id]).fase === "resuelto")) return null;
    return sorteoPO.cruces.map((t) => resolverGenerico(sorteoPO.cruces, resPO, t.id).ganador);
  }, [sorteoPO, resPO]);

  useEffect(() => {
    if (!datosReales || sorteoR3 || !poolsR3Listas) return;
    intentarSorteoRealRonda(datosReales, "UECL", "Q3", extraerPlazas(poolsR3()), setSorteoR3, setResR3, setRealR3, oR3, setSorteoRealR3);
  }, [datosReales, poolsR3Listas, resR1, resR2, sorteoR3]);
  useEffect(() => {
    if (!datosReales || sorteoPO || !poolsPOListas) return;
    intentarSorteoRealRonda(datosReales, "UECL", "PO", extraerPlazas(poolsPO()), setSorteoPO, setResPO, setRealPO, oPO, setSorteoRealPO);
  }, [datosReales, poolsPOListas, sorteoR3, resR3, sorteoPO]);
  const restaurarR3 = (id) => { if (realR3 && id in realR3) { setResR3((p) => ({ ...p, [id]: realR3[id] })); oR3.restaurar(id, estadoOrigenReal(realR3[id])); } };
  const restaurarPO = (id) => { if (realPO && id in realPO) { setResPO((p) => ({ ...p, [id]: realPO[id] })); oPO.restaurar(id, estadoOrigenReal(realPO[id])); } };
  const restaurarSorteoR3 = () => { if (!sorteoRealR3) return; setSorteoR3(sorteoRealR3); oR3.reiniciar(); precargarDesdeSorteo(datosReales, "UECL", "Q3", sorteoRealR3, setResR3, setRealR3, oR3); };
  const restaurarSorteoPO = () => { if (!sorteoRealPO) return; setSorteoPO(sorteoRealPO); oPO.reiniciar(); precargarDesdeSorteo(datosReales, "UECL", "PO", sorteoRealPO, setResPO, setRealPO, oPO); };
  const divergentesR3 = useMemo(() => idsDivergentesDeReal(realR3, resR3, oR3.origen), [realR3, resR3, oR3.origen]);
  const divergentesPO = useMemo(() => idsDivergentesDeReal(realPO, resPO, oPO.origen), [realPO, resPO, oPO.origen]);
  const restaurarTodoR3 = () => {
    if (!divergentesR3.length) return;
    setResR3((p) => { const n = { ...p }; divergentesR3.forEach((id) => { n[id] = realR3[id]; }); return n; });
    oR3.restaurarTodos(Object.fromEntries(divergentesR3.map((id) => [id, estadoOrigenReal(realR3[id])])));
  };
  const restaurarTodoPO = () => {
    if (!divergentesPO.length) return;
    setResPO((p) => { const n = { ...p }; divergentesPO.forEach((id) => { n[id] = realPO[id]; }); return n; });
    oPO.restaurarTodos(Object.fromEntries(divergentesPO.map((id) => [id, estadoOrigenReal(realPO[id])])));
  };

  const rellenarR1 = () => { setResR1((p) => { const n = { ...p }; CO_RONDA1.forEach((t) => { if (!oR1.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarR2 = () => {
    setResR2((p) => {
      const n = { ...p };
      CO_RONDA2_CAMPEONES.forEach((t) => { const a = resolverExternoCL(t.ext1tie), b = resolverExternoCL(t.ext2tie); if (a.definido && b.definido && !oR2.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); });
      CO_RONDA2_PRINCIPAL.forEach((t) => { const a = resolverLado(t.a), b = resolverLado(t.b); if (a.definido && b.definido && !oR2.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); });
      return n;
    });
  };
  const rellenarR3 = () => { if (!sorteoR3 || sorteoR3.error) return; setResR3((p) => { const n = { ...p }; sorteoR3.cruces.forEach((t) => { if (!oR3.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };
  const rellenarPO = () => { if (!sorteoPO || sorteoPO.error) return; setResPO((p) => { const n = { ...p }; sorteoPO.cruces.forEach((t) => { if (!oPO.tieneBaseReal(t.id)) n[t.id] = generarResultadoAleatorio(); }); return n; }); };

  // ---- Fase liga: 24 ganadores del playoff propio + 12 perdedores del
  // Playoff de Europa League (la Conference no tiene plazas directas) ----
  const poolLiga = useMemo(() => {
    const propios = (clasificados ?? []).map((c) => ({ nombre: c.nombre, pais: c.pais, coef: c.coef ?? coefFaseLiga(c.nombre) }));
    const deEL = el.perdedoresPO.map((p) => ({ nombre: p.perdedor, pais: p.pais, coef: coefFaseLiga(p.perdedor) }));
    const plazas = [...propios, ...deEL];
    if (plazas.length !== 36) {
      const faltan = [];
      if (!clasificados) faltan.push("los 24 del playoff propio");
      if (deEL.length < 12) faltan.push(`${12 - deEL.length} perdedores del Playoff de Europa League`);
      return { plazas, error: `${plazas.length}/36 — faltan ${faltan.join(" y ")}.` };
    }
    return { plazas, error: null };
  }, [clasificados, el.perdedoresPO]);
  const liga = useFaseLiga(poolLiga, FL_CFG_UECL, UECL_SORTEO_REAL, UECL_RESULTADOS_REAL);

  const competicion = useCompeticionClubes({
    datosReales, ronda1: CO_RONDA1, resR1, setResR1, realR1, oR1, setResR2, realR2, oR2, r2Completa, rellenarR1, rellenarR2,
    sorteoR3, setSorteoR3, setResR3, oR3, sorteoRealR3, restaurarSorteoR3, simularR3, r3Completa, rellenarR3,
    sorteoPO, setSorteoPO, setResPO, oPO, sorteoRealPO, restaurarSorteoPO, simularPlayoff, rellenarPO, clasificados, liga,
  });

  return {
    ...competicion,
    coefs, allTeams,
    resR1, changeR1, resetR1, resolverR1, realR1,
    origenR1: oR1.origen, bloqueadoR1: oR1.esBloqueado, desbloquearR1: oR1.desbloquear, restaurarR1, restaurarTodoR1, hayDivergenciaR1: divergentesR1.length > 0,
    resR2, changeR2, resetR2, resolverExternoCL, resolverLado, resolverR2, r2Completa,
    origenR2: oR2.origen, bloqueadoR2: oR2.esBloqueado, desbloquearR2: oR2.desbloquear, restaurarR2, restaurarTodoR2, hayDivergenciaR2: divergentesR2.length > 0,
    sorteoR3, resR3, changeR3, resetR3, r3Completa, simularR3, poolsR3, poolsR3Listas, confirmarR3,
    origenR3: oR3.origen, bloqueadoR3: oR3.esBloqueado, desbloquearR3: oR3.desbloquear, restaurarR3, restaurarTodoR3, hayDivergenciaR3: divergentesR3.length > 0,
    sorteoRealR3, restaurarSorteoR3,
    sorteoPO, resPO, changePO, resetPO, simularPlayoff, poolsPO, poolsPOListas, confirmarPO,
    origenPO: oPO.origen, bloqueadoPO: oPO.esBloqueado, desbloquearPO: oPO.desbloquear, restaurarPO, restaurarTodoPO, hayDivergenciaPO: divergentesPO.length > 0,
    sorteoRealPO, restaurarSorteoPO,
    clasificados, resolverGenerico,
    rellenarR1, rellenarR2, rellenarR3, rellenarPO,
    liga, poolLiga,
  };
}

// ============================================================
// TEMAS DE COLOR POR COMPETICIÓN
// ============================================================
const TEMA_CL = { fondo: "#0B1F16", tarjeta: "#0F2E22", borde: "#1C4534", acento: "#D4A94C", texto: "#F4F1E8", textoSuave: "#8FA396", alerta: "#E8734A", inputBg: "#0B1F16", inputBorder: "#2A5A44", rutaCampeones: "#D4A94C", rutaLiga: "#4AA0D4", rutaPrincipal: "#4AA0D4" };
const TEMA_EL = { fondo: "#1F0B14", tarjeta: "#2A0F1A", borde: "#4A1F2E", acento: "#E8734A", texto: "#F4F1E8", textoSuave: "#B08A94", alerta: "#E8734A", inputBg: "#1F0B14", inputBorder: "#5C2A3E", rutaCampeones: "#D4A94C", rutaLiga: "#4A90D4", rutaPrincipal: "#E8734A" };
const TEMA_CO = { fondo: "#0B1420", tarjeta: "#0F2436", borde: "#1C3A54", acento: "#4A90D4", texto: "#F4F1E8", textoSuave: "#7A94B0", alerta: "#E8734A", inputBg: "#0B1420", inputBorder: "#2A4A64", rutaCampeones: "#D4A94C", rutaLiga: "#4A90D4", rutaPrincipal: "#4A90D4" };

function TieCard({ nombreA, paisA, nombreB, paisB, ruta, nota, tie, resultado, onChange, onReset, definido, colores, ganador, perdedor, destinoGanador, destinoPerdedor, origen, bloqueado, onDesbloquear, onRestaurar }) {
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 8, padding: "12px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {tie?.id && <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.acento, border: `1px solid ${colores.borde}`, borderRadius: 4, padding: "2px 6px", whiteSpace: "nowrap" }}>{tie.id}</span>}
          <div style={{ color: colores.texto, fontSize: 14 }}>{nombreA} {paisA && <span style={{ color: colores.textoSuave, fontSize: 11 }}>({paisA})</span>} vs {nombreB} {paisB && <span style={{ color: colores.textoSuave, fontSize: 11 }}>({paisB})</span>}</div>
        </div>
        {ruta && <RutaBadge ruta={ruta} colores={colores} />}
      </div>
      {nota && <div style={{ color: colores.alerta, fontSize: 11, marginBottom: 6 }}>{nota}</div>}
      <TieResultInputs tie={tie} resultado={resultado} onChange={onChange} onReset={onReset} definido={definido} colores={colores}
        origen={origen} bloqueado={bloqueado} onDesbloquear={onDesbloquear} onRestaurar={onRestaurar} />
      <DestinoEquipos ganador={ganador} perdedor={perdedor} destinoGanador={destinoGanador} destinoPerdedor={destinoPerdedor} colores={colores} />
    </div>
  );
}

function CabeceraRonda({ titulo, fechas, colores, onRellenar, disabledRellenar, onRestaurarTodos, disabledRestaurarTodos }) {
  return (
    <div style={{ marginBottom: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2 }}>{titulo}</div>
        <div style={{ display: "flex", gap: 8 }}>
          {onRestaurarTodos && (
            <button onClick={onRestaurarTodos} disabled={disabledRestaurarTodos}
              style={{ background: "none", color: disabledRestaurarTodos ? "#555" : colores.textoSuave, border: `1px solid ${disabledRestaurarTodos ? "#3A3A3A" : colores.inputBorder}`, borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 600, cursor: disabledRestaurarTodos ? "not-allowed" : "pointer" }}>
              ↩ Restaurar todos los reales
            </button>
          )}
          {onRellenar && <BotonAleatorio onClick={onRellenar} label="Simular" colores={colores} />}
        </div>
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 11, fontFamily: "'JetBrains Mono', monospace", marginBottom: 10 }}>{fechas}</div>
    </div>
  );
}

function BotonSorteo({ onClick, disabled, label, colores }) {
  return (
    <button onClick={onClick} disabled={disabled}
      style={{ background: disabled ? "#2A2A2A" : colores.acento, color: disabled ? "#6A6A6A" : colores.fondo, border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 15, fontWeight: 600, fontFamily: "'Oswald', sans-serif", cursor: disabled ? "not-allowed" : "pointer", marginBottom: 20 }}>
      🎲 {label}
    </button>
  );
}

// ============================================================
// PANEL DE FASE LIGA (compartido por las 3 competiciones)
// ============================================================
// zonas: cortes de clasificación configurables — por defecto, los del formato
// UEFA (8 directos a octavos, 9º-24º a playoff de eliminatorias, resto fuera).
// Competiciones con otro formato de corte (p. ej. AFC Elite: solo top 8, sin
// playoff) pasan su propio array de zonas en vez de asumir el de la UEFA.
function TablaClasificacion({ filas, colores, marca, zonas }) {
  const th = { color: colores.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 10, padding: "3px 6px", textAlign: "right" };
  const td = { color: colores.texto, fontFamily: "'JetBrains Mono', monospace", fontSize: 11, padding: "3px 6px", textAlign: "right" };
  const zonasDef = zonas ?? [
    { hasta: 8, color: colores.acento, label: "1º-8º directos a octavos" },
    { hasta: 24, color: colores.rutaLiga, label: "9º-24º playoff de eliminatorias" },
    { hasta: filas.length, color: "#555", label: `25º-${filas.length}º eliminados`, atenuada: true },
  ];
  const zonaDe = (idx) => zonasDef.find((z) => idx < z.hasta) ?? zonasDef[zonasDef.length - 1];
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", maxWidth: 640 }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>#</th>
            <th style={{ ...th, textAlign: "left" }}>Equipo</th>
            <th style={th}>PJ</th><th style={th}>G</th><th style={th}>E</th><th style={th}>P</th>
            <th style={th}>GF</th><th style={th}>GC</th><th style={th}>DG</th><th style={th}>Pts</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, idx) => {
            const z = zonaDe(idx);
            return (
              <tr key={f.equipo.nombre} style={{ borderLeft: `3px solid ${z.color}`, opacity: marca && z.atenuada ? 0.55 : 1 }}>
                <td style={{ ...td, textAlign: "left", color: z.color }}>{idx + 1}</td>
                <td style={{ ...td, textAlign: "left", fontFamily: "'Inter', sans-serif" }}>{f.equipo.nombre} <span style={{ color: colores.textoSuave, fontSize: 9 }}>({f.equipo.pais})</span></td>
                <td style={td}>{f.pj}</td><td style={td}>{f.g}</td><td style={td}>{f.e}</td><td style={td}>{f.p}</td>
                <td style={td}>{f.gf}</td><td style={td}>{f.gc}</td><td style={td}>{f.gf - f.gc > 0 ? "+" : ""}{f.gf - f.gc}</td>
                <td style={{ ...td, color: colores.acento, fontWeight: 600 }}>{f.pts}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {marca && (
        <div style={{ display: "flex", gap: 14, marginTop: 6, flexWrap: "wrap" }}>
          {zonasDef.map((z) => <span key={z.label} style={{ color: z.color, fontSize: 10 }}>■ {z.label}</span>)}
        </div>
      )}
    </div>
  );
}

function FinalCard({ item, resultado, onChange, onReset, colores }) {
  const definido = !!(item.a && item.b);
  const est = estadoPartidoUnico(resultado);
  const set = (campo, raw) => { const v = validar(raw); if (v !== "INVALIDO") onChange("FINAL", campo, v); };
  const inputStyle = { width: 38, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "3px 4px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const penIgual = resultado?.penA !== undefined && resultado?.penB !== undefined && Number(resultado.penA) === Number(resultado.penB);
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "12px 16px", marginTop: 8 }}>
      <div style={{ color: colores.texto, fontSize: 14, marginBottom: 8 }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.acento, border: `1px solid ${colores.borde}`, borderRadius: 4, padding: "2px 6px", marginRight: 8 }}>FINAL</span>
        {item.a ? `${item.a.nombre} (${item.a.pais})` : item.etiquetaA} vs {item.b ? `${item.b.nombre} (${item.b.pais})` : item.etiquetaB}
        <span style={{ color: colores.textoSuave, fontSize: 11 }}> · partido único, sede neutral</span>
      </div>
      {!definido && <div style={{ color: colores.alerta, fontSize: 12, fontStyle: "italic" }}>Finalistas aún no definidos — resuelve las semifinales</div>}
      {definido && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input type="number" min="0" placeholder="A" value={resultado?.gA ?? ""} onChange={(e) => set("gA", e.target.value)} style={inputStyle} />
          <span style={{ color: colores.textoSuave }}>-</span>
          <input type="number" min="0" placeholder="B" value={resultado?.gB ?? ""} onChange={(e) => set("gB", e.target.value)} style={inputStyle} />
          {est.empate && (
            <>
              <span style={{ color: colores.alerta, fontSize: 11 }}>(prórroga)</span>
              <input type="number" min="0" value={resultado?.etA ?? ""} onChange={(e) => set("etA", e.target.value)} style={inputStyle} />
              <span style={{ color: colores.textoSuave }}>-</span>
              <input type="number" min="0" value={resultado?.etB ?? ""} onChange={(e) => set("etB", e.target.value)} style={inputStyle} />
            </>
          )}
          {est.etTied && (
            <>
              <span style={{ color: colores.alerta, fontSize: 11 }}>(pen.)</span>
              <input type="number" min="0" value={resultado?.penA ?? ""} onChange={(e) => set("penA", e.target.value)} style={inputStyle} />
              <span style={{ color: colores.textoSuave }}>-</span>
              <input type="number" min="0" value={resultado?.penB ?? ""} onChange={(e) => set("penB", e.target.value)} style={inputStyle} />
            </>
          )}
          {resultado && <button onClick={() => onReset("FINAL")} style={{ marginLeft: "auto", background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↺ reiniciar</button>}
        </div>
      )}
      {penIgual && <div style={{ color: colores.alerta, fontSize: 11, marginTop: 4 }}>Los penaltis no pueden terminar en empate</div>}
      {item.ganador && (
        <div style={{ marginTop: 10, background: colores.inputBg, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "10px 14px", color: colores.acento, fontSize: 16, fontWeight: 700, fontFamily: "'Oswald', sans-serif" }}>
          🏆 CAMPEÓN: {item.ganador.nombre} ({item.ganador.pais})
        </div>
      )}
    </div>
  );
}

function CuadroFinal({ liga, colores }) {
  const { cuadro, resKO, posiciones } = liga;
  if (!cuadro) return null;
  const seccion = (titulo, items) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "16px 0 8px" }}>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 11, letterSpacing: 2 }}>{titulo}</div>
      <BotonAleatorio onClick={() => liga.simularRondaKO(items)} label="Simular" colores={colores} />
    </div>
  );
  const nombre = (t, lado) => {
    const e = lado === "A" ? t.a : t.b;
    if (!e) return lado === "A" ? t.etiquetaA : t.etiquetaB;
    const p = posiciones.get(e.nombre);
    return `${p ? p + "º " : ""}${e.nombre}`;
  };
  const cruce = (t, destinoGanador) => (
    <TieCard key={t.id} nombreA={nombre(t, "A")} paisA={t.a?.pais} nombreB={nombre(t, "B")} paisB={t.b?.pais}
      tie={{ id: t.id }} resultado={resKO[t.id]} onChange={liga.cambiarKO} onReset={liga.reiniciarKO}
      definido={!!(t.a && t.b)} colores={colores}
      ganador={t.ganador} perdedor={null} destinoGanador={destinoGanador(t)} />
  );
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: 14, marginTop: 12 }}>
      <div style={{ color: colores.textoSuave, fontSize: 11, lineHeight: 1.6, maxWidth: 760 }}>
        Eliminatorias a doble partido (el mejor clasificado de la fase liga juega la vuelta en casa) y final a
        partido único. El cuadro es fijo desde octavos: no hay más sorteos (Art. 19).
      </div>
      <BarraSimularRestaurar que="todas las eliminatorias" onSimular={liga.simularKO} onRestaurar={liga.restaurarKO} colores={colores} style={{ marginTop: 10 }} />
      {seccion("PLAYOFF DE ELIMINATORIAS (9º-24º)", cuadro.po)}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {cuadro.po.map((t) => cruce(t, (x) => `Visita a ${x.destinoPos}º ${x.destino.nombre} en octavos`))}
      </div>
      {seccion("OCTAVOS DE FINAL", cuadro.octavos)}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {cuadro.octavos.map((t) => cruce(t, (x) => `Pasa a cuartos de final`))}
      </div>
      {seccion("CUARTOS DE FINAL", cuadro.cuartos)}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {cuadro.cuartos.map((t) => cruce(t, () => "Pasa a semifinales"))}
      </div>
      {seccion("SEMIFINALES", cuadro.semis)}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {cuadro.semis.map((t) => cruce(t, () => "Pasa a la final"))}
      </div>
      {seccion("FINAL", [cuadro.final])}
      <FinalCard item={cuadro.final} resultado={resKO["FINAL"]} onChange={liga.cambiarKO} onReset={liga.reiniciarKO} colores={colores} />
    </div>
  );
}

function FaseLigaPanel({ pool, liga, cfg, colores, descripcion, permiteIntercambio = true, permiteKO = true, mostrarCoef = true, zonas, enlaceArticulo }) {
  const { sorteoLiga: sorteo, resLiga, sorteoKO } = liga;
  const [verCalendarioEquipo, setVerCalendarioEquipo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [clasifAbierta, setClasifAbierta] = useState(null); // nº de jornada o null
  const listo = !pool.error;
  const fixtures = sorteo && !sorteo.error ? fixturesFaseLiga(sorteo) : null;
  const inputStyle = { width: 34, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "2px 3px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const jornadas = sorteo && !sorteo.error
    ? Array.from({ length: sorteo.numJornadas }, (_, j) => sorteo.partidos.filter((m) => m.jornada === j))
    : [];
  return (
    <div style={{ marginTop: 8, marginBottom: 24 }}>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2, marginBottom: 6 }}>
        FASE DE LIGA — SORTEO
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 12, lineHeight: 1.6, marginBottom: 12, maxWidth: 760 }}>{descripcion}</div>
      {!listo && <div style={{ color: colores.alerta, fontSize: 12, marginBottom: 10 }}>{pool.error}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: sorteo?.error ? 0 : undefined }}>
        <BotonSorteo onClick={liga.sortear} disabled={!listo} label={sorteo && !sorteo.error ? "Volver a sortear la fase de liga" : "Sortear fase de liga"} colores={colores} />
        {liga.restaurarSorteoReal && !liga.esSorteoReal && (
          <button onClick={liga.restaurarSorteoReal}
            style={{ background: "none", border: `1px solid ${colores.acento}`, color: colores.acento, borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            ↺ Volver al sorteo real
          </button>
        )}
        {liga.esSorteoReal && (
          <span style={{ color: colores.acento, fontSize: 11, fontFamily: "'JetBrains Mono', monospace", letterSpacing: 1 }}>✓ SORTEO REAL</span>
        )}
        {enlaceArticulo && (
          <a href={enlaceArticulo} style={{ color: colores.textoSuave, fontSize: 12, textDecoration: "underline", marginLeft: 4 }}>
            📄 Cómo funciona el sorteo
          </a>
        )}
      </div>
      {sorteo?.error && <div style={{ color: colores.alerta, fontSize: 13, marginBottom: 12 }}>{sorteo.error}</div>}

      {sorteo && !sorteo.error && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${cfg.bombos > 4 ? 150 : 200}px, 1fr))`, gap: 10, marginBottom: 16 }}>
            {sorteo.bombos.map((bombo, b) => (
              <div key={b} style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 8, padding: 10 }}>
                <div style={{ color: colores.acento, fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: 1, marginBottom: 8 }}>
                  BOMBO {b + 1}
                </div>
                {bombo.map((e) => (
                  <div key={e.nombre} style={{ display: "flex", justifyContent: "space-between", gap: 6, padding: "2px 0" }}>
                    <span style={{ color: colores.texto, fontSize: 12 }}>
                      {e.nombre} <span style={{ color: colores.textoSuave, fontSize: 10 }}>({e.pais})</span>
                      {cfg.campeon === e.nombre && <span style={{ color: colores.acento, fontSize: 10 }}> 👑</span>}
                    </span>
                    {mostrarCoef && <span style={{ color: colores.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 }}>{e.coef.toFixed(3)}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <BarraSimularRestaurar que="toda la fase de liga" onSimular={liga.simularFase} onRestaurar={liga.restaurarFase} colores={colores} style={{ marginBottom: 10 }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            {permiteIntercambio && (
              <button onClick={() => setEditando(!editando)}
                style={{ background: editando ? colores.acento : "none", color: editando ? colores.fondo : colores.acento, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                {editando ? "✓ Terminar edición" : "✏️ Editar emparejamientos"}
              </button>
            )}
            <button onClick={() => setVerCalendarioEquipo(!verCalendarioEquipo)}
              style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 8, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>
              {verCalendarioEquipo ? "Ocultar calendario por equipo" : "Ver calendario por equipo"}
            </button>
          </div>
          {editando && (
            <div style={{ color: colores.alerta, fontSize: 11, marginBottom: 10, maxWidth: 760 }}>
              Elige en cualquier partido con quién intercambiar su visitante. Solo se ofrecen intercambios legales
              (mismo bombo del local y del visitante, y que respeten las reglas de federación del Art. 16). Al
              intercambiar se regenera el reparto de jornadas y se borran los resultados de los dos partidos afectados.
            </div>
          )}

          {verCalendarioEquipo && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 8, marginBottom: 16 }}>
              {sorteo.bombos.flat().map((e) => {
                const f = fixtures.get(e.nombre);
                return (
                  <div key={e.nombre} style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 8, padding: "8px 10px" }}>
                    <div style={{ color: colores.texto, fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                      {e.nombre} <span style={{ color: colores.textoSuave, fontSize: 10, fontWeight: 400 }}>({e.pais})</span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {f.rivales.map((r, k) => (
                        <span key={k} style={{ background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, padding: "2px 6px", fontSize: 11, color: colores.texto, whiteSpace: "nowrap" }}>
                          <span style={{ color: colores.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 9 }}>B{r.bombo + 1}</span>{" "}
                          {r.casa ? "🏠" : "✈️"} {r.rival.nombre}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {jornadas.map((partidos, j) => (
            <div key={j} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2 }}>JORNADA {j + 1}</div>
                {sorteo.fechasJornada?.[j] && (
                  <span style={{ color: colores.textoSuave, fontSize: 11 }}>{sorteo.fechasJornada[j]}</span>
                )}
                <BotonAleatorio onClick={() => liga.simularJornada(j)} label="Simular" colores={colores} />
                <button onClick={() => setClasifAbierta(clasifAbierta === j ? null : j)}
                  style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer" }}>
                  {clasifAbierta === j ? "Ocultar clasificación" : "Clasificación tras J" + (j + 1)}
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))", gap: 6 }}>
                {partidos.map((m) => {
                  const r = resLiga[m.clave];
                  const candidatos = editando ? candidatosIntercambio(sorteo, m.clave) : null;
                  const origenM = liga.origenLiga?.[m.clave];
                  const bloqueado = liga.bloqueadoPartido?.(m.clave);
                  return (
                    <div key={m.clave} style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 8, padding: "6px 10px" }}>
                      {origenM === "editado" && (
                        <div style={{ marginBottom: 4 }}>
                          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.alerta, border: `1px solid ${colores.alerta}`, borderRadius: 999, padding: "2px 8px" }}>✎ Editado (resultado real modificado)</span>
                        </div>
                      )}
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ color: colores.texto, fontSize: 12, flex: 1, minWidth: 120, textAlign: "right" }}>
                          {m.local.nombre} <span style={{ color: colores.textoSuave, fontSize: 9 }}>({m.local.pais})</span>
                        </span>
                        {bloqueado ? (
                          <span style={{ color: colores.acento, fontSize: 13, fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>{r.gl} - {r.gv}</span>
                        ) : (
                          <>
                            <input type="number" min="0" value={r?.gl ?? ""} onChange={(e) => liga.cambiarResultado(m.clave, "gl", e.target.value)} style={inputStyle} />
                            <span style={{ color: colores.textoSuave, fontSize: 11 }}>-</span>
                            <input type="number" min="0" value={r?.gv ?? ""} onChange={(e) => liga.cambiarResultado(m.clave, "gv", e.target.value)} style={inputStyle} />
                          </>
                        )}
                        <span style={{ color: colores.texto, fontSize: 12, flex: 1, minWidth: 120 }}>
                          {m.visitante.nombre} <span style={{ color: colores.textoSuave, fontSize: 9 }}>({m.visitante.pais})</span>
                        </span>
                        {bloqueado ? (
                          <button onClick={() => liga.desbloquearPartido(m.clave)} title="Modificar resultado real"
                            style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>✎ Modificar</button>
                        ) : origenM === "editado" && liga.restaurarPartido ? (
                          <button onClick={() => liga.restaurarPartido(m.clave)} title="Restaurar resultado real"
                            style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↩ Restaurar real</button>
                        ) : r && (r.gl !== undefined || r.gv !== undefined) && (
                          <button onClick={() => liga.reiniciarPartido(m.clave)} title="Reiniciar resultado"
                            style={{ background: "none", border: "none", color: colores.textoSuave, fontSize: 11, cursor: "pointer" }}>↺</button>
                        )}
                        {(m.dia || m.hora) && (
                          <span style={{ color: colores.textoSuave, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>
                            {[m.dia, m.hora].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      {editando && (
                        <select value="" onChange={(e) => { if (e.target.value) liga.intercambiar(m.clave, e.target.value); }}
                          style={{ marginTop: 4, background: colores.inputBg, border: `1px dashed ${colores.acento}`, borderRadius: 4, color: colores.texto, padding: "3px 6px", fontSize: 11, maxWidth: "100%" }}>
                          <option value="">⇄ intercambiar visitante con… ({candidatos.length} opciones)</option>
                          {candidatos.map((b) => (
                            <option key={b.clave} value={b.clave}>J{b.jornada + 1}: {b.local.nombre} vs {b.visitante.nombre}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
              {clasifAbierta === j && (
                <div style={{ marginTop: 8, background: colores.tarjeta, border: `1px dashed ${colores.inputBorder}`, borderRadius: 8, padding: 10 }}>
                  <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 6 }}>Clasificación acumulada tras la Jornada {j + 1} (con los resultados introducidos hasta ahí)</div>
                  <TablaClasificacion filas={liga.clasificacionHasta(j)} colores={colores} zonas={zonas} />
                </div>
              )}
            </div>
          ))}

          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2, margin: "18px 0 8px" }}>
            CLASIFICACIÓN {liga.completa ? "FINAL" : `(${liga.jugados}/${sorteo.partidos.length} partidos)`}
          </div>
          <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 8, maxWidth: 760 }}>
            Desempates del Art. 17: puntos, diferencia de goles, goles a favor, goles a favor fuera, victorias,
            victorias fuera y, en última instancia, coeficiente de club.
          </div>
          <TablaClasificacion filas={liga.clasificacion} colores={colores} marca zonas={zonas} />

          {permiteKO && (
            <div style={{ marginTop: 18 }}>
              <BotonSorteo onClick={liga.sortearKO} disabled={!liga.completa}
                label={sorteoKO ? "Volver a sortear las eliminatorias" : "Sortear eliminatorias"} colores={colores} />
              {!liga.completa && <div style={{ color: colores.textoSuave, fontSize: 11, marginTop: -12 }}>Introduce (o simula) los {sorteo.partidos.length} resultados para poder sortear las eliminatorias.</div>}
              {sorteoKO && <CuadroFinal liga={liga} colores={colores} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ============================================================
// VISTA — CHAMPIONS LEAGUE
// ============================================================
function ChampionsView({ cl }) {
  const t = TEMA_CL;
  return (
    <div>
      <BarraSimularRestaurar que="toda la competición" onSimular={cl.simularCompeticion} onRestaurar={cl.restaurarCompeticion} colores={t} style={{ marginBottom: 16 }} />
      <a href="#/resultados" style={{ display: "inline-block", color: t.acento, fontSize: 12, textDecoration: "none", marginBottom: 16 }}>
        📋 Ver tabla completa de resultados reales (incl. Ronda 3 y Play-off) →
      </a>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.textoSuave, fontSize: 12, letterSpacing: 2, marginBottom: 12 }}>COEFICIENTES UEFA</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 8, marginBottom: 28, maxHeight: 300, overflowY: "auto", paddingRight: 4 }}>
        {cl.allTeams.map((team, idx) => (
          <div key={team} style={{ display: "flex", alignItems: "center", gap: 8, background: t.tarjeta, border: `1px solid ${t.borde}`, borderRadius: 8, padding: "6px 10px" }}>
            <span style={{ color: t.textoSuave, fontSize: 10, fontFamily: "'JetBrains Mono', monospace", width: 22 }}>{idx + 1}</span>
            <span style={{ color: t.texto, fontSize: 12, flex: 1 }}>{team}</span>
            <span style={{ color: t.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 11 }}>{cl.coefs[team]?.toFixed(3) ?? "—"}</span>
          </div>
        ))}
      </div>

      <CabeceraRonda titulo="RONDA 1" fechas={CL_FECHAS.R1} colores={t} onRellenar={cl.rellenarR1}
        onRestaurarTodos={cl.restaurarTodoR1} disabledRestaurarTodos={!cl.hayDivergenciaR1} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 28 }}>
        {CL_RONDA1.map((tie) => {
          const r = cl.resolverR1(tie.id);
          const ganador = r?.esReal ? { nombre: r.nombre, pais: r.pais } : null;
          const perdedor = r?.esReal ? { nombre: r.perdedor, pais: r.paisPerdedor } : null;
          const destinoPerdedor = tie.nota ? "Pasa a Ronda 3 de Conference League (reequilibrio)" : "Pasa a Ronda 2 de Conference League (Ruta de Campeones)";
          return (
            <TieCard key={tie.id} nombreA={tie.a} paisA={tie.paisA} nombreB={tie.b} paisB={tie.paisB} ruta={tie.ruta} nota={tie.nota}
              tie={tie} resultado={cl.resR1[tie.id]} onChange={cl.changeR1} onReset={cl.resetR1} colores={t}
              origen={cl.origenR1[tie.id]} bloqueado={cl.bloqueadoR1(tie.id)} onDesbloquear={cl.desbloquearR1} onRestaurar={cl.restaurarR1}
              ganador={ganador} perdedor={perdedor} destinoGanador="Continúa a Ronda 2 de Champions League" destinoPerdedor={destinoPerdedor} />
          );
        })}
      </div>

      <CabeceraRonda titulo="RONDA 2 (ya sorteada)" fechas={CL_FECHAS.R2} colores={t} onRellenar={cl.rellenarR2}
        onRestaurarTodos={cl.restaurarTodoR2} disabledRestaurarTodos={!cl.hayDivergenciaR2} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
        {CL_RONDA2.map((tie) => {
          const ladoA = cl.resolverLadoR2(tie.aRef, tie.paisA), ladoB = cl.resolverLadoR2(tie.bRef, tie.paisB);
          const definido = ladoA.esReal && ladoB.esReal;
          const r = cl.resolverR2(tie.id);
          const ganador = r ? { nombre: r.nombre, pais: r.pais } : null;
          const perdedor = r ? { nombre: r.perdedorNombre, pais: r.perdedorPais } : null;
          return (
            <TieCard key={tie.id} nombreA={ladoA.texto} nombreB={ladoB.texto} ruta={tie.ruta}
              tie={tie} resultado={cl.resR2[tie.id]} onChange={cl.changeR2} onReset={cl.resetR2} definido={definido} colores={t}
              origen={cl.origenR2[tie.id]} bloqueado={cl.bloqueadoR2(tie.id)} onDesbloquear={cl.desbloquearR2} onRestaurar={cl.restaurarR2}
              ganador={ganador} perdedor={perdedor} destinoGanador="Continúa a Ronda 3 de Champions League" destinoPerdedor="Pasa a Ronda 3 de Europa League (misma ruta)" />
          );
        })}
      </div>
      {!cl.r2Completa && <div style={{ color: t.alerta, fontSize: 12, marginBottom: 20 }}>Completa todos los resultados de Ronda 2 para poder sortear la Ronda 3.</div>}

      <EntrantesConfirmados titulo="Nuevos entrantes de Ronda 3 (Ruta Liga): Lyon, NEC Nijmegen, Union Saint-Gilloise, Sparta Praga, Bodø/Glimt, Olympiakos" lista={[]} colores={t} />
      <ControlesSorteo sorteo={cl.sorteoR3} pools={extraerPlazas(cl.poolsR3())} poolsListas={cl.r2Completa} onAuto={cl.simularR3} onConfirmarManual={cl.confirmarR3} colores={t} labelAuto={cl.sorteoR3 ? "Volver a sortear la Ronda 3" : "Sortear Ronda 3"}
        onRestaurarSorteoReal={cl.sorteoRealR3 ? cl.restaurarSorteoR3 : undefined} hayCambioSobreSorteoReal={!!cl.sorteoRealR3 && cl.sorteoR3 !== cl.sorteoRealR3} />

      {cl.sorteoR3 && cl.sorteoR3.error && <div style={{ color: t.alerta, fontSize: 13, marginBottom: 20 }}>{cl.sorteoR3.error}</div>}
      {cl.sorteoR3 && !cl.sorteoR3.error && (
        <>
          <CabeceraRonda titulo={`RONDA 3 (${cl.sorteoR3.real ? "sorteo real" : "sorteo simulado"})${cl.sorteoR3.bloqueo ? " · ⚠️ bloqueo" : ""}`} fechas={CL_FECHAS.R3} colores={t} onRellenar={cl.rellenarR3}
            onRestaurarTodos={cl.restaurarTodoR3} disabledRestaurarTodos={!cl.hayDivergenciaR3} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
            {cl.sorteoR3.cruces.map((tie) => {
              const r = cl.resolverGenerico(cl.sorteoR3.cruces, cl.resR3, tie.id);
              const destinoPerdedor = tie.ruta === "Campeones" ? "Pasa al Playoff de Europa League (Ruta Campeones)" : "Pasa directo a la Fase de Liga de Europa League (Ruta Liga)";
              return (
                <TieCard key={tie.id} nombreA={tie.cabeza.nombre} paisA={tie.cabeza.pais} nombreB={tie.rival.nombre} paisB={tie.rival.pais} ruta={tie.ruta}
                  tie={tie} resultado={cl.resR3[tie.id]} onChange={cl.changeR3} onReset={cl.resetR3} colores={t}
                  origen={cl.origenR3[tie.id]} bloqueado={cl.bloqueadoR3(tie.id)} onDesbloquear={cl.desbloquearR3} onRestaurar={cl.restaurarR3}
                  ganador={r?.ganador} perdedor={r?.perdedor} destinoGanador="Continúa al Playoff de Champions League" destinoPerdedor={destinoPerdedor} />
              );
            })}
          </div>
          {!cl.r3Completa && <div style={{ color: t.alerta, fontSize: 12, marginBottom: 12 }}>Completa todos los resultados de Ronda 3 para poder sortear el Playoff.</div>}
          <EntrantesConfirmados titulo="Nuevos entrantes del Playoff (Ruta Campeones): Viking, AEK Atenas, LASK Linz, Celtic" lista={[]} colores={t} />
          <ControlesSorteo sorteo={cl.sorteoPO} pools={extraerPlazas(cl.poolsPO())} poolsListas={cl.r3Completa} onAuto={cl.simularPlayoff} onConfirmarManual={cl.confirmarPO} colores={t} labelAuto={cl.sorteoPO ? "Volver a sortear el Playoff" : "Sortear Playoff"}
            onRestaurarSorteoReal={cl.sorteoRealPO ? cl.restaurarSorteoPO : undefined} hayCambioSobreSorteoReal={!!cl.sorteoRealPO && cl.sorteoPO !== cl.sorteoRealPO} />
        </>
      )}

      {cl.sorteoPO && cl.sorteoPO.error && <div style={{ color: t.alerta, fontSize: 13, marginBottom: 20 }}>{cl.sorteoPO.error}</div>}
      {cl.sorteoPO && !cl.sorteoPO.error && (
        <>
          <CabeceraRonda titulo={`PLAYOFF (${cl.sorteoPO.real ? "sorteo real" : "sorteo simulado"})${cl.sorteoPO.bloqueo ? " · ⚠️ bloqueo" : ""}`} fechas={CL_FECHAS.PO} colores={t} onRellenar={cl.rellenarPO}
            onRestaurarTodos={cl.restaurarTodoPO} disabledRestaurarTodos={!cl.hayDivergenciaPO} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
            {cl.sorteoPO.cruces.map((tie) => {
              const r = cl.resolverGenerico(cl.sorteoPO.cruces, cl.resPO, tie.id);
              return (
                <TieCard key={tie.id} nombreA={tie.cabeza.nombre} paisA={tie.cabeza.pais} nombreB={tie.rival.nombre} paisB={tie.rival.pais} ruta={tie.ruta}
                  tie={tie} resultado={cl.resPO[tie.id]} onChange={cl.changePO} onReset={cl.resetPO} colores={t}
                  origen={cl.origenPO[tie.id]} bloqueado={cl.bloqueadoPO(tie.id)} onDesbloquear={cl.desbloquearPO} onRestaurar={cl.restaurarPO}
                  ganador={r?.ganador} perdedor={r?.perdedor} destinoGanador="Clasificado a la Fase de Liga de Champions League" destinoPerdedor="Pasa directo a la Fase de Liga de Europa League" />
              );
            })}
          </div>
        </>
      )}

      {cl.clasificados && (
        <div style={{ background: t.tarjeta, border: `1px solid ${t.acento}`, borderRadius: 8, padding: 16, marginBottom: 20 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.acento, fontSize: 12, letterSpacing: 2, marginBottom: 10 }}>CLASIFICADOS A FASE DE LIGA (vía playoff)</div>
          {cl.clasificados.map((c, i) => <div key={i} style={{ color: t.texto, fontSize: 14, padding: "2px 0" }}>{c.nombre} ({c.pais})</div>)}
          <div style={{ marginTop: 10 }}>
            <div style={{ color: t.textoSuave, fontSize: 11 }}>+ 29 equipos clasificados directamente a la fase de liga:</div>
            {CL_DIRECTOS_FASE_LIGA.map((e, i) => <div key={i} style={{ color: t.texto, fontSize: 13, padding: "1px 0" }}>{e.nombre} ({e.pais})</div>)}
          </div>
        </div>
      )}

      <FaseLigaPanel
        pool={cl.poolLiga} liga={cl.liga} cfg={FL_CFG_UCL} colores={t}
        descripcion={<>36 equipos en 4 bombos de 9 por coeficiente UEFA; el campeón vigente ({CL_CAMPEON_VIGENTE} 👑) ocupa la posición 1
          del Bombo 1. Cada equipo juega 8 partidos contra 8 rivales distintos: 2 de cada bombo, uno en casa y otro fuera.
          Prohibido enfrentarse a clubes de la propia federación y máximo 2 rivales de una misma federación ajena
          (Art. 16 del reglamento UEFA). El calendario por jornadas lo fija la UEFA después, fuera del sorteo.</>}
        enlaceArticulo="#/procedimiento-sorteo-ucl" />
    </div>
  );
}

// ============================================================
// VISTA — EUROPA LEAGUE
// ============================================================
function EuropaView({ el, cl }) {
  const t = TEMA_EL;
  return (
    <div>
      <BarraSimularRestaurar que="toda la competición" onSimular={el.simularCompeticion} onRestaurar={el.restaurarCompeticion} colores={t} style={{ marginBottom: 16 }} />
      <a href="#/resultados" style={{ display: "inline-block", color: t.acento, fontSize: 12, textDecoration: "none", marginBottom: 16 }}>
        📋 Ver tabla completa de resultados reales (incl. Ronda 3 y Play-off) →
      </a>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.textoSuave, fontSize: 12, letterSpacing: 2, marginBottom: 12 }}>COEFICIENTES UEFA</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 8, marginBottom: 28, maxHeight: 300, overflowY: "auto", paddingRight: 4 }}>
        {el.allTeams.map((team, idx) => (
          <div key={team} style={{ display: "flex", alignItems: "center", gap: 8, background: t.tarjeta, border: `1px solid ${t.borde}`, borderRadius: 8, padding: "6px 10px" }}>
            <span style={{ color: t.textoSuave, fontSize: 10, fontFamily: "'JetBrains Mono', monospace", width: 22 }}>{idx + 1}</span>
            <span style={{ color: t.texto, fontSize: 12, flex: 1 }}>{team}</span>
            <span style={{ color: t.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 11 }}>{el.coefs[team]?.toFixed(3) ?? "—"}</span>
          </div>
        ))}
      </div>

      <CabeceraRonda titulo="RONDA 1" fechas={EL_FECHAS.R1} colores={t} onRellenar={el.rellenarR1}
        onRestaurarTodos={el.restaurarTodoR1} disabledRestaurarTodos={!el.hayDivergenciaR1} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 28 }}>
        {EL_RONDA1.map((tie) => {
          const r = el.resolverR1(tie.id);
          const ganador = r?.esReal ? { nombre: r.nombre, pais: r.pais } : null;
          const perdedor = r?.esReal ? { nombre: r.perdedor, pais: r.paisPerdedor } : null;
          return (
            <TieCard key={tie.id} nombreA={tie.a} paisA={tie.paisA} nombreB={tie.b} paisB={tie.paisB}
              tie={tie} resultado={el.resR1[tie.id]} onChange={el.changeR1} onReset={el.resetR1} colores={t}
              origen={el.origenR1[tie.id]} bloqueado={el.bloqueadoR1(tie.id)} onDesbloquear={el.desbloquearR1} onRestaurar={el.restaurarR1}
              ganador={ganador} perdedor={perdedor} destinoGanador="Continúa a Ronda 2 de Europa League" destinoPerdedor="Pasa a Ronda 2 de Conference League" />
          );
        })}
      </div>

      <CabeceraRonda titulo="RONDA 2 (ya sorteada)" fechas={EL_FECHAS.R2} colores={t} onRellenar={el.rellenarR2}
        onRestaurarTodos={el.restaurarTodoR2} disabledRestaurarTodos={!el.hayDivergenciaR2} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
        {EL_RONDA2.map((tie) => {
          const ladoA = el.resolverLadoR2(tie.aRef, tie.paisA), ladoB = el.resolverLadoR2(tie.bRef, tie.paisB);
          const definido = ladoA.esReal && ladoB.esReal;
          const r = el.resolverR2(tie.id);
          const ganador = r ? { nombre: r.nombre, pais: r.pais } : null;
          const perdedor = r ? { nombre: r.perdedorNombre, pais: r.perdedorPais } : null;
          return (
            <TieCard key={tie.id} nombreA={ladoA.texto} nombreB={ladoB.texto}
              tie={tie} resultado={el.resR2[tie.id]} onChange={el.changeR2} onReset={el.resetR2} definido={definido} colores={t}
              origen={el.origenR2[tie.id]} bloqueado={el.bloqueadoR2(tie.id)} onDesbloquear={el.desbloquearR2} onRestaurar={el.restaurarR2}
              ganador={ganador} perdedor={perdedor} destinoGanador="Continúa a Ronda 3 de Europa League" destinoPerdedor="Pasa a Ronda 3 de Conference League" />
          );
        })}
      </div>
      {!el.r2Completa && <div style={{ color: t.alerta, fontSize: 12, marginBottom: 20 }}>Completa todos los resultados de Ronda 2 para poder sortear la Ronda 3.</div>}

      <EntrantesConfirmados titulo="Nuevos entrantes de Ronda 3 (Ruta Liga): Salzburgo, Rangers, Jagiellonia Białystok. Ruta Campeones: se alimenta de perdedores de Champions Ronda 2 (en directo)." lista={[]} colores={t} />
      <ControlesSorteo sorteo={el.sorteoR3} pools={extraerPlazas(el.poolsR3())} poolsListas={el.poolsR3Listas} onAuto={el.simularR3} onConfirmarManual={el.confirmarR3} colores={t} labelAuto={el.sorteoR3 ? "Volver a sortear la Ronda 3" : "Sortear Ronda 3"}
        onRestaurarSorteoReal={el.sorteoRealR3 ? el.restaurarSorteoR3 : undefined} hayCambioSobreSorteoReal={!!el.sorteoRealR3 && el.sorteoR3 !== el.sorteoRealR3} />

      {el.sorteoR3 && el.sorteoR3.error && <div style={{ color: t.alerta, fontSize: 13, marginBottom: 20 }}>{el.sorteoR3.error}</div>}
      {el.sorteoR3 && !el.sorteoR3.error && (
        <>
          <CabeceraRonda titulo={`RONDA 3 (${el.sorteoR3.real ? "sorteo real" : "sorteo simulado"})${el.sorteoR3.bloqueo ? " · ⚠️ bloqueo" : ""}`} fechas={EL_FECHAS.R3} colores={t} onRellenar={el.rellenarR3}
            onRestaurarTodos={el.restaurarTodoR3} disabledRestaurarTodos={!el.hayDivergenciaR3} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
            {el.sorteoR3.cruces.map((tie) => {
              const r = el.resolverGenerico(el.sorteoR3.cruces, el.resR3, tie.id);
              const destinoPerdedor = `Pasa al Playoff de Conference League (Ruta ${tie.ruta})`;
              return (
                <TieCard key={tie.id} nombreA={tie.cabeza.nombre} paisA={tie.cabeza.pais} nombreB={tie.rival.nombre} paisB={tie.rival.pais} ruta={tie.ruta}
                  tie={tie} resultado={el.resR3[tie.id]} onChange={el.changeR3} onReset={el.resetR3} colores={t}
                  origen={el.origenR3[tie.id]} bloqueado={el.bloqueadoR3(tie.id)} onDesbloquear={el.desbloquearR3} onRestaurar={el.restaurarR3}
                  ganador={r?.ganador} perdedor={r?.perdedor} destinoGanador="Continúa al Playoff de Europa League" destinoPerdedor={destinoPerdedor} />
              );
            })}
          </div>
          {!el.r3Completa && <div style={{ color: t.alerta, fontSize: 12, marginBottom: 12 }}>Completa todos los resultados de Ronda 3 para poder sortear el Playoff.</div>}
          <EntrantesConfirmados titulo="Nuevos entrantes del Playoff (Ruta Liga): Sint-Truidense, Lillestrøm, Viktoria Plzeň, OFI Creta, Trabzonspor" lista={[]} colores={t} />
          <ControlesSorteo sorteo={el.sorteoPO} pools={extraerPlazas(el.poolsPO())} poolsListas={el.poolsPOListas} onAuto={el.simularPlayoff} onConfirmarManual={el.confirmarPO} colores={t} labelAuto={el.sorteoPO ? "Volver a sortear el Playoff" : "Sortear Playoff"}
            onRestaurarSorteoReal={el.sorteoRealPO ? el.restaurarSorteoPO : undefined} hayCambioSobreSorteoReal={!!el.sorteoRealPO && el.sorteoPO !== el.sorteoRealPO} />
        </>
      )}

      {el.sorteoPO && el.sorteoPO.error && <div style={{ color: t.alerta, fontSize: 13, marginBottom: 20 }}>{el.sorteoPO.error}</div>}
      {el.sorteoPO && !el.sorteoPO.error && (
        <>
          <CabeceraRonda titulo={`PLAYOFF (${el.sorteoPO.real ? "sorteo real" : "sorteo simulado"})${el.sorteoPO.bloqueo ? " · ⚠️ bloqueo" : ""}`} fechas={EL_FECHAS.PO} colores={t} onRellenar={el.rellenarPO}
            onRestaurarTodos={el.restaurarTodoPO} disabledRestaurarTodos={!el.hayDivergenciaPO} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
            {el.sorteoPO.cruces.map((tie) => {
              const r = el.resolverGenerico(el.sorteoPO.cruces, el.resPO, tie.id);
              return (
                <TieCard key={tie.id} nombreA={tie.cabeza.nombre} paisA={tie.cabeza.pais} nombreB={tie.rival.nombre} paisB={tie.rival.pais} ruta={tie.ruta}
                  tie={tie} resultado={el.resPO[tie.id]} onChange={el.changePO} onReset={el.resetPO} colores={t}
                  origen={el.origenPO[tie.id]} bloqueado={el.bloqueadoPO(tie.id)} onDesbloquear={el.desbloquearPO} onRestaurar={el.restaurarPO}
                  ganador={r?.ganador} perdedor={r?.perdedor} destinoGanador="Clasificado a la Fase de Liga de Europa League" destinoPerdedor="Pasa directo a la Fase de Liga de Conference League" />
              );
            })}
          </div>
        </>
      )}

      {el.clasificados && (
        <div style={{ background: t.tarjeta, border: `1px solid ${t.acento}`, borderRadius: 8, padding: 16, marginBottom: 20 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.acento, fontSize: 12, letterSpacing: 2, marginBottom: 10 }}>CLASIFICADOS A FASE DE LIGA (vía playoff)</div>
          {el.clasificados.map((c, i) => <div key={i} style={{ color: t.texto, fontSize: 14, padding: "2px 0" }}>{c.nombre} ({c.pais})</div>)}
          <div style={{ marginTop: 10 }}>
            <div style={{ color: t.textoSuave, fontSize: 11 }}>+ 13 equipos clasificados directamente a la fase de liga:</div>
            {EL_DIRECTOS_FASE_LIGA.map((e, i) => <div key={i} style={{ color: t.texto, fontSize: 13, padding: "1px 0" }}>{e.nombre} ({e.pais})</div>)}
          </div>
          {(() => {
            const directosCL = [...cl.perdedoresPO, ...cl.perdedoresR3.filter((p) => p.ruta === "Liga")];
            return directosCL.length > 0 ? (
              <div style={{ marginTop: 6 }}>
                <div style={{ color: t.textoSuave, fontSize: 11 }}>+ directos desde Champions League (perdedores de Playoff y de Ronda 3 Ruta Liga) — {directosCL.length}/11 cargados:</div>
                {directosCL.map((p, i) => <div key={i} style={{ color: t.texto, fontSize: 13, padding: "1px 0" }}>{p.perdedor} ({p.pais})</div>)}
              </div>
            ) : <div style={{ color: t.textoSuave, fontSize: 11 }}>+ 11 perdedores de Champions League (Playoff y Ronda 3 Ruta Liga) — aún no cargados, resuelve esas rondas en Champions League</div>;
          })()}
        </div>
      )}

      <FaseLigaPanel
        pool={el.poolLiga} liga={el.liga} cfg={FL_CFG_UEL} colores={t}
        descripcion={<>36 equipos en 4 bombos de 9 por coeficiente UEFA (sin privilegio de campeón: el bombo se decide solo por
          coeficiente). Cada equipo juega 8 partidos contra 8 rivales distintos: 2 de cada bombo, uno en casa y otro fuera.
          Prohibido enfrentarse a clubes de la propia federación y máximo 2 rivales de una misma federación ajena
          (Art. 16 del reglamento UEFA). En la realidad este sorteo es 100 % digital y se revela bombo a bombo.</>} />
    </div>
  );
}

// ============================================================
// VISTA — CONFERENCE LEAGUE
// ============================================================
function ConferenceView({ co, cl, el }) {
  const t = TEMA_CO;
  return (
    <div>
      <BarraSimularRestaurar que="toda la competición" onSimular={co.simularCompeticion} onRestaurar={co.restaurarCompeticion} colores={t} style={{ marginBottom: 16 }} />
      <a href="#/resultados" style={{ display: "inline-block", color: t.acento, fontSize: 12, textDecoration: "none", marginBottom: 16 }}>
        📋 Ver tabla completa de resultados reales (incl. Ronda 3 y Play-off) →
      </a>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.textoSuave, fontSize: 12, letterSpacing: 2, marginBottom: 12 }}>COEFICIENTES UEFA</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8, marginBottom: 28, maxHeight: 300, overflowY: "auto", paddingRight: 4 }}>
        {co.allTeams.map((team, idx) => (
          <div key={team} style={{ display: "flex", alignItems: "center", gap: 8, background: t.tarjeta, border: `1px solid ${t.borde}`, borderRadius: 8, padding: "5px 8px" }}>
            <span style={{ color: t.textoSuave, fontSize: 10, fontFamily: "'JetBrains Mono', monospace", width: 22 }}>{idx + 1}</span>
            <span style={{ color: t.texto, fontSize: 11, flex: 1 }}>{team}</span>
            <span style={{ color: t.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 }}>{co.coefs[team]?.toFixed(3) ?? "—"}</span>
          </div>
        ))}
      </div>

      <CabeceraRonda titulo="RONDA 1 — 26 CRUCES" fechas={CO_FECHAS.R1} colores={t} onRellenar={co.rellenarR1}
        onRestaurarTodos={co.restaurarTodoR1} disabledRestaurarTodos={!co.hayDivergenciaR1} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 28, maxHeight: 420, overflowY: "auto", paddingRight: 4 }}>
        {CO_RONDA1.map((tie) => {
          const r = co.resolverR1(tie.id);
          const ganador = r?.esReal ? { nombre: r.nombre, pais: r.pais } : null;
          return (
            <TieCard key={tie.id} nombreA={tie.a} paisA={tie.paisA} nombreB={tie.b} paisB={tie.paisB} ruta="Principal"
              tie={tie} resultado={co.resR1[tie.id]} onChange={co.changeR1} onReset={co.resetR1} colores={t}
              origen={co.origenR1[tie.id]} bloqueado={co.bloqueadoR1(tie.id)} onDesbloquear={co.desbloquearR1} onRestaurar={co.restaurarR1}
              ganador={ganador} perdedor={null} destinoGanador="Continúa a Ronda 2 de Conference League" />
          );
        })}
      </div>

      <CabeceraRonda titulo="RONDA 2 — RUTA DE CAMPEONES (6 cruces, desde Champions League en directo)" fechas={CO_FECHAS.R2} colores={t} onRellenar={co.rellenarR2}
        onRestaurarTodos={co.restaurarTodoR2} disabledRestaurarTodos={!co.hayDivergenciaR2} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 24 }}>
        {CO_RONDA2_CAMPEONES.map((tie) => {
          const ladoA = co.resolverExternoCL(tie.ext1tie), ladoB = co.resolverExternoCL(tie.ext2tie);
          const definido = ladoA.definido && ladoB.definido;
          const r = co.resolverR2(tie, ladoA, ladoB);
          const ganador = r ? { nombre: r.nombre, pais: r.pais } : null;
          return (
            <TieCard key={tie.id} nombreA={ladoA.texto} nombreB={ladoB.texto} ruta="Campeones"
              tie={tie} resultado={co.resR2[tie.id]} onChange={co.changeR2} onReset={co.resetR2} definido={definido} colores={t}
              origen={co.origenR2[tie.id]} bloqueado={co.bloqueadoR2(tie.id)} onDesbloquear={co.desbloquearR2} onRestaurar={co.restaurarR2}
              ganador={ganador} perdedor={null} destinoGanador="Continúa a Ronda 3 de Conference League" />
          );
        })}
      </div>

      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.textoSuave, fontSize: 12, letterSpacing: 2, marginBottom: 10 }}>RONDA 2 — RUTA PRINCIPAL (43 cruces, algunos desde Europa League en directo)</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12, maxHeight: 500, overflowY: "auto", paddingRight: 4 }}>
        {CO_RONDA2_PRINCIPAL.map((tie) => {
          const ladoA = co.resolverLado(tie.a), ladoB = co.resolverLado(tie.b);
          const definido = ladoA.definido && ladoB.definido;
          const r = co.resolverR2(tie, ladoA, ladoB);
          const ganador = r ? { nombre: r.nombre, pais: r.pais } : null;
          return (
            <TieCard key={tie.id} nombreA={ladoA.texto} nombreB={ladoB.texto} ruta="Principal"
              tie={tie} resultado={co.resR2[tie.id]} onChange={co.changeR2} onReset={co.resetR2} definido={definido} colores={t}
              origen={co.origenR2[tie.id]} bloqueado={co.bloqueadoR2(tie.id)} onDesbloquear={co.desbloquearR2} onRestaurar={co.restaurarR2}
              ganador={ganador} perdedor={null} destinoGanador="Continúa a Ronda 3 de Conference League" />
          );
        })}
      </div>
      {!co.r2Completa && <div style={{ color: t.alerta, fontSize: 12, marginBottom: 20 }}>Completa Ronda 2 (y que Champions/Europa League tengan sus resultados de Ronda 1 reales) para poder sortear la Ronda 3.</div>}

      <div style={{ color: t.textoSuave, fontSize: 12, marginBottom: 12 }}>Ronda 3 es automática: Ruta Campeones (6 propios + 2 reequilibrio de Champions R1) y Ruta Liga (43 propios + 9 de Europa League R2) — sin nada que añadir a mano.</div>
      <ControlesSorteo sorteo={co.sorteoR3} pools={extraerPlazas(co.poolsR3())} poolsListas={co.poolsR3Listas} onAuto={co.simularR3} onConfirmarManual={co.confirmarR3} colores={t} labelAuto={co.sorteoR3 ? "Volver a sortear la Ronda 3" : "Sortear Ronda 3"}
        onRestaurarSorteoReal={co.sorteoRealR3 ? co.restaurarSorteoR3 : undefined} hayCambioSobreSorteoReal={!!co.sorteoRealR3 && co.sorteoR3 !== co.sorteoRealR3} />

      {co.sorteoR3 && co.sorteoR3.error && <div style={{ color: t.alerta, fontSize: 13, marginBottom: 20 }}>{co.sorteoR3.error}</div>}
      {co.sorteoR3 && !co.sorteoR3.error && (
        <>
          <CabeceraRonda titulo={`RONDA 3 (${co.sorteoR3.real ? "sorteo real" : "sorteo simulado"})${co.sorteoR3.bloqueo ? " · ⚠️ bloqueo" : ""}`} fechas={CO_FECHAS.R3} colores={t} onRellenar={co.rellenarR3}
            onRestaurarTodos={co.restaurarTodoR3} disabledRestaurarTodos={!co.hayDivergenciaR3} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
            {co.sorteoR3.cruces.map((tie) => {
              const r = co.resolverGenerico(co.sorteoR3.cruces, co.resR3, tie.id);
              return (
                <TieCard key={tie.id} nombreA={tie.cabeza.nombre} paisA={tie.cabeza.pais} nombreB={tie.rival.nombre} paisB={tie.rival.pais} ruta={tie.ruta}
                  tie={tie} resultado={co.resR3[tie.id]} onChange={co.changeR3} onReset={co.resetR3} colores={t}
                  origen={co.origenR3[tie.id]} bloqueado={co.bloqueadoR3(tie.id)} onDesbloquear={co.desbloquearR3} onRestaurar={co.restaurarR3}
                  ganador={r?.ganador} perdedor={null} destinoGanador="Continúa al Playoff de Conference League" />
              );
            })}
          </div>
          {!co.r3Completa && <div style={{ color: t.alerta, fontSize: 12, marginBottom: 12 }}>Completa todos los resultados de Ronda 3 para poder sortear el Playoff.</div>}
          <EntrantesConfirmados titulo="Nuevos entrantes del Playoff (Ruta Liga): Brighton & Hove Albion (ENG), Atalanta (ITA), Getafe (ESP), Friburgo (GER), Mónaco (FRA) — confirmado por el listado de acceso oficial de la UEFA" lista={[]} colores={t} />
          <ControlesSorteo sorteo={co.sorteoPO} pools={extraerPlazas(co.poolsPO())} poolsListas={co.poolsPOListas} onAuto={co.simularPlayoff} onConfirmarManual={co.confirmarPO} colores={t} labelAuto={co.sorteoPO ? "Volver a sortear el Playoff" : "Sortear Playoff"}
            onRestaurarSorteoReal={co.sorteoRealPO ? co.restaurarSorteoPO : undefined} hayCambioSobreSorteoReal={!!co.sorteoRealPO && co.sorteoPO !== co.sorteoRealPO} />
        </>
      )}

      {co.sorteoPO && co.sorteoPO.error && <div style={{ color: t.alerta, fontSize: 13, marginBottom: 20 }}>{co.sorteoPO.error}</div>}
      {co.sorteoPO && !co.sorteoPO.error && (
        <>
          <CabeceraRonda titulo={`PLAYOFF (${co.sorteoPO.real ? "sorteo real" : "sorteo simulado"})${co.sorteoPO.bloqueo ? " · ⚠️ bloqueo" : ""}`} fechas={CO_FECHAS.PO} colores={t} onRellenar={co.rellenarPO}
            onRestaurarTodos={co.restaurarTodoPO} disabledRestaurarTodos={!co.hayDivergenciaPO} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
            {co.sorteoPO.cruces.map((tie) => {
              const r = co.resolverGenerico(co.sorteoPO.cruces, co.resPO, tie.id);
              return (
                <TieCard key={tie.id} nombreA={tie.cabeza.nombre} paisA={tie.cabeza.pais} nombreB={tie.rival.nombre} paisB={tie.rival.pais} ruta={tie.ruta}
                  tie={tie} resultado={co.resPO[tie.id]} onChange={co.changePO} onReset={co.resetPO} colores={t}
                  origen={co.origenPO[tie.id]} bloqueado={co.bloqueadoPO(tie.id)} onDesbloquear={co.desbloquearPO} onRestaurar={co.restaurarPO}
                  ganador={r?.ganador} perdedor={null} destinoGanador="Clasificado a la Fase de Liga de Conference League" />
              );
            })}
          </div>
        </>
      )}

      {co.clasificados && (
        <div style={{ background: t.tarjeta, border: `1px solid ${t.acento}`, borderRadius: 8, padding: 16, marginBottom: 20 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: t.acento, fontSize: 12, letterSpacing: 2, marginBottom: 10 }}>CLASIFICADOS A FASE DE LIGA</div>
          {co.clasificados.map((c, i) => <div key={i} style={{ color: t.texto, fontSize: 14, padding: "2px 0" }}>{c.nombre} ({c.pais})</div>)}
          <div style={{ color: t.textoSuave, fontSize: 11, marginTop: 10 }}>0 equipos clasificados directamente a la fase de liga — la Conference League no reparte plazas directas, las 36 se deciden por fase previa y playoff.</div>
          {(() => {
            const directosEL = el.perdedoresPO;
            return directosEL.length > 0 ? (
              <div style={{ marginTop: 10 }}>
                <div style={{ color: t.textoSuave, fontSize: 11 }}>+ directos desde Europa League (los 12 perdedores del Playoff, ambas rutas) — {directosEL.length}/12 cargados:</div>
                {directosEL.map((p, i) => <div key={i} style={{ color: t.texto, fontSize: 13, padding: "1px 0" }}>{p.perdedor} ({p.pais})</div>)}
              </div>
            ) : <div style={{ color: t.textoSuave, fontSize: 11, marginTop: 10 }}>+ los 12 perdedores del Playoff de Europa League (ambas rutas) — aún no cargados, resuelve esa ronda en Europa League</div>;
          })()}
        </div>
      )}

      <FaseLigaPanel
        pool={co.poolLiga} liga={co.liga} cfg={FL_CFG_UECL} colores={t}
        descripcion={<>36 equipos en 6 bombos de 6 por coeficiente UEFA. Cada equipo juega 6 partidos contra 6 rivales distintos:
          1 de cada bombo. Para repartir casa/fuera los bombos van emparejados (1-2, 3-4 y 5-6): dentro de cada par se juega
          un partido en casa y otro fuera, garantizando 3 en casa y 3 fuera. Prohibido enfrentarse a clubes de la propia
          federación y máximo 2 rivales de una misma federación ajena (Art. 16 del reglamento UEFA).</>} />
    </div>
  );
}

// ============================================================
// DATOS — UEFA NATIONS LEAGUE 2026/27 (selecciones)
// Grupos reales del sorteo de febrero de 2026. Los bombos salen de la
// clasificación general final de la Nations League 2024/25: dentro de cada
// liga, ranks 1-4 = bombo 1, 5-8 = bombo 2, 9-12 = bombo 3, 13-16 = bombo 4.
// En la Liga D (2 grupos de 3, ranks 49-54) los bombos van de dos en dos.
// ============================================================
// Orden = clasificación general final NL 2024/25 (rank = índice + 1). Verificado posición
// por posición contra el Anexo C del reglamento UEFA 2026/27 ("2026/27 UEFA Nations League
// Access List"). Rusia ocupa el puesto 55 en el anexo pero está suspendida y no compite:
// no aparece aquí ni en los 54 equipos reales de NL_GRUPOS.
const NL_RANKING = [
  "Portugal", "España", "Francia", "Alemania", "Italia", "Países Bajos", "Dinamarca", "Croacia",
  "Serbia", "Bélgica", "Inglaterra", "Noruega", "Gales", "Chequia", "Grecia", "Turquía",
  "Escocia", "Hungría", "Polonia", "Israel", "Suiza", "Bosnia y Herzegovina", "Austria", "Ucrania",
  "Eslovenia", "Georgia", "República de Irlanda", "Rumanía", "Suecia", "Macedonia del Norte", "Irlanda del Norte", "Kosovo",
  "Islandia", "Albania", "Montenegro", "Kazajistán", "Finlandia", "Eslovaquia", "Bulgaria", "Armenia",
  "Bielorrusia", "Islas Feroe", "Chipre", "Estonia", "Letonia", "Luxemburgo", "Moldavia", "San Marino",
  "Azerbaiyán", "Lituania", "Gibraltar", "Malta", "Liechtenstein", "Andorra",
];
const NL_GRUPOS = {
  A: {
    A1: ["Francia", "Italia", "Bélgica", "Turquía"],
    A2: ["Alemania", "Países Bajos", "Serbia", "Grecia"],
    A3: ["España", "Croacia", "Inglaterra", "Chequia"],
    A4: ["Portugal", "Dinamarca", "Noruega", "Gales"],
  },
  B: {
    B1: ["Escocia", "Suiza", "Eslovenia", "Macedonia del Norte"],
    B2: ["Hungría", "Ucrania", "Georgia", "Irlanda del Norte"],
    B3: ["Israel", "Austria", "República de Irlanda", "Kosovo"],
    B4: ["Polonia", "Bosnia y Herzegovina", "Rumanía", "Suecia"],
  },
  C: {
    C1: ["Albania", "Finlandia", "Bielorrusia", "San Marino"],
    C2: ["Montenegro", "Armenia", "Chipre", "Letonia"],
    C3: ["Kazajistán", "Eslovaquia", "Islas Feroe", "Moldavia"],
    C4: ["Islandia", "Bulgaria", "Estonia", "Luxemburgo"],
  },
  D: {
    D1: ["Gibraltar", "Malta", "Andorra"],
    D2: ["Lituania", "Azerbaiyán", "Liechtenstein"],
  },
};
const NL_RANK = new Map(NL_RANKING.map((n, i) => [n, i + 1]));
// Bombo dentro de la liga para A/B/C (cuartiles del ranking general: 1-4=B1,
// 5-8=B2, etc.), verificado contra el sorteo real. La Liga D se sortea con una
// clasificación de acceso propia que no se deriva del ranking general, así que
// devuelve -1 (no se muestra bombo) en vez de inventar uno.
function nlBomboDe(nombre) {
  const r = NL_RANK.get(nombre);
  if (r === undefined || r > 48) return -1;
  const off = r <= 16 ? 0 : r <= 32 ? 16 : 32;
  return Math.floor((r - off - 1) / 4);
}
const NL_LIGA_META = {
  A: { color: "#D4A94C", nombre: "Liga A", sub: "16 selecciones · 4 grupos de 4 · 6 jornadas · Final a Cuatro (arriba) y descensos a B" },
  B: { color: "#E8734A", nombre: "Liga B", sub: "16 selecciones · 4 grupos de 4 · 6 jornadas · ascensos a A y descensos a C" },
  C: { color: "#4A90D4", nombre: "Liga C", sub: "16 selecciones · 4 grupos de 4 · 6 jornadas · ascensos a B y descensos a D" },
  D: { color: "#5BBB7B", nombre: "Liga D", sub: "6 selecciones · 2 grupos de 3 · 6 jornadas · ascensos a C" },
};
const TEMA_NL = { fondo: "#0A0E17", tarjeta: "#101827", borde: "#1E2A3C", acento: "#4A90D4", texto: "#F4F1E8", textoSuave: "#8A97A8", alerta: "#E8734A", inputBg: "#0A0E17", inputBorder: "#2A3A54" };

// Calendario real de la fase de liga 2026/27 (fuente: UEFA.com, fixtures
// actualizados 18/09/2026), cargado partido a partido en las 6 jornadas
// (24/09-17/11/2026), igual que UCL_JORNADA_REAL/UEL_JORNADA_REAL/
// UECL_JORNADA_REAL. Sustituye una plantilla genérica por posición de bombo
// que se aplicaba igual a los 12 grupos de 4 (A/B/C) y que, verificado contra
// este fixture, no reproducía el emparejamiento real por jornada en ningún
// grupo comprobado (p. ej. grupo A1: J1 real es Italia-Bélgica/Turquía-Francia,
// la plantilla daba Turquía-Italia/Bélgica-Francia — emparejamientos distintos,
// no solo local/visitante invertido). Los dos grupos de 3 de la Liga D sí
// coincidían ya con el calendario real (cargados el 30/08/2026) y se
// mantienen igual, solo se les añade hora. Fecha de cada partido en formato
// abreviado (día + fecha, sin repetir mes/año); se expande en `nlFechaPartido`.
const NL_CALENDARIO_REAL = {
  A1: [
    [{ local: "Italia", visitante: "Bélgica", dia: "Vie 25", hora: "20:45" }, { local: "Turquía", visitante: "Francia", dia: "Vie 25", hora: "20:45" }],
    [{ local: "Bélgica", visitante: "Francia", dia: "Lun 28", hora: "20:45" }, { local: "Turquía", visitante: "Italia", dia: "Lun 28", hora: "20:45" }],
    [{ local: "Francia", visitante: "Italia", dia: "Vie 2", hora: "20:45" }, { local: "Bélgica", visitante: "Turquía", dia: "Vie 2", hora: "20:45" }],
    [{ local: "Francia", visitante: "Bélgica", dia: "Lun 5", hora: "20:45" }, { local: "Italia", visitante: "Turquía", dia: "Lun 5", hora: "20:45" }],
    [{ local: "Turquía", visitante: "Bélgica", dia: "Jue 12", hora: "18:00" }, { local: "Italia", visitante: "Francia", dia: "Jue 12", hora: "20:45" }],
    [{ local: "Francia", visitante: "Turquía", dia: "Dom 15", hora: "20:45" }, { local: "Bélgica", visitante: "Italia", dia: "Dom 15", hora: "20:45" }],
  ],
  A2: [
    [{ local: "Países Bajos", visitante: "Alemania", dia: "Jue 24", hora: "20:45" }, { local: "Serbia", visitante: "Grecia", dia: "Jue 24", hora: "20:45" }],
    [{ local: "Serbia", visitante: "Países Bajos", dia: "Dom 27", hora: "18:00" }, { local: "Alemania", visitante: "Grecia", dia: "Dom 27", hora: "20:45" }],
    [{ local: "Grecia", visitante: "Países Bajos", dia: "Jue 1", hora: "20:45" }, { local: "Alemania", visitante: "Serbia", dia: "Jue 1", hora: "20:45" }],
    [{ local: "Países Bajos", visitante: "Serbia", dia: "Dom 4", hora: "20:45" }, { local: "Grecia", visitante: "Alemania", dia: "Dom 4", hora: "20:45" }],
    [{ local: "Países Bajos", visitante: "Grecia", dia: "Vie 13", hora: "20:45" }, { local: "Serbia", visitante: "Alemania", dia: "Vie 13", hora: "20:45" }],
    [{ local: "Alemania", visitante: "Países Bajos", dia: "Lun 16", hora: "20:45" }, { local: "Grecia", visitante: "Serbia", dia: "Lun 16", hora: "20:45" }],
  ],
  A3: [
    [{ local: "Inglaterra", visitante: "España", dia: "Sáb 26", hora: "20:45" }, { local: "Chequia", visitante: "Croacia", dia: "Sáb 26", hora: "20:45" }],
    [{ local: "España", visitante: "Croacia", dia: "Mar 29", hora: "20:45" }, { local: "Chequia", visitante: "Inglaterra", dia: "Mar 29", hora: "20:45" }],
    [{ local: "Croacia", visitante: "Inglaterra", dia: "Sáb 3", hora: "18:00" }, { local: "España", visitante: "Chequia", dia: "Sáb 3", hora: "20:45" }],
    [{ local: "Croacia", visitante: "España", dia: "Mar 6", hora: "20:45" }, { local: "Inglaterra", visitante: "Chequia", dia: "Mar 6", hora: "20:45" }],
    [{ local: "Chequia", visitante: "España", dia: "Jue 12", hora: "20:45" }, { local: "Inglaterra", visitante: "Croacia", dia: "Jue 12", hora: "20:45" }],
    [{ local: "Croacia", visitante: "Chequia", dia: "Dom 15", hora: "20:45" }, { local: "España", visitante: "Inglaterra", dia: "Dom 15", hora: "20:45" }],
  ],
  A4: [
    [{ local: "Portugal", visitante: "Gales", dia: "Jue 24", hora: "20:45" }, { local: "Noruega", visitante: "Dinamarca", dia: "Jue 24", hora: "20:45" }],
    [{ local: "Dinamarca", visitante: "Gales", dia: "Dom 27", hora: "18:00" }, { local: "Noruega", visitante: "Portugal", dia: "Dom 27", hora: "20:45" }],
    [{ local: "Gales", visitante: "Noruega", dia: "Jue 1", hora: "20:45" }, { local: "Dinamarca", visitante: "Portugal", dia: "Jue 1", hora: "20:45" }],
    [{ local: "Portugal", visitante: "Noruega", dia: "Dom 4", hora: "20:45" }, { local: "Gales", visitante: "Dinamarca", dia: "Dom 4", hora: "20:45" }],
    [{ local: "Noruega", visitante: "Gales", dia: "Sáb 14", hora: "18:00" }, { local: "Portugal", visitante: "Dinamarca", dia: "Sáb 14", hora: "20:45" }],
    [{ local: "Dinamarca", visitante: "Noruega", dia: "Mar 17", hora: "20:45" }, { local: "Gales", visitante: "Portugal", dia: "Mar 17", hora: "20:45" }],
  ],
  B1: [
    [{ local: "Eslovenia", visitante: "Escocia", dia: "Sáb 26", hora: "15:00" }, { local: "Macedonia del Norte", visitante: "Suiza", dia: "Sáb 26", hora: "20:45" }],
    [{ local: "Eslovenia", visitante: "Macedonia del Norte", dia: "Mar 29", hora: "20:45" }, { local: "Escocia", visitante: "Suiza", dia: "Mar 29", hora: "20:45" }],
    [{ local: "Suiza", visitante: "Eslovenia", dia: "Sáb 3", hora: "20:45" }, { local: "Macedonia del Norte", visitante: "Escocia", dia: "Sáb 3", hora: "20:45" }],
    [{ local: "Suiza", visitante: "Macedonia del Norte", dia: "Mar 6", hora: "20:45" }, { local: "Escocia", visitante: "Eslovenia", dia: "Mar 6", hora: "20:45" }],
    [{ local: "Escocia", visitante: "Macedonia del Norte", dia: "Vie 13", hora: "20:45" }, { local: "Eslovenia", visitante: "Suiza", dia: "Vie 13", hora: "20:45" }],
    [{ local: "Suiza", visitante: "Escocia", dia: "Lun 16", hora: "20:45" }, { local: "Macedonia del Norte", visitante: "Eslovenia", dia: "Lun 16", hora: "20:45" }],
  ],
  B2: [
    [{ local: "Georgia", visitante: "Irlanda del Norte", dia: "Vie 25", hora: "18:00" }, { local: "Hungría", visitante: "Ucrania", dia: "Vie 25", hora: "20:45" }],
    [{ local: "Georgia", visitante: "Ucrania", dia: "Lun 28", hora: "18:00" }, { local: "Irlanda del Norte", visitante: "Hungría", dia: "Lun 28", hora: "20:45" }],
    [{ local: "Ucrania", visitante: "Irlanda del Norte", dia: "Vie 2", hora: "20:45" }, { local: "Hungría", visitante: "Georgia", dia: "Vie 2", hora: "20:45" }],
    [{ local: "Ucrania", visitante: "Hungría", dia: "Lun 5", hora: "20:45" }, { local: "Irlanda del Norte", visitante: "Georgia", dia: "Lun 5", hora: "20:45" }],
    [{ local: "Georgia", visitante: "Hungría", dia: "Sáb 14", hora: "18:00" }, { local: "Irlanda del Norte", visitante: "Ucrania", dia: "Sáb 14", hora: "20:45" }],
    [{ local: "Ucrania", visitante: "Georgia", dia: "Mar 17", hora: "20:45" }, { local: "Hungría", visitante: "Irlanda del Norte", dia: "Mar 17", hora: "20:45" }],
  ],
  B3: [
    [{ local: "Austria", visitante: "Israel", dia: "Jue 24", hora: "20:45" }, { local: "Kosovo", visitante: "República de Irlanda", dia: "Jue 24", hora: "20:45" }],
    [{ local: "Austria", visitante: "Kosovo", dia: "Dom 27", hora: "18:00" }, { local: "Israel", visitante: "República de Irlanda", dia: "Dom 27", hora: "20:45" }],
    [{ local: "Israel", visitante: "Kosovo", dia: "Jue 1", hora: "20:45" }, { local: "República de Irlanda", visitante: "Austria", dia: "Jue 1", hora: "20:45" }],
    [{ local: "Kosovo", visitante: "Austria", dia: "Dom 4", hora: "18:00" }, { local: "República de Irlanda", visitante: "Israel", dia: "Dom 4", hora: "20:45" }],
    [{ local: "Kosovo", visitante: "Israel", dia: "Sáb 14", hora: "15:00" }, { local: "Austria", visitante: "República de Irlanda", dia: "Sáb 14", hora: "20:45" }],
    [{ local: "Israel", visitante: "Austria", dia: "Mar 17", hora: "20:45" }, { local: "República de Irlanda", visitante: "Kosovo", dia: "Mar 17", hora: "20:45" }],
  ],
  B4: [
    [{ local: "Polonia", visitante: "Bosnia y Herzegovina", dia: "Vie 25", hora: "20:45" }, { local: "Suecia", visitante: "Rumanía", dia: "Vie 25", hora: "20:45" }],
    [{ local: "Rumanía", visitante: "Bosnia y Herzegovina", dia: "Lun 28", hora: "20:45" }, { local: "Suecia", visitante: "Polonia", dia: "Lun 28", hora: "20:45" }],
    [{ local: "Polonia", visitante: "Rumanía", dia: "Vie 2", hora: "20:45" }, { local: "Bosnia y Herzegovina", visitante: "Suecia", dia: "Vie 2", hora: "20:45" }],
    [{ local: "Rumanía", visitante: "Suecia", dia: "Lun 5", hora: "20:45" }, { local: "Bosnia y Herzegovina", visitante: "Polonia", dia: "Lun 5", hora: "20:45" }],
    [{ local: "Suecia", visitante: "Bosnia y Herzegovina", dia: "Sáb 14", hora: "20:45" }, { local: "Rumanía", visitante: "Polonia", dia: "Sáb 14", hora: "20:45" }],
    [{ local: "Bosnia y Herzegovina", visitante: "Rumanía", dia: "Mar 17", hora: "20:45" }, { local: "Polonia", visitante: "Suecia", dia: "Mar 17", hora: "20:45" }],
  ],
  C1: [
    [{ local: "San Marino", visitante: "Finlandia", dia: "Sáb 26", hora: "18:00" }, { local: "Albania", visitante: "Bielorrusia", dia: "Sáb 26", hora: "20:45" }],
    [{ local: "Finlandia", visitante: "Bielorrusia", dia: "Mar 29", hora: "18:00" }, { local: "San Marino", visitante: "Albania", dia: "Mar 29", hora: "20:45" }],
    [{ local: "Finlandia", visitante: "Albania", dia: "Sáb 3", hora: "15:00" }, { local: "Bielorrusia", visitante: "San Marino", dia: "Sáb 3", hora: "18:00" }],
    [{ local: "Albania", visitante: "San Marino", dia: "Mar 6", hora: "20:45" }, { local: "Bielorrusia", visitante: "Finlandia", dia: "Mar 6", hora: "20:45" }],
    [{ local: "Albania", visitante: "Finlandia", dia: "Jue 12", hora: "20:45" }, { local: "San Marino", visitante: "Bielorrusia", dia: "Jue 12", hora: "20:45" }],
    [{ local: "Finlandia", visitante: "San Marino", dia: "Dom 15", hora: "18:00" }, { local: "Bielorrusia", visitante: "Albania", dia: "Dom 15", hora: "18:00" }],
  ],
  C2: [
    [{ local: "Armenia", visitante: "Letonia", dia: "Vie 25", hora: "18:00" }, { local: "Montenegro", visitante: "Chipre", dia: "Vie 25", hora: "20:45" }],
    [{ local: "Armenia", visitante: "Montenegro", dia: "Lun 28", hora: "18:00" }, { local: "Letonia", visitante: "Chipre", dia: "Lun 28", hora: "18:00" }],
    [{ local: "Letonia", visitante: "Montenegro", dia: "Vie 2", hora: "18:00" }, { local: "Chipre", visitante: "Armenia", dia: "Vie 2", hora: "18:00" }],
    [{ local: "Chipre", visitante: "Letonia", dia: "Lun 5", hora: "18:00" }, { local: "Montenegro", visitante: "Armenia", dia: "Lun 5", hora: "20:45" }],
    [{ local: "Armenia", visitante: "Chipre", dia: "Jue 12", hora: "18:00" }, { local: "Montenegro", visitante: "Letonia", dia: "Jue 12", hora: "20:45" }],
    [{ local: "Letonia", visitante: "Armenia", dia: "Dom 15", hora: "15:00" }, { local: "Chipre", visitante: "Montenegro", dia: "Dom 15", hora: "15:00" }],
  ],
  C3: [
    [{ local: "Islas Feroe", visitante: "Kazajistán", dia: "Sáb 26", hora: "18:00" }, { local: "Eslovaquia", visitante: "Moldavia", dia: "Sáb 26", hora: "20:45" }],
    [{ local: "Moldavia", visitante: "Islas Feroe", dia: "Mar 29", hora: "18:00" }, { local: "Eslovaquia", visitante: "Kazajistán", dia: "Mar 29", hora: "20:45" }],
    [{ local: "Kazajistán", visitante: "Moldavia", dia: "Vie 2", hora: "16:00" }, { local: "Islas Feroe", visitante: "Eslovaquia", dia: "Vie 2", hora: "20:45" }],
    [{ local: "Kazajistán", visitante: "Islas Feroe", dia: "Mar 6", hora: "16:00" }, { local: "Moldavia", visitante: "Eslovaquia", dia: "Mar 6", hora: "20:45" }],
    [{ local: "Moldavia", visitante: "Kazajistán", dia: "Vie 13", hora: "18:00" }, { local: "Eslovaquia", visitante: "Islas Feroe", dia: "Vie 13", hora: "20:45" }],
    [{ local: "Islas Feroe", visitante: "Moldavia", dia: "Lun 16", hora: "16:00" }, { local: "Kazajistán", visitante: "Eslovaquia", dia: "Lun 16", hora: "16:00" }],
  ],
  C4: [
    [{ local: "Islandia", visitante: "Estonia", dia: "Sáb 26", hora: "18:00" }, { local: "Bulgaria", visitante: "Luxemburgo", dia: "Sáb 26", hora: "18:00" }],
    [{ local: "Bulgaria", visitante: "Estonia", dia: "Mar 29", hora: "20:45" }, { local: "Luxemburgo", visitante: "Islandia", dia: "Mar 29", hora: "20:45" }],
    [{ local: "Islandia", visitante: "Bulgaria", dia: "Sáb 3", hora: "18:00" }, { local: "Estonia", visitante: "Luxemburgo", dia: "Sáb 3", hora: "18:00" }],
    [{ local: "Luxemburgo", visitante: "Bulgaria", dia: "Mar 6", hora: "20:45" }, { local: "Estonia", visitante: "Islandia", dia: "Mar 6", hora: "20:45" }],
    [{ local: "Luxemburgo", visitante: "Estonia", dia: "Vie 13", hora: "20:45" }, { local: "Bulgaria", visitante: "Islandia", dia: "Vie 13", hora: "20:45" }],
    [{ local: "Islandia", visitante: "Luxemburgo", dia: "Lun 16", hora: "18:00" }, { local: "Estonia", visitante: "Bulgaria", dia: "Lun 16", hora: "18:00" }],
  ],
  D1: [
    [{ local: "Andorra", visitante: "Malta", dia: "Jue 24", hora: "18:00" }],
    [{ local: "Gibraltar", visitante: "Andorra", dia: "Dom 27", hora: "18:00" }],
    [{ local: "Malta", visitante: "Gibraltar", dia: "Jue 1", hora: "20:45" }],
    [{ local: "Malta", visitante: "Andorra", dia: "Dom 4", hora: "18:00" }],
    [{ local: "Andorra", visitante: "Gibraltar", dia: "Vie 13", hora: "20:45" }],
    [{ local: "Gibraltar", visitante: "Malta", dia: "Lun 16", hora: "20:45" }],
  ],
  D2: [
    [{ local: "Liechtenstein", visitante: "Lituania", dia: "Jue 24", hora: "20:45" }],
    [{ local: "Lituania", visitante: "Azerbaiyán", dia: "Dom 27", hora: "15:00" }],
    [{ local: "Azerbaiyán", visitante: "Liechtenstein", dia: "Jue 1", hora: "18:00" }],
    [{ local: "Azerbaiyán", visitante: "Lituania", dia: "Dom 4", hora: "15:00" }],
    [{ local: "Liechtenstein", visitante: "Azerbaiyán", dia: "Vie 13", hora: "20:45" }],
    [{ local: "Lituania", visitante: "Liechtenstein", dia: "Lun 16", hora: "18:00" }],
  ],
};
function nlFixturesGrupo(gid) {
  const partidos = [];
  NL_CALENDARIO_REAL[gid].forEach((ronda, r) => ronda.forEach(({ local, visitante, dia, hora }) =>
    partidos.push({ jornada: r + 1, local, visitante, dia, hora, clave: `${gid}|${local}|${visitante}` })));
  return partidos;
}
// Día completo por partido en vez del rango genérico de NL_FECHAS_JORNADA: una
// jornada puede repartirse en más de un día (p. ej. J1 va de jueves a sábado),
// así que el rango no dice qué día juega cada partido en concreto. `m.dia` ya
// trae el formato abreviado ("Vie 25"); se expande solo el nombre del día.
const NL_DIA_ABREV_A_COMPLETO = { Lun: "lunes", Mar: "martes", Mié: "miércoles", Jue: "jueves", Vie: "viernes", Sáb: "sábado", Dom: "domingo" };
function nlFechaPartido(jornada, m) {
  if (!m.dia && !m.hora) return `J${jornada}`;
  const [abrev, numero] = (m.dia || "").split(" ");
  const diaCompleto = NL_DIA_ABREV_A_COMPLETO[abrev];
  const fecha = diaCompleto ? `${diaCompleto} ${numero}` : m.dia;
  return [`J${jornada}`, [fecha, m.hora && `${m.hora}h`].filter(Boolean).join(" - ")].filter(Boolean).join(" ");
}

// Resultados reales de la Jornada 1 (24-26/09/2026, fuente: UEFA.com), cargados
// con el mismo patrón real/editado/restaurar que UCL_RESULTADOS_JORNADA1_REAL /
// UEL_RESULTADOS_JORNADA1_REAL (useOrigenResultados, ver useNationsLeague más
// abajo) — la Nations League no tenía hasta ahora ningún mecanismo de
// resultado real, solo el useState plano de simulación manual. Cargado en dos
// tandas: 24-25/09 (16 partidos, Montenegro-Chipre confirmado el 25/09 tras
// quedar pendiente en la carga inicial) y 26/09 (10 partidos de B1/C1/C3/C4/A3).
// Islas Feroe-Kazajistán (C3): la web de UEFA.com escribe "Kazajstán" (sin la
// segunda "i"), distinto del nombre ya usado en todo el resto del código
// (NL_RANKING, NL_GRUPOS, banderas). Se mantiene aquí "Kazajistán" para que la
// clave coincida con el resto del dataset del equipo (bombo, resto de
// jornadas) — renombrar el equipo en todo el código es una decisión de
// alcance mayor, pendiente para Carlos, no un efecto colateral de esta carga.
const NL_RESULTADOS_JORNADA1_REAL = {
  "A1|Italia|Bélgica": { gl: 0, gv: 2 },
  "A1|Turquía|Francia": { gl: 0, gv: 1 },
  "A2|Países Bajos|Alemania": { gl: 1, gv: 1 },
  "A2|Serbia|Grecia": { gl: 1, gv: 2 },
  "A3|Inglaterra|España": { gl: 2, gv: 3 },
  "A3|Chequia|Croacia": { gl: 1, gv: 2 },
  "A4|Portugal|Gales": { gl: 1, gv: 0 },
  "A4|Noruega|Dinamarca": { gl: 3, gv: 2 },
  "B1|Eslovenia|Escocia": { gl: 0, gv: 0 },
  "B1|Macedonia del Norte|Suiza": { gl: 0, gv: 3 },
  "B2|Georgia|Irlanda del Norte": { gl: 0, gv: 1 },
  "B2|Hungría|Ucrania": { gl: 0, gv: 1 },
  "B3|Austria|Israel": { gl: 3, gv: 1 },
  "B3|Kosovo|República de Irlanda": { gl: 1, gv: 0 },
  "B4|Polonia|Bosnia y Herzegovina": { gl: 0, gv: 0 },
  "B4|Suecia|Rumanía": { gl: 2, gv: 1 },
  "C1|San Marino|Finlandia": { gl: 0, gv: 7 },
  "C1|Albania|Bielorrusia": { gl: 2, gv: 0 },
  "C2|Armenia|Letonia": { gl: 2, gv: 0 },
  "C2|Montenegro|Chipre": { gl: 2, gv: 1 },
  "C3|Eslovaquia|Moldavia": { gl: 2, gv: 0 },
  "C3|Islas Feroe|Kazajistán": { gl: 1, gv: 1 },
  "C4|Islandia|Estonia": { gl: 1, gv: 1 },
  "C4|Bulgaria|Luxemburgo": { gl: 1, gv: 2 },
  "D1|Andorra|Malta": { gl: 1, gv: 2 },
  "D2|Liechtenstein|Lituania": { gl: 0, gv: 2 },
};
// Resultados reales de la Jornada 2 (27-29/09/2026, fuente: UEFA.com), mismo
// patrón que NL_RESULTADOS_JORNADA1_REAL. Cargada en dos tandas: 27/09 (8
// partidos de A2/A4/B3/D1/D2) y 28-29/09 (18 partidos restantes de
// A1/A3/B1/B2/B4/C1/C2/C3/C4), completando los 26/26 de la jornada.
const NL_RESULTADOS_JORNADA2_REAL = {
  "A1|Bélgica|Francia": { gl: 0, gv: 1 },
  "A1|Turquía|Italia": { gl: 1, gv: 4 },
  "A2|Serbia|Países Bajos": { gl: 1, gv: 2 },
  "A2|Alemania|Grecia": { gl: 0, gv: 1 },
  "A3|Chequia|Inglaterra": { gl: 0, gv: 2 },
  "A3|España|Croacia": { gl: 4, gv: 1 },
  "A4|Dinamarca|Gales": { gl: 2, gv: 0 },
  "A4|Noruega|Portugal": { gl: 1, gv: 2 },
  "B1|Escocia|Suiza": { gl: 0, gv: 3 },
  "B1|Eslovenia|Macedonia del Norte": { gl: 2, gv: 0 },
  "B2|Georgia|Ucrania": { gl: 0, gv: 0 },
  "B2|Irlanda del Norte|Hungría": { gl: 0, gv: 0 },
  "B3|Austria|Kosovo": { gl: 3, gv: 1 },
  "B3|Israel|República de Irlanda": { gl: 0, gv: 3 },
  "B4|Rumanía|Bosnia y Herzegovina": { gl: 2, gv: 4 },
  "B4|Suecia|Polonia": { gl: 3, gv: 1 },
  "C1|Finlandia|Bielorrusia": { gl: 0, gv: 0 },
  "C1|San Marino|Albania": { gl: 0, gv: 3 },
  "C2|Armenia|Montenegro": { gl: 2, gv: 3 },
  "C2|Letonia|Chipre": { gl: 0, gv: 0 },
  "C3|Moldavia|Islas Feroe": { gl: 1, gv: 1 },
  "C3|Eslovaquia|Kazajistán": { gl: 2, gv: 1 },
  "C4|Bulgaria|Estonia": { gl: 0, gv: 0 },
  "C4|Luxemburgo|Islandia": { gl: 0, gv: 3 },
  "D1|Gibraltar|Andorra": { gl: 0, gv: 0 },
  "D2|Lituania|Azerbaiyán": { gl: 1, gv: 1 },
};
// Resultados reales de la Jornada 3 (1-3/10/2026, fuente: UEFA.com), mismo
// patrón que las jornadas anteriores. 26/26 partidos de la jornada
// verificados contra NL_CALENDARIO_REAL antes de cargar (las 14 grupos). La
// web de UEFA en español escribe "Kazajstán" para este equipo; se mantiene
// "Kazajistán" por el mismo motivo ya documentado en la Jornada 1 (coincidir
// con la clave usada en el resto del dataset del equipo).
const NL_RESULTADOS_JORNADA3_REAL = {
  "A1|Francia|Italia": { gl: 1, gv: 1 },
  "A1|Bélgica|Turquía": { gl: 3, gv: 0 },
  "A2|Grecia|Países Bajos": { gl: 2, gv: 2 },
  "A2|Alemania|Serbia": { gl: 2, gv: 0 },
  "A3|Croacia|Inglaterra": { gl: 0, gv: 7 },
  "A3|España|Chequia": { gl: 3, gv: 1 },
  "A4|Gales|Noruega": { gl: 2, gv: 1 },
  "A4|Dinamarca|Portugal": { gl: 2, gv: 4 },
  "B1|Suiza|Eslovenia": { gl: 2, gv: 1 },
  "B1|Macedonia del Norte|Escocia": { gl: 0, gv: 2 },
  "B2|Ucrania|Irlanda del Norte": { gl: 0, gv: 3 },
  "B2|Hungría|Georgia": { gl: 1, gv: 0 },
  "B3|Israel|Kosovo": { gl: 0, gv: 0 },
  "B3|República de Irlanda|Austria": { gl: 2, gv: 2 },
  "B4|Polonia|Rumanía": { gl: 6, gv: 0 },
  "B4|Bosnia y Herzegovina|Suecia": { gl: 1, gv: 1 },
  "C1|Finlandia|Albania": { gl: 2, gv: 1 },
  "C1|Bielorrusia|San Marino": { gl: 4, gv: 0 },
  "C2|Letonia|Montenegro": { gl: 1, gv: 2 },
  "C2|Chipre|Armenia": { gl: 2, gv: 0 },
  "C3|Kazajistán|Moldavia": { gl: 1, gv: 2 },
  "C3|Islas Feroe|Eslovaquia": { gl: 1, gv: 1 },
  "C4|Islandia|Bulgaria": { gl: 3, gv: 0 },
  "C4|Estonia|Luxemburgo": { gl: 1, gv: 0 },
  "D1|Malta|Gibraltar": { gl: 1, gv: 1 },
  "D2|Azerbaiyán|Liechtenstein": { gl: 0, gv: 0 },
};
// Resultados reales de la Jornada 4 (4-6/10/2026, fuente: UEFA.com), mismo
// patrón que las jornadas anteriores. 26/26 partidos de la jornada
// verificados contra NL_CALENDARIO_REAL antes de cargar (las 14 grupos).
const NL_RESULTADOS_JORNADA4_REAL = {
  "A1|Francia|Bélgica": { gl: 4, gv: 1 },
  "A1|Italia|Turquía": { gl: 3, gv: 1 },
  "A2|Grecia|Alemania": { gl: 0, gv: 0 },
  "A2|Países Bajos|Serbia": { gl: 2, gv: 1 },
  "A3|Croacia|España": { gl: 1, gv: 2 },
  "A3|Inglaterra|Chequia": { gl: 3, gv: 0 },
  "A4|Portugal|Noruega": { gl: 2, gv: 1 },
  "A4|Gales|Dinamarca": { gl: 0, gv: 1 },
  "B1|Escocia|Eslovenia": { gl: 1, gv: 2 },
  "B1|Suiza|Macedonia del Norte": { gl: 3, gv: 0 },
  "B2|Irlanda del Norte|Georgia": { gl: 0, gv: 0 },
  "B2|Ucrania|Hungría": { gl: 1, gv: 2 },
  "B3|Kosovo|Austria": { gl: 1, gv: 1 },
  "B3|República de Irlanda|Israel": { gl: 1, gv: 1 },
  "B4|Bosnia y Herzegovina|Polonia": { gl: 1, gv: 0 },
  "B4|Rumanía|Suecia": { gl: 0, gv: 1 },
  "C1|Albania|San Marino": { gl: 2, gv: 1 },
  "C1|Bielorrusia|Finlandia": { gl: 1, gv: 0 },
  "C2|Chipre|Letonia": { gl: 2, gv: 1 },
  "C2|Montenegro|Armenia": { gl: 0, gv: 0 },
  "C3|Kazajistán|Islas Feroe": { gl: 2, gv: 2 },
  "C3|Moldavia|Eslovaquia": { gl: 0, gv: 4 },
  "C4|Estonia|Islandia": { gl: 0, gv: 0 },
  "C4|Luxemburgo|Bulgaria": { gl: 0, gv: 2 },
  "D1|Malta|Andorra": { gl: 1, gv: 0 },
  "D2|Azerbaiyán|Lituania": { gl: 1, gv: 0 },
};
// Resultados reales de la Jornada 5 (12-14/11/2026): 26/26 partidos, las 14
// grupos. Cargada en dos tandas: jueves 12/11 (8, parcial por decisión de Carlos
// el 13/11) y viernes 13 y sábado 14/11 (10 + 8, 15/11). Verificados contra
// NL_CALENDARIO_REAL antes de cargar. Inglaterra–Croacia (12/11) e Irlanda del
// Norte–Ucrania (14/11) llegaron sin el minuto de partido; Carlos confirmó ambos
// marcadores como finales el 15/11.
const NL_RESULTADOS_JORNADA5_REAL = {
  "A1|Turquía|Bélgica": { gl: 1, gv: 2 },
  "C2|Armenia|Chipre": { gl: 1, gv: 1 },
  "A3|Chequia|España": { gl: 0, gv: 2 },
  "C1|Albania|Finlandia": { gl: 2, gv: 0 },
  "C2|Montenegro|Letonia": { gl: 2, gv: 1 },
  "C1|San Marino|Bielorrusia": { gl: 0, gv: 2 },
  "A1|Italia|Francia": { gl: 3, gv: 1 },
  "A3|Inglaterra|Croacia": { gl: 2, gv: 1 },
  "C3|Moldavia|Kazajistán": { gl: 2, gv: 1 },
  "C3|Eslovaquia|Islas Feroe": { gl: 2, gv: 2 },
  "C4|Luxemburgo|Estonia": { gl: 0, gv: 1 },
  "C4|Bulgaria|Islandia": { gl: 0, gv: 5 },
  "D1|Andorra|Gibraltar": { gl: 2, gv: 0 },
  "D2|Liechtenstein|Azerbaiyán": { gl: 0, gv: 1 },
  "A2|Países Bajos|Grecia": { gl: 7, gv: 0 },
  "A2|Serbia|Alemania": { gl: 1, gv: 3 },
  "B1|Escocia|Macedonia del Norte": { gl: 2, gv: 1 },
  "B1|Eslovenia|Suiza": { gl: 0, gv: 0 },
  "B3|Kosovo|Israel": { gl: 0, gv: 0 },
  "A4|Noruega|Gales": { gl: 3, gv: 1 },
  "B2|Georgia|Hungría": { gl: 0, gv: 2 },
  "B4|Suecia|Bosnia y Herzegovina": { gl: 3, gv: 2 },
  "B4|Rumanía|Polonia": { gl: 2, gv: 1 },
  "A4|Portugal|Dinamarca": { gl: 1, gv: 4 },
  "B3|Austria|República de Irlanda": { gl: 1, gv: 0 },
  "B2|Irlanda del Norte|Ucrania": { gl: 1, gv: 0 },
};
// Resultados reales de la Jornada 6 (15-17/11/2026): 26/26. Primero 8 (15/11) y
// después 18 (16 y 17/11). Verificados contra NL_CALENDARIO_REAL antes de cargar.
const NL_RESULTADOS_JORNADA6_REAL = {
  "C2|Letonia|Armenia": { gl: 0, gv: 0 },
  "C2|Chipre|Montenegro": { gl: 1, gv: 4 },
  "C1|Finlandia|San Marino": { gl: 7, gv: 2 },
  "C1|Bielorrusia|Albania": { gl: 0, gv: 2 },
  "A1|Francia|Turquía": { gl: 2, gv: 1 },
  "A1|Bélgica|Italia": { gl: 4, gv: 1 },
  "A3|Croacia|Chequia": { gl: 2, gv: 1 },
  "A3|España|Inglaterra": { gl: 2, gv: 3 },
  // 16/11 (10) y 17/11 (8), cargados el 19/11: completan la J6 (26/26).
  "C3|Islas Feroe|Moldavia": { gl: 1, gv: 0 },
  "C3|Kazajistán|Eslovaquia": { gl: 2, gv: 2 },
  "C4|Islandia|Luxemburgo": { gl: 3, gv: 0 },
  "C4|Estonia|Bulgaria": { gl: 2, gv: 1 },
  "D2|Lituania|Liechtenstein": { gl: 2, gv: 1 },
  "D1|Gibraltar|Malta": { gl: 1, gv: 1 },
  "A2|Alemania|Países Bajos": { gl: 5, gv: 0 },
  "A2|Grecia|Serbia": { gl: 1, gv: 0 },
  "B1|Suiza|Escocia": { gl: 4, gv: 0 },
  "B1|Macedonia del Norte|Eslovenia": { gl: 0, gv: 3 },
  "B3|Israel|Austria": { gl: 1, gv: 1 },
  "B4|Bosnia y Herzegovina|Rumanía": { gl: 2, gv: 1 },
  "B2|Ucrania|Georgia": { gl: 1, gv: 0 },
  "A4|Dinamarca|Noruega": { gl: 2, gv: 3 },
  "A4|Gales|Portugal": { gl: 2, gv: 3 },
  "B2|Hungría|Irlanda del Norte": { gl: 1, gv: 1 },
  "B4|Polonia|Suecia": { gl: 1, gv: 1 },
  "B3|República de Irlanda|Kosovo": { gl: 3, gv: 0 },
};

// Combinado de todas las jornadas reales cargadas hasta ahora — useNationsLeague
// solo necesita un mapa plano clave→resultado, igual que UCL/UEL con su única
// jornada; aquí se fusionan porque Nations League ya tiene más de una.
const NL_RESULTADOS_REAL = { ...NL_RESULTADOS_JORNADA1_REAL, ...NL_RESULTADOS_JORNADA2_REAL, ...NL_RESULTADOS_JORNADA3_REAL, ...NL_RESULTADOS_JORNADA4_REAL, ...NL_RESULTADOS_JORNADA5_REAL, ...NL_RESULTADOS_JORNADA6_REAL };

// ---- Clasificación de grupo (reglamento UEFA Nations League) ----
// A diferencia de la fase liga de clubes, el PRIMER criterio de desempate es el
// enfrentamiento directo (H2H): entre equipos empatados a puntos se aplican, solo
// con los partidos entre ellos, (a) puntos, (b) diferencia de goles, (c) goles a
// favor. Si tras eso algunos siguen igualados, se reaplica a/b/c solo entre los
// que siguen empatados; y si el H2H no separa a nadie, se pasa a los criterios
// globales del grupo: diferencia de goles, goles a favor, victorias, goles a
// favor fuera y, en última instancia, la clasificación general 2024/25 (rank).
function nlStats(equipos, partidos, res, filtro) {
  const filas = new Map(equipos.map((e) => [e.nombre, { equipo: e, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0, gfFuera: 0 }]));
  for (const m of partidos) {
    if (filtro && (!filtro.has(m.local) || !filtro.has(m.visitante))) continue;
    const r = res[m.clave];
    if (!r || r.gl === undefined || r.gv === undefined) continue;
    const L = filas.get(m.local), V = filas.get(m.visitante);
    if (!L || !V) continue;
    const gl = Number(r.gl), gv = Number(r.gv);
    L.pj++; V.pj++; L.gf += gl; L.gc += gv; V.gf += gv; V.gc += gl; V.gfFuera += gv;
    if (gl > gv) { L.g++; L.pts += 3; V.p++; }
    else if (gl < gv) { V.g++; V.pts += 3; L.p++; }
    else { L.e++; V.e++; L.pts++; V.pts++; }
  }
  return filas;
}
const nlGlobalCmp = (a, b) =>
  (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf || b.g - a.g || b.gfFuera - a.gfFuera || a.equipo.rank - b.equipo.rank;
function clasificacionGrupoNL(equipos, partidos, res) {
  const overall = nlStats(equipos, partidos, res);
  const filas = equipos.map((e) => overall.get(e.nombre));
  // Ordena un conjunto ya empatado a puntos aplicando H2H de forma recursiva.
  const desempatar = (grupo) => {
    if (grupo.length === 1) return grupo;
    const nombres = new Set(grupo.map((f) => f.equipo.nombre));
    const mini = nlStats(grupo.map((f) => f.equipo), partidos, res, nombres);
    const clave = (f) => { const s = mini.get(f.equipo.nombre); return [s.pts, s.gf - s.gc, s.gf]; };
    const ordenado = [...grupo].sort((a, b) => { const ka = clave(a), kb = clave(b); return kb[0] - ka[0] || kb[1] - ka[1] || kb[2] - ka[2]; });
    const buckets = [];
    for (const f of ordenado) {
      const k = clave(f), last = buckets[buckets.length - 1];
      if (last && JSON.stringify(clave(last[0])) === JSON.stringify(k)) last.push(f);
      else buckets.push([f]);
    }
    if (buckets.length === 1) return [...grupo].sort(nlGlobalCmp); // el H2H no separó a nadie
    return buckets.flatMap((b) => (b.length === 1 ? b : desempatar(b)));
  };
  // Primero por puntos; dentro de cada nivel de puntos, H2H.
  const niveles = [];
  for (const f of [...filas].sort((a, b) => b.pts - a.pts)) {
    const last = niveles[niveles.length - 1];
    if (last && last[0].pts === f.pts) last.push(f);
    else niveles.push([f]);
  }
  return niveles.flatMap((n) => (n.length === 1 ? n : desempatar(n)));
}
// Ranking entre equipos que acaban en la MISMA posición en grupos distintos
// (grupos de igual tamaño): puntos, DG, GF, victorias, GF fuera y rank general.
function nlRankMismaPosicion(filas) {
  return [...filas].sort((a, b) => b.pts - a.pts || nlGlobalCmp(a, b));
}

// ---- Play-offs de ascenso/descenso (A/B, B/C) y cuartos de la Final a Cuatro ----
// Sorteo por backtracking con reintento aleatorio y red de seguridad si no hay ninguna
// combinación libre de restricciones (mismo enfoque, generalizado, que sortear() usa
// para los cruces de clubes por bombos con restricción de federación). En los play-offs
// A/B y B/C no hay ninguna restricción real (cada selección es única y las dos rutas
// nunca comparten grupo de origen), así que el sorteo es una biyección libre. En los
// cuartos de la Final a Cuatro sí hay una restricción real: un ganador de grupo no puede
// cruzarse con el 2º de su propio grupo, con quien ya jugó dos veces en la fase de liga.
function nlSortearEmparejamiento(alta, baja, bloqueado) {
  const bajaMezclada = shuffleCopy(baja);
  function backtrack(i, usados, asignacion) {
    if (i === alta.length) return asignacion;
    const candidatos = bajaMezclada.map((_, idx) => idx).filter((idx) => !usados.has(idx) && !bloqueado(alta[i], bajaMezclada[idx]));
    for (const idx of shuffleCopy(candidatos)) {
      usados.add(idx);
      asignacion.push({ cabeza: alta[i], rival: bajaMezclada[idx] });
      const res = backtrack(i + 1, usados, asignacion);
      if (res) return res;
      usados.delete(idx);
      asignacion.pop();
    }
    return null;
  }
  const resultado = backtrack(0, new Set(), []);
  if (resultado) return { cruces: resultado, bloqueo: false };
  const libres = [...bajaMezclada];
  const cruces = alta.map((cabeza) => ({ cabeza, rival: libres.shift() }));
  return { cruces, bloqueo: true };
}
// Play-off de ida y vuelta (Art. 16.04 del reglamento 2026/27): la selección de la liga
// inferior (el "rival" del sorteo) juega la ida en casa y la de la liga superior (la
// cabeza de serie) decide la vuelta en casa — igual venga el cruce de un sorteo
// automático o de una edición manual.
function nlTiePlayoff(cabeza, rival) {
  return { id: `${cabeza.nombre}|${rival.nombre}`, a: rival, b: cabeza };
}
// Cuartos de la Final a Cuatro: el ganador de grupo (cabeza de serie) decide siempre la
// vuelta en casa, sea cual sea el rival que le toque en el sorteo.
function nlTieCuartos(cabeza, rival) {
  return { id: `QF-${cabeza.nombre}`, a: rival, b: cabeza };
}
// Sorteo REAL de los cuartos de la Final a Cuatro 2026/27 (sorteo del 20/11/2026).
// Fuente: página "Partidos de la fase eliminatoria" de es.uefa.com (UEFA Nations League),
// pegada por Carlos el 22/11/2026. Cada cruce: cabeza = ganador de grupo (vuelta en casa),
// rival = segundo (ida en casa; es el primer equipo de cada partido de ida en la fuente).
// El orden alimenta las semifinales (cruces 1+2 → SF-1, cruces 3+4 → SF-2): la fuente fija
// SF-1 = Países Bajos/Portugal – España/Francia (9/6/2027) y SF-2 = Bélgica/Alemania –
// Noruega/Inglaterra (10/6/2027).
const NL_QF_SORTEO_REAL = [
  { cabeza: "Portugal", rival: "Países Bajos", ida: "sáb 27/03/2027 20:45", vuelta: "mar 30/03/2027 20:45" },
  { cabeza: "Francia", rival: "España", ida: "jue 25/03/2027 20:45", vuelta: "dom 28/03/2027 20:45" },
  { cabeza: "Alemania", rival: "Bélgica", ida: "jue 25/03/2027 20:45", vuelta: "dom 28/03/2027 20:45" },
  { cabeza: "Inglaterra", rival: "Noruega", ida: "sáb 27/03/2027 18:00", vuelta: "mar 30/03/2027 20:45" },
];
const NL_FECHAS_FF_REAL = { "SF-1": "mié 9/6/2027 21:00", "SF-2": "jue 10/6/2027 21:00", "3P": "dom 13/6/2027 15:00 (por confirmar)", FINAL: "dom 13/6/2027 21:00" };
// Cruces reales con los objetos del pool; null si algún equipo no está en la posición esperada.
function nlCrucesQFReal(pool) {
  if (!pool?.listo) return null;
  const cruces = NL_QF_SORTEO_REAL.map((c) => ({ cabeza: pool.seeds.find((e) => e.nombre === c.cabeza), rival: pool.runnersUp.find((e) => e.nombre === c.rival) }));
  return cruces.every((c) => c.cabeza && c.rival) ? cruces : null;
}
// Sorteo REAL de los play-offs A/B y B/C 2026/27 (sorteo del 20/11/2026). Fuente: página
// "Partidos de la fase eliminatoria" de es.uefa.com, pegada por Carlos el 22/11/2026. Emparejamientos
// contrastados con el Art. 16.01 del reglamento (A/B: 2 peores 3.º y 2 mejores 4.º de A vs 2.º de B;
// B/C: 4.º de B vs 2.º de C). cabeza = liga superior (vuelta en casa); rival = liga inferior (ida en casa, Art. 16.04).
const NL_PO_SORTEO_REAL = {
  AB: [
    { cabeza: "Dinamarca", rival: "Bosnia y Herzegovina", ida: "jue 25/03/2027 20:45", vuelta: "dom 28/03/2027 20:45" },
    { cabeza: "Serbia", rival: "Hungría", ida: "jue 25/03/2027 20:45", vuelta: "dom 28/03/2027 18:00" },
    { cabeza: "Croacia", rival: "República de Irlanda", ida: "sáb 27/03/2027 20:45", vuelta: "mar 30/03/2027 20:45" },
    { cabeza: "Gales", rival: "Eslovenia", ida: "sáb 27/03/2027 20:45", vuelta: "mar 30/03/2027 20:45" },
  ],
  BC: [
    { cabeza: "Macedonia del Norte", rival: "Chipre", ida: "jue 25/03/2027 18:00", vuelta: "dom 28/03/2027 15:00" },
    { cabeza: "Israel", rival: "Bielorrusia", ida: "jue 25/03/2027 20:45", vuelta: "dom 28/03/2027 20:45" },
    { cabeza: "Georgia", rival: "Islas Feroe", ida: "sáb 27/03/2027 15:00", vuelta: "mar 30/03/2027 18:00" },
    { cabeza: "Rumanía", rival: "Estonia", ida: "sáb 27/03/2027 18:00", vuelta: "mar 30/03/2027 20:45" },
  ],
};
// Cruces reales con los objetos del pool; null si algún equipo no está en el pool esperado.
function nlCrucesPORealDe(real, pool) {
  if (!pool?.listo) return null;
  const cruces = real.map((c) => ({ cabeza: pool.alta.find((e) => e.nombre === c.cabeza), rival: pool.baja.find((e) => e.nombre === c.rival) }));
  return cruces.every((c) => c.cabeza && c.rival) ? cruces : null;
}
function nlResolverGanador(tie, resultado) {
  const est = estadoEliminatoria(resultado);
  return est.fase === "resuelto" ? (est.ganador === "A" ? tie.a : tie.b) : null;
}

// ============================================================
// LÓGICA — NATIONS LEAGUE (independiente: no encadena con clubes)
// ============================================================
function useNationsLeague() {
  // Mismo patrón real/editado/restaurar que useFaseLiga (Champions/Europa
  // League, ver useOrigenResultados) en vez de uno nuevo: las jornadas reales
  // se precargan una sola vez (los 14 grupos son estables, sin sorteo que
  // pueda cambiarlos) y useOrigenResultados sigue el origen partido a partido.
  const [res, setRes] = useState(() => ({ ...NL_RESULTADOS_REAL })); // { [clavePartido]: { gl, gv } }
  const oNL = useOrigenResultados();
  useEffect(() => {
    oNL.marcarOrigen(Object.fromEntries(Object.keys(NL_RESULTADOS_REAL).map((clave) => [clave, "real"])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const grupos = useMemo(() => {
    const out = [];
    for (const liga of ["A", "B", "C", "D"]) {
      for (const [gid, nombres] of Object.entries(NL_GRUPOS[liga])) {
        const equipos = nombres.map((nombre) => ({ nombre, rank: NL_RANK.get(nombre), bombo: nlBomboDe(nombre) }));
        out.push({ liga, id: gid, equipos, partidos: nlFixturesGrupo(gid) });
      }
    }
    return out;
  }, []);
  const numJornadas = useMemo(() => grupos.reduce((max, g) => Math.max(max, ...g.partidos.map((m) => m.jornada)), 0), [grupos]);
  const cambiar = (clave, campo, raw) => {
    const v = validar(raw);
    if (v === "INVALIDO") return;
    setRes((p) => ({ ...p, [clave]: { ...p[clave], [campo]: v } }));
    oNL.marcarEditado(clave);
  };
  const reiniciar = (clave) => { setRes((p) => { const n = { ...p }; delete n[clave]; return n; }); oNL.marcarEditado(clave); };
  const restaurarPartido = (clave) => {
    if (!(clave in NL_RESULTADOS_REAL)) return;
    setRes((p) => ({ ...p, [clave]: { ...NL_RESULTADOS_REAL[clave] } }));
    oNL.restaurar(clave, "real");
  };
  const rellenarPartidos = (partidos) => setRes((p) => {
    const n = { ...p };
    partidos.filter((m) => !oNL.tieneBaseReal(m.clave)).forEach((m) => { n[m.clave] = golesPartido(m.local, m.visitante); });
    return n;
  });
  const rellenarGrupo = (g) => rellenarPartidos(g.partidos);
  const rellenarJornadaGrupo = (g, j) => rellenarPartidos(g.partidos.filter((m) => m.jornada === j));
  const rellenarTodo = () => rellenarPartidos(grupos.flatMap((g) => g.partidos));
  // "Reiniciar todo" vuelve a la base real cargada, no a un tablero vacío
  // (igual que restaurarSorteoReal en useFaseLiga) — si no, un resultado real
  // "editado" se borraría sin recuperar su origen ni su marcador.
  const reiniciarTodo = () => {
    setRes({ ...NL_RESULTADOS_REAL });
    oNL.reiniciar();
    oNL.marcarOrigen(Object.fromEntries(Object.keys(NL_RESULTADOS_REAL).map((clave) => [clave, "real"])));
  };

  const grupoCompleto = (g) => g.partidos.every((m) => { const r = res[m.clave]; return r && r.gl !== undefined && r.gv !== undefined; });
  const clasificaciones = useMemo(() => {
    const map = new Map();
    grupos.forEach((g) => map.set(g.id, { grupo: g, filas: clasificacionGrupoNL(g.equipos, g.partidos, res), completa: grupoCompleto(g) }));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupos, res]);

  // Ascensos y descensos directos (los play-offs y la Final a Cuatro son sesiones
  // posteriores). Cross-grupo donde hace falta: los 2 peores cuartos de la Liga C
  // descienden directos a D; el resto de cuartos de C van a play-off C/D.
  const movimientos = useMemo(() => {
    const gruposDe = (liga) => grupos.filter((g) => g.liga === liga);
    const ligaCompleta = (liga) => gruposDe(liga).every((g) => clasificaciones.get(g.id).completa);
    const posEnLiga = (liga, i) => gruposDe(liga).map((g) => ({ g: g.id, fila: clasificaciones.get(g.id).filas[i] }));
    const nombres = (arr) => arr.map((x) => ({ nombre: x.fila.equipo.nombre, grupo: x.g }));
    const cuartosA = ligaCompleta("A") ? nlRankMismaPosicion(posEnLiga("A", 3).map((x) => x.fila)) : null;
    const cuartosC = ligaCompleta("C") ? nlRankMismaPosicion(posEnLiga("C", 3).map((x) => x.fila)) : null;
    return {
      ascensos: {
        A: ligaCompleta("B") ? nombres(posEnLiga("B", 0)) : null, // ganadores de B → A
        B: ligaCompleta("C") ? nombres(posEnLiga("C", 0)) : null, // ganadores de C → B
        C: ligaCompleta("D") ? nombres(posEnLiga("D", 0)) : null, // ganadores de D → C
      },
      descensos: {
        // Art. 19.03 b: los dos 4.º de A en los puestos 15.º y 16.º del ranking provisional bajan a B.
        // Los otros dos 4.º de A juegan el play-off A/B y los 4 de B juegan el B/C (no hay descenso directo a C).
        B: cuartosA ? cuartosA.slice(-2).map((f) => ({ nombre: f.equipo.nombre, grupo: null })) : null,
        D: cuartosC ? cuartosC.slice(-2).map((f) => ({ nombre: f.equipo.nombre, grupo: null })) : null, // 2 peores 4º de C → D
      },
    };
  }, [grupos, clasificaciones]);

  // ---- Pools de play-offs (A/B, B/C) y de la Final a Cuatro de Liga A ----
  // El play-off C/D real de la UEFA cae en marzo de 2028 (temporada siguiente, fuera del
  // alcance de este simulador de 2026/27), así que no se resuelve aquí.
  const playoffPools = useMemo(() => {
    const gruposDe = (liga) => grupos.filter((g) => g.liga === liga);
    const ligaCompleta = (liga) => gruposDe(liga).every((g) => clasificaciones.get(g.id).completa);
    // Posición `i` de cada grupo de la liga, ordenada entre grupos como en el ranking provisional
    // (Art. 19.02): puntos, desempates generales y ranking de acceso.
    const fila = (liga, i) => {
      const grupoDe = new Map(gruposDe(liga).map((g) => { const f = clasificaciones.get(g.id).filas[i]; return [f.equipo.nombre, g.id]; }));
      return nlRankMismaPosicion(gruposDe(liga).map((g) => clasificaciones.get(g.id).filas[i]))
        .map((f) => ({ nombre: f.equipo.nombre, rank: f.equipo.rank, grupo: grupoDe.get(f.equipo.nombre) }));
    };
    // Art. 16.01 a: A/B = los 2 peores 3.º de A (puestos 11.º-12.º) y los 2 mejores 4.º de A (13.º-14.º)
    //   contra los 4 segundos de B. Art. 16.01 b: B/C = los 4 cuartos de B contra los 4 segundos de C.
    // La liga superior es cabeza de serie (Art. 16.02).
    return {
      AB: { listo: ligaCompleta("A") && ligaCompleta("B"), alta: [...fila("A", 2).slice(2), ...fila("A", 3).slice(0, 2)], baja: fila("B", 1) },
      BC: { listo: ligaCompleta("B") && ligaCompleta("C"), alta: fila("B", 3), baja: fila("C", 1) },
    };
  }, [grupos, clasificaciones]);
  const finalFourPool = useMemo(() => {
    const gruposA = grupos.filter((g) => g.liga === "A");
    const listo = gruposA.every((g) => clasificaciones.get(g.id).completa);
    if (!listo) return { listo: false, seeds: [], runnersUp: [] };
    const fila = (i) => gruposA.map((g) => { const f = clasificaciones.get(g.id).filas[i]; return { nombre: f.equipo.nombre, rank: f.equipo.rank, grupo: g.id }; });
    return { listo: true, seeds: fila(0), runnersUp: fila(1) };
  }, [grupos, clasificaciones]);
  const firmaPool = (p) => (p.listo ? p.alta.map((e) => e.nombre).join(",") + "|" + p.baja.map((e) => e.nombre).join(",") : null);
  const firmaAB = firmaPool(playoffPools.AB), firmaBC = firmaPool(playoffPools.BC);
  const firmaFF = finalFourPool.listo ? finalFourPool.seeds.map((e) => e.nombre).join(",") + "|" + finalFourPool.runnersUp.map((e) => e.nombre).join(",") : null;

  // ---- Play-off A/B ----
  const crucesABReal = useMemo(() => nlCrucesPORealDe(NL_PO_SORTEO_REAL.AB, playoffPools.AB), [playoffPools]);
  const [sorteoAB, setSorteoAB] = useState(() => (crucesABReal ? { cruces: crucesABReal, bloqueo: false } : null));
  const [abEsReal, setAbEsReal] = useState(!!crucesABReal);
  const [resAB, setResAB] = useState({});
  // Con las ligas completas, el sorteo real del 20/11/2026 se carga por defecto (editable y restaurable).
  useEffect(() => { setSorteoAB(crucesABReal ? { cruces: crucesABReal, bloqueo: false } : null); setAbEsReal(!!crucesABReal); setResAB({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaAB]);
  const sortearAB = () => { setSorteoAB(nlSortearEmparejamiento(playoffPools.AB.alta, playoffPools.AB.baja, () => false)); setAbEsReal(false); setResAB({}); };
  const confirmarAB = (cruces) => { setSorteoAB({ cruces, bloqueo: false }); setAbEsReal(false); setResAB({}); };
  const restaurarABReal = () => { if (!crucesABReal) return; setSorteoAB({ cruces: crucesABReal, bloqueo: false }); setAbEsReal(true); setResAB({}); };
  // Restaurar la fase: sorteo real (o sin sortear si el pool ya no es el real) y sin resultados (aún no se ha jugado).
  const restaurarAB = () => { setSorteoAB(crucesABReal ? { cruces: crucesABReal, bloqueo: false } : null); setAbEsReal(!!crucesABReal); setResAB({}); };
  const cambiarAB = (id, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setResAB((p) => ({ ...p, [id]: { ...p[id], [campo]: v } })); };
  const reiniciarAB = (id) => setResAB((p) => { const n = { ...p }; delete n[id]; return n; });
  const tiesAB = useMemo(() => (sorteoAB && !sorteoAB.error ? sorteoAB.cruces.map((c) => nlTiePlayoff(c.cabeza, c.rival)) : null), [sorteoAB]);
  const rellenarAB = () => { if (!tiesAB) return; const n = {}; tiesAB.forEach((t) => { n[t.id] = generarResultadoAleatorio({ a: t.a.nombre, b: t.b.nombre }); }); setResAB(n); };

  // ---- Play-off B/C ----
  const crucesBCReal = useMemo(() => nlCrucesPORealDe(NL_PO_SORTEO_REAL.BC, playoffPools.BC), [playoffPools]);
  const [sorteoBC, setSorteoBC] = useState(() => (crucesBCReal ? { cruces: crucesBCReal, bloqueo: false } : null));
  const [bcEsReal, setBcEsReal] = useState(!!crucesBCReal);
  const [resBC, setResBC] = useState({});
  useEffect(() => { setSorteoBC(crucesBCReal ? { cruces: crucesBCReal, bloqueo: false } : null); setBcEsReal(!!crucesBCReal); setResBC({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaBC]);
  const sortearBC = () => { setSorteoBC(nlSortearEmparejamiento(playoffPools.BC.alta, playoffPools.BC.baja, () => false)); setBcEsReal(false); setResBC({}); };
  const confirmarBC = (cruces) => { setSorteoBC({ cruces, bloqueo: false }); setBcEsReal(false); setResBC({}); };
  const restaurarBCReal = () => { if (!crucesBCReal) return; setSorteoBC({ cruces: crucesBCReal, bloqueo: false }); setBcEsReal(true); setResBC({}); };
  const restaurarBC = () => { setSorteoBC(crucesBCReal ? { cruces: crucesBCReal, bloqueo: false } : null); setBcEsReal(!!crucesBCReal); setResBC({}); };
  const cambiarBC = (id, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setResBC((p) => ({ ...p, [id]: { ...p[id], [campo]: v } })); };
  const reiniciarBC = (id) => setResBC((p) => { const n = { ...p }; delete n[id]; return n; });
  const tiesBC = useMemo(() => (sorteoBC && !sorteoBC.error ? sorteoBC.cruces.map((c) => nlTiePlayoff(c.cabeza, c.rival)) : null), [sorteoBC]);
  const rellenarBC = () => { if (!tiesBC) return; const n = {}; tiesBC.forEach((t) => { n[t.id] = generarResultadoAleatorio({ a: t.a.nombre, b: t.b.nombre }); }); setResBC(n); };

  // ---- Cuartos, semifinales, 3er puesto y final de la Final a Cuatro (Liga A) ----
  const crucesQFReal = useMemo(() => nlCrucesQFReal(finalFourPool), [finalFourPool]);
  const [sorteoQF, setSorteoQF] = useState(() => (crucesQFReal ? { cruces: crucesQFReal, bloqueo: false } : null));
  const [qfEsReal, setQfEsReal] = useState(!!crucesQFReal);
  const [resQF, setResQF] = useState({});
  const [resSF, setResSF] = useState({});
  const [res3P, setRes3P] = useState({});
  const [resFinal, setResFinal] = useState({});
  // Ganador elegido sin marcador (selector de la Etapa 3 de la clasificación EURO 2028): { [tie.id]: nombre }.
  // Junto con resQF es la única fuente de los ganadores de cuartos: un marcador resuelto manda y
  // borra la elección de su cruce; elegir un ganador borra el marcador de su cruce.
  const [eleccionQF, setEleccionQF] = useState({});
  const limpiarFF = () => { setResQF({}); setEleccionQF({}); setResSF({}); setRes3P({}); setResFinal({}); };
  // Con los grupos de Liga A completos, el sorteo real del 20/11/2026 se carga por defecto
  // (editable y restaurable); si el pool no coincide con él, queda sin sortear como antes.
  useEffect(() => { setSorteoQF(crucesQFReal ? { cruces: crucesQFReal, bloqueo: false } : null); setQfEsReal(!!crucesQFReal); limpiarFF();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaFF]);
  const bloqueadoQF = (seed, runnerUp) => seed.grupo === runnerUp.grupo;
  const sortearQF = () => { setSorteoQF(nlSortearEmparejamiento(finalFourPool.seeds, finalFourPool.runnersUp, bloqueadoQF)); setQfEsReal(false); limpiarFF(); };
  const confirmarQF = (cruces) => { setSorteoQF({ cruces, bloqueo: false }); setQfEsReal(false); limpiarFF(); };
  const restaurarQFReal = () => { if (!crucesQFReal) return; setSorteoQF({ cruces: crucesQFReal, bloqueo: false }); setQfEsReal(true); limpiarFF(); };
  const restaurarFF = () => { setSorteoQF(crucesQFReal ? { cruces: crucesQFReal, bloqueo: false } : null); setQfEsReal(!!crucesQFReal); limpiarFF(); };
  const sinEleccion = (id) => setEleccionQF((p) => { if (!(id in p)) return p; const n = { ...p }; delete n[id]; return n; });
  const cambiarQF = (id, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setResQF((p) => ({ ...p, [id]: { ...p[id], [campo]: v } })); sinEleccion(id); };
  const reiniciarQF = (id) => { setResQF((p) => { const n = { ...p }; delete n[id]; return n; }); sinEleccion(id); };
  // Elegir (o borrar, con nombre null) el ganador de un cruce sin marcador. Cambia el cuadro de la
  // Final a Cuatro, así que se vacían semifinales, tercer puesto y final.
  const elegirGanadorQF = (id, nombre) => {
    setResQF((p) => { if (!(id in p)) return p; const n = { ...p }; delete n[id]; return n; });
    setEleccionQF((p) => { const n = { ...p }; if (nombre) n[id] = nombre; else delete n[id]; return n; });
    setResSF({}); setRes3P({}); setResFinal({});
  };
  const tiesQF = useMemo(() => (sorteoQF && !sorteoQF.error ? sorteoQF.cruces.map((c) => nlTieCuartos(c.cabeza, c.rival)) : null), [sorteoQF]);
  const rellenarQF = () => { if (!tiesQF) return; const n = {}; tiesQF.forEach((t) => { n[t.id] = generarResultadoAleatorio({ a: t.a.nombre, b: t.b.nombre }); }); setResQF(n); setEleccionQF({}); };
  // Ganador de cada cruce: el del marcador si está resuelto; si no, el elegido; si no, null.
  const ganadoresQF = useMemo(() => {
    if (!tiesQF) return null;
    const out = {};
    tiesQF.forEach((t) => {
      const porMarcador = nlResolverGanador(t, resQF[t.id]);
      const elegido = eleccionQF[t.id];
      const ganador = porMarcador ?? (elegido === t.a.nombre ? t.a : elegido === t.b.nombre ? t.b : null);
      out[t.id] = ganador ? { ganador, derrotado: ganador.nombre === t.a.nombre ? t.b : t.a, origen: porMarcador ? "marcador" : "eleccion" } : null;
    });
    return out;
  }, [tiesQF, resQF, eleccionQF]);
  const qfCompleta = useMemo(() => !!(tiesQF && tiesQF.every((t) => ganadoresQF[t.id])), [tiesQF, ganadoresQF]);
  // Bracket fijo (QF1+QF2 → SF1, QF3+QF4 → SF2): confirmado por el Anexo B (Sistema de
  // Competición) del reglamento UEFA 2026/27 — el diagrama de la fase eliminatoria muestra
  // cuartos→semis→final como un único flujo sin sorteo aparte entre cuartos y semis; el
  // camino completo queda fijado en el sorteo de cuartos. El anexo no detalla qué cruce
  // exacto alimenta cada semifinal, así que se agrupa por orden del sorteo.
  const semis = useMemo(() => {
    if (!qfCompleta) return null;
    const g = tiesQF.map((t) => ganadoresQF[t.id].ganador);
    return [{ id: "SF-1", a: g[0], b: g[1] }, { id: "SF-2", a: g[2], b: g[3] }];
  }, [qfCompleta, tiesQF, ganadoresQF]);
  const cambiarSF = (id, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setResSF((p) => ({ ...p, [id]: { ...p[id], [campo]: v } })); };
  const reiniciarSF = (id) => setResSF((p) => { const n = { ...p }; delete n[id]; return n; });
  const rellenarSF = () => { if (!semis) return; const n = {}; semis.forEach((t) => { n[t.id] = generarFinalAleatoria({ a: t.a.nombre, b: t.b.nombre, neutral: true }); }); setResSF(n); };
  const sfCompleta = !!(semis && semis.every((t) => estadoPartidoUnico(resSF[t.id]).fase === "resuelto"));
  const finalistas = useMemo(() => {
    if (!sfCompleta) return null;
    const ganador = (t, r) => { const est = estadoPartidoUnico(r); return est.ganador === "A" ? t.a : t.b; };
    return { a: ganador(semis[0], resSF["SF-1"]), b: ganador(semis[1], resSF["SF-2"]) };
  }, [sfCompleta, semis, resSF]);
  const terceristas = useMemo(() => {
    if (!sfCompleta) return null;
    const perdedor = (t, r) => { const est = estadoPartidoUnico(r); return est.ganador === "A" ? t.b : t.a; };
    return { a: perdedor(semis[0], resSF["SF-1"]), b: perdedor(semis[1], resSF["SF-2"]) };
  }, [sfCompleta, semis, resSF]);
  const cambiar3P = (id, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setRes3P((p) => ({ ...p, [id]: { ...p[id], [campo]: v } })); };
  const reiniciar3P = (id) => setRes3P((p) => { const n = { ...p }; delete n[id]; return n; });
  const cambiarFinal = (id, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setResFinal((p) => ({ ...p, [id]: { ...p[id], [campo]: v } })); };
  const reiniciarFinal = (id) => setResFinal((p) => { const n = { ...p }; delete n[id]; return n; });
  const rellenar3P = () => { if (!sfCompleta) return; setRes3P({ "3P": generarFinalAleatoria({ a: terceristas.a.nombre, b: terceristas.b.nombre, neutral: true }) }); };
  const rellenarFinalPartido = () => { if (!finalistas) return; setResFinal({ FINAL: generarFinalAleatoria({ a: finalistas.a.nombre, b: finalistas.b.nombre, neutral: true }) }); };
  // Toda la Final a Cuatro de una vez (cuartos, semifinales, tercer puesto y final), con el sorteo de cuartos actual.
  const simularFF = () => {
    if (!tiesQF) return;
    const rQF = Object.fromEntries(tiesQF.map((t) => [t.id, generarResultadoAleatorio({ a: t.a.nombre, b: t.b.nombre })]));
    const g = tiesQF.map((t) => nlResolverGanador(t, rQF[t.id]));
    const sf = [{ id: "SF-1", a: g[0], b: g[1] }, { id: "SF-2", a: g[2], b: g[3] }];
    const rSF = Object.fromEntries(sf.map((t) => [t.id, generarFinalAleatoria({ a: t.a.nombre, b: t.b.nombre, neutral: true })]));
    const lado = (t, gana) => ((estadoPartidoUnico(rSF[t.id]).ganador === "A") === gana ? t.a : t.b);
    setResQF(rQF); setEleccionQF({}); setResSF(rSF);
    setRes3P({ "3P": generarFinalAleatoria({ a: lado(sf[0], false).nombre, b: lado(sf[1], false).nombre, neutral: true }) });
    setResFinal({ FINAL: generarFinalAleatoria({ a: lado(sf[0], true).nombre, b: lado(sf[1], true).nombre, neutral: true }) });
  };
  const campeon = useMemo(() => {
    if (!finalistas) return null;
    const est = estadoPartidoUnico(resFinal["FINAL"]);
    return est.fase === "resuelto" ? (est.ganador === "A" ? finalistas.a : finalistas.b) : null;
  }, [finalistas, resFinal]);

  // ---- Ranking general 2026/27 (Art. 19, confirmado por el Anexo C del reglamento UEFA) ----
  // Provisional (fin de la fase de liga): dentro de cada liga, cada posición de grupo se
  // ordena entre sí (nlRankMismaPosicion) — ganadores de las 4/2 grupos primero, luego los
  // segundos, etc. — y las ligas se concatenan A(1-16) B(17-32) C(33-48) D(49-54).
  const rankingProvisional = useMemo(() => {
    const gruposDe = (liga) => grupos.filter((g) => g.liga === liga);
    const bucket = (liga, i) => {
      const gs = gruposDe(liga);
      if (!gs.every((g) => clasificaciones.get(g.id).completa)) return null;
      return nlRankMismaPosicion(gs.map((g) => clasificaciones.get(g.id).filas[i])).map((f) => f.equipo);
    };
    const orden = [];
    for (const liga of ["A", "B", "C"]) for (let i = 0; i < 4; i++) { const b = bucket(liga, i); if (!b) return null; orden.push(...b); }
    for (let i = 0; i < 3; i++) { const b = bucket("D", i); if (!b) return null; orden.push(...b); }
    return orden;
  }, [grupos, clasificaciones]);
  // Final: se reordena con los resultados de la Final a Cuatro (1-8) y de los play-offs A/B
  // (9-24) y B/C (25-40), tal como describe el Anexo C. Las posiciones 41-54 dependen del
  // play-off C/D de marzo de 2028 —fuera del alcance de este simulador— y se quedan en su
  // valor provisional, igual que haría el Art. 19 hasta que se dispute esa eliminatoria.
  const rankingGeneral = useMemo(() => {
    if (!rankingProvisional) return null;
    const posInterino = new Map(rankingProvisional.map((t, i) => [t.nombre, i]));
    const porInterino = (arr) => [...arr].sort((a, b) => posInterino.get(a.nombre) - posInterino.get(b.nombre));
    const posLiga = (liga, i) => grupos.filter((g) => g.liga === liga).map((g) => clasificaciones.get(g.id).filas[i].equipo);

    let banda1_8 = rankingProvisional.slice(0, 8);
    if (qfCompleta && campeon && finalistas && terceristas && estadoPartidoUnico(res3P["3P"]).fase === "resuelto") {
      const est3P = estadoPartidoUnico(res3P["3P"]);
      const tercero = est3P.ganador === "A" ? terceristas.a : terceristas.b;
      const cuarto = est3P.ganador === "A" ? terceristas.b : terceristas.a;
      const subcampeon = finalistas.a.nombre === campeon.nombre ? finalistas.b : finalistas.a;
      const derrotadosQF = porInterino(tiesQF.map((t) => ganadoresQF[t.id].derrotado));
      banda1_8 = [campeon, subcampeon, tercero, cuarto, ...derrotadosQF];
    }

    // Art. 19.04: 9.º-10.º los 2 mejores 3.º de A; 11.º-18.º ganadores de B + ganadores del play-off A/B;
    // 19.º-24.º los 2 peores 4.º de A + los 4 derrotados del A/B (sin resolver el A/B, orden provisional).
    let banda9_24 = rankingProvisional.slice(8, 24);
    if (tiesAB && tiesAB.every((t) => estadoEliminatoria(resAB[t.id]).fase === "resuelto")) {
      const ganadoresAB = tiesAB.map((t) => nlResolverGanador(t, resAB[t.id]));
      const perdedoresAB = tiesAB.map((t) => { const g = nlResolverGanador(t, resAB[t.id]); return g.nombre === t.a.nombre ? t.b : t.a; });
      banda9_24 = [...rankingProvisional.slice(8, 10), ...porInterino([...ganadoresAB, ...posLiga("B", 0)]), ...porInterino([...perdedoresAB, ...rankingProvisional.slice(14, 16)])];
    }

    // Art. 19.04: 25.º-28.º los 4 terceros de B; 29.º-36.º ganadores de C + ganadores del play-off B/C;
    // 37.º-40.º los 4 derrotados del B/C.
    let banda25_40 = rankingProvisional.slice(24, 40);
    if (tiesBC && tiesBC.every((t) => estadoEliminatoria(resBC[t.id]).fase === "resuelto")) {
      const ganadoresBC = tiesBC.map((t) => nlResolverGanador(t, resBC[t.id]));
      const perdedoresBC = tiesBC.map((t) => { const g = nlResolverGanador(t, resBC[t.id]); return g.nombre === t.a.nombre ? t.b : t.a; });
      banda25_40 = [...rankingProvisional.slice(24, 28), ...porInterino([...ganadoresBC, ...posLiga("C", 0)]), ...porInterino(perdedoresBC)];
    }

    const banda41_54 = rankingProvisional.slice(40, 54);
    return [...banda1_8, ...banda9_24, ...banda25_40, ...banda41_54];
  }, [rankingProvisional, grupos, clasificaciones, campeon, finalistas, terceristas, res3P, qfCompleta, tiesQF, ganadoresQF, tiesAB, resAB, tiesBC, resBC]);

  // ---- Repesca Euro 2028 ----
  // 4 plazas para los ganadores de grupo mejor situados en la clasificación general 2026/27
  // que no se hayan clasificado ya a la Euro 2028 por la vía tradicional. Esa clasificación
  // tradicional no la calcula este simulador, así que el "ya clasificado" es un toggle manual.
  const [yaClasificados, setYaClasificados] = useState({});
  const toggleClasificado = (nombre) => setYaClasificados((p) => ({ ...p, [nombre]: !p[nombre] }));
  const ganadoresDeGrupo = useMemo(
    () => grupos.filter((g) => clasificaciones.get(g.id).completa).map((g) => clasificaciones.get(g.id).filas[0].equipo).sort((a, b) => a.rank - b.rank),
    [grupos, clasificaciones]
  );
  const repesca = useMemo(() => {
    if (!rankingGeneral) return null;
    const nombresGanadores = new Set(ganadoresDeGrupo.map((e) => e.nombre));
    return rankingGeneral.filter((t) => nombresGanadores.has(t.nombre) && !yaClasificados[t.nombre]).slice(0, 4);
  }, [rankingGeneral, ganadoresDeGrupo, yaClasificados]);

  const restaurarRepesca = () => setYaClasificados({});
  // Toda la competición: fase de liga real, sorteos reales de play-offs y Final a Cuatro, sin resultados simulados.
  const restaurarCompeticion = () => { reiniciarTodo(); restaurarAB(); restaurarBC(); restaurarFF(); restaurarRepesca(); };
  const ffCompleta = !!(campeon && estadoPartidoUnico(res3P["3P"]).fase === "resuelto");
  const resuelta = (ties, r) => ties.every((t) => estadoEliminatoria(r[t.id]).fase === "resuelto");
  const iniciarCadena = useSimularEnCadena(() => {
    if (!grupos.every(grupoCompleto)) { rellenarTodo(); return true; }
    if (playoffPools.AB.listo && !sorteoAB) { sortearAB(); return true; }
    if (tiesAB && !resuelta(tiesAB, resAB)) { rellenarAB(); return true; }
    if (playoffPools.BC.listo && !sorteoBC) { sortearBC(); return true; }
    if (tiesBC && !resuelta(tiesBC, resBC)) { rellenarBC(); return true; }
    if (finalFourPool.listo && !sorteoQF) { sortearQF(); return true; }
    if (tiesQF && !ffCompleta) { simularFF(); return true; }
    return false;
  });
  const simularCompeticion = () => { restaurarCompeticion(); iniciarCadena(); };

  return {
    restaurarAB, restaurarBC, restaurarFF, simularFF, ffCompleta, restaurarRepesca, restaurarCompeticion, simularCompeticion,
    grupos, numJornadas, res, cambiar, reiniciar, rellenarGrupo, rellenarJornadaGrupo, rellenarTodo, reiniciarTodo, clasificaciones, movimientos,
    origenNL: oNL.origen, bloqueadoPartido: oNL.esBloqueado, desbloquearPartido: oNL.desbloquear, restaurarPartido,
    abEsReal, restaurarABReal, crucesABReal, bcEsReal, restaurarBCReal, crucesBCReal,
    playoffPools, sorteoAB, tiesAB, resAB, sortearAB, confirmarAB, cambiarAB, reiniciarAB, rellenarAB,
    sorteoBC, tiesBC, resBC, sortearBC, confirmarBC, cambiarBC, reiniciarBC, rellenarBC,
    qfEsReal, restaurarQFReal, crucesQFReal,
    finalFourPool, sorteoQF, tiesQF, resQF, sortearQF, confirmarQF, cambiarQF, reiniciarQF, rellenarQF, bloqueadoQF, qfCompleta,
    eleccionQF, elegirGanadorQF, ganadoresQF,
    semis, resSF, cambiarSF, reiniciarSF, rellenarSF, sfCompleta, finalistas, terceristas,
    res3P, cambiar3P, reiniciar3P, rellenar3P, resFinal, cambiarFinal, reiniciarFinal, rellenarFinalPartido, campeon,
    rankingProvisional, rankingGeneral, ganadoresDeGrupo, yaClasificados, toggleClasificado, repesca,
  };
}

// ============================================================
// VISTA — NATIONS LEAGUE (grupos, resultados y clasificaciones)
// ============================================================
// Zona de cada posición dentro del grupo: color del borde/posición y etiqueta.
// Los play-offs y la Final a Cuatro se resuelven en sesiones posteriores; aquí
// solo se marca a qué opción da acceso cada plaza.
const NL_ZONA_COLOR = {
  A: ["#D4A94C", "#D4A94C", "#E8734A", "#C0392B"],
  B: ["#5BBB7B", "#4A90D4", "#E8734A", "#C0392B"],
  C: ["#5BBB7B", "#4A90D4", "#E8734A", "#C0392B"],
  D: ["#5BBB7B", "#8A97A8", "#8A97A8"],
};
const NL_ZONA_LABEL = {
  A: ["Cuartos (Final a Cuatro)", "Cuartos (Final a Cuatro)", "Permanece en A, o play-off A/B si es de los 2 peores 3.º (11.º-12.º)", "Play-off A/B (13.º-14.º) o descenso directo a B (15.º-16.º)"],
  B: ["Ascenso directo a A", "Play-off ascenso A/B", "Permanece en B", "Play-off descenso B/C"],
  C: ["Ascenso directo a B", "Play-off ascenso B/C", "Play-off descenso C/D", "Descenso a D / play-off C/D"],
  D: ["Ascenso directo a C", "Play-off C/D o permanencia", "Play-off C/D o permanencia"],
};
function NLTablaGrupo({ liga, filas, completa, colores }) {
  const th = { color: colores.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 9, padding: "2px 4px", textAlign: "right" };
  const td = { color: colores.texto, fontFamily: "'JetBrains Mono', monospace", fontSize: 10, padding: "2px 4px", textAlign: "right" };
  const zonas = NL_ZONA_COLOR[liga];
  return (
    <div style={{ overflowX: "auto", marginBottom: 12 }}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>#</th>
            <th style={{ ...th, textAlign: "left" }}>Selección</th>
            <th style={th}>PJ</th><th style={th}>G</th><th style={th}>E</th><th style={th}>P</th>
            <th style={th}>DG</th><th style={th}>Pts</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, idx) => (
            <tr key={f.equipo.nombre} style={{ borderLeft: `3px solid ${zonas[idx]}` }} title={NL_ZONA_LABEL[liga][idx]}>
              <td style={{ ...td, textAlign: "left", color: zonas[idx], fontWeight: 600 }}>{idx + 1}</td>
              <td style={{ ...td, textAlign: "left", fontFamily: "'Inter', sans-serif" }}>{f.equipo.nombre}</td>
              <td style={td}>{f.pj}</td><td style={td}>{f.g}</td><td style={td}>{f.e}</td><td style={td}>{f.p}</td>
              <td style={td}>{f.gf - f.gc > 0 ? "+" : ""}{f.gf - f.gc}</td>
              <td style={{ ...td, color: colores.acento, fontWeight: 600 }}>{f.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!completa && <div style={{ color: colores.textoSuave, fontSize: 10, marginTop: 3, fontStyle: "italic" }}>Provisional — faltan resultados por introducir.</div>}
    </div>
  );
}
function NLGrupoCard({ grupo, nl, colores }) {
  const meta = NL_LIGA_META[grupo.liga];
  const clasif = nl.clasificaciones.get(grupo.id);
  const inputStyle = { width: 34, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: meta.color, padding: "2px 3px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const jornadas = Array.from({ length: Math.max(...grupo.partidos.map((m) => m.jornada)) }, (_, j) => grupo.partidos.filter((m) => m.jornada === j + 1));
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px 18px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ fontFamily: "'Oswald', sans-serif", color: meta.color, fontSize: 18 }}>Grupo {grupo.id}</span>
        <BotonAleatorio onClick={() => nl.rellenarGrupo(grupo)} label="Simular grupo" colores={{ ...colores, acento: meta.color }} />
      </div>
      <NLTablaGrupo liga={grupo.liga} filas={clasif.filas} completa={clasif.completa} colores={colores} />
      {jornadas.map((partidos, j) => (
        <div key={j} style={{ marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <button onClick={() => nl.rellenarJornadaGrupo(grupo, j + 1)} title={`Simular Jornada ${j + 1}`}
              style={{ background: "none", border: "none", color: colores.textoSuave, fontSize: 11, cursor: "pointer", padding: 0 }}>🎲 J{j + 1}</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {partidos.map((m) => {
              const r = nl.res[m.clave];
              const origenM = nl.origenNL?.[m.clave];
              const bloqueado = nl.bloqueadoPartido?.(m.clave);
              return (
                <div key={m.clave} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ color: colores.textoSuave, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>{nlFechaPartido(j + 1, m)}</span>
                  {origenM === "editado" && (
                    <span style={{ alignSelf: "flex-start", fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: 1, color: colores.alerta, border: `1px solid ${colores.alerta}`, borderRadius: 999, padding: "1px 6px" }}>✎ Editado (resultado real modificado)</span>
                  )}
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ color: colores.texto, fontSize: 12, flex: 1, textAlign: "right", minWidth: 90 }}>{m.local}</span>
                    {bloqueado ? (
                      <span style={{ color: meta.color, fontSize: 13, fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>{r.gl} - {r.gv}</span>
                    ) : (
                      <>
                        <input type="number" min="0" value={r?.gl ?? ""} onChange={(e) => nl.cambiar(m.clave, "gl", e.target.value)} style={inputStyle} />
                        <span style={{ color: colores.textoSuave, fontSize: 11 }}>-</span>
                        <input type="number" min="0" value={r?.gv ?? ""} onChange={(e) => nl.cambiar(m.clave, "gv", e.target.value)} style={inputStyle} />
                      </>
                    )}
                    <span style={{ color: colores.texto, fontSize: 12, flex: 1, minWidth: 90 }}>{m.visitante}</span>
                    {bloqueado ? (
                      <button onClick={() => nl.desbloquearPartido(m.clave)} title="Modificar resultado real"
                        style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "1px 6px", fontSize: 10, cursor: "pointer" }}>✎ Modificar</button>
                    ) : origenM === "editado" ? (
                      <button onClick={() => nl.restaurarPartido(m.clave)} title="Restaurar resultado real"
                        style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "1px 6px", fontSize: 10, cursor: "pointer" }}>↩ Restaurar real</button>
                    ) : r && (r.gl !== undefined || r.gv !== undefined) && (
                      <button onClick={() => nl.reiniciar(m.clave)} title="Reiniciar resultado"
                        style={{ background: "none", border: "none", color: colores.textoSuave, fontSize: 11, cursor: "pointer" }}>↺</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function NationsLeagueView({ nl }) {
  const c = TEMA_NL;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <div style={{ color: c.textoSuave, fontSize: 12, lineHeight: 1.6, maxWidth: 640 }}>
          Los 14 grupos reales del sorteo de febrero de 2026. Introduce los resultados a mano o usa los dados para
          simular. Los bombos (B1–B4) salen de la clasificación general de la Nations League 2024/25.
        </div>
        <BarraSimularRestaurar que="fase de liga" onSimular={nl.rellenarTodo} onRestaurar={nl.reiniciarTodo} colores={c} />
      </div>
      {["A", "B", "C", "D"].map((liga) => {
        const meta = NL_LIGA_META[liga];
        const gruposLiga = nl.grupos.filter((g) => g.liga === liga);
        return (
          <div key={liga} style={{ marginTop: 22 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", borderLeft: `3px solid ${meta.color}`, paddingLeft: 12, marginBottom: 12 }}>
              <span style={{ fontFamily: "'Oswald', sans-serif", color: meta.color, fontSize: 22 }}>{meta.nombre}</span>
              <span style={{ color: c.textoSuave, fontSize: 12 }}>{meta.sub}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 12 }}>
              {gruposLiga.map((g) => <NLGrupoCard key={g.id} grupo={g} nl={nl} colores={c} />)}
            </div>
          </div>
        );
      })}
      <NLResumenMovimientos mov={nl.movimientos} colores={c} />
      <NLPlayoffSection titulo="Play-off A/B" sub="2 peores 3.º y 2 mejores 4.º de Liga A (puestos 11.º-14.º) vs 2.º de Liga B — el ganador juega en Liga A, el perdedor en Liga B"
        pool={nl.playoffPools.AB} sorteo={nl.sorteoAB} ties={nl.tiesAB} res={nl.resAB}
        sortear={nl.sortearAB} confirmar={nl.confirmarAB} cambiar={nl.cambiarAB} reiniciar={nl.reiniciarAB} rellenar={nl.rellenarAB} restaurar={nl.restaurarAB}
        colores={c} destinoGanador="Se queda/asciende a Liga A" destinoPerdedor="Se queda/desciende a Liga B"
        esReal={nl.abEsReal} restaurarReal={nl.restaurarABReal} hayReal={!!nl.crucesABReal} reales={NL_PO_SORTEO_REAL.AB} />
      <NLPlayoffSection titulo="Play-off B/C" sub="4.º de Liga B vs 2.º de Liga C — el ganador juega en Liga B, el perdedor en Liga C"
        pool={nl.playoffPools.BC} sorteo={nl.sorteoBC} ties={nl.tiesBC} res={nl.resBC}
        sortear={nl.sortearBC} confirmar={nl.confirmarBC} cambiar={nl.cambiarBC} reiniciar={nl.reiniciarBC} rellenar={nl.rellenarBC} restaurar={nl.restaurarBC}
        colores={c} destinoGanador="Se queda/asciende a Liga B" destinoPerdedor="Se queda/desciende a Liga C"
        esReal={nl.bcEsReal} restaurarReal={nl.restaurarBCReal} hayReal={!!nl.crucesBCReal} reales={NL_PO_SORTEO_REAL.BC} />
      <div style={{ color: c.textoSuave, fontSize: 11, marginTop: 8, maxWidth: 720 }}>
        El play-off de ascenso/descenso C/D de esta edición se disputa en marzo de 2028, ya en la temporada
        siguiente, así que queda fuera del alcance de este simulador.
      </div>
      <NLFinalFourSection nl={nl} colores={c} />
      <NLRepescaSection nl={nl} colores={c} />
    </div>
  );
}

function NLResumenMovimientos({ mov, colores }) {
  const linea = (etiqueta, equipos) => (
    <div style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "5px 0", borderBottom: `1px solid ${colores.borde}` }}>
      <span style={{ color: colores.textoSuave, fontSize: 12, minWidth: 150 }}>{etiqueta}</span>
      <span style={{ color: colores.texto, fontSize: 13 }}>
        {equipos === null
          ? <span style={{ color: colores.textoSuave, fontStyle: "italic" }}>pendiente — completa todos sus grupos</span>
          : equipos.map((e, i) => <span key={i}>{e.nombre}{e.grupo ? <span style={{ color: colores.textoSuave, fontSize: 10 }}> ({e.grupo})</span> : null}{i < equipos.length - 1 ? ", " : ""}</span>)}
      </span>
    </div>
  );
  const columna = (titulo, color, filas) => (
    <div style={{ flex: 1, minWidth: 300, background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px 18px" }}>
      <div style={{ fontFamily: "'Oswald', sans-serif", color, fontSize: 17, marginBottom: 8 }}>{titulo}</div>
      {filas}
    </div>
  );
  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2, marginBottom: 10 }}>ASCENSOS Y DESCENSOS DIRECTOS</div>
      <div style={{ color: colores.textoSuave, fontSize: 12, lineHeight: 1.6, marginBottom: 12, maxWidth: 720 }}>
        Solo los movimientos directos (ganadores de grupo suben; últimos bajan). Los play-offs entre ligas
        contiguas, la Final a Cuatro de la Liga A y la repesca para la Euro 2028 llegan en las próximas versiones.
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {columna("Ascensos directos", "#5BBB7B", <>
          {linea("A ← ganadores de B", mov.ascensos.A)}
          {linea("B ← ganadores de C", mov.ascensos.B)}
          {linea("C ← ganadores de D", mov.ascensos.C)}
        </>)}
        {columna("Descensos directos", "#C0392B", <>
          {linea("B ← 2 peores 4.º de A (15.º-16.º)", mov.descensos.B)}
          {linea("D ← 2 peores 4.º de C", mov.descensos.D)}
        </>)}
      </div>
    </div>
  );
}

// ============================================================
// PLAY-OFFS Y FINAL A CUATRO — sorteo, edición manual y edición de un sorteo
// ya hecho, con las mismas tres opciones que el simulador de clubes.
// ============================================================
function NLManualEditor({ alta, baja, crucesIniciales, bloqueado, onChange, colores }) {
  const [asignacion, setAsignacion] = useState(() =>
    alta.map((cab) => {
      if (!crucesIniciales) return null;
      const c = crucesIniciales.find((x) => x.cabeza.nombre === cab.nombre);
      if (!c) return null;
      const idx = baja.findIndex((r) => r.nombre === c.rival.nombre);
      return idx === -1 ? null : idx;
    })
  );
  useEffect(() => {
    const completo = alta.length > 0 && asignacion.every((x) => x !== null);
    onChange(completo ? alta.map((cab, i) => ({ cabeza: cab, rival: baja[asignacion[i]] })) : null, completo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asignacion]);
  const usados = new Set(asignacion.filter((x) => x !== null));
  const setRival = (i, raw) => setAsignacion((prev) => { const n = [...prev]; n[i] = raw === "" ? null : Number(raw); return n; });
  const selectStyle = { background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.texto, padding: "4px 6px", fontSize: 12, maxWidth: 280 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {alta.map((cab, i) => {
        const actual = asignacion[i];
        const opciones = baja.map((r, idx) => ({ r, idx })).filter(({ r, idx }) => (!usados.has(idx) || idx === actual) && !bloqueado(cab, r));
        return (
          <div key={cab.nombre} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ color: colores.texto, fontSize: 12, width: 190 }}>{cab.nombre} <span style={{ color: colores.textoSuave, fontSize: 10 }}>({cab.grupo})</span></span>
            <span style={{ color: colores.textoSuave, fontSize: 11 }}>vs</span>
            <select value={actual ?? ""} onChange={(e) => setRival(i, e.target.value)} style={selectStyle}>
              <option value="">— elegir rival —</option>
              {opciones.map(({ r, idx }) => <option key={r.nombre} value={idx}>{r.nombre} ({r.grupo})</option>)}
            </select>
            {actual === null && opciones.length === 0 && <span style={{ color: colores.alerta, fontSize: 11 }}>Sin rivales libres — cambia otra fila primero</span>}
          </div>
        );
      })}
    </div>
  );
}
function NLControlesEmparejamiento({ sorteo, listo, onAuto, onConfirmarManual, alta, baja, bloqueado, colores, labelAuto }) {
  const [modo, setModo] = useState(null); // null | "manual" | "editar"
  const [pendiente, setPendiente] = useState({ cruces: null, completo: false });
  useEffect(() => { setModo(null); }, [sorteo?.cruces]);
  if (modo === "manual" || modo === "editar") {
    const inicial = modo === "editar" && sorteo && !sorteo.error ? sorteo.cruces : undefined;
    return (
      <div style={{ background: colores.tarjeta, border: `1px dashed ${colores.acento}`, borderRadius: 8, padding: 10, marginBottom: 10 }}>
        <NLManualEditor alta={alta} baja={baja} crucesIniciales={inicial} bloqueado={bloqueado} colores={colores}
          onChange={(cruces, completo) => setPendiente({ cruces, completo })} />
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button disabled={!pendiente.completo} onClick={() => { onConfirmarManual(pendiente.cruces); setModo(null); }}
            style={{ background: pendiente.completo ? colores.acento : "#2A2A2A", color: pendiente.completo ? colores.fondo : "#6A6A6A", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: pendiente.completo ? "pointer" : "not-allowed" }}>
            ✓ {modo === "editar" ? "Guardar cambios" : "Confirmar emparejamiento"}
          </button>
          <button onClick={() => setModo(null)} style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 8, padding: "8px 16px", fontSize: 13, cursor: "pointer" }}>Cancelar</button>
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
      <BotonSorteo onClick={onAuto} disabled={!listo} label={labelAuto} colores={colores} />
      <button onClick={() => setModo("manual")} disabled={!listo}
        style={{ background: "none", border: `1px solid ${colores.acento}`, color: listo ? colores.acento : "#6A6A6A", borderRadius: 8, padding: "10px 16px", fontSize: 13, fontWeight: 600, cursor: listo ? "pointer" : "not-allowed" }}>
        ✍️ Sorteo a mano
      </button>
      {sorteo && !sorteo.error && (
        <button onClick={() => setModo("editar")} style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 8, padding: "10px 16px", fontSize: 13, cursor: "pointer" }}>
          ✏️ Editar sorteo
        </button>
      )}
    </div>
  );
}
function NLTieCard({ tie, resultado, onChange, onReset, colores, ganador, perdedor, destinoGanador, destinoPerdedor, notaSede }) {
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 8, padding: "12px 16px" }}>
      <div style={{ color: colores.texto, fontSize: 14, marginBottom: 4 }}>
        {tie.a.nombre} <span style={{ color: colores.textoSuave, fontSize: 11 }}>({tie.a.grupo})</span>
        {" vs "}
        {tie.b.nombre} <span style={{ color: colores.textoSuave, fontSize: 11 }}>({tie.b.grupo})</span>
      </div>
      {notaSede && <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 6 }}>{notaSede}</div>}
      <TieResultInputs tie={tie} resultado={resultado} onChange={onChange} onReset={onReset} colores={colores} />
      {ganador && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ color: colores.acento, fontSize: 12 }}>✓ {destinoGanador}: <strong>{ganador.nombre}</strong></div>
          {perdedor && destinoPerdedor && <div style={{ color: colores.textoSuave, fontSize: 12 }}>↳ {destinoPerdedor}: {perdedor.nombre}</div>}
        </div>
      )}
    </div>
  );
}
function NLPlayoffSection({ titulo, sub, pool, sorteo, ties, res, sortear, confirmar, cambiar, reiniciar, rellenar, restaurar, colores, destinoGanador, destinoPerdedor, esReal, restaurarReal, hayReal, reales }) {
  return (
    <div style={{ marginTop: 22 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", borderLeft: `3px solid ${colores.acento}`, paddingLeft: 12, marginBottom: 10 }}>
        <span style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 20 }}>{titulo}</span>
        <span style={{ color: colores.textoSuave, fontSize: 12 }}>{sub}</span>
      </div>
      {!pool.listo && <div style={{ color: colores.textoSuave, fontSize: 12, fontStyle: "italic", marginBottom: 10 }}>Pendiente — completa todos los grupos de ambas ligas para poder emparejar.</div>}
      <NLControlesEmparejamiento sorteo={sorteo} listo={pool.listo} onAuto={sortear} onConfirmarManual={confirmar}
        alta={pool.alta} baja={pool.baja} bloqueado={() => false} colores={colores} labelAuto="Sortear emparejamiento" />
      {sorteo?.bloqueo && <div style={{ color: colores.alerta, fontSize: 12, marginBottom: 10 }}>No se encontró una combinación distinta tras varios intentos — se ha asignado en el orden del sorteo.</div>}
      {esReal && <div style={{ color: colores.acento, fontSize: 12, marginBottom: 10 }}>✓ SORTEO REAL (20/11/2026, UEFA) · ida y vuelta 25-30/3/2027.</div>}
      {!esReal && hayReal && (
        <div style={{ marginBottom: 10 }}>
          <button onClick={restaurarReal} style={{ background: "none", border: `1px solid ${colores.acento}`, color: colores.acento, borderRadius: 8, padding: "6px 12px", fontSize: 12, cursor: "pointer" }}>↩ Restaurar sorteo real</button>
        </div>
      )}
      {ties && (
        <>
          <BarraSimularRestaurar que={titulo.replace("Play-off", "play-off")} onSimular={rellenar} onRestaurar={restaurar} colores={colores} style={{ marginBottom: 10 }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 10 }}>
            {ties.map((tie) => (
              <NLTieCard key={tie.id} tie={tie} resultado={res[tie.id]} onChange={cambiar} onReset={reiniciar} colores={colores}
                ganador={nlResolverGanador(tie, res[tie.id])} perdedor={estadoEliminatoria(res[tie.id]).fase === "resuelto" ? (estadoEliminatoria(res[tie.id]).ganador === "A" ? tie.b : tie.a) : null}
                destinoGanador={destinoGanador} destinoPerdedor={destinoPerdedor}
                notaSede={`${tie.a.nombre} (liga inferior) juega la ida en casa; ${tie.b.nombre} (liga superior) decide la vuelta en casa.${esReal ? (() => { const f = (reales || []).find((c) => c.rival === tie.a.nombre && c.cabeza === tie.b.nombre); return f ? ` Ida ${f.ida} · vuelta ${f.vuelta}.` : ""; })() : ""}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
function NLPartidoUnico({ titulo, a, b, resultado, onChange, onReset, colores, ganador, notaExtra }) {
  const definido = !!(a && b);
  const est = estadoPartidoUnico(resultado);
  const set = (campo, raw) => { const v = validar(raw); if (v !== "INVALIDO") onChange("X", campo, v); };
  const inputStyle = { width: 38, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "3px 4px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "12px 16px", marginBottom: 10 }}>
      <div style={{ color: colores.texto, fontSize: 14, marginBottom: 4 }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.acento, border: `1px solid ${colores.borde}`, borderRadius: 4, padding: "2px 6px", marginRight: 8 }}>{titulo}</span>
        {definido ? `${a.nombre} vs ${b.nombre}` : "Pendiente de definir"}
        <span style={{ color: colores.textoSuave, fontSize: 11 }}> · partido único, sede neutral (Final a Cuatro)</span>
      </div>
      {notaExtra && <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 6 }}>{notaExtra}</div>}
      {definido && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input type="number" min="0" value={resultado?.gA ?? ""} onChange={(e) => set("gA", e.target.value)} style={inputStyle} />
          <span style={{ color: colores.textoSuave }}>-</span>
          <input type="number" min="0" value={resultado?.gB ?? ""} onChange={(e) => set("gB", e.target.value)} style={inputStyle} />
          {est.empate && (
            <>
              <span style={{ color: colores.alerta, fontSize: 11 }}>(prórroga)</span>
              <input type="number" min="0" value={resultado?.etA ?? ""} onChange={(e) => set("etA", e.target.value)} style={inputStyle} />
              <span style={{ color: colores.textoSuave }}>-</span>
              <input type="number" min="0" value={resultado?.etB ?? ""} onChange={(e) => set("etB", e.target.value)} style={inputStyle} />
            </>
          )}
          {est.etTied && (
            <>
              <span style={{ color: colores.alerta, fontSize: 11 }}>(pen.)</span>
              <input type="number" min="0" value={resultado?.penA ?? ""} onChange={(e) => set("penA", e.target.value)} style={inputStyle} />
              <span style={{ color: colores.textoSuave }}>-</span>
              <input type="number" min="0" value={resultado?.penB ?? ""} onChange={(e) => set("penB", e.target.value)} style={inputStyle} />
            </>
          )}
          {resultado && <button onClick={() => onReset("X")} style={{ marginLeft: "auto", background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↺ reiniciar</button>}
        </div>
      )}
      {ganador && (
        <div style={{ marginTop: 10, background: colores.inputBg, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "10px 14px", color: colores.acento, fontSize: 15, fontWeight: 700, fontFamily: "'Oswald', sans-serif" }}>
          🏆 {ganador.nombre}
        </div>
      )}
    </div>
  );
}
function NLFinalFourSection({ nl, colores }) {
  const { qfEsReal, restaurarQFReal, crucesQFReal, finalFourPool: pool, sorteoQF, tiesQF, resQF, sortearQF, confirmarQF, cambiarQF, reiniciarQF, rellenarQF, bloqueadoQF, qfCompleta, semis, resSF, cambiarSF, reiniciarSF, rellenarSF, sfCompleta, finalistas, terceristas, res3P, cambiar3P, reiniciar3P, rellenar3P, resFinal, cambiarFinal, reiniciarFinal, rellenarFinalPartido, campeon } = nl;
  return (
    <div style={{ marginTop: 26 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", borderLeft: `3px solid ${colores.acento}`, paddingLeft: 12, marginBottom: 10 }}>
        <span style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 20 }}>Final a Cuatro — Liga A</span>
        <span style={{ color: colores.textoSuave, fontSize: 12 }}>Cuartos (ida y vuelta) → semis, 3er puesto y final (partido único, sede neutral)</span>
      </div>
      {!pool.listo && <div style={{ color: colores.textoSuave, fontSize: 12, fontStyle: "italic", marginBottom: 10 }}>Pendiente — completa los 4 grupos de Liga A para poder sortear los cuartos.</div>}
      {pool.listo && <BarraSimularRestaurar que="Final a Cuatro" onSimular={tiesQF ? nl.simularFF : undefined} onRestaurar={nl.restaurarFF} colores={colores} style={{ marginBottom: 10 }} />}
      <NLControlesEmparejamiento sorteo={sorteoQF} listo={pool.listo} onAuto={sortearQF} onConfirmarManual={confirmarQF}
        alta={pool.seeds} baja={pool.runnersUp} bloqueado={bloqueadoQF} colores={colores} labelAuto="Sortear cuartos" />
      {sorteoQF?.bloqueo && <div style={{ color: colores.alerta, fontSize: 12, marginBottom: 10 }}>No se pudo evitar algún cruce con el 2º del propio grupo — se ha asignado en el orden del sorteo.</div>}
      {qfEsReal && <div style={{ color: colores.acento, fontSize: 12, marginBottom: 10 }}>✓ SORTEO REAL (20/11/2026, UEFA) · ida y vuelta 25-30/3/2027, semifinales 9 y 10/6/2027, 3er puesto y final 13/6/2027.</div>}
      {!qfEsReal && crucesQFReal && (
        <div style={{ marginBottom: 10 }}>
          <button onClick={restaurarQFReal} style={{ background: "none", border: `1px solid ${colores.acento}`, color: colores.acento, borderRadius: 8, padding: "6px 12px", fontSize: 12, cursor: "pointer" }}>↩ Restaurar sorteo real</button>
        </div>
      )}
      {tiesQF && (
        <>
          <div style={{ marginBottom: 10 }}><BotonAleatorio onClick={rellenarQF} label="Simular cuartos" colores={colores} /></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 10, marginBottom: 16 }}>
            {tiesQF.map((tie) => (
              <NLTieCard key={tie.id} tie={tie} resultado={resQF[tie.id]} onChange={cambiarQF} onReset={reiniciarQF} colores={colores}
                ganador={nl.ganadoresQF?.[tie.id]?.ganador ?? null} perdedor={null}
                destinoGanador={nl.ganadoresQF?.[tie.id]?.origen === "eleccion" ? "Pasa a semifinales (elegido sin marcador en el simulador EURO 2028)" : "Pasa a semifinales"}
                notaSede={`${tie.a.nombre} juega la ida en casa; ${tie.b.nombre} (cabeza de serie, ganador de grupo) decide la vuelta en casa.${qfEsReal ? (() => { const f = NL_QF_SORTEO_REAL.find((c) => c.rival === tie.a.nombre && c.cabeza === tie.b.nombre); return f ? ` Ida ${f.ida} · vuelta ${f.vuelta}.` : ""; })() : ""}`} />
            ))}
          </div>
        </>
      )}
      {semis && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "8px 0" }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2 }}>SEMIFINALES</div>
            <BotonAleatorio onClick={rellenarSF} label="Simular semifinales" colores={colores} />
          </div>
          <NLPartidoUnico titulo="SF-1" a={semis[0].a} b={semis[0].b} resultado={resSF["SF-1"]}
            onChange={(_, c, v) => cambiarSF("SF-1", c, v)} onReset={() => reiniciarSF("SF-1")} colores={colores}
            ganador={finalistas?.a ?? null} notaExtra={qfEsReal ? `Fecha: ${NL_FECHAS_FF_REAL["SF-1"]}` : null} />
          <NLPartidoUnico titulo="SF-2" a={semis[1].a} b={semis[1].b} resultado={resSF["SF-2"]}
            onChange={(_, c, v) => cambiarSF("SF-2", c, v)} onReset={() => reiniciarSF("SF-2")} colores={colores}
            ganador={finalistas?.b ?? null} notaExtra={qfEsReal ? `Fecha: ${NL_FECHAS_FF_REAL["SF-2"]}` : null} />
        </>
      )}
      {sfCompleta && (
        <>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 12, letterSpacing: 2, margin: "8px 0" }}>TERCER PUESTO Y FINAL</div>
          <div style={{ marginBottom: 6 }}><BotonAleatorio onClick={rellenar3P} label="Simular tercer puesto" colores={colores} /></div>
          <NLPartidoUnico titulo="3P" a={terceristas.a} b={terceristas.b} resultado={res3P["3P"]}
            onChange={(_, c, v) => cambiar3P("3P", c, v)} onReset={() => reiniciar3P("3P")} colores={colores}
            ganador={estadoPartidoUnico(res3P["3P"]).fase === "resuelto" ? (estadoPartidoUnico(res3P["3P"]).ganador === "A" ? terceristas.a : terceristas.b) : null}
            notaExtra={`Pierden ambas semifinales.${qfEsReal ? ` Fecha: ${NL_FECHAS_FF_REAL["3P"]}.` : ""}`} />
          <div style={{ marginBottom: 6 }}><BotonAleatorio onClick={rellenarFinalPartido} label="Simular final" colores={colores} /></div>
          <NLPartidoUnico titulo="FINAL" a={finalistas.a} b={finalistas.b} resultado={resFinal["FINAL"]}
            onChange={(_, c, v) => cambiarFinal("FINAL", c, v)} onReset={() => reiniciarFinal("FINAL")} colores={colores}
            ganador={campeon} notaExtra={[qfEsReal ? `Fecha: ${NL_FECHAS_FF_REAL.FINAL}` : null, campeon ? `🏆 Campeón de la UEFA Nations League 2026/27: ${campeon.nombre}` : null].filter(Boolean).join(" · ") || null} />
        </>
      )}
    </div>
  );
}

// ============================================================
// CLASIFICACIÓN GENERAL Y REPESCA EURO 2028 (Art. 19, Anexo C)
// ============================================================
function NLClasificacionGeneral({ ranking, colores }) {
  const [abierta, setAbierta] = useState(false);
  if (!ranking) {
    return <div style={{ color: colores.textoSuave, fontSize: 12, fontStyle: "italic" }}>Pendiente — completa los 14 grupos para ver la clasificación general.</div>;
  }
  const th = { color: colores.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 9, padding: "2px 8px", textAlign: "left" };
  const td = { color: colores.texto, fontFamily: "'JetBrains Mono', monospace", fontSize: 11, padding: "2px 8px" };
  const zona = (i) => (i < 8 ? "#D4A94C" : i < 24 ? "#E8734A" : i < 40 ? "#4A90D4" : "#5A6678");
  return (
    <div>
      <button onClick={() => setAbierta(!abierta)}
        style={{ background: "none", border: `1px solid ${colores.acento}`, color: colores.acento, borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: 10 }}>
        {abierta ? "Ocultar clasificación general (1-54)" : "Ver clasificación general (1-54)"}
      </button>
      {abierta && (
        <div style={{ overflowX: "auto", maxHeight: 480, overflowY: "auto", border: `1px solid ${colores.borde}`, borderRadius: 8 }}>
          <table style={{ borderCollapse: "collapse", width: "100%", maxWidth: 420 }}>
            <thead><tr><th style={th}>#</th><th style={th}>Selección</th></tr></thead>
            <tbody>
              {ranking.map((t, i) => (
                <tr key={t.nombre} style={{ borderLeft: `3px solid ${zona(i)}` }}>
                  <td style={{ ...td, color: zona(i), fontWeight: 600 }}>{i + 1}</td>
                  <td style={{ ...td, fontFamily: "'Inter', sans-serif" }}>{t.nombre}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ color: colores.textoSuave, fontSize: 10, marginTop: 6, maxWidth: 640 }}>
        1-8 Final a Cuatro · 9-24 reordenado por el play-off A/B · 25-40 reordenado por el play-off B/C · 41-54
        depende del play-off C/D de marzo de 2028 (fuera de alcance) y se muestra en su valor provisional.
      </div>
    </div>
  );
}
function NLRepescaSection({ nl, colores }) {
  const { ganadoresDeGrupo, yaClasificados, toggleClasificado, rankingGeneral, repesca, rankingProvisional } = nl;
  return (
    <div style={{ marginTop: 26 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", borderLeft: `3px solid ${colores.acento}`, paddingLeft: 12, marginBottom: 10 }}>
        <span style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 20 }}>Clasificación general y repesca — Eurocopa 2028</span>
        <BotonRestaurar onClick={nl.restaurarRepesca} label="Restaurar repesca" colores={colores} />
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 12, lineHeight: 1.6, marginBottom: 12, maxWidth: 720 }}>
        Marca qué ganadores de grupo ya tienen billete para la Euro 2028 por la vía normal —algo que este
        simulador no calcula—. Los 4 primeros sin marcar, según la clasificación general de esta edición, se
        llevan la repesca de marzo de 2028.
      </div>
      {ganadoresDeGrupo.length === 0 ? (
        <div style={{ color: colores.textoSuave, fontSize: 12, fontStyle: "italic", marginBottom: 12 }}>Pendiente — aún no hay ningún grupo completado.</div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {ganadoresDeGrupo.map((e) => (
            <label key={e.nombre} style={{ display: "flex", alignItems: "center", gap: 6, background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 6, padding: "5px 10px", fontSize: 12, color: colores.texto, cursor: "pointer" }}>
              <input type="checkbox" checked={!!yaClasificados[e.nombre]} onChange={() => toggleClasificado(e.nombre)} />
              {e.nombre}
            </label>
          ))}
        </div>
      )}
      {!rankingGeneral && <div style={{ color: colores.textoSuave, fontSize: 12, fontStyle: "italic", marginBottom: 12 }}>Completa los 14 grupos para calcular la repesca.</div>}
      {rankingGeneral && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10, marginBottom: 16 }}>
          {repesca.map((t, i) => (
            <div key={t.nombre} style={{ background: colores.tarjeta, border: `1px solid ${colores.acento}`, borderRadius: 10, padding: "12px 14px" }}>
              <div style={{ color: colores.acento, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 }}>REPESCA {i + 1}</div>
              <div style={{ color: colores.texto, fontSize: 15, fontFamily: "'Oswald', sans-serif" }}>{t.nombre}</div>
            </div>
          ))}
          {repesca.length < 4 && (
            <div style={{ color: colores.textoSuave, fontSize: 12, fontStyle: "italic", alignSelf: "center" }}>
              {4 - repesca.length} plaza(s) más pendiente(s) — desmarca algún ganador de grupo ya clasificado, o resuelve más resultados.
            </div>
          )}
        </div>
      )}
      <NLClasificacionGeneral ranking={rankingGeneral ?? rankingProvisional} colores={colores} />
    </div>
  );
}

function SimuladorNationsLeaguePage({ nl }) {
  const c = TEMA_NL;
  return (
    <div style={{ minHeight: "100vh", background: c.fondo, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ position: "sticky", top: 0, zIndex: 10, background: c.fondo, borderBottom: `1px solid ${c.borde}`, padding: "16px 20px" }}>
        <div style={{ maxWidth: 1040, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: c.acento, fontSize: 11, letterSpacing: 3 }}>SIMULADOR NATIONS LEAGUE 2026/27 · SELECCIONES</div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <a href="#/" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>← Inicio</a>
            <a href="#/nations-league" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>Cómo funciona la Nations League</a>
            <a href="#/euro2028" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>EURO 2028</a>
            <a href="#/simulador" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>Simulador de clubes</a>
          </div>
        </div>
      </div>
      <div style={{ padding: "24px 20px 40px" }}>
        <div style={{ maxWidth: 1040, margin: "0 auto" }}>
          <BarraSimularRestaurar que="toda la competición" onSimular={nl.simularCompeticion} onRestaurar={nl.restaurarCompeticion} colores={c} style={{ marginBottom: 18 }} />
          <NationsLeagueView nl={nl} />
          <footer style={{ borderTop: `1px solid ${c.borde}`, paddingTop: 16, marginTop: 28, color: "#5A6678", fontSize: 11, lineHeight: 1.6 }}>
            <div>Modo Competición · Grupos del sorteo oficial de la UEFA (feb-2026); bombos según la clasificación general de la Nations League 2024/25.</div>
            <div>Los resultados simulados se ponderan por la fuerza de cada selección (puesto en el ranking provisional 2026/27), con ventaja de jugar en casa salvo en la Final a Cuatro, en sede neutral. Los resultados reales no se modifican.</div>
          </footer>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// DATOS — CLASIFICACIÓN EURO 2028 (54 selecciones, 12 grupos)
// Estado de los datos a 27/07/2026. Fuente: reglamento UEFA de la EURO
// 2026-28 (publicado 1/6/2026) y "Nations League/docs/datos/nations-league-
// 2026-27-grupos.md" para la composición de la fase de liga NL (etapa 1 del
// pipeline). Cada bloque está etiquetado CONFIRMADO / DERIVADO / SUPUESTO —
// lo SUPUESTO es un valor por defecto configurable, no un dato oficial, y se
// marcará como tal en la UI cuando se construya (Fase 4).
// ============================================================

// ---- CONFIRMADO ----
// No tienen plaza automática: juegan la clasificación como cualquier otra
// selección y se sortean en grupos distintos entre sí.
const EQ_ANFITRIONES = ["Inglaterra", "Escocia", "Gales", "República de Irlanda"];

const EQ_CLASIFICADOS_DIRECTOS_CFG = { primeros: 12, mejoresSegundos: 8 }; // = 20 directos
const EQ_PLAZAS_ANFITRION = 2; // reservadas a los 2 mejores anfitriones no clasificados ya

// Orden de criterios para el ranking de segundos y el ranking general de la
// clasificación (idéntico para ambos). Los resultados contra el equipo que
// acaba 5º de su grupo se descartan antes de aplicar estos criterios, para
// que todos los grupos se comparen sobre el mismo número de partidos.
const EQ_CRITERIOS_DESEMPATE = [
  "posicionGrupo", "puntos", "difGoles", "golesFavor", "golesFavorFuera",
  "victorias", "victoriasFuera", "fairPlay", "rankingProvisionalNL",
];

// Repesca de marzo de 2028: el escenario se dispara según cuántas de las
// EQ_PLAZAS_ANFITRION se hayan usado. El reparto segundos/NL de cada
// escenario debe ser uno de los combosValidos.
const EQ_REPESCA_CFG = {
  2: { plazas: 2, equipos: 8, sendas: 2, combosValidos: [[4, 4], [3, 5], [2, 6]], formato: "semis y final a partido único" },
  1: { plazas: 3, equipos: 12, sendas: 3, combosValidos: [[4, 8], [3, 9]], formato: "semis y final a partido único" },
  0: { plazas: 4, equipos: 8, sendas: 4, combosValidos: [[4, 4]], formato: "4 eliminatorias a ida y vuelta; los segundos son cabeza de serie y juegan la vuelta en casa" },
};
// Orden estricto de entrada por Nations League a la repesca: (1) ganadores de
// grupo de Ligas A/B/C no clasificados ya, por ranking provisional; (2) si
// faltan, el ganador de grupo de Liga D del puesto 49; (3) si aún faltan, los
// mejores libres del ranking provisional.
const EQ_ORDEN_ENTRADA_NL = ["ganadoresABC", "ganadorD49", "mejoresLibres"];

// Siembra de sendas (escenarios de 2 y 3 sendas): segundos de grupo ordenados
// por el ranking general de la clasificación, luego los de NL por el ranking
// provisional; reparto en 4 bombos; Bombo1 vs Bombo4, Bombo2 vs Bombo3; el
// ganador del cruce del Bombo1 juega la final en casa.
const EQ_SIEMBRA_REPESCA_CFG = { bombos: 4, cruces: [[0, 3], [1, 2]], localFinalBombo: 0 };

// Calendario real (solo informativo — no altera la simulación).
const EQ_CALENDARIO = {
  sorteoClasificacion: "6/12/2026 (Belfast)",
  grupos5Jornadas1a4: ["26-30 mar 2027", "11-15 jun 2027"],
  todosJornadas5a8: "23 sept - 5 oct 2027",
  todosJornadas9y10: "11-16 nov 2027",
  repescaSemis: "23-25 mar 2028",
  repescaFinales: "26-28 mar 2028",
};

// ---- CONFIRMADO — procedimiento oficial del sorteo (UEFA, "Qualifying draw procedure",
// European Qualifiers 2026-28; sorteo del 6/12/2026, ICC Belfast) ----
// 54 equipos en 12 grupos: A-F de cuatro y G-L de cinco (6 + 6).
const EQ_GRUPOS_IDS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
const EQ_TAMANOS_GRUPO = { totalGrupos: 12, gruposDe5: 6, gruposDe4: 6, idsDe4: ["A", "B", "C", "D", "E", "F"], idsDe5: ["G", "H", "I", "J", "K", "L"] };

// Cinco bombos por el ranking provisional NL 2026/27 al cierre de la fase de liga (Art. 19.02):
// bombos 1-4 de 12 (puestos 1-12, 13-24, 25-36, 37-48) y bombo 5 de 6 (49-54). Se sortea bombo
// a bombo, vaciando cada uno antes del siguiente (1 → 5); cada grupo recibe un equipo por bombo
// y los equipos extraídos se colocan por orden alfabético de grupo (A → L; G → L en el bombo 5);
// si una restricción se produce o se anticipa, va al primer grupo alfabético disponible.
// Los 4 ganadores de cuartos de la Liga A (un marcador por cruce, "Ganador QFn") solo caen en
// grupos de cuatro (A-F); los 4 derrotados ("Derrotado QFn") caen en cualquier grupo. Cada
// cruce de cuartos se identifica una vez como ganador y una vez como derrotado, así que el
// bombo 1 son 4 equipos propios (puestos 9-12) + 8 marcadores.
const EQ_BOMBOS_CFG = {
  numBombos: 5,
  tamanos: [12, 12, 12, 12, 6],
  bombo5SoloGruposDe5: true,
  qfGanadoresSoloGruposDe4: true,
  // Un grupo de cinco admite como máximo UN equipo de los play-offs NL (A/B o B/C) o UN derrotado de cuartos.
  maxPlayoffODerrotadoGrupoDe5: 1,
  // Participantes de los play-offs NL de marzo de 2027 por puesto del ranking provisional (Art. 16.01 NL).
  puestosPlayoffNL: [[11, 14], [21, 24], [29, 32], [37, 40]],
};

// Cuatro anfitriones (Inglaterra, Escocia, Gales y República de Irlanda) e Irlanda del Norte: grupos distintos.
const EQ_SEPARADOS = [...EQ_ANFITRIONES, "Irlanda del Norte"];

// Emparejamientos prohibidos (lista oficial). "Gibraltar/España" se aplica al cruce de cuartos que incluya a España.
const EQ_PROHIBIDOS = [
  ["Armenia", "Azerbaiyán"],
  ["Bielorrusia", "Ucrania"],
  ["Gibraltar", "España"],
  ["Kosovo", "Bosnia y Herzegovina"],
  ["Kosovo", "Serbia"],
];

// Riesgo de invierno severo: como máximo dos de estas siete selecciones en un mismo grupo.
const EQ_INVIERNO = ["Estonia", "Islas Feroe", "Finlandia", "Islandia", "Letonia", "Lituania", "Noruega"];
const EQ_INVIERNO_MAX = 2;

// Viajes excesivos (8 h o más, en ambos sentidos): como máximo UN par de estos en un mismo grupo.
// Inglaterra, Francia, Portugal, España y Gales: si juegan los cuartos NL, la restricción se aplica a su cruce.
const EQ_VIAJE_PARES = [
  ...["Andorra", "Inglaterra", "Francia", "Gibraltar", "Islandia", "Malta", "Irlanda del Norte", "Portugal", "República de Irlanda", "Escocia", "España", "Gales"].map((x) => ["Kazajistán", x]),
  ["Islandia", "Azerbaiyán"], ["Portugal", "Azerbaiyán"],
  ["Armenia", "Islandia"], ["Chipre", "Islandia"],
];
const EQ_VIAJE_MAX_PARES = 1;

// Fuente de la "fuerza" de cada selección: por defecto, la posición en el
// ranking provisional de la Nations League (única métrica intrínseca a esta
// competición). Se usa para desempates, bombos y siembra de repesca, y desde el
// 08/12/2026 también pondera los goles (POND_CFG, con el ranking provisional
// 2026/27 calculado con los resultados reales; decisión de Carlos que sustituye
// a la de la Fase 1 de no sesgar el resultado).
const EQ_FUENTE_FUERZA = "rankingProvisionalNL";

// ---- NO CONFIRMADO — puntos de entrada por datos reales (null = sin dato aún) ----
// Cada constante sustituye la salida de una etapa del pipeline de 5 etapas
// (ver Fase 1). Se rellenan a mano cuando el dato oficial exista; el motor
// decide qué etapas simular mirando cuál es la primera, en orden, que sigue
// siendo null/vacía — el punto de entrada no se fija a mano en ningún sitio.
const EQ_RANKING_PROVISIONAL_REAL = null; // disponible desde el 18/11/2026 (fin fase de liga NL)
const EQ_SORTEO_REAL = [ // sorteo real 6/12/2026 (Belfast); nota oficial UEFA contrastada con AP y Sky Sports. Plazas "Ganador/Derrotado QFn" provisionales hasta los cuartos NL de marzo de 2027
  { id: "A", tamano: 4, equipos: [
    { nombre: "Ganador QF2", bombo: 1, equipos: ["Francia", "España"], esPO: false, tipoQF: "ganador", qf: "QF2", placeholder: true },
    { nombre: "Chequia", bombo: 2, equipos: ["Chequia"], esPO: false, tipoQF: null },
    { nombre: "Polonia", bombo: 3, equipos: ["Polonia"], esPO: false, tipoQF: null },
    { nombre: "Islas Feroe", bombo: 4, equipos: ["Islas Feroe"], esPO: true, tipoQF: null },
  ] },
  { id: "B", tamano: 4, equipos: [
    { nombre: "Derrotado QF2", bombo: 1, equipos: ["Francia", "España"], esPO: false, tipoQF: "derrotado", qf: "QF2", placeholder: true },
    { nombre: "República de Irlanda", bombo: 2, equipos: ["República de Irlanda"], esPO: true, tipoQF: null },
    { nombre: "Macedonia del Norte", bombo: 3, equipos: ["Macedonia del Norte"], esPO: true, tipoQF: null },
    { nombre: "Armenia", bombo: 4, equipos: ["Armenia"], esPO: false, tipoQF: null },
  ] },
  { id: "C", tamano: 4, equipos: [
    { nombre: "Ganador QF1", bombo: 1, equipos: ["Portugal", "Países Bajos"], esPO: false, tipoQF: "ganador", qf: "QF1", placeholder: true },
    { nombre: "Eslovenia", bombo: 2, equipos: ["Eslovenia"], esPO: true, tipoQF: null },
    { nombre: "Islandia", bombo: 3, equipos: ["Islandia"], esPO: false, tipoQF: null },
    { nombre: "Bulgaria", bombo: 4, equipos: ["Bulgaria"], esPO: false, tipoQF: null },
  ] },
  { id: "D", tamano: 4, equipos: [
    { nombre: "Derrotado QF4", bombo: 1, equipos: ["Inglaterra", "Noruega"], esPO: false, tipoQF: "derrotado", qf: "QF4", placeholder: true },
    { nombre: "Serbia", bombo: 2, equipos: ["Serbia"], esPO: true, tipoQF: null },
    { nombre: "Israel", bombo: 3, equipos: ["Israel"], esPO: true, tipoQF: null },
    { nombre: "Estonia", bombo: 4, equipos: ["Estonia"], esPO: true, tipoQF: null },
  ] },
  { id: "E", tamano: 4, equipos: [
    { nombre: "Ganador QF4", bombo: 1, equipos: ["Inglaterra", "Noruega"], esPO: false, tipoQF: "ganador", qf: "QF4", placeholder: true },
    { nombre: "Suecia", bombo: 2, equipos: ["Suecia"], esPO: false, tipoQF: null },
    { nombre: "Rumanía", bombo: 3, equipos: ["Rumanía"], esPO: true, tipoQF: null },
    { nombre: "Bielorrusia", bombo: 4, equipos: ["Bielorrusia"], esPO: true, tipoQF: null },
  ] },
  { id: "F", tamano: 4, equipos: [
    { nombre: "Ganador QF3", bombo: 1, equipos: ["Alemania", "Bélgica"], esPO: false, tipoQF: "ganador", qf: "QF3", placeholder: true },
    { nombre: "Gales", bombo: 2, equipos: ["Gales"], esPO: true, tipoQF: null },
    { nombre: "Georgia", bombo: 3, equipos: ["Georgia"], esPO: true, tipoQF: null },
    { nombre: "Chipre", bombo: 4, equipos: ["Chipre"], esPO: true, tipoQF: null },
  ] },
  { id: "G", tamano: 5, equipos: [
    { nombre: "Derrotado QF1", bombo: 1, equipos: ["Portugal", "Países Bajos"], esPO: false, tipoQF: "derrotado", qf: "QF1", placeholder: true },
    { nombre: "Irlanda del Norte", bombo: 2, equipos: ["Irlanda del Norte"], esPO: false, tipoQF: null },
    { nombre: "Montenegro", bombo: 3, equipos: ["Montenegro"], esPO: false, tipoQF: null },
    { nombre: "Luxemburgo", bombo: 4, equipos: ["Luxemburgo"], esPO: false, tipoQF: null },
    { nombre: "Lituania", bombo: 5, equipos: ["Lituania"], esPO: false, tipoQF: null },
  ] },
  { id: "H", tamano: 5, equipos: [
    { nombre: "Grecia", bombo: 1, equipos: ["Grecia"], esPO: false, tipoQF: null },
    { nombre: "Hungría", bombo: 2, equipos: ["Hungría"], esPO: true, tipoQF: null },
    { nombre: "Ucrania", bombo: 3, equipos: ["Ucrania"], esPO: false, tipoQF: null },
    { nombre: "Kazajistán", bombo: 4, equipos: ["Kazajistán"], esPO: false, tipoQF: null },
    { nombre: "Liechtenstein", bombo: 5, equipos: ["Liechtenstein"], esPO: false, tipoQF: null },
  ] },
  { id: "I", tamano: 5, equipos: [
    { nombre: "Derrotado QF3", bombo: 1, equipos: ["Alemania", "Bélgica"], esPO: false, tipoQF: "derrotado", qf: "QF3", placeholder: true },
    { nombre: "Turquía", bombo: 2, equipos: ["Turquía"], esPO: false, tipoQF: null },
    { nombre: "Eslovaquia", bombo: 3, equipos: ["Eslovaquia"], esPO: false, tipoQF: null },
    { nombre: "San Marino", bombo: 4, equipos: ["San Marino"], esPO: false, tipoQF: null },
    { nombre: "Azerbaiyán", bombo: 5, equipos: ["Azerbaiyán"], esPO: false, tipoQF: null },
  ] },
  { id: "J", tamano: 5, equipos: [
    { nombre: "Dinamarca", bombo: 1, equipos: ["Dinamarca"], esPO: true, tipoQF: null },
    { nombre: "Suiza", bombo: 2, equipos: ["Suiza"], esPO: false, tipoQF: null },
    { nombre: "Escocia", bombo: 3, equipos: ["Escocia"], esPO: false, tipoQF: null },
    { nombre: "Letonia", bombo: 4, equipos: ["Letonia"], esPO: false, tipoQF: null },
    { nombre: "Malta", bombo: 5, equipos: ["Malta"], esPO: false, tipoQF: null },
  ] },
  { id: "K", tamano: 5, equipos: [
    { nombre: "Italia", bombo: 1, equipos: ["Italia"], esPO: false, tipoQF: null },
    { nombre: "Bosnia y Herzegovina", bombo: 2, equipos: ["Bosnia y Herzegovina"], esPO: true, tipoQF: null },
    { nombre: "Albania", bombo: 3, equipos: ["Albania"], esPO: false, tipoQF: null },
    { nombre: "Finlandia", bombo: 4, equipos: ["Finlandia"], esPO: false, tipoQF: null },
    { nombre: "Andorra", bombo: 5, equipos: ["Andorra"], esPO: false, tipoQF: null },
  ] },
  { id: "L", tamano: 5, equipos: [
    { nombre: "Croacia", bombo: 1, equipos: ["Croacia"], esPO: true, tipoQF: null },
    { nombre: "Austria", bombo: 2, equipos: ["Austria"], esPO: false, tipoQF: null },
    { nombre: "Kosovo", bombo: 3, equipos: ["Kosovo"], esPO: false, tipoQF: null },
    { nombre: "Moldavia", bombo: 4, equipos: ["Moldavia"], esPO: false, tipoQF: null },
    { nombre: "Gibraltar", bombo: 5, equipos: ["Gibraltar"], esPO: false, tipoQF: null },
  ] },
];
// Calendario oficial de la fase de grupos de la clasificación EURO 2028 (UEFA, "EQ 26-28 qualifying group stage fixtures by group", pasado por Carlos el 08/12/2026):
// [jornada, fecha, hora CET, local, visitante]. Grupos A-F: jornadas 5-10; G-L: 1-10. Las plazas provisionales usan los mismos nombres que EQ_SORTEO_REAL;
// una hora "20:45/18:00" aplica la primera si juega el cuartofinalista listado primero (Noruega en D y E) y la segunda si no.
// Solo vale para el sorteo real sin editar: con otra composición de grupos, eqCalendarioReal devuelve null y se usa el calendario genérico.
const EQ_CALENDARIO_REAL = {
  A: [
    [5, "2027-09-24", "20:45", "Chequia", "Ganador QF2"],
    [5, "2027-09-24", "20:45", "Islas Feroe", "Polonia"],
    [6, "2027-09-27", "20:45", "Islas Feroe", "Ganador QF2"],
    [6, "2027-09-27", "20:45", "Polonia", "Chequia"],
    [7, "2027-10-01", "20:45", "Chequia", "Islas Feroe"],
    [7, "2027-10-01", "20:45", "Ganador QF2", "Polonia"],
    [8, "2027-10-04", "20:45", "Polonia", "Islas Feroe"],
    [8, "2027-10-04", "20:45", "Ganador QF2", "Chequia"],
    [9, "2027-11-13", "18:00", "Islas Feroe", "Chequia"],
    [9, "2027-11-13", "20:45", "Polonia", "Ganador QF2"],
    [10, "2027-11-16", "20:45", "Chequia", "Polonia"],
    [10, "2027-11-16", "20:45", "Ganador QF2", "Islas Feroe"],
  ],
  B: [
    [5, "2027-09-23", "18:00", "Armenia", "República de Irlanda"],
    [5, "2027-09-23", "20:45", "Derrotado QF2", "Macedonia del Norte"],
    [6, "2027-09-26", "20:45", "Derrotado QF2", "Armenia"],
    [6, "2027-09-26", "20:45", "República de Irlanda", "Macedonia del Norte"],
    [7, "2027-09-30", "20:45", "Macedonia del Norte", "Armenia"],
    [7, "2027-09-30", "20:45", "República de Irlanda", "Derrotado QF2"],
    [8, "2027-10-03", "18:00", "Armenia", "Derrotado QF2"],
    [8, "2027-10-03", "20:45", "Macedonia del Norte", "República de Irlanda"],
    [9, "2027-11-12", "18:00", "Armenia", "Macedonia del Norte"],
    [9, "2027-11-12", "20:45", "Derrotado QF2", "República de Irlanda"],
    [10, "2027-11-15", "20:45", "Macedonia del Norte", "Derrotado QF2"],
    [10, "2027-11-15", "20:45", "República de Irlanda", "Armenia"],
  ],
  C: [
    [5, "2027-09-24", "20:45", "Bulgaria", "Eslovenia"],
    [5, "2027-09-24", "20:45", "Islandia", "Ganador QF1"],
    [6, "2027-09-27", "20:45", "Islandia", "Eslovenia"],
    [6, "2027-09-27", "20:45", "Ganador QF1", "Bulgaria"],
    [7, "2027-10-01", "20:45", "Bulgaria", "Islandia"],
    [7, "2027-10-01", "20:45", "Eslovenia", "Ganador QF1"],
    [8, "2027-10-04", "20:45", "Ganador QF1", "Islandia"],
    [8, "2027-10-04", "20:45", "Eslovenia", "Bulgaria"],
    [9, "2027-11-13", "18:00", "Islandia", "Bulgaria"],
    [9, "2027-11-13", "20:45", "Ganador QF1", "Eslovenia"],
    [10, "2027-11-16", "20:45", "Bulgaria", "Ganador QF1"],
    [10, "2027-11-16", "20:45", "Eslovenia", "Islandia"],
  ],
  D: [
    [5, "2027-09-25", "20:45/18:00", "Derrotado QF4", "Estonia"],
    [5, "2027-09-25", "20:45", "Serbia", "Israel"],
    [6, "2027-09-28", "20:45", "Israel", "Estonia"],
    [6, "2027-09-28", "20:45", "Serbia", "Derrotado QF4"],
    [7, "2027-10-02", "20:45/18:00", "Derrotado QF4", "Israel"],
    [7, "2027-10-02", "20:45", "Estonia", "Serbia"],
    [8, "2027-10-05", "20:45", "Estonia", "Derrotado QF4"],
    [8, "2027-10-05", "20:45", "Israel", "Serbia"],
    [9, "2027-11-11", "20:45", "Israel", "Derrotado QF4"],
    [9, "2027-11-11", "20:45", "Serbia", "Estonia"],
    [10, "2027-11-14", "18:00", "Estonia", "Israel"],
    [10, "2027-11-14", "18:00", "Derrotado QF4", "Serbia"],
  ],
  E: [
    [5, "2027-09-25", "20:45/18:00", "Suecia", "Ganador QF4"],
    [5, "2027-09-25", "20:45", "Bielorrusia", "Rumanía"],
    [6, "2027-09-28", "20:45", "Ganador QF4", "Rumanía"],
    [6, "2027-09-28", "20:45", "Suecia", "Bielorrusia"],
    [7, "2027-10-02", "20:45/18:00", "Ganador QF4", "Bielorrusia"],
    [7, "2027-10-02", "20:45", "Rumanía", "Suecia"],
    [8, "2027-10-05", "20:45", "Bielorrusia", "Suecia"],
    [8, "2027-10-05", "20:45", "Rumanía", "Ganador QF4"],
    [9, "2027-11-11", "20:45", "Bielorrusia", "Ganador QF4"],
    [9, "2027-11-11", "20:45", "Suecia", "Rumanía"],
    [10, "2027-11-14", "20:45/18:00", "Ganador QF4", "Suecia"],
    [10, "2027-11-14", "20:45/18:00", "Rumanía", "Bielorrusia"],
  ],
  F: [
    [5, "2027-09-25", "18:00", "Georgia", "Ganador QF3"],
    [5, "2027-09-25", "20:45", "Chipre", "Gales"],
    [6, "2027-09-28", "18:00", "Georgia", "Gales"],
    [6, "2027-09-28", "20:45", "Ganador QF3", "Chipre"],
    [7, "2027-10-02", "15:00", "Chipre", "Georgia"],
    [7, "2027-10-02", "20:45", "Gales", "Ganador QF3"],
    [8, "2027-10-05", "20:45", "Ganador QF3", "Georgia"],
    [8, "2027-10-05", "20:45", "Gales", "Chipre"],
    [9, "2027-11-12", "18:00", "Georgia", "Chipre"],
    [9, "2027-11-12", "20:45", "Ganador QF3", "Gales"],
    [10, "2027-11-15", "20:45", "Chipre", "Ganador QF3"],
    [10, "2027-11-15", "20:45", "Gales", "Georgia"],
  ],
  G: [
    [1, "2027-03-26", "20:45", "Luxemburgo", "Lituania"],
    [1, "2027-03-26", "20:45", "Irlanda del Norte", "Montenegro"],
    [2, "2027-03-29", "18:00", "Lituania", "Irlanda del Norte"],
    [2, "2027-03-29", "20:45", "Montenegro", "Luxemburgo"],
    [3, "2027-06-12", "15:00", "Luxemburgo", "Irlanda del Norte"],
    [3, "2027-06-12", "20:45", "Derrotado QF1", "Montenegro"],
    [4, "2027-06-15", "20:45", "Montenegro", "Lituania"],
    [4, "2027-06-15", "20:45", "Irlanda del Norte", "Derrotado QF1"],
    [5, "2027-09-24", "20:45", "Montenegro", "Irlanda del Norte"],
    [5, "2027-09-24", "20:45", "Derrotado QF1", "Luxemburgo"],
    [6, "2027-09-27", "20:45", "Lituania", "Derrotado QF1"],
    [6, "2027-09-27", "20:45", "Luxemburgo", "Montenegro"],
    [7, "2027-10-01", "20:45", "Lituania", "Luxemburgo"],
    [7, "2027-10-01", "20:45", "Derrotado QF1", "Irlanda del Norte"],
    [8, "2027-10-04", "20:45", "Montenegro", "Derrotado QF1"],
    [8, "2027-10-04", "20:45", "Irlanda del Norte", "Lituania"],
    [9, "2027-11-13", "15:00", "Lituania", "Montenegro"],
    [9, "2027-11-13", "20:45", "Luxemburgo", "Derrotado QF1"],
    [10, "2027-11-16", "20:45", "Irlanda del Norte", "Luxemburgo"],
    [10, "2027-11-16", "20:45", "Derrotado QF1", "Lituania"],
  ],
  H: [
    [1, "2027-03-26", "20:45", "Grecia", "Kazajistán"],
    [1, "2027-03-26", "20:45", "Liechtenstein", "Ucrania"],
    [2, "2027-03-29", "16:00", "Kazajistán", "Liechtenstein"],
    [2, "2027-03-29", "20:45", "Ucrania", "Grecia"],
    [3, "2027-06-11", "16:00", "Kazajistán", "Hungría"],
    [3, "2027-06-11", "20:45", "Grecia", "Liechtenstein"],
    [4, "2027-06-14", "20:45", "Hungría", "Grecia"],
    [4, "2027-06-14", "20:45", "Ucrania", "Kazajistán"],
    [5, "2027-09-23", "20:45", "Liechtenstein", "Grecia"],
    [5, "2027-09-23", "20:45", "Ucrania", "Hungría"],
    [6, "2027-09-26", "15:00", "Kazajistán", "Ucrania"],
    [6, "2027-09-26", "20:45", "Hungría", "Liechtenstein"],
    [7, "2027-09-30", "20:45", "Grecia", "Hungría"],
    [7, "2027-09-30", "20:45", "Liechtenstein", "Kazajistán"],
    [8, "2027-10-03", "15:00", "Kazajistán", "Grecia"],
    [8, "2027-10-03", "20:45", "Hungría", "Ucrania"],
    [9, "2027-11-12", "20:45", "Hungría", "Kazajistán"],
    [9, "2027-11-12", "20:45", "Ucrania", "Liechtenstein"],
    [10, "2027-11-15", "20:45", "Grecia", "Ucrania"],
    [10, "2027-11-15", "20:45", "Liechtenstein", "Hungría"],
  ],
  I: [
    [1, "2027-03-26", "18:00", "Azerbaiyán", "San Marino"],
    [1, "2027-03-26", "18:00", "Turquía", "Eslovaquia"],
    [2, "2027-03-29", "20:45", "San Marino", "Turquía"],
    [2, "2027-03-29", "20:45", "Eslovaquia", "Azerbaiyán"],
    [3, "2027-06-12", "18:00", "Azerbaiyán", "Derrotado QF3"],
    [3, "2027-06-12", "20:45", "Eslovaquia", "San Marino"],
    [4, "2027-06-15", "20:45", "Derrotado QF3", "Eslovaquia"],
    [4, "2027-06-15", "20:45", "Turquía", "Azerbaiyán"],
    [5, "2027-09-25", "15:00", "San Marino", "Eslovaquia"],
    [5, "2027-09-25", "20:45", "Turquía", "Derrotado QF3"],
    [6, "2027-09-28", "18:00", "Azerbaiyán", "Turquía"],
    [6, "2027-09-28", "20:45", "Derrotado QF3", "San Marino"],
    [7, "2027-10-02", "20:45", "San Marino", "Azerbaiyán"],
    [7, "2027-10-02", "20:45", "Eslovaquia", "Derrotado QF3"],
    [8, "2027-10-05", "18:00", "Azerbaiyán", "Eslovaquia"],
    [8, "2027-10-05", "20:45", "Derrotado QF3", "Turquía"],
    [9, "2027-11-11", "18:00", "Turquía", "San Marino"],
    [9, "2027-11-11", "20:45", "Derrotado QF3", "Azerbaiyán"],
    [10, "2027-11-14", "20:45", "San Marino", "Derrotado QF3"],
    [10, "2027-11-14", "20:45", "Eslovaquia", "Turquía"],
  ],
  J: [
    [1, "2027-03-26", "20:45", "Malta", "Escocia"],
    [1, "2027-03-26", "20:45", "Suiza", "Letonia"],
    [2, "2027-03-29", "20:45", "Escocia", "Letonia"],
    [2, "2027-03-29", "20:45", "Suiza", "Malta"],
    [3, "2027-06-11", "20:45", "Malta", "Dinamarca"],
    [3, "2027-06-11", "20:45", "Escocia", "Suiza"],
    [4, "2027-06-14", "20:45", "Dinamarca", "Escocia"],
    [4, "2027-06-14", "20:45", "Letonia", "Malta"],
    [5, "2027-09-23", "20:45", "Letonia", "Escocia"],
    [5, "2027-09-23", "20:45", "Suiza", "Dinamarca"],
    [6, "2027-09-26", "20:45", "Dinamarca", "Letonia"],
    [6, "2027-09-26", "20:45", "Malta", "Suiza"],
    [7, "2027-09-30", "20:45", "Letonia", "Suiza"],
    [7, "2027-09-30", "20:45", "Escocia", "Dinamarca"],
    [8, "2027-10-03", "20:45", "Dinamarca", "Malta"],
    [8, "2027-10-03", "20:45", "Suiza", "Escocia"],
    [9, "2027-11-12", "18:00", "Letonia", "Dinamarca"],
    [9, "2027-11-12", "20:45", "Escocia", "Malta"],
    [10, "2027-11-15", "20:45", "Dinamarca", "Suiza"],
    [10, "2027-11-15", "20:45", "Malta", "Letonia"],
  ],
  K: [
    [1, "2027-03-26", "20:45", "Albania", "Finlandia"],
    [1, "2027-03-26", "20:45", "Andorra", "Italia"],
    [2, "2027-03-29", "20:45", "Albania", "Andorra"],
    [2, "2027-03-29", "20:45", "Italia", "Finlandia"],
    [3, "2027-06-11", "20:45", "Bosnia y Herzegovina", "Italia"],
    [3, "2027-06-11", "20:45", "Finlandia", "Andorra"],
    [4, "2027-06-14", "20:45", "Andorra", "Bosnia y Herzegovina"],
    [4, "2027-06-14", "20:45", "Italia", "Albania"],
    [5, "2027-09-23", "20:45", "Albania", "Bosnia y Herzegovina"],
    [5, "2027-09-23", "20:45", "Finlandia", "Italia"],
    [6, "2027-09-26", "18:00", "Andorra", "Albania"],
    [6, "2027-09-26", "18:00", "Bosnia y Herzegovina", "Finlandia"],
    [7, "2027-09-30", "20:45", "Finlandia", "Albania"],
    [7, "2027-09-30", "20:45", "Italia", "Bosnia y Herzegovina"],
    [8, "2027-10-03", "18:00", "Bosnia y Herzegovina", "Andorra"],
    [8, "2027-10-03", "20:45", "Albania", "Italia"],
    [9, "2027-11-13", "18:00", "Finlandia", "Bosnia y Herzegovina"],
    [9, "2027-11-13", "20:45", "Italia", "Andorra"],
    [10, "2027-11-16", "20:45", "Andorra", "Finlandia"],
    [10, "2027-11-16", "20:45", "Bosnia y Herzegovina", "Albania"],
  ],
  L: [
    [1, "2027-03-26", "20:45", "Kosovo", "Austria"],
    [1, "2027-03-26", "20:45", "Moldavia", "Gibraltar"],
    [2, "2027-03-29", "20:45", "Austria", "Moldavia"],
    [2, "2027-03-29", "20:45", "Gibraltar", "Kosovo"],
    [3, "2027-06-12", "20:45", "Gibraltar", "Austria"],
    [3, "2027-06-12", "20:45", "Kosovo", "Croacia"],
    [4, "2027-06-15", "20:45", "Croacia", "Gibraltar"],
    [4, "2027-06-15", "20:45", "Moldavia", "Kosovo"],
    [5, "2027-09-24", "20:45", "Austria", "Gibraltar"],
    [5, "2027-09-24", "20:45", "Moldavia", "Croacia"],
    [6, "2027-09-27", "20:45", "Croacia", "Austria"],
    [6, "2027-09-27", "20:45", "Kosovo", "Moldavia"],
    [7, "2027-10-01", "20:45", "Croacia", "Kosovo"],
    [7, "2027-10-01", "20:45", "Gibraltar", "Moldavia"],
    [8, "2027-10-04", "20:45", "Austria", "Croacia"],
    [8, "2027-10-04", "20:45", "Kosovo", "Gibraltar"],
    [9, "2027-11-11", "20:45", "Gibraltar", "Croacia"],
    [9, "2027-11-11", "20:45", "Moldavia", "Austria"],
    [10, "2027-11-14", "15:00", "Austria", "Kosovo"],
    [10, "2027-11-14", "15:00", "Croacia", "Moldavia"],
  ],
};
const EQ_RESULTADOS_REALES_PARCIALES = {}; // { [clavePartido]: { gl, gv } } — se va rellenando durante 2027

// ============================================================
// LÓGICA — CLASIFICACIÓN EURO 2028, motor por etapas (funciones puras)
// Nada aquí depende de React: cada función es entrada→salida, para que una
// etapa simulada se pueda sustituir por un archivo de datos real sin tocar
// las demás (ver Fase 1). El motor de partido está ponderado por fuerza
// (golesPartido / POND_CFG, desde el 08/12/2026): la posición en el ranking
// provisional NL 2026/27 real. El resto del repo sigue con el motor uniforme.
// ============================================================

// ---- Etapa 1: fase de liga de la Nations League 2026/27 ----
// Reutiliza NL_GRUPOS/NL_RANK y las funciones puras ya existentes del
// simulador de Nations League (nlFixturesGrupo, clasificacionGrupoNL) — no se
// duplican ni se tocan; solo se llaman con resultados generados aquí, sin
// pasar por el hook useNationsLeague() (que es exclusivo de ese simulador).
function eqSimularFaseLigaNL() {
  const resultados = {};
  const grupos = [];
  for (const liga of ["A", "B", "C", "D"]) {
    for (const [gid, nombres] of Object.entries(NL_GRUPOS[liga])) {
      const equipos = nombres.map((nombre) => ({ nombre, rank: NL_RANK.get(nombre) }));
      const partidos = nlFixturesGrupo(gid);
      partidos.forEach((m) => { resultados[m.clave] = golesPartido(m.local, m.visitante); });
      grupos.push({ liga, id: gid, equipos, partidos });
    }
  }
  const clasificaciones = new Map(grupos.map((g) => [g.id, clasificacionGrupoNL(g.equipos, g.partidos, resultados)]));
  return { grupos, resultados, clasificaciones };
}

// ---- Etapa 2: ranking provisional (Art. 19) ----
// Mismo algoritmo de bandas que `rankingProvisional` dentro de useNationsLeague
// (liga A puestos 1-16, B 17-32, C 33-48, D 49-54; dentro de cada banda de
// posición se usa nlRankMismaPosicion, ya existente). Se reimplementa aquí como
// función pura porque el original vive dentro de un hook de React y no se
// puede llamar desde fuera sin refactorizarlo — decisión de la Fase 1 (no
// tocar los simuladores existentes).
function eqRankingProvisional(grupos, clasificaciones) {
  const gruposDe = (liga) => grupos.filter((g) => g.liga === liga);
  const bucket = (liga, i) => nlRankMismaPosicion(gruposDe(liga).map((g) => clasificaciones.get(g.id)[i])).map((f) => f.equipo);
  const orden = [];
  for (const liga of ["A", "B", "C"]) for (let i = 0; i < 4; i++) orden.push(...bucket(liga, i));
  for (let i = 0; i < 3; i++) orden.push(...bucket("D", i));
  return orden; // 54 {nombre, rank} — índice 0 = puesto 1 del ranking provisional
}

// Punto de entrada E1: si hay ranking provisional real inyectado, se usa tal
// cual y no se simula la etapa 1. NOTA para cuando se rellene EQ_RANKING_
// PROVISIONAL_REAL: además del ranking plano hace falta la lista de
// ganadores de grupo NL por liga (para la regla de entrada a la repesca vía
// Nations League, etapa 5) — si no se aporta, esa vía de la repesca queda
// vacía hasta que se complete el dato.
function eqObtenerRankingProvisional() {
  if (EQ_RANKING_PROVISIONAL_REAL) return { ranking: EQ_RANKING_PROVISIONAL_REAL.ranking ?? EQ_RANKING_PROVISIONAL_REAL, origen: "real", fase1: null };
  const fase1 = eqSimularFaseLigaNL();
  return { ranking: eqRankingProvisional(fase1.grupos, fase1.clasificaciones), origen: "simulado", fase1 };
}

// ---- Etapa 3: sorteo de los 12 grupos de clasificación (procedimiento oficial UEFA) ----
// Las "entradas" del sorteo son selecciones o marcadores de los cuartos de la Liga A:
//   { nombre, bombo (1-5), equipos: [nombres reales posibles], esPO, tipoQF: "ganador"|"derrotado"|null, qf, placeholder }
// Un marcador "Ganador QFn"/"Derrotado QFn" arrastra los atributos (anfitrión, invierno, viaje,
// prohibidos) de las dos selecciones de su cruce, como dice el procedimiento ("la restricción
// se aplica al cruce de cuartos correspondiente"); se sustituye por la selección real cuando
// se juegan los cuartos (eqResolverCuartos), antes de la fase de grupos.
function eqEntradasSorteo(rankingProvisional, cuartos, cfg = EQ_BOMBOS_CFG) {
  const esPO = (puesto) => cfg.puestosPlayoffNL.some(([d, h]) => puesto >= d && puesto <= h);
  const idxCuarto = new Map();
  cuartos.forEach((c) => { idxCuarto.set(c.a, c); idxCuarto.set(c.b, c); });
  const bombos = [];
  let i = 0;
  cfg.tamanos.forEach((tam, b) => {
    const entradas = [];
    rankingProvisional.slice(i, i + tam).forEach((e, k) => {
      const puesto = i + k + 1;
      const cuarto = idxCuarto.get(e.nombre);
      if (cuarto) return; // las 8 selecciones de cuartos entran como marcadores (abajo)
      entradas.push({ ...e, bombo: b + 1, equipos: [e.nombre], esPO: esPO(puesto), tipoQF: null });
    });
    bombos.push(entradas);
    i += tam;
  });
  cuartos.forEach((c) => {
    const equipos = [c.a, c.b];
    bombos[0].push({ nombre: `Ganador ${c.id}`, bombo: 1, equipos, esPO: false, tipoQF: "ganador", qf: c.id, placeholder: true });
    bombos[0].push({ nombre: `Derrotado ${c.id}`, bombo: 1, equipos, esPO: false, tipoQF: "derrotado", qf: c.id, placeholder: true });
  });
  return bombos;
}
// Contexto de restricciones del sorteo.
function eqContextoRestricciones(cfg = EQ_BOMBOS_CFG, prohibidos = EQ_PROHIBIDOS) {
  return { cfg, separados: new Set(EQ_SEPARADOS), prohibidos, invierno: new Set(EQ_INVIERNO), viaje: EQ_VIAJE_PARES };
}
const eqChocan = (e1, e2, pares) => e1.equipos.some((x) => e2.equipos.some((y) => pares.some(([p, q]) => (p === x && q === y) || (p === y && q === x))));
const eqPorTipo = (e, set) => e.equipos.some((n) => set.has(n));
// Única fuente de verdad de las restricciones del sorteo: la usan el sorteo automático, la
// comprobación de viabilidad y la edición manual, para que ninguna produzca un sorteo ilegal
// para las otras. `grupo` es { id, equipos: [entradas], tamano }. Devuelve null si la entrada
// puede entrar, o el motivo (texto para la UI) por el que no puede.
function eqMotivoBloqueo(entrada, grupo, ctx) {
  const { cfg, separados, prohibidos, invierno, viaje } = ctx;
  if (grupo.equipos.length >= grupo.tamano) return "Grupo completo";
  if (grupo.equipos.some((e) => e.bombo === entrada.bombo)) return `Ya tiene un equipo del bombo ${entrada.bombo}`;
  if (cfg.bombo5SoloGruposDe5 && entrada.bombo === cfg.numBombos && grupo.tamano !== 5) return "Bombo 5: solo grupos de cinco (G-L)";
  if (cfg.qfGanadoresSoloGruposDe4 && entrada.tipoQF === "ganador" && grupo.tamano !== 4) return "Ganador de cuartos NL: solo grupos de cuatro (A-F)";
  const restringido = (e) => e.esPO || e.tipoQF === "derrotado";
  if (grupo.tamano === 5 && restringido(entrada) && grupo.equipos.filter(restringido).length >= cfg.maxPlayoffODerrotadoGrupoDe5)
    return "Un grupo de cinco admite como máximo un equipo de los play-offs NL o un derrotado de cuartos";
  if (eqPorTipo(entrada, separados) && grupo.equipos.some((e) => eqPorTipo(e, separados))) return "Anfitriones e Irlanda del Norte, en grupos distintos";
  const choque = grupo.equipos.find((e) => eqChocan(entrada, e, prohibidos));
  if (choque) return `Emparejamiento prohibido con ${choque.nombre}`;
  if (eqPorTipo(entrada, invierno) && grupo.equipos.filter((e) => eqPorTipo(e, invierno)).length >= EQ_INVIERNO_MAX) return "Máximo dos selecciones con riesgo de invierno";
  const paresViaje = grupo.equipos.filter((e) => eqChocan(entrada, e, viaje)).length;
  const paresPrevios = grupo.equipos.reduce((n, e, i) => n + grupo.equipos.slice(i + 1).filter((f) => eqChocan(e, f, viaje)).length, 0);
  if (paresPrevios + paresViaje > EQ_VIAJE_MAX_PARES) return "Viaje excesivo: máximo un par por grupo";
  return null;
}
// ¿Existe alguna forma de completar el sorteo con las entradas restantes? Búsqueda con
// límite de nodos: la UEFA calcula las opciones "anticipando todos los escenarios" para
// evitar bloqueos; si se agota el límite se acepta y, si luego no hay salida, se repite el sorteo.
function eqSePuedeCompletar(grupos, restantes, ctx) {
  const orden = [...restantes].sort((a, b) => (b.tipoQF === "ganador") - (a.tipoQF === "ganador") || (b.bombo === 5) - (a.bombo === 5) || (b.esPO || b.tipoQF === "derrotado") - (a.esPO || a.tipoQF === "derrotado"));
  let nodos = 0;
  function dfs(i) {
    if (i === orden.length) return true;
    if (++nodos > 3000) return true;
    for (const g of grupos) {
      if (eqMotivoBloqueo(orden[i], g, ctx) !== null) continue;
      g.equipos.push(orden[i]);
      const ok = dfs(i + 1);
      g.equipos.pop();
      if (ok) return true;
    }
    return false;
  }
  return dfs(0);
}
// Sorteo automático según el procedimiento: bombo a bombo, extracción aleatoria dentro de cada
// bombo y colocación en el primer grupo alfabético disponible que no incumpla ninguna
// restricción ni deje el sorteo sin salida.
function eqSortearGrupos(rankingProvisional, cuartos, cfg = EQ_BOMBOS_CFG, prohibidos = EQ_PROHIBIDOS) {
  const bombos = eqEntradasSorteo(rankingProvisional, cuartos, cfg);
  const ctx = eqContextoRestricciones(cfg, prohibidos);
  function intentar() {
    const grupos = EQ_GRUPOS_IDS.map((id) => ({ id, tamano: EQ_TAMANOS_GRUPO.idsDe4.includes(id) ? 4 : 5, equipos: [] }));
    for (let b = 0; b < bombos.length; b++) {
      const extraccion = shuffleCopy(bombos[b]);
      for (let k = 0; k < extraccion.length; k++) {
        const entrada = extraccion[k];
        const restantes = [...extraccion.slice(k + 1), ...bombos.slice(b + 1).flat()];
        const destino = grupos.find((g) => {
          if (eqMotivoBloqueo(entrada, g, ctx) !== null) return false;
          g.equipos.push(entrada);
          const ok = eqSePuedeCompletar(grupos, restantes, ctx);
          g.equipos.pop();
          return ok;
        });
        if (!destino) return null;
        destino.equipos.push(entrada);
      }
    }
    return grupos;
  }
  for (let intento = 0; intento < 200; intento++) {
    const r = intentar();
    if (r) return r;
  }
  return { error: "No se pudo completar el sorteo con las restricciones dadas tras 200 intentos." };
}
// Cruces de cuartos de la Liga A para el sorteo de clasificación: ganadores de grupo (puestos
// 1-4) contra segundos de otro grupo (5-8). Si no se conoce el grupo de origen (ranking real
// inyectado sin fase 1) no se aplica la restricción de grupo.
function eqEmparejarCuartos(rankingProvisional, fase1) {
  const grupoDe = (nombre) => fase1?.grupos.find((g) => g.equipos.some((e) => e.nombre === nombre))?.id ?? null;
  const conGrupo = (e) => ({ ...e, grupo: grupoDe(e.nombre) });
  const r = nlSortearEmparejamiento(rankingProvisional.slice(0, 4).map(conGrupo), rankingProvisional.slice(4, 8).map(conGrupo), (s, q) => !!s.grupo && s.grupo === q.grupo);
  return r.cruces.map((c, i) => ({ id: `QF${i + 1}`, a: c.cabeza.nombre, b: c.rival.nombre }));
}
// Sustituye los marcadores por las selecciones reales. `resultados`: { QF1: { ganador, derrotado } }.
function eqResolverCuartos(sorteo, resultados, rankingProvisional) {
  const equipo = (nombre) => rankingProvisional.find((e) => e.nombre === nombre);
  return sorteo.map((g) => ({
    ...g,
    equipos: g.equipos.map((e) => (e.placeholder ? equipo(resultados[e.qf][e.tipoQF]) : e)),
  }));
}
// Punto de entrada E2: si hay sorteo real inyectado, se usa tal cual y no se
// simula la etapa 3.
function eqObtenerSorteo(rankingProvisional, cuartos) {
  if (EQ_SORTEO_REAL) return { sorteo: EQ_SORTEO_REAL, origen: "real" };
  return { sorteo: eqSortearGrupos(rankingProvisional, cuartos), origen: "simulado" };
}

// ---- Etapa 4: fase de grupos de clasificación ----
// Calendario ida y vuelta genérico (método del círculo), válido para grupos
// de 4 o de 5 — no reutiliza el calendario real de la Nations League
// (NL_CALENDARIO_REAL) porque ese es específico de sus partidos ya publicados;
// aquí no hay calendario real jornada a jornada publicado, solo las ventanas
// de fechas (EQ_CALENDARIO, informativo).
function eqCalendarioGrupo(gid, nombres) {
  const impar = nombres.length % 2 !== 0;
  const lista = impar ? [...nombres, null] : [...nombres];
  const m = lista.length, rondas = m - 1;
  let actuales = [...lista];
  const ida = [];
  const base = nombres.length === 4 ? 4 : 0; // los grupos de cuatro (A-F) juegan las jornadas 5-10
  for (let r = 0; r < rondas; r++) {
    for (let i = 0; i < m / 2; i++) {
      const a = actuales[i], b = actuales[m - 1 - i];
      if (a !== null && b !== null) {
        const [local, visitante] = r % 2 === 0 ? [a, b] : [b, a];
        ida.push({ jornada: base + r + 1, local, visitante, clave: `${gid}|${local}|${visitante}` });
      }
    }
    actuales = [actuales[0], actuales[m - 1], ...actuales.slice(1, m - 1)];
  }
  const vuelta = ida.map((p) => ({ jornada: p.jornada + rondas, local: p.visitante, visitante: p.local, clave: `${gid}|${p.visitante}|${p.local}` }));
  return [...ida, ...vuelta];
}

// Calendario oficial (EQ_CALENDARIO_REAL) de un grupo, con las plazas provisionales sustituidas por las selecciones reales
// cuando ya se conocen. `sinResolver` y `resueltas` son las entradas del grupo antes y después de resolver los cuartos (mismo orden).
// Devuelve null si el grupo no tiene calendario o su composición no es la del sorteo real (sorteo simulado o editado).
function eqCalendarioReal(gid, sinResolver, resueltas) {
  const real = EQ_CALENDARIO_REAL[gid];
  if (!real || sinResolver.length !== resueltas.length) return null;
  const nombre = new Map(sinResolver.map((e, i) => [e.nombre, resueltas[i].nombre]));
  const enCalendario = new Set(real.flatMap(([, , , l, v]) => [l, v]));
  if (enCalendario.size !== nombre.size || ![...enCalendario].every((n) => nombre.has(n))) return null;
  return real.map(([jornada, fecha, hora, l, v]) => {
    const local = nombre.get(l), visitante = nombre.get(v);
    return { jornada, local, visitante, clave: `${gid}|${local}|${visitante}`, fecha, hora };
  });
}

// Estadísticas de un grupo, con exclusión opcional de partidos contra un
// equipo dado (usada para el descarte de resultados contra el 5º, DATOS).
function eqStats(nombres, partidos, res, excluir) {
  const filas = new Map(nombres.map((n) => [n, { nombre: n, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, gfFuera: 0, victoriasFuera: 0, pts: 0 }]));
  for (const m of partidos) {
    if (excluir && (excluir.has(m.local) || excluir.has(m.visitante))) continue;
    const r = res[m.clave];
    if (!r || r.gl === undefined || r.gv === undefined) continue;
    const L = filas.get(m.local), V = filas.get(m.visitante);
    const gl = Number(r.gl), gv = Number(r.gv);
    L.pj++; V.pj++; L.gf += gl; L.gc += gv; V.gf += gv; V.gc += gl; V.gfFuera += gv;
    if (gl > gv) { L.g++; L.pts += 3; V.p++; }
    else if (gl < gv) { V.g++; V.pts += 3; V.victoriasFuera++; L.p++; }
    else { L.e++; V.e++; L.pts++; V.pts++; }
  }
  return filas;
}
// Compara según EQ_CRITERIOS_DESEMPATE. "fairPlay" no se modela (no hay datos
// de tarjetas en el simulador): se omite siempre y se pasa directo al último
// criterio (ranking provisional NL) — asunción de motor, sin dato oficial que
// lo sustituya.
function eqCriteriosCmp(a, b, rankNL, criterios) {
  for (const c of criterios) {
    let diff = 0;
    switch (c) {
      case "posicionGrupo": continue;
      case "puntos": diff = b.pts - a.pts; break;
      case "difGoles": diff = (b.gf - b.gc) - (a.gf - a.gc); break;
      case "golesFavor": diff = b.gf - a.gf; break;
      case "golesFavorFuera": diff = b.gfFuera - a.gfFuera; break;
      case "victorias": diff = b.g - a.g; break;
      case "victoriasFuera": diff = b.victoriasFuera - a.victoriasFuera; break;
      case "fairPlay": diff = 0; break;
      case "rankingProvisionalNL": diff = rankNL.get(a.nombre) - rankNL.get(b.nombre); break;
      default: diff = 0;
    }
    if (diff !== 0) return diff;
  }
  return 0;
}
// Clasificación interna de un grupo (con todos sus partidos, sin descarte).
function eqClasificacionGrupo(gid, nombres, partidos, res, rankNL) {
  const stats = eqStats(nombres, partidos, res);
  const filas = nombres.map((n) => stats.get(n));
  return [...filas].sort((a, b) => eqCriteriosCmp(a, b, rankNL, EQ_CRITERIOS_DESEMPATE));
}
// Ranking entre equipos que ocupan la MISMA posición en grupos distintos.
function eqRankMismaPosicion(filas, rankNL) {
  return [...filas].sort((a, b) => eqCriteriosCmp(a, b, rankNL, EQ_CRITERIOS_DESEMPATE.filter((c) => c !== "posicionGrupo")));
}
// Banda de posición i (0=primeros, 1=segundos...) descartando, en cada grupo,
// los partidos contra su propio 5º clasificado (si lo tiene).
function eqBandaSinQuinto(gruposCal, tablas, quintos, res, i, rankNL) {
  const candidatos = gruposCal
    .filter((g) => tablas.get(g.id).length > i)
    .map((g) => {
      const nombreEnI = tablas.get(g.id)[i].nombre;
      const nombres = g.equipos.map((e) => e.nombre);
      const excluir = quintos.get(g.id) ? new Set([quintos.get(g.id)]) : null;
      return eqStats(nombres, g.partidos, res, excluir).get(nombreEnI);
    });
  return eqRankMismaPosicion(candidatos, rankNL);
}
// La banda de 5º puesto no se compara contra sí misma (no tiene sentido
// descartar los partidos contra el propio 5º), así que usa estadísticas
// completas.
function eqBandaQuintos(gruposCal, tablas, rankNL) {
  const candidatos = gruposCal.filter((g) => tablas.get(g.id).length > 4).map((g) => tablas.get(g.id)[4]);
  return eqRankMismaPosicion(candidatos, rankNL);
}
function eqRankingGeneralClasificacion(gruposCal, tablas, quintos, res, rankNL) {
  const banda1 = eqBandaSinQuinto(gruposCal, tablas, quintos, res, 0, rankNL);
  const banda2 = eqBandaSinQuinto(gruposCal, tablas, quintos, res, 1, rankNL);
  const banda3 = eqBandaSinQuinto(gruposCal, tablas, quintos, res, 2, rankNL);
  const banda4 = eqBandaSinQuinto(gruposCal, tablas, quintos, res, 3, rankNL);
  const banda5 = eqBandaQuintos(gruposCal, tablas, rankNL);
  return { banda1, banda2, banda3, banda4, banda5, todas: [...banda1, ...banda2, ...banda3, ...banda4, ...banda5] };
}
// 2 plazas reservadas a los 2 mejores anfitriones no clasificados ya como
// primeros ni como mejores segundos, por orden del ranking general completo.
function eqPlazasAnfitrion(directos20, rankingGeneralTodas, anfitriones, plazasCfg) {
  const yaNombres = new Set(directos20.map((e) => e.nombre));
  const restantes = anfitriones.filter((h) => !yaNombres.has(h));
  const posicion = (n) => rankingGeneralTodas.findIndex((e) => e.nombre === n);
  const ordenados = [...restantes].sort((a, b) => posicion(a) - posicion(b));
  const asignados = ordenados.slice(0, plazasCfg);
  return { asignados, usadas: asignados.length };
}

// ---- Etapa 5: repesca de marzo de 2028 ----
// Orden estricto de entrada por Nations League (EQ_ORDEN_ENTRADA_NL):
// ganadores de grupo A/B/C libres por ranking provisional → ganador de Liga D
// del puesto 49 → mejores libres del ranking provisional.
function eqPoolNLGanadoresABC(fase1Grupos, fase1Clasificaciones, yaClasificados, rankNL) {
  if (!fase1Grupos || !fase1Clasificaciones) return []; // sin fase 1 (p.ej. entrada E1 sin dato de ganadores NL)
  const ganadores = fase1Grupos.filter((g) => g.liga !== "D").map((g) => fase1Clasificaciones.get(g.id)[0].equipo.nombre);
  return ganadores.filter((n) => !yaClasificados.has(n)).sort((a, b) => rankNL.get(a) - rankNL.get(b));
}
function eqGanadorD49(rankingProvisional, yaClasificados) {
  const equipo = rankingProvisional[48]; // puesto 49 = mejor de los 2 ganadores de grupo de Liga D
  return equipo && !yaClasificados.has(equipo.nombre) ? equipo.nombre : null;
}
function eqMejoresLibres(rankingProvisional, yaClasificados, excluidos) {
  return rankingProvisional.map((e) => e.nombre).filter((n) => !yaClasificados.has(n) && !excluidos.has(n));
}
function eqRepescaPool(cfg, peoresSegundos, poolABC, ganadorD49, mejoresLibres) {
  const necesitaNL = cfg.equipos - peoresSegundos.length;
  const poolNL = [];
  for (const n of poolABC) { if (poolNL.length >= necesitaNL) break; poolNL.push(n); }
  if (poolNL.length < necesitaNL && ganadorD49 && !poolNL.includes(ganadorD49)) poolNL.push(ganadorD49);
  for (const n of mejoresLibres) { if (poolNL.length >= necesitaNL) break; if (!poolNL.includes(n)) poolNL.push(n); }
  return { equipos: [...peoresSegundos, ...poolNL], repartoSegundos: peoresSegundos.length, repartoNL: poolNL.length };
}
// Simula el cruce que reduce el pool de la repesca a sus 2/3/4 plazas reales.
// Reutiliza las funciones de partido ya existentes en el archivo (no se
// duplican): generarFinalAleatoria + estadoPartidoUnico para las semis/final a
// partido único (escenarios de 2 y 3 sendas); generarResultadoAleatorio +
// estadoEliminatoria para las 4 eliminatorias a ida y vuelta (escenario de 0
// plazas de anfitrión usadas).
// Siembra (SUPUESTO, EQ_SIEMBRA_REPESCA_CFG): el pool ya llega ordenado —
// primero segundos por ranking general, luego NL por ranking provisional
// (DATOS) — y se reparte en bloques secuenciales de tamaño `sendas` por
// bombo; no se especifica en el reglamento si el reparto es en bloques o
// "serpiente", así que se documenta como bloques secuenciales.
function eqSimularRepescaBracket(pool, cfgEscenario, cfgSiembra = EQ_SIEMBRA_REPESCA_CFG) {
  // Distingue por formato, no por el número de "sendas": en el escenario de 0
  // plazas de anfitrión usadas, EQ_REPESCA_CFG[0].sendas=4 cuenta las 4
  // eliminatorias ida-vuelta, no 4 sendas de semis+final — son estructuras
  // distintas aunque compartan el mismo nombre de campo en la capa de datos.
  if (!cfgEscenario.formato.includes("ida y vuelta")) {
    const sendas = cfgEscenario.sendas;
    const bombos = Array.from({ length: cfgSiembra.bombos }, (_, b) => pool.slice(b * sendas, (b + 1) * sendas));
    const [b1, b4] = cfgSiembra.cruces[0], [b2, b3] = cfgSiembra.cruces[1];
    const campeones = [];
    for (let i = 0; i < sendas; i++) {
      const resSFA = generarFinalAleatoria({ a: bombos[b1][i], b: bombos[b4][i] });
      const ganA = estadoPartidoUnico(resSFA).ganador === "A" ? bombos[b1][i] : bombos[b4][i];
      const resSFB = generarFinalAleatoria({ a: bombos[b2][i], b: bombos[b3][i] });
      const ganB = estadoPartidoUnico(resSFB).ganador === "A" ? bombos[b2][i] : bombos[b3][i];
      const resFinal = generarFinalAleatoria({ a: ganA, b: ganB }); // el ganador del cruce del Bombo1 (ganA) juega la final en casa → lado A
      const campeon = estadoPartidoUnico(resFinal).ganador === "A" ? ganA : ganB;
      campeones.push(campeon);
    }
    return campeones;
  }
  // Escenario de 4 eliminatorias ida-vuelta: los segundos (mitad inicial del
  // pool) son cabeza de serie y juegan la vuelta en casa → lado B.
  const mitad = pool.length / 2;
  const segundos = pool.slice(0, mitad), nl = pool.slice(mitad);
  return segundos.map((seg, i) => {
    const est = estadoEliminatoria(generarResultadoAleatorio({ a: nl[i], b: seg }));
    return est.ganador === "A" ? nl[i] : seg;
  });
}
function eqRepesca(cfg, peoresSegundos, poolABC, ganadorD49, mejoresLibres) {
  const pool = eqRepescaPool(cfg, peoresSegundos, poolABC, ganadorD49, mejoresLibres);
  const ganadores = eqSimularRepescaBracket(pool.equipos, cfg);
  return { ...pool, ganadores };
}

// ---- Orquestador: simulación/composición completa del pipeline de 5 etapas ----
// El punto de entrada activo no se fija a mano: cada etapa mira primero si
// existe su propio dato real (EQ_*_REAL) y, si no, encadena desde la salida
// (real o simulada) de la etapa anterior.
function eqSimularPipelineCompleto() {
  const { ranking: rankingProvisional, origen: origenRanking, fase1 } = eqObtenerRankingProvisional();
  const rankNL = new Map(rankingProvisional.map((e, i) => [e.nombre, i + 1]));

  const cuartos = eqEmparejarCuartos(rankingProvisional, fase1);
  // El pipeline es una simulación completa: siempre sortea (ignora EQ_SORTEO_REAL, que mezclaría un sorteo real con una fase de liga simulada).
  const sorteoConMarcadores = eqSortearGrupos(rankingProvisional, cuartos), origenSorteo = "simulado";
  if (sorteoConMarcadores.error) return { error: sorteoConMarcadores.error };
  // Los cuartos de la Liga A se juegan en marzo de 2027, antes de la fase de grupos: los marcadores
  // "Ganador/Derrotado QFn" se sustituyen por la selección real (aquí, ganador al azar).
  const resultadosCuartos = {};
  // Cuartos ponderados: c.b (rival, segundo de grupo) juega la ida en casa y c.a (cabeza de serie) la vuelta.
  cuartos.forEach((c) => { const gan = estadoEliminatoria(generarResultadoAleatorio({ a: c.b, b: c.a })).ganador === "A" ? c.b : c.a; resultadosCuartos[c.id] = { ganador: gan, derrotado: gan === c.a ? c.b : c.a }; });
  const sorteo = origenSorteo === "simulado" ? eqResolverCuartos(sorteoConMarcadores, resultadosCuartos, rankingProvisional) : sorteoConMarcadores;

  const gruposCal = sorteo.map((g) => ({ ...g, partidos: eqCalendarioGrupo(g.id, g.equipos.map((e) => e.nombre)) }));
  const resultados = { ...EQ_RESULTADOS_REALES_PARCIALES };
  gruposCal.forEach((g) => g.partidos.forEach((m) => { if (!resultados[m.clave]) resultados[m.clave] = golesPartido(m.local, m.visitante); }));

  const tablas = new Map(gruposCal.map((g) => [g.id, eqClasificacionGrupo(g.id, g.equipos.map((e) => e.nombre), g.partidos, resultados, rankNL)]));
  const quintos = new Map(gruposCal.map((g) => [g.id, tablas.get(g.id).length === 5 ? tablas.get(g.id)[4].nombre : null]));

  const rankingGeneral = eqRankingGeneralClasificacion(gruposCal, tablas, quintos, resultados, rankNL);
  const directos20 = [...rankingGeneral.banda1, ...rankingGeneral.banda2.slice(0, 8)];
  const { asignados: anfitrionesAsignados, usadas: plazasAnfitrionUsadas } =
    eqPlazasAnfitrion(directos20, rankingGeneral.todas, EQ_ANFITRIONES, EQ_PLAZAS_ANFITRION);
  const clasificadosEtapa4 = [...directos20.map((e) => e.nombre), ...anfitrionesAsignados];

  const yaClasificados = new Set(clasificadosEtapa4);
  const peoresSegundos = rankingGeneral.banda2.slice(8, 12).filter((e) => !yaClasificados.has(e.nombre)).map((e) => e.nombre);
  const cfgRepesca = EQ_REPESCA_CFG[plazasAnfitrionUsadas];
  // Un equipo no puede ocupar dos plazas del pool de repesca a la vez: la vía
  // NL excluye también a los que ya entran por la vía de "peor segundo".
  const noDisponiblesParaNL = new Set([...yaClasificados, ...peoresSegundos]);
  const poolABC = eqPoolNLGanadoresABC(fase1 ? fase1.grupos : null, fase1 ? fase1.clasificaciones : null, noDisponiblesParaNL, rankNL);
  const ganadorD49 = eqGanadorD49(rankingProvisional, noDisponiblesParaNL);
  const excluidosDeLibres = new Set([...poolABC, ganadorD49].filter(Boolean));
  const mejoresLibres = eqMejoresLibres(rankingProvisional, noDisponiblesParaNL, excluidosDeLibres);
  const repesca = eqRepesca(cfgRepesca, peoresSegundos, poolABC, ganadorD49, mejoresLibres);

  return {
    origen: { ranking: origenRanking, sorteo: origenSorteo },
    rankingProvisional, cuartos, resultadosCuartos, sorteoConMarcadores, sorteo, gruposCal, resultados, tablas, quintos, rankingGeneral,
    directos20: directos20.map((e) => e.nombre), anfitrionesAsignados, plazasAnfitrionUsadas,
    peoresSegundos, cfgRepesca, poolABC, ganadorD49, mejoresLibres, repesca,
    clasificadosFinales: [...clasificadosEtapa4, ...repesca.ganadores],
  };
}

// Exports nombrados para el script de validación por consola (scripts/euro2028-sim.mjs)
// y para futura reutilización en Fase 5. No cambian el comportamiento de la
// app (el export default de App sigue siendo el único punto de entrada de la SPA).
export {
  rnd5, shuffleCopy, NL_GRUPOS, NL_RANK, nlFixturesGrupo, clasificacionGrupoNL, nlRankMismaPosicion,
  POND_CFG, rankingNLProvisionalReal, poissonTruncada, lambdasPartido, probabilidadesPartido, golesPartido, eliminatoriaPonderada, partidoUnicoPonderado,
  estadoEliminatoria, estadoPartidoUnico, generarResultadoAleatorio, generarFinalAleatoria,
  EQ_ANFITRIONES, EQ_CLASIFICADOS_DIRECTOS_CFG, EQ_PLAZAS_ANFITRION, EQ_CRITERIOS_DESEMPATE,
  EQ_REPESCA_CFG, EQ_ORDEN_ENTRADA_NL, EQ_SIEMBRA_REPESCA_CFG, EQ_TAMANOS_GRUPO, EQ_BOMBOS_CFG,
  EQ_PROHIBIDOS, EQ_FUENTE_FUERZA, EQ_SEPARADOS, EQ_INVIERNO, EQ_INVIERNO_MAX, EQ_VIAJE_PARES, EQ_VIAJE_MAX_PARES, EQ_GRUPOS_IDS,
  eqEntradasSorteo, eqEmparejarCuartos, eqResolverCuartos, eqSePuedeCompletar,
  eqSimularFaseLigaNL, eqRankingProvisional, eqObtenerRankingProvisional,
  eqSortearGrupos, eqObtenerSorteo, eqCalendarioGrupo, eqCalendarioReal, EQ_CALENDARIO_REAL, EQ_SORTEO_REAL, eqStats, eqCriteriosCmp,
  eqContextoRestricciones, eqMotivoBloqueo,
  eqRepescaPool, eqSimularRepescaBracket,
  eqClasificacionGrupo, eqRankMismaPosicion, eqRankingGeneralClasificacion, eqPlazasAnfitrion,
  eqPoolNLGanadoresABC, eqGanadorD49, eqMejoresLibres, eqRepesca, eqSimularPipelineCompleto,
};

// ============================================================
// ESTADO — CLASIFICACIÓN EURO 2028 (hook de React)
// Mismo patrón que useFaseLiga()/useNationsLeague(): useState + useMemo
// encadenados, sin persistencia, reset granular partido a partido. Hook
// independiente (no comparte estado con useNationsLeague ni con los de
// clubes), aunque reutiliza sus mismas funciones puras para la etapa 1.
// ============================================================
// Recibe el hook del simulador de Nations League (`nl`) y lo usa como etapa 1:
// los dos simuladores comparten un único estado de resultados, así que lo que
// se edite en `#/simulador-selecciones` se refleja aquí y viceversa.
function useEuro2028(nl) {
  // ---- Etapa 1: fase de liga NL 2026/27 (prerrequisito de la etapa 2) ----
  // La forma de los grupos difiere ligeramente entre hooks: useNationsLeague
  // guarda {nombre, rank, bombo} y aquí solo hace falta {nombre, rank}, así
  // que se reusa tal cual (rank es lo único que consultan las funciones puras).
  const nlGrupos = nl.grupos;
  const resNL = nl.res;
  const nlClasificaciones = useMemo(
    () => new Map(nlGrupos.map((g) => [g.id, nl.clasificaciones.get(g.id).filas])),
    [nlGrupos, nl.clasificaciones]
  );
  const nlCompleta = useMemo(() => nlGrupos.every((g) => nl.clasificaciones.get(g.id).completa), [nlGrupos, nl.clasificaciones]);

  // ---- Etapa 2: ranking provisional. E1: si hay dato real, se usa tal cual. ----
  const origenRanking = EQ_RANKING_PROVISIONAL_REAL ? "real" : "simulado";
  const rankingProvisional = useMemo(() => {
    if (EQ_RANKING_PROVISIONAL_REAL) return EQ_RANKING_PROVISIONAL_REAL.ranking ?? EQ_RANKING_PROVISIONAL_REAL;
    if (!nlCompleta) return null;
    return eqRankingProvisional(nlGrupos, nlClasificaciones);
  }, [nlCompleta, nlGrupos, nlClasificaciones]);
  const rankNL = useMemo(() => (rankingProvisional ? new Map(rankingProvisional.map((e, i) => [e.nombre, i + 1])) : null), [rankingProvisional]);

  // ---- Etapa 3: sorteo real del 6/12/2026, confirmado y no modificable ----
  const sorteo = EQ_SORTEO_REAL;
  const origenSorteo = "real";
  // Los 4 cruces de cuartos de la Liga A tal como los fija el sorteo real (plazas "Ganador/Derrotado QFn"),
  // con el grupo al que va el ganador y el derrotado. `equipos` conserva el orden de EQ_SORTEO_REAL.
  const cuartos = useMemo(() => {
    const porQF = new Map();
    EQ_SORTEO_REAL.forEach((g) => g.equipos.forEach((e) => {
      if (!e.placeholder) return;
      const c = porQF.get(e.qf) ?? { id: e.qf, equipos: e.equipos };
      c[e.tipoQF === "ganador" ? "grupoGanador" : "grupoDerrotado"] = g.id;
      porQF.set(e.qf, c);
    }));
    return [...porQF.values()].sort((x, y) => x.id.localeCompare(y.id));
  }, []);
  // Única fuente de verdad: los cuartos del simulador de Nations League (nl.tiesQF + nl.ganadoresQF).
  // Cada cruce se busca por sus dos selecciones; si el sorteo de cuartos de la NL no es el real, no se resuelve.
  const tiePorCuarto = useMemo(() => {
    const out = {};
    cuartos.forEach((c) => { out[c.id] = nl.tiesQF?.find((t) => [t.a.nombre, t.b.nombre].sort().join("|") === [...c.equipos].sort().join("|")) ?? null; });
    return out;
  }, [cuartos, nl.tiesQF]);
  const cuartosReales = cuartos.every((c) => tiePorCuarto[c.id]);
  // { QF1: { ganador, derrotado } } solo con los cruces ya decididos (por marcador o por elección).
  const resultadosCuartos = useMemo(() => {
    const out = {};
    if (!cuartosReales) return out;
    cuartos.forEach((c) => { const g = nl.ganadoresQF?.[tiePorCuarto[c.id].id]; if (g) out[c.id] = { ganador: g.ganador.nombre, derrotado: g.derrotado.nombre, origen: g.origen }; });
    return out;
  }, [cuartos, cuartosReales, tiePorCuarto, nl.ganadoresQF]);
  const elegirGanadorCuarto = (qf, nombre) => { const t = tiePorCuarto[qf]; if (t) nl.elegirGanadorQF(t.id, nombre); };
  const cuartosDecididos = Object.keys(resultadosCuartos).length;
  const sorteoCompleto = true;
  // Sorteo con las plazas ya decididas sustituidas por la selección (aunque falten otros cruces).
  const sorteoParcial = useMemo(
    () => sorteo.map((g) => ({ ...g, equipos: g.equipos.map((e) => {
      const real = e.placeholder ? resultadosCuartos[e.qf]?.[e.tipoQF] : null;
      return real ? { ...e, nombre: real, plaza: e.nombre, placeholder: false } : e;
    }) })),
    [sorteo, resultadosCuartos]
  );
  // Con los 4 cruces decididos, los marcadores pasan a ser las selecciones reales y se habilita la etapa 4.
  const sorteoResuelto = useMemo(
    () => (rankingProvisional && cuartosDecididos === cuartos.length ? eqResolverCuartos(sorteo, resultadosCuartos, rankingProvisional) : null),
    [rankingProvisional, cuartosDecididos, cuartos.length, sorteo, resultadosCuartos]
  );
  const sorteoListo = !!sorteoResuelto;
  const pendienteCuartos = !sorteoResuelto;
  const etiquetaEntrada = (e) => (e.placeholder ? `${e.nombre} (${e.equipos.join(" / ")})` : null);

  // ---- Etapa 4: fase de grupos de clasificación ----
  const gruposCal = useMemo(
    () => (sorteoListo ? sorteoResuelto.map((g) => ({ ...g, partidos: eqCalendarioReal(g.id, sorteo.find((x) => x.id === g.id)?.equipos ?? [], g.equipos) ?? eqCalendarioGrupo(g.id, g.equipos.map((e) => e.nombre)) })) : null),
    [sorteoResuelto, sorteoListo, sorteo]
  );
  const [resClasif, setResClasif] = useState(EQ_RESULTADOS_REALES_PARCIALES);
  // Si cambia (o se borra) el ganador de un cruce, se borran los resultados no reales de sus dos grupos:
  // no puede quedar ningún resultado de la selección anterior. Los demás grupos conservan los suyos.
  const firmaPorCuarto = cuartos.map((c) => `${c.id}:${resultadosCuartos[c.id]?.ganador ?? ""}`).join(",");
  const firmaAnterior = useRef(firmaPorCuarto);
  useEffect(() => {
    const antes = new Map(firmaAnterior.current.split(",").map((x) => x.split(":")));
    firmaAnterior.current = firmaPorCuarto;
    const grupos = new Set();
    cuartos.forEach((c) => { if ((antes.get(c.id) ?? "") !== (resultadosCuartos[c.id]?.ganador ?? "")) { grupos.add(c.grupoGanador); grupos.add(c.grupoDerrotado); } });
    if (!grupos.size) return;
    setResClasif((p) => Object.fromEntries(Object.entries(p).filter(([clave]) => clave in EQ_RESULTADOS_REALES_PARCIALES || !grupos.has(clave.split("|")[0]))));
  }, [firmaPorCuarto]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambiarClasif = (clave, campo, raw) => { const v = validar(raw); if (v === "INVALIDO") return; setResClasif((p) => ({ ...p, [clave]: { ...p[clave], [campo]: v } })); };
  const reiniciarPartidoClasif = (clave) => setResClasif((p) => { const n = { ...p }; delete n[clave]; return n; });
  // Simula (o vuelve a simular) los partidos dados; los resultados reales (EQ_RESULTADOS_REALES_PARCIALES) nunca se tocan.
  const rellenarClasif = (partidos) => setResClasif((p) => { const n = { ...p }; partidos.forEach((m) => { if (!(m.clave in EQ_RESULTADOS_REALES_PARCIALES)) n[m.clave] = golesPartido(m.local, m.visitante); }); return n; });
  const rellenarTodoClasif = () => { if (gruposCal) rellenarClasif(gruposCal.flatMap((g) => g.partidos)); };
  // Restaura la fase de grupos: borra todo lo simulado o editado y deja solo los resultados reales.
  const restaurarClasif = () => setResClasif(EQ_RESULTADOS_REALES_PARCIALES);

  const tablas = useMemo(
    () => (gruposCal && rankNL ? new Map(gruposCal.map((g) => [g.id, eqClasificacionGrupo(g.id, g.equipos.map((e) => e.nombre), g.partidos, resClasif, rankNL)])) : null),
    [gruposCal, resClasif, rankNL]
  );
  const quintos = useMemo(
    () => (tablas ? new Map(gruposCal.map((g) => [g.id, tablas.get(g.id).length === 5 ? tablas.get(g.id)[4].nombre : null])) : null),
    [tablas, gruposCal]
  );
  const grupoCompleto = (g) => g.partidos.every((m) => { const r = resClasif[m.clave]; return r && r.gl !== undefined && r.gv !== undefined; });
  const clasifCompleta = useMemo(() => (gruposCal ? gruposCal.every(grupoCompleto) : false), [gruposCal, resClasif]);

  const rankingGeneral = useMemo(
    () => (clasifCompleta ? eqRankingGeneralClasificacion(gruposCal, tablas, quintos, resClasif, rankNL) : null),
    [clasifCompleta, gruposCal, tablas, quintos, resClasif, rankNL]
  );
  const directos20 = useMemo(() => (rankingGeneral ? [...rankingGeneral.banda1, ...rankingGeneral.banda2.slice(0, 8)] : null), [rankingGeneral]);
  const plazasAnfitrion = useMemo(
    () => (rankingGeneral ? eqPlazasAnfitrion(directos20, rankingGeneral.todas, EQ_ANFITRIONES, EQ_PLAZAS_ANFITRION) : null),
    [rankingGeneral, directos20]
  );

  // ---- Etapa 5: repesca ----
  const repescaPool = useMemo(() => {
    if (!rankingGeneral || !directos20 || !plazasAnfitrion) return null;
    const yaClasificados = new Set([...directos20.map((e) => e.nombre), ...plazasAnfitrion.asignados]);
    const peoresSegundos = rankingGeneral.banda2.slice(8, 12).filter((e) => !yaClasificados.has(e.nombre)).map((e) => e.nombre);
    const noDisponiblesParaNL = new Set([...yaClasificados, ...peoresSegundos]);
    const poolABC = eqPoolNLGanadoresABC(nlGrupos, nlClasificaciones, noDisponiblesParaNL, rankNL);
    const ganadorD49 = eqGanadorD49(rankingProvisional, noDisponiblesParaNL);
    const excluidos = new Set([...poolABC, ganadorD49].filter(Boolean));
    const mejoresLibres = eqMejoresLibres(rankingProvisional, noDisponiblesParaNL, excluidos);
    const cfg = EQ_REPESCA_CFG[plazasAnfitrion.usadas];
    return { cfg, peoresSegundos, poolABC, ganadorD49, ...eqRepescaPool(cfg, peoresSegundos, poolABC, ganadorD49, mejoresLibres) };
  }, [rankingGeneral, directos20, plazasAnfitrion, nlGrupos, nlClasificaciones, rankNL, rankingProvisional]);

  const [repescaGanadores, setRepescaGanadores] = useState(null);
  useEffect(() => { setRepescaGanadores(null); }, [repescaPool]);
  const simularRepesca = () => { if (repescaPool) setRepescaGanadores(eqSimularRepescaBracket(repescaPool.equipos, repescaPool.cfg)); };

  const clasificadosFinales = useMemo(
    () => (directos20 && plazasAnfitrion && repescaGanadores ? [...directos20.map((e) => e.nombre), ...plazasAnfitrion.asignados, ...repescaGanadores] : null),
    [directos20, plazasAnfitrion, repescaGanadores]
  );

  const restaurarRepesca = () => setRepescaGanadores(null);
  // Cuartos: sorteo real de la Nations League y ningún ganador elegido ni simulado.
  const restaurarCuartos = () => nl.restaurarFF();
  const reiniciarTodo = () => { nl.reiniciarTodo(); restaurarCuartos(); restaurarClasif(); restaurarRepesca(); };
  // Toda la competición: se restaura y se simula etapa a etapa (fase de liga NL si falta algo, cuartos, grupos y repesca).
  const iniciarCadena = useSimularEnCadena(() => {
    if (!nlCompleta) { nl.rellenarTodo(); return true; }
    if (!cuartosReales) { if (!nl.crucesQFReal) return false; nl.restaurarFF(); return true; }
    if (cuartosDecididos < cuartos.length) { nl.rellenarQF(); return true; }
    if (gruposCal && !clasifCompleta) { rellenarTodoClasif(); return true; }
    if (repescaPool && !repescaGanadores) { simularRepesca(); return true; }
    return false;
  });
  const simularTodo = () => { reiniciarTodo(); iniciarCadena(); };

  return {
    nl, nlGrupos, resNL, rellenarNL: nl.rellenarTodo, reiniciarNL: nl.reiniciarTodo, nlClasificaciones, nlCompleta,
    rankingProvisional, origenRanking, origenSorteo,
    sorteo, sorteoParcial, sorteoListo, sorteoCompleto, pendienteCuartos, cuartos, cuartosReales, resultadosCuartos, cuartosDecididos, elegirGanadorCuarto, etiquetaEntrada,
    gruposCal, resClasif, cambiarClasif, reiniciarPartidoClasif, rellenarClasif, rellenarTodoClasif, restaurarClasif, tablas, quintos, clasifCompleta,
    rankingGeneral, directos20, plazasAnfitrion,
    repescaPool, repescaGanadores, simularRepesca, restaurarRepesca, restaurarCuartos,
    clasificadosFinales, reiniciarTodo, simularTodo,
  };
}

// ============================================================
// VISTA — CLASIFICACIÓN EURO 2028
// ============================================================
const TEMA_EQ = TEMA_NL; // mismo tema oscuro que el resto de simuladores de selecciones

// ---- Banderas (imágenes SVG de flagcdn.com) ----
// Se usan imágenes en vez de emoji Unicode porque los emoji de bandera no se
// renderizan en Windows (se ven como el código de dos letras) y porque
// Inglaterra/Escocia/Gales/Irlanda del Norte y Kosovo no tienen emoji fiable
// en todas las plataformas. flagcdn.com sirve los códigos ISO y también los
// de las cuatro naciones británicas (gb-eng, gb-sct, gb-wls, gb-nir).
// Código ISO 3166-1 alpha-2 por selección. Formato exacto de NL_RANKING.
const EQ_ISO = {
  Portugal: "PT", España: "ES", Francia: "FR", Alemania: "DE", Italia: "IT", "Países Bajos": "NL",
  Dinamarca: "DK", Croacia: "HR", Serbia: "RS", Bélgica: "BE", Noruega: "NO", Chequia: "CZ",
  Grecia: "GR", Turquía: "TR", Hungría: "HU", Polonia: "PL", Israel: "IL", Suiza: "CH",
  "Bosnia y Herzegovina": "BA", Austria: "AT", Ucrania: "UA", Eslovenia: "SI", Georgia: "GE",
  Rumanía: "RO", Suecia: "SE", "Macedonia del Norte": "MK", Islandia: "IS", Albania: "AL",
  Montenegro: "ME", Kazajistán: "KZ", Finlandia: "FI", Eslovaquia: "SK", Bulgaria: "BG",
  Armenia: "AM", Bielorrusia: "BY", Chipre: "CY", Estonia: "EE", Letonia: "LV",
  Luxemburgo: "LU", Moldavia: "MD", "San Marino": "SM", Azerbaiyán: "AZ", Lituania: "LT",
  Gibraltar: "GI", Malta: "MT", Liechtenstein: "LI", Andorra: "AD", "Islas Feroe": "FO",
  "República de Irlanda": "IE", Kosovo: "XK",
};
// Las cuatro naciones británicas no tienen código ISO de país propio (son
// parte de GB), pero flagcdn.com sirve sus banderas oficiales con estos
// códigos de subdivisión.
const EQ_ISO_BRITANICAS = {
  Inglaterra: "gb-eng",
  Escocia: "gb-sct",
  Gales: "gb-wls",
  "Irlanda del Norte": "gb-nir",
};
function eqCodigoBandera(nombre) {
  return EQ_ISO_BRITANICAS[nombre] ?? EQ_ISO[nombre]?.toLowerCase() ?? null;
}
function Bandera({ nombre, alto = 11 }) {
  const codigo = eqCodigoBandera(nombre);
  if (!codigo) return null;
  return (
    <img src={`https://flagcdn.com/h20/${codigo}.png`} alt="" title={nombre} loading="lazy"
      style={{ height: alto, width: alto * 1.5, objectFit: "cover", borderRadius: 2, verticalAlign: "middle", flexShrink: 0 }} />
  );
}
// Nombre precedido de su bandera, para usarlo en línea en cualquier listado.
function ConBandera({ nombre, alto, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <Bandera nombre={nombre} alto={alto} />
      <span>{children ?? nombre}</span>
    </span>
  );
}

function Supuesto({ children, colores = TEMA_EQ }) {
  return (
    <span title="Valor por defecto configurable — no es un dato oficial de la UEFA" style={{
      fontSize: 9, fontWeight: 700, letterSpacing: 0.5, padding: "2px 6px", borderRadius: 4,
      background: `${colores.alerta}22`, color: colores.alerta, border: `1px solid ${colores.alerta}55`, marginLeft: 8, whiteSpace: "var(--eq-etiqueta, nowrap)",
    }}>{children ?? "SUPUESTO"}</span>
  );
}

function EQTablaGrupo({ filas, quinto, completa, colores }) {
  const th = { color: colores.textoSuave, fontFamily: "'JetBrains Mono', monospace", fontSize: 9, padding: "2px 4px", textAlign: "right" };
  const td = { color: colores.texto, fontFamily: "'JetBrains Mono', monospace", fontSize: 10, padding: "2px 4px", textAlign: "right" };
  return (
    <div style={{ overflowX: "auto", marginBottom: 10 }}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>#</th>
            <th style={{ ...th, textAlign: "left" }}>Selección</th>
            <th style={th}>PJ</th><th style={th}>G</th><th style={th}>E</th><th style={th}>P</th>
            <th style={th}>DG</th><th style={th}>Pts</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, idx) => (
            <tr key={f.nombre} style={{ borderLeft: `3px solid ${idx === 0 ? colores.acento : idx === 1 ? "#5BBB7B" : idx === 4 ? "#5A6678" : "transparent"}` }}
              title={f.nombre === quinto ? "5º puesto: sus resultados se descartan al comparar con otros grupos (Art. clasificación)" : undefined}>
              <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{idx + 1}</td>
              <td style={{ ...td, textAlign: "left", fontFamily: "'Inter', sans-serif" }}>
                <ConBandera nombre={f.nombre} />{f.nombre === quinto && <span style={{ color: colores.textoSuave, fontSize: 9 }}> (5º, descartado en comparativas)</span>}
              </td>
              <td style={td}>{f.pj}</td><td style={td}>{f.g}</td><td style={td}>{f.e}</td><td style={td}>{f.p}</td>
              <td style={td}>{f.gf - f.gc > 0 ? "+" : ""}{f.gf - f.gc}</td>
              <td style={{ ...td, color: colores.acento, fontWeight: 600 }}>{f.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!completa && <div style={{ color: colores.textoSuave, fontSize: 10, marginTop: 3, fontStyle: "italic" }}>Provisional — faltan resultados por introducir.</div>}
    </div>
  );
}

function EQGrupoCard({ grupo, eq, colores }) {
  const tabla = eq.tablas.get(grupo.id);
  const quinto = eq.quintos.get(grupo.id);
  const inputStyle = { width: 34, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "2px 3px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const jornadas = [...new Set(grupo.partidos.map((m) => m.jornada))].sort((a, b) => a - b).map((n) => grupo.partidos.filter((m) => m.jornada === n));
  const fmtFecha = (f) => `${f.slice(8)}/${f.slice(5, 7)}`;
  const rangoFechas = (partidos) => { const f = partidos.map((m) => m.fecha).filter(Boolean).sort(); return f.length ? (f[0] === f[f.length - 1] ? fmtFecha(f[0]) : `${fmtFecha(f[0])}–${fmtFecha(f[f.length - 1])}`) : ""; };
  const detalleCita = (m) => (m.fecha ? `${["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][new Date(`${m.fecha}T12:00:00Z`).getUTCDay()]} ${fmtFecha(m.fecha)}/${m.fecha.slice(0, 4)} · ${m.hora} CET${m.hora.includes("/") ? " (la primera hora si juega Noruega, la segunda si no)" : ""}` : undefined);
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px clamp(8px, 3vw, 18px)", containerType: "inline-size" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 18 }}>
          Grupo {grupo.id} <span style={{ color: colores.textoSuave, fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>({grupo.tamano})</span>
        </span>
        <BotonAleatorio onClick={() => eq.rellenarClasif(grupo.partidos)} label="Simular grupo" colores={colores} />
      </div>
      <EQTablaGrupo filas={tabla} quinto={quinto} completa={grupo.partidos.every((m) => { const r = eq.resClasif[m.clave]; return r && r.gl !== undefined && r.gv !== undefined; })} colores={colores} />
      {jornadas.map((partidos, j) => (
        <div key={j} style={{ marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", color: colores.textoSuave, fontSize: 10, letterSpacing: 1 }}>J{partidos[0].jornada}{rangoFechas(partidos) && ` · ${rangoFechas(partidos)}`}</span>
            <button onClick={() => eq.rellenarClasif(partidos)} style={{ background: "none", border: "none", color: colores.textoSuave, fontSize: 11, cursor: "pointer", padding: 0 }}>🎲</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {partidos.map((m) => {
              const r = eq.resClasif[m.clave];
              return (
                <div key={m.clave} data-eq-fila title={detalleCita(m)} style={{ display: "flex", alignItems: "center", gap: "clamp(3px, 1.2vw, 6px)" }}>
                  <span style={{ color: colores.texto, fontSize: "clamp(11px, 3.4vw, 12px)", flex: 1, textAlign: "right", minWidth: 0, overflowWrap: "break-word" }}><ConBandera nombre={m.local} /></span>
                  <input type="number" min="0" value={r?.gl ?? ""} onChange={(e) => eq.cambiarClasif(m.clave, "gl", e.target.value)} style={inputStyle} />
                  <span style={{ color: colores.textoSuave, fontSize: 11 }}>-</span>
                  <input type="number" min="0" value={r?.gv ?? ""} onChange={(e) => eq.cambiarClasif(m.clave, "gv", e.target.value)} style={inputStyle} />
                  <span style={{ color: colores.texto, fontSize: "clamp(11px, 3.4vw, 12px)", flex: 1, minWidth: 0, overflowWrap: "break-word" }}><ConBandera nombre={m.visitante} /></span>
                  {r && (r.gl !== undefined || r.gv !== undefined) && (
                    <button onClick={() => eq.reiniciarPartidoClasif(m.clave)} title="Reiniciar resultado"
                      style={{ background: "none", border: "none", color: colores.textoSuave, fontSize: 11, cursor: "pointer" }}>↺</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function EQEtapa1NL({ eq, colores }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 16 }}>Etapa 1 · Fase de liga Nations League 2026/27</div>
          <div style={{ color: colores.textoSuave, fontSize: 11, marginTop: 2, maxWidth: 620 }}>
            Prerrequisito del ranking provisional. Puedes simularla con los dados o introducir los resultados a mano,
            grupo a grupo. Comparte los resultados con el{" "}
            <a href="#/simulador-selecciones" style={{ color: colores.acento }}>simulador de Nations League</a>: lo que
            cambies aquí se ve allí y viceversa.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <BotonAleatorio onClick={eq.rellenarNL} label="Simular fase de liga NL" colores={colores} />
          <button onClick={() => setAbierto((v) => !v)}
            style={{ background: abierto ? colores.acento : "none", color: abierto ? "#0B1420" : colores.texto, border: `1px solid ${colores.acento}`, borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            {abierto ? "Ocultar grupos" : "✏️ Editar resultados"}
          </button>
          <BotonRestaurar onClick={eq.reiniciarNL} label="Restaurar fase de liga NL" colores={colores} />
        </div>
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 11, marginTop: 8 }}>
        {eq.nlCompleta ? "✓ Fase de liga NL completa — ranking provisional calculado." : "Pendiente: faltan resultados para calcular el ranking provisional."}
      </div>
      {abierto && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14, marginTop: 14 }}>
          {eq.nlGrupos.map((g) => <NLGrupoCard key={g.id} grupo={g} nl={eq.nl} colores={colores} />)}
        </div>
      )}
    </div>
  );
}

function EQEtapa2Ranking({ eq, colores }) {
  if (!eq.rankingProvisional) return null;
  return (
    <details style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "12px 18px", marginBottom: 16 }}>
      <summary style={{ cursor: "pointer", fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 16 }}>
        Etapa 2 · Ranking provisional NL (54)
        {eq.origenRanking === "simulado" && <Supuesto colores={colores}>SIMULADO</Supuesto>}
      </summary>
      <ol style={{ columns: 2, color: colores.texto, fontSize: 11, fontFamily: "'JetBrains Mono', monospace", marginTop: 10, paddingLeft: 18 }}>
        {eq.rankingProvisional.map((e) => <li key={e.nombre}><ConBandera nombre={e.nombre} /></li>)}
      </ol>
    </details>
  );
}

function EQEtapa3Sorteo({ eq, colores }) {
  const boton = (activo) => ({
    background: activo ? colores.acento : "none", color: activo ? "#0B1420" : colores.texto,
    border: `1px solid ${activo ? colores.acento : colores.borde}`, borderRadius: 8, padding: "6px 10px",
    fontSize: 12, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4,
  });
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
      <div style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 16, marginBottom: 8 }}>Etapa 3 · Grupos del sorteo (6/12/2026)</div>
      <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 10 }}>
        Sorteo real del 6/12/2026 en Belfast: los 12 grupos están confirmados y no se pueden modificar (A-F de cuatro, G-L de cinco).
        Las ocho plazas de los cuartos de final de la Liga A de la Nations League (marzo de 2027) se completan al elegir quién pasa en cada cruce.
      </div>
      <div style={{ border: `1px dashed ${colores.acento}`, borderRadius: 8, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <span style={{ color: colores.texto, fontSize: 13, fontWeight: 700 }}>¿Quién pasa en los cuartos de la Liga A? ({eq.cuartosDecididos}/{eq.cuartos.length})</span>
          <BarraSimularRestaurar que="cuartos NL" onSimular={eq.cuartosReales ? eq.nl.rellenarQF : undefined} onRestaurar={eq.restaurarCuartos} colores={colores} />
        </div>
        {!eq.cuartosReales ? (
          <div style={{ color: colores.alerta, fontSize: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span>Los cruces de cuartos del simulador de la Nations League no son los del sorteo real.</span>
            {eq.nl.crucesQFReal && <button onClick={eq.nl.restaurarQFReal} style={boton(false)}>↩ Restaurar cuartos reales</button>}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(250px, 100%), 1fr))", gap: 8 }}>
            {eq.cuartos.map((c) => {
              const r = eq.resultadosCuartos[c.id];
              return (
                <div key={c.id} data-eq-cuarto={c.id} style={{ border: `1px solid ${colores.borde}`, borderRadius: 8, padding: "8px 10px", minWidth: 0 }}>
                  <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 6 }}>
                    {c.id} · ganador al grupo {c.grupoGanador}, derrotado al grupo {c.grupoDerrotado}
                  </div>
                  <div role="radiogroup" aria-label={`Ganador ${c.id}`} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {c.equipos.map((nombre) => (
                      <button key={nombre} role="radio" aria-checked={r?.ganador === nombre} onClick={() => eq.elegirGanadorCuarto(c.id, nombre)} style={boton(r?.ganador === nombre)}>
                        <ConBandera nombre={nombre} />
                      </button>
                    ))}
                    {r && (
                      <button onClick={() => eq.elegirGanadorCuarto(c.id, null)} title="Borrar la elección" aria-label={`Borrar la elección de ${c.id}`}
                        style={{ ...boton(false), color: colores.textoSuave }}>×</button>
                    )}
                  </div>
                  {r?.origen === "marcador" && <div style={{ color: colores.textoSuave, fontSize: 10, marginTop: 4 }}>Según el marcador del simulador de la Nations League.</div>}
                </div>
              );
            })}
          </div>
        )}
        {eq.pendienteCuartos && eq.cuartosReales && (
          <div style={{ color: colores.textoSuave, fontSize: 11, marginTop: 8 }}>
            Elige los cuatro cruces para pasar a la fase de grupos con el calendario oficial.
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(220px, 100%), 1fr))", gap: 8 }}>
        {eq.sorteoParcial.map((g) => (
          <div key={g.id} data-eq-sorteo-grupo={g.id} style={{ border: `1px solid ${colores.borde}`, borderRadius: 8, padding: "8px 10px", minWidth: 0 }}>
            <div style={{ color: colores.acento, fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Grupo {g.id}</div>
            {g.equipos.map((e) => (
              <div key={e.plaza ?? e.nombre} style={{ color: colores.texto, fontSize: 11, padding: "2px 0", overflowWrap: "break-word" }}>
                {e.placeholder ? <span style={{ color: colores.textoSuave }}>{eq.etiquetaEntrada(e)}</span> : <ConBandera nombre={e.nombre} />}
                {e.plaza && <span style={{ color: colores.textoSuave, fontSize: 10 }}> · {e.plaza}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// Botón secundario de restauración (vuelve a los datos reales), con el mismo estilo en simulador y embed.
function BotonRestaurar({ onClick, label, colores }) {
  return (
    <button onClick={onClick} style={{ background: "none", border: `1px solid ${colores.borde}`, color: colores.textoSuave, borderRadius: 8, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}>
      ↺ {label}
    </button>
  );
}

// "Simular X" y "Restaurar X" de una fase o de toda la competición, igual en todos los simuladores.
// Simular vuelve a simular todo lo que no es real; restaurar deja solo los datos reales.
function BarraSimularRestaurar({ que, onSimular, onRestaurar, colores, style }) {
  return (
    <div data-barra={que} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", ...style }}>
      {onSimular && <BotonAleatorio onClick={onSimular} label={`Simular ${que}`} colores={colores} />}
      {onRestaurar && <BotonRestaurar onClick={onRestaurar} label={`Restaurar ${que}`} colores={colores} />}
    </div>
  );
}

function EQEtapa4Grupos({ eq, colores }) {
  if (!eq.gruposCal) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <style>{"@container (max-width: 445px) { [data-eq-fila] { display: grid !important; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; column-gap: 6px; row-gap: 3px; padding: 4px 0; border-bottom: 1px solid #ffffff14; } [data-eq-fila] > span { text-align: left !important; flex: none !important; } [data-eq-fila] > :nth-child(1) { grid-area: 1 / 1; } [data-eq-fila] > :nth-child(2) { grid-area: 1 / 2; } [data-eq-fila] > :nth-child(3) { display: none; } [data-eq-fila] > :nth-child(4) { grid-area: 2 / 2; } [data-eq-fila] > :nth-child(5) { grid-area: 2 / 1; } [data-eq-fila] > :nth-child(6) { grid-area: 1 / 3 / 3 / 4; } }"}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 18 }}>Etapa 4 · Fase de grupos de clasificación</span>
        <BarraSimularRestaurar que="fase de grupos" onSimular={eq.rellenarTodoClasif} onRestaurar={eq.restaurarClasif} colores={colores} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(450px, 100%), 1fr))", gap: 14 }}>
        {eq.gruposCal.map((g) => <EQGrupoCard key={g.id} grupo={g} eq={eq} colores={colores} />)}
      </div>
    </div>
  );
}

function EQEtapa4Resumen({ eq, colores }) {
  if (!eq.rankingGeneral) return null;
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
      <div style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 16, marginBottom: 8 }}>Clasificados directos (20) + plazas de anfitrión</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {eq.directos20.map((e) => <span key={e.nombre} style={{ background: `${colores.acento}22`, color: colores.acento, borderRadius: 6, padding: "3px 8px", fontSize: 11 }}><ConBandera nombre={e.nombre} /></span>)}
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 12 }}>
        Plazas de anfitrión usadas: <strong style={{ color: colores.texto }}>{eq.plazasAnfitrion.usadas}</strong>
        {eq.plazasAnfitrion.asignados.map((n) => <span key={n} style={{ marginLeft: 8 }}><ConBandera nombre={n} /></span>)}
      </div>
    </div>
  );
}

function EQEtapa5Repesca({ eq, colores }) {
  if (!eq.repescaPool) return null;
  const pool = eq.repescaPool;
  return (
    <div style={{ background: colores.tarjeta, border: `1px solid ${colores.borde}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div>
          <span style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 16 }}>Etapa 5 · Repesca de marzo 2028</span>
          <Supuesto colores={colores}>SIEMBRA NO OFICIAL</Supuesto>
        </div>
        <BarraSimularRestaurar que="repesca" onSimular={eq.simularRepesca} onRestaurar={eq.restaurarRepesca} colores={colores} />
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 12, marginBottom: 6 }}>
        Escenario: {pool.cfg.plazas} plazas, {pool.cfg.equipos} equipos ({pool.repartoSegundos} peores segundos + {pool.repartoNL} vía Nations League) — {pool.cfg.formato}.
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {pool.equipos.map((n) => <span key={n} style={{ background: colores.inputBg, color: colores.texto, borderRadius: 6, padding: "3px 8px", fontSize: 11, border: `1px solid ${colores.borde}` }}><ConBandera nombre={n} /></span>)}
      </div>
      {eq.repescaGanadores && (
        <div style={{ marginTop: 8 }}>
          <div style={{ color: colores.textoSuave, fontSize: 12, marginBottom: 4 }}>Plazas ganadas:</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {eq.repescaGanadores.map((n) => <span key={n} style={{ background: `${colores.acento}22`, color: colores.acento, borderRadius: 6, padding: "3px 8px", fontSize: 12, fontWeight: 700 }}><ConBandera nombre={n} /></span>)}
          </div>
        </div>
      )}
    </div>
  );
}

function EQEtapaFinal({ eq, colores }) {
  if (!eq.clasificadosFinales) return null;
  return (
    <div style={{ background: colores.tarjeta, border: `2px solid ${colores.acento}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
      <div style={{ fontFamily: "'Oswald', sans-serif", color: colores.acento, fontSize: 18, marginBottom: 8 }}>🏆 24 clasificados a la Euro 2028</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {eq.clasificadosFinales.map((n) => (
          <span key={n} style={{ background: `${colores.acento}22`, color: colores.acento, borderRadius: 6, padding: "4px 10px", fontSize: 12, fontWeight: 700 }}>
            <ConBandera nombre={n} />
          </span>
        ))}
      </div>
    </div>
  );
}

function SimuladorEuro2028Page({ eq }) {
  const c = TEMA_EQ;
  useDocumentMeta({
    title: "Simulador de la clasificación para la EURO 2028 · Modo Competición",
    description: "Simula la clasificación para la EURO 2028 etapa a etapa: fase de liga de la Nations League, ranking provisional, los 12 grupos del sorteo real, fase de grupos y repesca de marzo de 2028.",
  });
  return (
    <div style={{ minHeight: "100vh", background: c.fondo, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: 1000, margin: "0 auto", padding: "24px 20px 60px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: c.textoSuave, fontSize: 11, letterSpacing: 3 }}>SIMULADOR EURO 2028 · CLASIFICACIÓN</div>
          <div style={{ display: "flex", gap: 14 }}>
            <a href="#/" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>← Inicio</a>
            <a href="#/euro2028" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>Cómo funciona</a>
            <a href="#/simulador-selecciones" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>Nations League</a>
          </div>
        </div>
        <h1 style={{ fontFamily: "'Oswald', sans-serif", color: c.texto, fontSize: 28, margin: "8px 0 6px" }}>Clasificación para la Euro 2028</h1>
        <p style={{ color: c.textoSuave, fontSize: 13, lineHeight: 1.6, maxWidth: 700, marginBottom: 6 }}>
          54 selecciones, 12 grupos (6 de cinco + 6 de cuatro), 20 clasificados directos + hasta 2 plazas de anfitrión +
          repesca de marzo de 2028 hasta completar 24. Los anfitriones (Inglaterra, Escocia, Gales, República de Irlanda)
          no tienen plaza automática. Los grupos son los del sorteo real del 6/12/2026 (Belfast), sin posibilidad de modificarlos;
          estado de datos a 22/11/2026 — todo lo marcado <Supuesto colores={c} /> es un valor por defecto configurable, no un dato oficial de la UEFA.
        </p>
        <BarraSimularRestaurar que="toda la competición" onSimular={eq.simularTodo} onRestaurar={eq.reiniciarTodo} colores={c} style={{ marginBottom: 16 }} />

        <EQEtapa1NL eq={eq} colores={c} />
        <EQEtapa2Ranking eq={eq} colores={c} />
        <EQEtapa3Sorteo eq={eq} colores={c} />
        <EQEtapa4Grupos eq={eq} colores={c} />
        <EQEtapa4Resumen eq={eq} colores={c} />
        <EQEtapa5Repesca eq={eq} colores={c} />
        <EQEtapaFinal eq={eq} colores={c} />

        <footer style={{ borderTop: `1px solid ${c.borde}`, paddingTop: 16, marginTop: 16, color: c.textoSuave, fontSize: 11, lineHeight: 1.6 }}>
          Modo Competición · Reglamento UEFA de clasificación para la EURO 2026-28 (publicado 1/6/2026). Los resultados
          simulados se ponderan por la fuerza de cada selección, medida por su puesto en el ranking provisional de la
          Nations League 2026/27, con ventaja de jugar en casa; los resultados reales no se modifican.
        </footer>
      </div>
    </div>
  );
}

// ---- Simulador incrustable (#/embed/<competición>?cliente=&c1=&c2=) — ver docs/EMBED.md ----
let embedCargaEnviada = false; // una sola vez por carga de página

function embedOrigen() {
  if (window.top === window) return "sin_iframe";
  const ancestro = window.location.ancestorOrigins?.[0];
  if (ancestro) return ancestro;
  try { return new URL(document.referrer).origin; } catch { return "directo"; }
}

const EMBED_ENLACE_MC = { href: "https://modocompeticion.com/", target: "_blank", rel: "noopener" };

function EmbedPage({ hash, eq }) {
  const [ruta, query = ""] = hash.split("?");
  const competicion = ruta.split("/")[2] || "";
  const disponible = competicion === "euro2028";
  const marca = useMemo(() => resolverMarcaEmbed(new URLSearchParams(query)), [query]);
  const colores = { ...TEMA_EQ, acento: `#${marca.c1}` };
  useDocumentMeta({
    title: "Simulador de la clasificación para la EURO 2028 · Modo Competición",
    description: "Simulador incrustable de la clasificación para la EURO 2028.",
  });
  useEffect(() => {
    if (!disponible || embedCargaEnviada) return;
    embedCargaEnviada = true;
    window.gtag?.("event", "embed_carga", { embed_comp: competicion, embed_cliente: marca.id, embed_origen: embedOrigen() });
  }, [disponible, competicion, marca.id]);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: colores.fondo, fontFamily: "'Inter', sans-serif" }}>
      <style>{"body { margin: 0; } @media (max-width: 420px) { main { --eq-etiqueta: normal; } }"}</style>
      <div data-embed="banda" style={{ background: `#${marca.c2}`, padding: "8px 12px", display: "flex", justifyContent: "center" }}>
        <img src={marca.logo} alt={marca.nombre} style={{ height: 40, maxWidth: "100%", objectFit: "contain" }} />
      </div>
      <main style={{ flex: 1, width: "100%", maxWidth: 800, margin: "0 auto", padding: "12px 12px 4px", boxSizing: "border-box" }}>
        {disponible ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <h1 style={{ fontFamily: "'Oswald', sans-serif", color: colores.texto, fontSize: 20, margin: 0 }}>Clasificación para la Euro 2028</h1>
              <BarraSimularRestaurar que="toda la competición" onSimular={eq.simularTodo} onRestaurar={eq.reiniciarTodo} colores={colores} />
            </div>
            <EQEtapa3Sorteo eq={eq} colores={colores} />
            <EQEtapa4Grupos eq={eq} colores={colores} />
            <EQEtapa4Resumen eq={eq} colores={colores} />
            <EQEtapa5Repesca eq={eq} colores={colores} />
            <EQEtapaFinal eq={eq} colores={colores} />
          </>
        ) : (
          <p style={{ color: colores.texto, fontSize: 14 }}>
            Competición no disponible. <a {...EMBED_ENLACE_MC} style={{ color: colores.acento }}>Ir a Modo Competición</a>
          </p>
        )}
      </main>
      <footer data-embed="atribucion" style={{ position: "sticky", bottom: 0, zIndex: 10, background: colores.tarjeta, borderTop: `1px solid ${colores.borde}`, padding: "8px 12px", textAlign: "center", fontSize: 12 }}>
        <a {...EMBED_ENLACE_MC} style={{ color: colores.texto, fontWeight: 600 }}>Simulador de Modo Competición</a>
      </footer>
    </div>
  );
}

// Mismo esquema de fondo que el artículo del AFC Elite (ArticuloAFCChampionsElite.jsx),
// con acento naranja para Oeste y azul para Este — para diferenciar región sin
// inventar una paleta nueva.
const TEMA_AFC_OESTE = { fondo: "#0A0E17", tarjeta: "#101827", borde: "#1E2A3C", acento: "#E8734A", texto: "#F4F1E8", textoSuave: "#8A97A8", alerta: "#E8734A", inputBg: "#0A0E17", inputBorder: "#2A3A4E" };
const TEMA_AFC_ESTE = { fondo: "#0A0E17", tarjeta: "#101827", borde: "#1E2A3C", acento: "#4A90D4", texto: "#F4F1E8", textoSuave: "#8A97A8", alerta: "#E8734A", inputBg: "#0A0E17", inputBorder: "#2A3A4E" };

// Capa 1: solo fase de liga. Reutiliza FaseLigaPanel (mismo componente que
// Champions/Europa/Conference) con permiteIntercambio y permiteKO desactivados:
// el editor de emparejamientos está pensado para el sorteo bombo-contra-bombo
// de la UEFA (no aplica al sorteo por rejilla del AFC) y las eliminatorias son
// Capa 3, fuera de alcance hasta después del 14/09.
function SimuladorAFCPage({ afc, region, setRegion }) {
  const liga = region === "oeste" ? afc.oeste : afc.este;
  const pool = region === "oeste" ? AFC_POOL_OESTE : AFC_POOL_ESTE;
  const c = region === "oeste" ? TEMA_AFC_OESTE : TEMA_AFC_ESTE;
  useDocumentMeta({
    title: "Simulador AFC Champions League Elite 2026/27 · Modo Competición",
    description: "Simula la fase de liga de la AFC Champions League Elite 2026/27: dos regiones de 16 equipos, ocho jornadas cada una, con el sorteo real del 18/08/2026 ya cargado.",
  });
  return (
    <div style={{ minHeight: "100vh", background: c.fondo, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: 1000, margin: "0 auto", padding: "24px 20px 60px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: c.textoSuave, fontSize: 11, letterSpacing: 3 }}>SIMULADOR AFC CHAMPIONS LEAGUE ELITE 2026/27</div>
          <div style={{ display: "flex", gap: 14 }}>
            <a href="#/" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>← Inicio</a>
            <a href="#/afc-champions-elite" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>Cómo funciona</a>
          </div>
        </div>
        <h1 style={{ fontFamily: "'Oswald', sans-serif", color: c.texto, fontSize: 28, margin: "8px 0 6px" }}>AFC Champions League Elite — Fase de liga</h1>
        <p style={{ color: c.textoSuave, fontSize: 13, lineHeight: 1.6, maxWidth: 700, marginBottom: 16 }}>
          32 equipos, dos regiones de 16 sin cruzarse hasta octavos. Ocho jornadas por región (cuatro en casa, cuatro
          fuera), sorteo por rejilla de columnas — no hay bombo contra bombo como en la UEFA. Clasifican los 8
          primeros de cada región. Pool y bombos: sorteo real del 18/08/2026.
        </p>

        <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
          {[["oeste", "Región Oeste", TEMA_AFC_OESTE.acento], ["este", "Región Este", TEMA_AFC_ESTE.acento]].map(([id, label, acento]) => (
            <button key={id} onClick={() => setRegion(id)}
              style={{
                background: region === id ? acento : "none",
                color: region === id ? "#0B1420" : c.textoSuave,
                border: `1px solid ${acento}`,
                borderRadius: 8, padding: "8px 18px", fontSize: 13, fontWeight: 700,
                fontFamily: "'Oswald', sans-serif", cursor: "pointer",
              }}>
              {label}
            </button>
          ))}
        </div>

        <BarraSimularRestaurar que="toda la competición (las dos regiones)" onSimular={afc.simularCompeticion} onRestaurar={afc.restaurarCompeticion} colores={c} style={{ marginBottom: 16 }} />
        <FaseLigaPanel
          pool={pool} liga={liga} cfg={FL_CFG_AFC} colores={c}
          descripcion="Cada equipo juega ocho partidos (cuatro en casa, cuatro fuera) contra ocho rivales distintos, nunca contra uno de su propia federación. Clasifican los ocho primeros a octavos — noveno es estar fuera, sin repesca."
          permiteIntercambio={false} permiteKO={false} mostrarCoef={false}
          zonas={[
            { hasta: 8, color: c.acento, label: "1º-8º clasifican a octavos" },
            { hasta: 16, color: "#555", label: "9º-16º eliminados", atenuada: true },
          ]}
        />

        <footer style={{ borderTop: `1px solid ${c.borde}`, paddingTop: 16, marginTop: 16, color: c.textoSuave, fontSize: 11, lineHeight: 1.6 }}>
          Modo Competición · Formato de la AFC Champions League Elite 2026/27 según la documentación oficial de la AFC,
          contrastado con el sorteo real del 18/08/2026. El motor de partido es aleatorio uniforme, sin ponderar por la
          fuerza de los equipos. Fase de liga únicamente — octavos de final y fase final llegarán más
          adelante, si hay margen antes del inicio de la competición.
        </footer>
      </div>
    </div>
  );
}

// ============================================================
// SIMULADOR COPA INTERCONTINENTAL FIFA 2026 (núcleo T1)
// ============================================================
// Datos en src/data/copaIntercontinental2026.js (módulo puro). Sin persistencia:
// solo estado en memoria. El origen de cada partido se deriva de los datos
// (real ≠ null → "real" y bloqueado); no se usa useOrigenResultados.
const TEMA_COPA = TEMA_NL;

function equipoCopa(id) {
  if (id === PLAZA_CONMEBOL.generico.id) return { id, nombre: PLAZA_CONMEBOL.generico.nombre, pais: null };
  return EQUIPOS.find((e) => e.id === id) || PLAZA_CONMEBOL.candidatos.find((e) => e.id === id) || null;
}
function textoEquipoCopa(e) { return e.pais ? `${e.nombre} (${e.pais})` : e.nombre; }
function fmtFechaCopa(f) { const [y, m, d] = f.split("-"); return `${d}/${m}/${y}`; }

// Id de la plaza CONMEBOL que juega el cruce: el campeón si ya se conoce; si no, la selección.
function plazaConmebolId(seleccion) {
  if (PLAZA_CONMEBOL.estado === "campeon" && PLAZA_CONMEBOL.campeon) return PLAZA_CONMEBOL.campeon;
  const ok = seleccion === PLAZA_CONMEBOL.generico.id || PLAZA_CONMEBOL.candidatos.some((c) => c.id === seleccion);
  return ok ? seleccion : PLAZA_CONMEBOL.generico.id;
}

// Con la regla sin prórroga, un empate en 90' va directo a penaltis.
function estadoResultadoCopa(r) {
  if (!REGLA_DESEMPATE.prorroga && r && r.gA !== undefined && r.gB !== undefined && Number(r.gA) === Number(r.gB)) {
    return estadoPartidoUnico({ ...r, etA: 0, etB: 0 });
  }
  return estadoPartidoUnico(r);
}
// Envoltorio del motor aleatorio: lee REGLA_DESEMPATE.
function resolverPartidoCopa() {
  if (REGLA_DESEMPATE.prorroga) return generarFinalAleatoria();
  const r = { gA: rnd5(), gB: rnd5() };
  if (r.gA === r.gB) { r.penA = rnd5(); r.penB = r.penA === 5 ? r.penA - 1 : r.penA + 1; }
  return r;
}

// Funciones derivadas (puras). Devuelve, por partido: participantes ([idA, idB] | null),
// resultado (real o simulado), estado y ganador (id | null).
function calcularCopa(simulados, seleccionConmebol) {
  const out = {};
  // base[pid]: ganador del partido real tal como está confirmado (sin ediciones aguas arriba).
  const base = {};
  const ref = (r) => r.tipo === "equipo" ? r.id : r.tipo === "ganador" ? out[r.partido].ganador : plazaConmebolId(seleccionConmebol);
  const refBase = (r) => r.tipo === "equipo" ? r.id : r.tipo === "ganador" ? base[r.partido] || null : plazaConmebolId(seleccionConmebol);
  PARTIDOS.forEach((p) => {
    const a = ref(p.a), b = ref(p.b);
    const baseA = refBase(p.a), baseB = refBase(p.b);
    const f0 = p.real && baseA && baseB ? estadoResultadoCopa(p.real) : null;
    base[p.id] = f0 && f0.ganador ? (f0.ganador === "A" ? baseA : baseB) : null;
    const participantes = a && b ? [a, b] : null;
    // Un partido real editado o simulado se guarda en `simulados` (origen "editado"); sin entrada, vale el dato real.
    const sim = simulados[p.id];
    let estado, resultado = null;
    if (p.real && !sim) {
      resultado = p.real;
      estado = !participantes ? "esperando" : participantes[0] === baseA && participantes[1] === baseB ? "real" : "invalido";
    } else if (sim) {
      resultado = sim;
      const mismos = participantes && sim.participantes[0] === a && sim.participantes[1] === b;
      estado = !mismos ? "invalido" : estadoResultadoCopa(sim).fase === "resuelto" ? "simulado" : "simulable";
    } else estado = participantes ? "simulable" : "esperando";
    const fase = estado === "real" || estado === "simulado" ? estadoResultadoCopa(resultado) : null;
    out[p.id] = { lados: [a, b], participantes, resultado, estado, ganador: fase && fase.ganador ? (fase.ganador === "A" ? a : b) : null };
  });
  return out;
}

const ESTADO_COPA_DISTINTIVO = { real: "REAL", simulado: "SIMULADO", simulable: "PENDIENTE", esperando: "PENDIENTE", invalido: "OBSOLETO" };
function distintivoCopa(partido, estado) { return estado === "simulado" && partido.real ? "EDITADO" : ESTADO_COPA_DISTINTIVO[estado]; }

function resumenCopa(r) {
  const e = estadoResultadoCopa(r);
  let t = `${r.gA} - ${r.gB}`;
  if (e.empate && r.etA !== undefined) t += ` · prórroga ${r.etA} - ${r.etB}`;
  if (e.etTied && r.penA !== undefined) t += ` · penaltis ${r.penA} - ${r.penB}`;
  return t;
}

// Un partido real arranca bloqueado ("✓ Confirmado" + "Modificar"), como en el resto de simuladores.
function PartidoUnicoCard({ partido, calc, colores, tieneEdicion, desbloqueado, onSimular, onEditar, onQuitar, onRestaurar, onDesbloquear }) {
  const { estado, participantes, resultado } = calc;
  const nombreRef = (r, i) => calc.lados[i] ? textoEquipoCopa(equipoCopa(calc.lados[i])) : `Ganador ${r.partido}`;
  const est = estadoResultadoCopa(resultado);
  const distintivo = distintivoCopa(partido, estado);
  const color = estado === "real" ? colores.acento : estado === "invalido" ? colores.alerta : colores.textoSuave;
  const editable = estado === "simulable" || estado === "simulado" || estado === "real";
  const inputStyle = { width: 38, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "3px 4px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const campo = (k) => (
    <input type="number" min="0" data-campo={k} value={resultado?.[k] ?? ""} style={inputStyle}
      onChange={(e) => { const v = validar(e.target.value); if (v !== "INVALIDO") onEditar(partido.id, k, v); }} />
  );
  const bloqueado = estado === "real" && !desbloqueado;
  const mostrarControles = !bloqueado && (editable || (estado === "invalido" && participantes));
  const btnSec = { background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" };
  const penIgual = est && resultado?.penA !== undefined && resultado?.penB !== undefined && Number(resultado.penA) === Number(resultado.penB);
  return (
    <div data-estado={estado} style={{ background: colores.tarjeta, border: `1px solid ${estado === "invalido" ? colores.alerta : colores.acento}`, borderRadius: 8, padding: "12px 16px", marginBottom: 10 }}>
      <div style={{ color: colores.texto, fontSize: 14, marginBottom: 4 }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.acento, border: `1px solid ${colores.borde}`, borderRadius: 4, padding: "2px 6px", marginRight: 8 }}>{partido.id}</span>
        <strong>{partido.nombre}</strong>
        <span data-origen={distintivo} style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color, border: `1px solid ${color}`, borderRadius: 4, padding: "2px 6px", marginLeft: 8 }}>{distintivo}</span>
      </div>
      <div style={{ color: colores.textoSuave, fontSize: 11, marginBottom: 8 }}>
        {partido.fecha ? fmtFechaCopa(partido.fecha) : "Por confirmar"} · {partido.sede || "Por confirmar"}{partido.sedeNeutral ? " · sede neutral" : ""}
      </div>
      <div style={{ color: colores.texto, fontSize: 14 }}>
        {nombreRef(partido.a, 0)} <span style={{ color: colores.textoSuave }}>vs</span> {nombreRef(partido.b, 1)}
      </div>
      {estado === "esperando" && <div style={{ color: colores.alerta, fontSize: 12, fontStyle: "italic", marginTop: 6 }}>Esperando el ganador de un partido previo</div>}
      {estado === "invalido" && <div style={{ color: colores.alerta, fontSize: 12, marginTop: 6 }}>{partido.real ? "Resultado real obsoleto: vuelve a simular o restaura el partido anterior" : "Resultado obsoleto: vuelve a simular"}</div>}
      {bloqueado && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: "#5BBB7B", border: "1px solid #5BBB7B", borderRadius: 999, padding: "2px 8px" }}>✓ Confirmado</span>
          <span data-marcador style={{ color: colores.textoSuave, fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>{resumenCopa(resultado)}</span>
          <button onClick={() => onDesbloquear(partido.id)} style={{ ...btnSec, marginLeft: "auto" }}>✏️ Modificar</button>
        </div>
      )}
      {mostrarControles && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          {editable && (
            <>
              {campo("gA")}<span style={{ color: colores.textoSuave }}>-</span>{campo("gB")}
              {est.empate && REGLA_DESEMPATE.prorroga && (
                <>
                  <span style={{ color: colores.alerta, fontSize: 11 }}>(prórroga)</span>
                  {campo("etA")}<span style={{ color: colores.textoSuave }}>-</span>{campo("etB")}
                </>
              )}
              {est.etTied && (
                <>
                  <span style={{ color: colores.alerta, fontSize: 11 }}>(pen.)</span>
                  {campo("penA")}<span style={{ color: colores.textoSuave }}>-</span>{campo("penB")}
                </>
              )}
            </>
          )}
          <BotonAleatorio onClick={() => onSimular(partido.id)} label="Simular" colores={colores} />
          {(tieneEdicion || desbloqueado) && partido.real && <button onClick={() => onRestaurar(partido.id)} style={{ ...btnSec, marginLeft: "auto" }}>↩ Restaurar resultado real</button>}
          {editable && resultado && !partido.real && <button onClick={() => onQuitar(partido.id)} style={{ background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>↺ reiniciar</button>}
        </div>
      )}
      {penIgual && <div style={{ color: colores.alerta, fontSize: 11, marginTop: 4 }}>Los penaltis no pueden terminar en empate</div>}
    </div>
  );
}

function SimuladorCopaIntercontinentalPage() {
  const c = TEMA_COPA;
  const [simulados, setSimulados] = useState({});
  const [desbloqueados, setDesbloqueados] = useState({});
  const [seleccionConmebol, setSeleccionConmebol] = useState(PLAZA_CONMEBOL.generico.id);
  useDocumentMeta({
    title: "Simulador Copa Intercontinental FIFA 2026 · Modo Competición",
    description: "Simula la Copa Intercontinental FIFA 2026: los dos primeros partidos ya son reales; el Derbi de las Américas, la Copa Challenger y la Final, simulables.",
  });
  const calc = useMemo(() => calcularCopa(simulados, seleccionConmebol), [simulados, seleccionConmebol]);
  const opciones = [PLAZA_CONMEBOL.generico, ...PLAZA_CONMEBOL.candidatos];
  const simular = (pid) => {
    const parts = calc[pid].participantes;
    if (!parts) return;
    setSimulados((prev) => ({ ...prev, [pid]: { ...resolverPartidoCopa(), participantes: parts } }));
  };
  const editar = (pid, k, v) => {
    const cur = calc[pid];
    if (!cur.participantes || !["simulable", "simulado", "real"].includes(cur.estado)) return;
    setSimulados((prev) => {
      const real = PARTIDOS.find((x) => x.id === pid).real;
      const r = { ...(prev[pid] || (cur.estado === "real" ? real : {})), participantes: cur.participantes };
      if (v === undefined) delete r[k]; else r[k] = v;
      const g = r.gA !== undefined && r.gB !== undefined && Number(r.gA) !== Number(r.gB);
      if (g || r.gA === undefined || r.gB === undefined) { delete r.etA; delete r.etB; delete r.penA; delete r.penB; }
      else if (r.etA !== undefined && r.etB !== undefined && Number(r.gA) + Number(r.etA) !== Number(r.gB) + Number(r.etB)) { delete r.penA; delete r.penB; }
      return { ...prev, [pid]: r };
    });
  };
  // Volver al estado confirmado: se descarta la edición y reaparece el dato real.
  const desbloquear = (pid) => setDesbloqueados((prev) => ({ ...prev, [pid]: true }));
  const restaurar = (pid) => {
    setSimulados((prev) => { const n = { ...prev }; delete n[pid]; return n; });
    setDesbloqueados((prev) => { const n = { ...prev }; delete n[pid]; return n; });
  };
  const restaurarReales = () => {
    setSimulados((prev) => { const n = { ...prev }; PARTIDOS.filter((p) => p.real).forEach((p) => delete n[p.id]); return n; });
    setDesbloqueados({});
  };
  const hayEdicionReal = PARTIDOS.some((p) => p.real && (simulados[p.id] || desbloqueados[p.id]));
  const quitar = (pid) => setSimulados((prev) => { const n = { ...prev }; delete n[pid]; return n; });
  // Toda la competición: P1 y P2 vuelven a su resultado real y P3 → P4 → P5 se vuelven a simular en orden
  // (con la plaza CONMEBOL elegida). Un partido real solo se simularía si no tuviera participantes válidos.
  const simularTodo = () => {
    const n = {};
    setDesbloqueados({});
    ["P1", "P2", "P3", "P4", "P5"].forEach((pid) => {
      const c = calcularCopa(n, seleccionConmebol)[pid];
      if (c.participantes && (!PARTIDOS.find((x) => x.id === pid).real || c.estado === "invalido")) n[pid] = { ...resolverPartidoCopa(), participantes: c.participantes };
    });
    setSimulados(n);
  };
  const limpiar = () => { setSimulados({}); setDesbloqueados({}); setSeleccionConmebol(PLAZA_CONMEBOL.generico.id); };
  const campeon = calc.P5.estado === "simulado" ? equipoCopa(calc.P5.ganador) : null;
  return (
    <div style={{ minHeight: "100vh", background: c.fondo, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 20px 60px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: c.textoSuave, fontSize: 11, letterSpacing: 3 }}>SIMULADOR COPA INTERCONTINENTAL FIFA 2026</div>
          <a href="#/" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>← Inicio</a>
        </div>
        <h1 style={{ fontFamily: "'Oswald', sans-serif", color: c.texto, fontSize: 28, margin: "8px 0 6px" }}>Copa Intercontinental FIFA 2026</h1>
        <p style={{ color: c.textoSuave, fontSize: 13, lineHeight: 1.6, maxWidth: 700, marginBottom: 16 }}>
          Cinco partidos únicos. Los dos primeros ya se han jugado: sus resultados se pueden editar para ver la repercusión en los partidos siguientes, y se puede volver al resultado confirmado. El Derbi de las Américas, la Copa Challenger y la Final se pueden simular.
        </p>
        {PLAZA_CONMEBOL.estado !== "campeon" && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ color: c.textoSuave, fontSize: 12, marginRight: 8 }}>Plaza CONMEBOL:</label>
            <select data-selector-conmebol value={seleccionConmebol} onChange={(e) => setSeleccionConmebol(e.target.value)}
              style={{ background: c.inputBg, color: c.texto, border: `1px solid ${c.inputBorder}`, borderRadius: 4, padding: "4px 8px", fontSize: 12 }}>
              {opciones.map((o) => <option key={o.id} value={o.id}>{o.pais ? `${o.nombre} (${o.pais})` : o.nombre}</option>)}
            </select>
          </div>
        )}
        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <BarraSimularRestaurar que="toda la competición" onSimular={simularTodo} onRestaurar={limpiar} colores={c} />
          <button onClick={restaurarReales} disabled={!hayEdicionReal} style={{ background: "none", color: hayEdicionReal ? c.textoSuave : "#555", border: `1px solid ${hayEdicionReal ? c.inputBorder : "#3A3A3A"}`, borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 600, cursor: hayEdicionReal ? "pointer" : "not-allowed" }}>↩ Restaurar los reales</button>
        </div>
        {PARTIDOS.map((p) => <PartidoUnicoCard key={p.id} partido={p} calc={calc[p.id]} colores={c} tieneEdicion={!!simulados[p.id]} desbloqueado={!!desbloqueados[p.id]} onDesbloquear={desbloquear} onSimular={simular} onEditar={editar} onQuitar={quitar} onRestaurar={restaurar} />)}
        {campeon && (
          <div data-campeon style={{ marginTop: 10, background: c.inputBg, border: `1px solid ${c.acento}`, borderRadius: 8, padding: "10px 14px", color: c.acento, fontSize: 16, fontWeight: 700, fontFamily: "'Oswald', sans-serif" }}>
            🏆 CAMPEÓN: {textoEquipoCopa(campeon)}
          </div>
        )}
        <footer style={{ borderTop: `1px solid ${c.borde}`, paddingTop: 16, marginTop: 16, color: c.textoSuave, fontSize: 11, lineHeight: 1.6 }}>
          Modo Competición · El motor de partido es aleatorio uniforme, sin ponderar por la fuerza de los equipos.
          {REGLA_DESEMPATE.verificada
            ? `Empate a 90': prórroga de 2×15' y penaltis. Fuente: ${REGLA_DESEMPATE.fuente}.`
            : `Regla de empate (prórroga y penaltis) sin verificar contra el reglamento FIFA; fuente: ${REGLA_DESEMPATE.fuente}.`}
        </footer>
      </div>
    </div>
  );
}

// ============================================================
// SIMULADOR COPA DEL REY 2026/27 (T1: previa real + 1ª eliminatoria · T2: 2ª eliminatoria)
// ============================================================
// Datos en src/data/copaDelRey2026.js (módulo puro). Sin persistencia: estado en memoria.
// El origen real/editado lo lleva useOrigenResultados (una instancia por ronda: previa, 1ª y 2ª
// eliminatoria). Un resultado de partido único guarda los participantes con los que se jugó o
// simuló: si un cambio aguas arriba cambia un participante, el resultado queda OBSOLETO (no se
// borra) y reaparece al restaurar. El sorteo de la 2ª referencia cruces de la 1ª (no equipos),
// como la 1ª referencia eliminatorias de la previa; sorteo real con el patrón sorteoReal/esSorteoReal.
const TEMA_REY = TEMA_NL;
const EQ_REY = Object.fromEntries(EQUIPOS_REY.map((e) => [e.id, e]));
const CAT_REY = Object.fromEntries(CATEGORIAS_REY.map((c) => [c.id, c.nombre]));
const PREVIA_POR_ID_REY = Object.fromEntries(PREVIA_REY.map((p) => [p.id, p]));
const DIA_R2_REY = "Miércoles 2 de diciembre"; // R2_FECHA del módulo (2026-12-02)
const DIAS_REY = { "2026-10-27": "Martes 27 de octubre", "2026-10-29": "Jueves 29 de octubre", "2026-11-03": "Martes 3 de noviembre", "2026-11-04": "Miércoles 4 de noviembre", "2026-11-05": "Jueves 5 de noviembre", "2026-11-10": "Martes 10 de noviembre", "2026-11-12": "Jueves 12 de noviembre", "2026-11-13": "Viernes 13 de noviembre", "2026-11-18": "Miércoles 18 de noviembre" };

function ganadorPreviaRey(p, res) {
  const e = estadoEliminatoria(res);
  return e.fase === "resuelto" ? (e.ganador === "A" ? p.a : p.b) : null;
}
function localReyR1(lado, resPrevia) {
  return lado.equipo ?? ganadorPreviaRey(PREVIA_POR_ID_REY[lado.previa], resPrevia[lado.previa]);
}
const resPreviaRealRey = () => Object.fromEntries(PREVIA_REY.map((p) => [p.id, { ...p.real }]));
// Resultados reales de la 1ª eliminatoria por cruce (clave `local|visitante` con el local real).
const R1_REAL_REY = (() => {
  const resPrevia = resPreviaRealRey(), out = {};
  R1_REY.forEach((c) => {
    const l = localReyR1(c.local, resPrevia), v = c.visitante.equipo;
    const r = R1_RESULTADOS_REAL_REY[`${EQ_REY[l].nombre}|${EQ_REY[v].nombre}`];
    if (r) out[c.id] = { ...r, participantes: [l, v] };
  });
  return out;
})();
const origenR1RealRey = (r) => (estadoPartidoUnico(r).fase === "resuelto" ? "real" : "real-incompleto");

// Por cruce: participantes ([local, visitante] | null), resultado, estado y ganador (id | null).
// Estados: esperando (falta el ganador de la previa) · simulable · resuelto · obsoleto.
function calcularR1Rey(resPrevia, resR1) {
  return R1_REY.map((c) => {
    const local = localReyR1(c.local, resPrevia), visitante = c.visitante.equipo;
    const participantes = local ? [local, visitante] : null;
    const guardado = resR1[c.id] || null;
    let estado = "esperando", ganador = null;
    if (participantes) {
      if (guardado && (guardado.participantes[0] !== local || guardado.participantes[1] !== visitante)) estado = "obsoleto";
      else {
        const e = estadoPartidoUnico(guardado);
        estado = e.fase === "resuelto" ? "resuelto" : "simulable";
        if (e.fase === "resuelto") ganador = e.ganador === "A" ? local : visitante;
      }
    }
    return { cruce: c, participantes, local, visitante, resultado: guardado, estado, ganador };
  });
}

function resumenReyR1(r) {
  const e = estadoPartidoUnico(r);
  let t = `${r.gA} - ${r.gB}`;
  if (e.empate && r.etA !== undefined) t += ` · prórroga ${r.etA} - ${r.etB}`;
  if (e.etTied && r.penA !== undefined) t += ` · penaltis ${r.penA} - ${r.penB}`;
  return t;
}

// ---- 2ª eliminatoria (T2) ----
// Rango de categoría para el sorteo y la localía (0 = Primera; mayor = inferior). La Copa Federación cuenta
// como Segunda Federación (CATEGORIA_SORTEO, art. 9; decisión de Carlos, 15/11).
const RANGO_REY = Object.fromEntries(EQUIPOS_REY.map((e) => [e.id, CATEGORIAS_REY.findIndex((c) => c.id === (CATEGORIA_SORTEO_REY[e.categoria] ?? e.categoria))]));

// Sorteo SIMULADO de la 2ª eliminatoria (art. 10.C: inferior contra superior hasta donde sea posible). Sin grupos
// geográficos: la RFEF no los ha publicado para 2026/27 y los 4 grupos de la 1ª dan 14/15/15/12 clasificados (impares,
// no se pueden emparejar dentro del grupo); decisión de Carlos, 15/11. Interpretación «C» (decisión de Carlos, 15/11):
// 1) los 56 se ordenan por categoría (al azar dentro de cada una) y se empareja el más bajo con el más alto, el segundo
// más bajo con el segundo más alto, etc.; 2) cada cruce que haya quedado entre dos equipos de la misma categoría
// intercambia rival con el cruce más cercano (en ese orden) que no tenga ningún equipo de esa categoría, de modo que
// los dos cruces nuevos son entre categorías distintas. Con ninguna categoría por encima de 28 equipos siempre se
// llega a 0 cruces de la misma categoría; si no, quedan los inevitables.
// Necesita los 56 clasificados: devuelve null si falta alguno. a = primera bola: el de categoría inferior;
// con la misma categoría (solo si es inevitable), al azar.
function sortearR2Rey(calcR1) {
  if (calcR1.some((x) => !x.ganador)) return null;
  const rango = (t) => RANGO_REY[t.eq];
  const orden = shuffleCopy(calcR1.map((x) => ({ slot: x.cruce.id, eq: x.ganador }))).sort((p, q) => rango(p) - rango(q));
  const n = orden.length;
  const pares = Array.from({ length: n / 2 }, (_, i) => [orden[n - 1 - i], orden[i]]); // [inferior, superior]
  for (let i = 0; i < pares.length; i++) {
    if (rango(pares[i][0]) !== rango(pares[i][1])) continue;
    const k = rango(pares[i][0]);
    const cand = pares.map((_, j) => j).filter((j) => j !== i && rango(pares[j][0]) !== k && rango(pares[j][1]) !== k)
      .sort((x, y) => Math.abs(x - i) - Math.abs(y - i));
    if (!cand.length) continue;
    const j = cand[0], [x, y] = pares[i], [u, v] = pares[j];
    pares[i] = [x, v]; pares[j] = [y, u]; // dos cruces nuevos, los dos entre categorías distintas
  }
  return pares.map(([p, q], i) => {
    const [inf, sup] = rango(p) >= rango(q) ? [p, q] : [q, p];
    const [a, b] = rango(inf) === rango(sup) && Math.random() < 0.5 ? [sup, inf] : [inf, sup];
    return { id: `R2-${String(i + 1).padStart(2, "0")}`, a: a.slot, b: b.slot };
  });
}

// Por cruce de la 2ª: los equipos son los ganadores de los cruces a/b de la 1ª. Local (art. 10.C): el de categoría
// inferior; con la misma, el de la primera bola (a). Mismos estados que calcularR1Rey.
function calcularR2Rey(calcR1, sorteo, resR2) {
  if (!sorteo) return [];
  const ganadorR1 = Object.fromEntries(calcR1.map((x) => [x.cruce.id, x.ganador]));
  return sorteo.map((c) => {
    const ea = ganadorR1[c.a], eb = ganadorR1[c.b];
    const participantes = ea && eb ? (RANGO_REY[eb] > RANGO_REY[ea] ? [eb, ea] : [ea, eb]) : null;
    const guardado = resR2[c.id] || null;
    let estado = "esperando", ganador = null;
    if (participantes) {
      if (guardado && (guardado.participantes[0] !== participantes[0] || guardado.participantes[1] !== participantes[1])) estado = "obsoleto";
      else {
        const e = estadoPartidoUnico(guardado);
        estado = e.fase === "resuelto" ? "resuelto" : "simulable";
        if (e.fase === "resuelto") ganador = e.ganador === "A" ? participantes[0] : participantes[1];
      }
    }
    return { cruce: c, participantes, local: participantes?.[0] ?? null, visitante: participantes?.[1] ?? null, resultado: guardado, estado, ganador, lados: [ea ?? null, eb ?? null] };
  });
}

// Resultados reales de la 2ª eliminatoria por cruce, sobre el sorteo real y los ganadores reales de la 1ª.
const R2_REAL_REY = (() => {
  const out = {};
  if (!R2_SORTEO_REAL_REY) return out;
  calcularR2Rey(calcularR1Rey(resPreviaRealRey(), R1_REAL_REY), R2_SORTEO_REAL_REY, {}).forEach((x) => {
    if (!x.participantes) return;
    const r = R2_RESULTADOS_REAL_REY[`${EQ_REY[x.participantes[0]].nombre}|${EQ_REY[x.participantes[1]].nombre}`];
    if (r) out[x.cruce.id] = { ...r, participantes: x.participantes };
  });
  return out;
})();
const origenesRealesRey = (real) => Object.fromEntries(Object.entries(real).map(([id, r]) => [id, origenR1RealRey(r)]));

// Acciones de una ronda a partido único (1ª o 2ª eliminatoria): el mismo comportamiento en las dos.
function accionesPartidoUnicoRey(porId, setRes, o, real) {
  const simular = (id) => {
    const x = porId[id];
    if (!x || !x.participantes) return;
    setRes((p) => ({ ...p, [id]: { ...generarFinalAleatoria(), participantes: x.participantes } }));
    o.marcarEditado(id);
  };
  const editar = (id, k, v) => {
    const x = porId[id];
    if (!x || !x.participantes || x.estado === "esperando") return;
    setRes((prev) => {
      const base = x.estado === "obsoleto" ? {} : (prev[id] || {});
      const r = { ...base, participantes: x.participantes };
      if (v === undefined) delete r[k]; else r[k] = v;
      const g = r.gA !== undefined && r.gB !== undefined && Number(r.gA) !== Number(r.gB);
      if (g || r.gA === undefined || r.gB === undefined) { delete r.etA; delete r.etB; delete r.penA; delete r.penB; }
      else if (r.etA !== undefined && r.etB !== undefined && Number(r.gA) + Number(r.etA) !== Number(r.gB) + Number(r.etB)) { delete r.penA; delete r.penB; }
      return { ...prev, [id]: r };
    });
    o.marcarEditado(id);
  };
  const quitar = (id) => setRes((p) => { const n = { ...p }; delete n[id]; return n; });
  const restaurar = (id) => {
    if (!(id in real)) return;
    setRes((p) => ({ ...p, [id]: real[id] }));
    o.restaurar(id, origenR1RealRey(real[id]));
  };
  return { simular, editar, quitar, restaurar };
}
const pendienteRey = (x) => x.participantes && (x.estado === "simulable" || x.estado === "obsoleto");
// Al simular una ronda se vuelve a simular todo lo que tiene participantes salvo un resultado real vigente
// (origen "real" y resuelto): lo pendiente, lo obsoleto, lo ya simulado y lo editado.
const aSimularRey = (o) => (x) => x.participantes && (x.estado !== "resuelto" || o.origen[x.cruce.id] !== "real");

// ---- Dieciseisavos a final (T3) ----
// Slots: cada lado de un cruce es el id de un cruce de la ronda anterior ("R2-05") o, en dieciseisavos, "EQ:<id>" para los
// de la Supercopa. Con ello un cambio aguas arriba cambia los equipos del cruce y deja su resultado OBSOLETO, igual que en la 2ª.
const SUPERCOPA_SET_REY = new Set(SUPERCOPA_IDS_REY);
const FINAL_SORTEO_REY = [{ id: "F-01", a: "SF-01", b: "SF-02" }];
const ganadorDeRey = (calcPrev) => {
  const m = Object.fromEntries(calcPrev.map((x) => [x.cruce.id, x.ganador]));
  return (slot) => (slot.startsWith("EQ:") ? slot.slice(3) : m[slot] ?? null);
};
// Restricción UEFA (decisión de Carlos, 19/11; solo dieciseisavos): un equipo de Conference no se cruza con uno de Champions
// ni de Europa League.
const prohibidoUefaRey = (x, y) => {
  const a = EUROPA_REY_DATOS[x], b = EUROPA_REY_DATOS[y];
  return !!a && !!b && ((a === "UECL" && b !== "UECL") || (b === "UECL" && a !== "UECL"));
};
// Opción C (ver sortearR2Rey) sobre una lista de {slot, eq}: devuelve pares [inferior, superior].
function emparejarOpcionCRey(items) {
  const rango = (t) => RANGO_REY[t.eq];
  const orden = shuffleCopy(items).sort((p, q) => rango(p) - rango(q));
  const n = orden.length;
  const pares = Array.from({ length: n / 2 }, (_, i) => [orden[n - 1 - i], orden[i]]);
  for (let i = 0; i < pares.length; i++) {
    if (rango(pares[i][0]) !== rango(pares[i][1])) continue;
    const k = rango(pares[i][0]);
    const cand = pares.map((_, j) => j).filter((j) => j !== i && rango(pares[j][0]) !== k && rango(pares[j][1]) !== k)
      .sort((x, y) => Math.abs(x - i) - Math.abs(y - i));
    if (!cand.length) continue;
    const j = cand[0], [x, y] = pares[i], [u, v] = pares[j];
    pares[i] = [x, v]; pares[j] = [y, u];
  }
  return pares;
}
// Intercambia rival con el cruce más cercano para deshacer los cruces prohibidos, sin crear cruces de la misma categoría que no
// existieran. Si no hay intercambio posible, el cruce queda (inevitable) y la tarjeta lo rotula.
function corregirUefaRey(pares) {
  const mal = (p) => prohibidoUefaRey(p[0].eq, p[1].eq);
  const igual = (p) => (RANGO_REY[p[0].eq] === RANGO_REY[p[1].eq] ? 1 : 0);
  for (let i = 0; i < pares.length; i++) {
    if (!mal(pares[i])) continue;
    let mejor = null;
    for (let j = 0; j < pares.length; j++) {
      if (j === i) continue;
      for (const ki of [0, 1]) for (const kj of [0, 1]) {
        const ni = [...pares[i]], nj = [...pares[j]];
        ni[ki] = pares[j][kj]; nj[kj] = pares[i][ki];
        if (mal(ni) || mal(nj)) continue;
        const coste = igual(ni) + igual(nj) - igual(pares[i]) - igual(pares[j]);
        const dist = Math.abs(j - i);
        if (!mejor || coste < mejor.coste || (coste === mejor.coste && dist < mejor.dist)) mejor = { j, ni, nj, coste, dist };
      }
    }
    if (mejor) { pares[i] = mejor.ni; pares[mejor.j] = mejor.nj; }
  }
  return pares;
}
// Sorteo SIMULADO de dieciseisavos, octavos y cuartos: los de la Supercopa que sigan vivos contra los supervivientes de menor
// categoría (art. 10; solo en dieciseisavos y octavos); el resto, inferior contra superior (opción C). Con `uefa`, sin cruces
// Conference–Champions/Europa League si se puede evitar. a = primera bola = el de categoría inferior (al azar si es la misma).
function sortearConSupercopaRey(items, { supercopa, uefa, prefijo }) {
  if (items.some((t) => !t.eq)) return null;
  const S = supercopa ? shuffleCopy(items.filter((t) => SUPERCOPA_SET_REY.has(t.eq))) : [];
  const cand = shuffleCopy(items.filter((t) => !S.includes(t))).sort((p, q) => RANGO_REY[q.eq] - RANGO_REY[p.eq]);
  const pares = S.map((sup) => {
    const idx = cand.findIndex((t) => !(uefa && prohibidoUefaRey(sup.eq, t.eq)));
    return [cand.splice(idx < 0 ? 0 : idx, 1)[0], sup];
  });
  let resto = emparejarOpcionCRey(cand);
  if (uefa) resto = corregirUefaRey(resto);
  return shuffleCopy([...pares, ...resto]).map(([p, q], i) => {
    const [inf, sup] = RANGO_REY[p.eq] >= RANGO_REY[q.eq] ? [p, q] : [q, p];
    const [a, b] = RANGO_REY[inf.eq] === RANGO_REY[sup.eq] && Math.random() < 0.5 ? [sup, inf] : [inf, sup];
    return { id: `${prefijo}-${String(i + 1).padStart(2, "0")}`, a: a.slot, b: b.slot };
  });
}
const RONDAS_SORTEO_N_REY = { R3: 28, R4: 16, R5: 8, SF: 4 };
// Sorteo simulado de la ronda `k` a partir del cálculo de la anterior; null si falta algún clasificado.
function sortearRondaRey(k, calcPrev) {
  if (calcPrev.length !== RONDAS_SORTEO_N_REY[k] || calcPrev.some((x) => !x.ganador)) return null;
  const items = calcPrev.map((x) => ({ slot: x.cruce.id, eq: x.ganador }));
  if (k === "R3") return sortearConSupercopaRey([...items, ...SUPERCOPA_IDS_REY.map((id) => ({ slot: `EQ:${id}`, eq: id }))], { supercopa: true, uefa: true, prefijo: "R3" });
  if (k === "R4") return sortearConSupercopaRey(items, { supercopa: true, uefa: false, prefijo: "R4" });
  if (k === "R5") return sortearConSupercopaRey(items, { supercopa: false, uefa: false, prefijo: "R5" });
  const b = shuffleCopy(items); // semifinales: sorteo puro, ida en casa de la primera bola (🔴 supuesto)
  return [{ id: "SF-01", a: b[0].slot, b: b[1].slot }, { id: "SF-02", a: b[2].slot, b: b[3].slot }];
}
// modo: "unico" (partido único, local el de categoría inferior), "doble" (semifinales: ida en casa de a) o "final" (sin local).
function calcularRondaRey(ganadorDe, sorteo, res, modo) {
  if (!sorteo) return [];
  return sorteo.map((c) => {
    const ea = ganadorDe(c.a), eb = ganadorDe(c.b);
    const participantes = ea && eb ? (modo === "unico" && RANGO_REY[eb] > RANGO_REY[ea] ? [eb, ea] : [ea, eb]) : null;
    const guardado = res[c.id] || null;
    let estado = "esperando", ganador = null;
    if (participantes) {
      if (guardado && (guardado.participantes?.[0] !== participantes[0] || guardado.participantes?.[1] !== participantes[1])) estado = "obsoleto";
      else {
        const e = modo === "doble" ? estadoEliminatoria(guardado) : estadoPartidoUnico(guardado);
        estado = e.fase === "resuelto" ? "resuelto" : "simulable";
        if (e.fase === "resuelto") ganador = e.ganador === "A" ? participantes[0] : participantes[1];
      }
    }
    return { cruce: c, participantes, local: participantes?.[0] ?? null, visitante: participantes?.[1] ?? null, resultado: guardado, estado, ganador, lados: [ea ?? null, eb ?? null] };
  });
}
// Resultados reales de una ronda sobre su sorteo real (hoy ninguno: todos los sorteos reales son null).
function realRondaRey(calcPrev, sorteoReal, resultados) {
  if (!sorteoReal) return {};
  const out = {};
  calcularRondaRey(ganadorDeRey(calcPrev), sorteoReal, {}, "unico").forEach((x) => {
    if (!x.participantes) return;
    const r = resultados[`${EQ_REY[x.participantes[0]].nombre}|${EQ_REY[x.participantes[1]].nombre}`];
    if (r) out[x.cruce.id] = { ...r, participantes: x.participantes };
  });
  return out;
}
const T3_REAL_REY = (() => {
  const c1 = calcularR1Rey(resPreviaRealRey(), R1_REAL_REY);
  const c2 = calcularR2Rey(c1, R2_SORTEO_REAL_REY, R2_REAL_REY);
  const r3 = realRondaRey(c2, R3_SORTEO_REAL_REY, R3_RESULTADOS_REAL_REY);
  const c3 = calcularRondaRey(ganadorDeRey(c2), R3_SORTEO_REAL_REY, r3, "unico");
  const r4 = realRondaRey(c3, R4_SORTEO_REAL_REY, R4_RESULTADOS_REAL_REY);
  const c4 = calcularRondaRey(ganadorDeRey(c3), R4_SORTEO_REAL_REY, r4, "unico");
  const r5 = realRondaRey(c4, R5_SORTEO_REAL_REY, R5_RESULTADOS_REAL_REY);
  return { R3: r3, R4: r4, R5: r5 };
})();
// Una ronda de T3: sorteo, resultados y origen. `real` = resultados reales precargados (vacío hoy).
function useRondaRey(sorteoReal, real) {
  const [sorteo, setSorteo] = useState(sorteoReal);
  const [res, setRes] = useState(() => ({ ...real }));
  const o = useOrigenResultados();
  const iniciado = useRef(false);
  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    o.marcarOrigen(origenesRealesRey(real));
  }, []);
  return { sorteo, setSorteo, res, setRes, o, sorteoReal, real };
}

function useCopaDelRey() {
  const [resPrevia, setResPrevia] = useState(resPreviaRealRey);
  const [resR1, setResR1] = useState(() => ({ ...R1_REAL_REY }));
  const [sorteoR2, setSorteoR2] = useState(R2_SORTEO_REAL_REY);
  const [resR2, setResR2] = useState(() => ({ ...R2_REAL_REY }));
  const oP = useOrigenResultados();
  const oR = useOrigenResultados();
  const oR2 = useOrigenResultados();
  const iniciado = useRef(false);
  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    oP.marcarOrigen(Object.fromEntries(PREVIA_REY.map((p) => [p.id, estadoOrigenReal(p.real)])));
    oR.marcarOrigen(origenesRealesRey(R1_REAL_REY));
    oR2.marcarOrigen(origenesRealesRey(R2_REAL_REY));
  }, []);

  const calc = useMemo(() => calcularR1Rey(resPrevia, resR1), [resPrevia, resR1]);
  const porId = useMemo(() => Object.fromEntries(calc.map((x) => [x.cruce.id, x])), [calc]);
  const calc2 = useMemo(() => calcularR2Rey(calc, sorteoR2, resR2), [calc, sorteoR2, resR2]);
  const porId2 = useMemo(() => Object.fromEntries(calc2.map((x) => [x.cruce.id, x])), [calc2]);

  // Dieciseisavos a final (T3): una ronda por useRondaRey; cada una se calcula sobre los ganadores de la anterior.
  const k3 = useRondaRey(R3_SORTEO_REAL_REY, T3_REAL_REY.R3);
  const k4 = useRondaRey(R4_SORTEO_REAL_REY, T3_REAL_REY.R4);
  const k5 = useRondaRey(R5_SORTEO_REAL_REY, T3_REAL_REY.R5);
  const kS = useRondaRey(SF_SORTEO_REAL_REY, {});
  const kF = useRondaRey(null, {});
  const calc3 = useMemo(() => calcularRondaRey(ganadorDeRey(calc2), k3.sorteo, k3.res, "unico"), [calc2, k3.sorteo, k3.res]);
  const calc4 = useMemo(() => calcularRondaRey(ganadorDeRey(calc3), k4.sorteo, k4.res, "unico"), [calc3, k4.sorteo, k4.res]);
  const calc5 = useMemo(() => calcularRondaRey(ganadorDeRey(calc4), k5.sorteo, k5.res, "unico"), [calc4, k5.sorteo, k5.res]);
  const calcS = useMemo(() => calcularRondaRey(ganadorDeRey(calc5), kS.sorteo, kS.res, "doble"), [calc5, kS.sorteo, kS.res]);
  const calcF = useMemo(() => calcularRondaRey(ganadorDeRey(calcS), FINAL_SORTEO_REY, kF.res, "final"), [calcS, kF.res]);
  const porIdDe = (calcX) => Object.fromEntries(calcX.map((x) => [x.cruce.id, x]));
  const acc3 = accionesPartidoUnicoRey(porIdDe(calc3), k3.setRes, k3.o, k3.real);
  const acc4 = accionesPartidoUnicoRey(porIdDe(calc4), k4.setRes, k4.o, k4.real);
  const acc5 = accionesPartidoUnicoRey(porIdDe(calc5), k5.setRes, k5.o, k5.real);
  const accF = accionesPartidoUnicoRey(porIdDe(calcF), kF.setRes, kF.o, kF.real);

  // Previa (doble partido): mismo patrón que las rondas previas UEFA.
  const changePrevia = (id, field, value) => {
    const nuevo = { ...resPrevia[id], [field]: value };
    setResPrevia((p) => ({ ...p, [id]: nuevo }));
    oP.marcarEditado(id); oP.revisarCompletado(id, nuevo);
  };
  const resetPrevia = (id) => setResPrevia((p) => { const n = { ...p }; delete n[id]; return n; });
  const restaurarPrevia = (id) => { setResPrevia((p) => ({ ...p, [id]: { ...PREVIA_POR_ID_REY[id].real } })); oP.restaurar(id, estadoOrigenReal(PREVIA_POR_ID_REY[id].real)); };

  // 1ª y 2ª eliminatoria (partido único).
  const { simular, editar, quitar, restaurar } = accionesPartidoUnicoRey(porId, setResR1, oR, R1_REAL_REY);
  const r2 = accionesPartidoUnicoRey(porId2, setResR2, oR2, R2_REAL_REY);

  // Sorteo de la 2ª: un sorteo nuevo reutiliza los ids R2-01… con otros equipos, así que empieza sin resultados
  // (mismo criterio que los sorteos de las rondas UEFA). Real: patrón sorteoReal / esSorteoReal / restaurar.
  const sortearR2 = () => {
    const s = sortearR2Rey(calc);
    if (!s) return;
    setSorteoR2(s); setResR2({}); oR2.reiniciar();
  };
  const esSorteoRealR2 = R2_SORTEO_REAL_REY ? sorteoR2 === R2_SORTEO_REAL_REY : false;
  const restaurarSorteoR2 = () => {
    if (!R2_SORTEO_REAL_REY) return;
    setSorteoR2(R2_SORTEO_REAL_REY); setResR2({ ...R2_REAL_REY });
    oR2.reiniciar(); oR2.marcarOrigen(origenesRealesRey(R2_REAL_REY));
  };

  // "Simular todo" rellena lo pendiente y lo obsoleto; no toca lo resuelto (real, editado o ya simulado) ni lo bloqueado.
  // Por eliminatoria: la 1ª solo simula sus cruces; la 2ª sortea si aún no hay sorteo (con la 1ª completa) y simula
  // sus cruces. El general lo hace en cadena: 1ª eliminatoria → sorteo de la 2ª si no hay → 2ª eliminatoria.
  const rellenarR1 = (base) => {
    const n = { ...base };
    const ids = calc.filter(aSimularRey(oR)).map((x) => x.cruce.id);
    ids.forEach((id) => { n[id] = { ...generarFinalAleatoria(), participantes: porId[id].participantes }; });
    return { n, ids };
  };
  const rellenarR2 = (calcR1) => {
    let sorteo = sorteoR2, n = { ...resR2 };
    const sorteoNuevo = !sorteo ? sortearR2Rey(calcR1) : null;
    if (sorteoNuevo) { sorteo = sorteoNuevo; n = {}; }
    const ids = [];
    calcularR2Rey(calcR1, sorteo, n).filter(sorteoNuevo ? pendienteRey : aSimularRey(oR2)).forEach((x) => {
      n[x.cruce.id] = { ...generarFinalAleatoria(), participantes: x.participantes };
      ids.push(x.cruce.id);
    });
    return { n, ids, sorteoNuevo };
  };
  const aplicarR2 = ({ n, ids, sorteoNuevo }) => {
    if (sorteoNuevo) { setSorteoR2(sorteoNuevo); oR2.reiniciar(); }
    setResR2(n);
    ids.forEach((id) => oR2.marcarEditado(id));
  };
  const simularR1Todo = () => {
    const r1 = rellenarR1(resR1);
    setResR1(r1.n);
    r1.ids.forEach((id) => oR.marcarEditado(id));
  };
  const simularR2Todo = () => {
    if (!sorteoR2 && calc.some((x) => !x.ganador)) return;
    aplicarR2(rellenarR2(calc));
  };
  // Restaurar una fase: sus datos reales (sorteo y resultados) y nada simulado ni editado.
  const restaurarPreviaTodo = () => { setResPrevia(resPreviaRealRey()); oP.restaurarTodos(Object.fromEntries(PREVIA_REY.map((p) => [p.id, estadoOrigenReal(p.real)]))); };
  const restaurarR1 = () => { setResR1({ ...R1_REAL_REY }); oR.reiniciar(); oR.marcarOrigen(origenesRealesRey(R1_REAL_REY)); };
  const restaurarR2 = () => { setSorteoR2(R2_SORTEO_REAL_REY); setResR2({ ...R2_REAL_REY }); oR2.reiniciar(); oR2.marcarOrigen(origenesRealesRey(R2_REAL_REY)); };
  // Semifinales (doble partido): mismo patrón que la previa (TieCard), con los participantes guardados para detectar OBSOLETO.
  const porIdS = porIdDe(calcS);
  const accS = {
    change: (id, field, value) => {
      const x = porIdS[id];
      if (!x || !x.participantes || x.estado === "esperando") return;
      kS.setRes((prev) => {
        const r = { ...(x.estado === "obsoleto" ? {} : prev[id] || {}), participantes: x.participantes };
        if (value === undefined) delete r[field]; else r[field] = value;
        return { ...prev, [id]: r };
      });
      kS.o.marcarEditado(id);
    },
    reset: (id) => kS.setRes((p) => { const n = { ...p }; delete n[id]; return n; }),
    simular: (id) => {
      const x = porIdS[id];
      if (!x || !x.participantes) return;
      kS.setRes((p) => ({ ...p, [id]: { ...generarResultadoAleatorio(), participantes: x.participantes } }));
      kS.o.marcarEditado(id);
    },
  };

  // Sorteo / simulación por ronda. Sorteo nuevo = ids nuevos sin resultados (mismo criterio que la 2ª). "Simular" rellena lo
  // pendiente y lo obsoleto; sortea antes si aún no hay sorteo y la ronda anterior está completa. La final no se sortea.
  const rellenarRonda = (k, calcPrev, kk, modo, resBase) => {
    let sorteo = k === "F" ? FINAL_SORTEO_REY : kk.sorteo, n = { ...(resBase ?? kk.res) }, sorteoNuevo = null;
    if (!sorteo) {
      sorteoNuevo = sortearRondaRey(k, calcPrev);
      if (sorteoNuevo) { sorteo = sorteoNuevo; n = {}; }
    }
    const ids = [];
    if (sorteo) {
      calcularRondaRey(ganadorDeRey(calcPrev), sorteo, n, modo).filter(sorteoNuevo ? pendienteRey : aSimularRey(kk.o)).forEach((x) => {
        n[x.cruce.id] = { ...(modo === "doble" ? generarResultadoAleatorio() : generarFinalAleatoria()), participantes: x.participantes };
        ids.push(x.cruce.id);
      });
    }
    return { n, ids, sorteoNuevo, sorteo };
  };
  const aplicarRonda = (kk, r) => {
    if (r.sorteoNuevo) { kk.setSorteo(r.sorteoNuevo); kk.o.reiniciar(); }
    kk.setRes(r.n);
    r.ids.forEach((id) => kk.o.marcarEditado(id));
  };
  const CADENA = [["R3", k3, "unico"], ["R4", k4, "unico"], ["R5", k5, "unico"], ["SF", kS, "doble"], ["F", kF, "final"]];
  const calcPrevDe = { R3: calc2, R4: calc3, R5: calc4, SF: calc5, F: calcS };
  const sortearRonda = (k) => {
    const kk = CADENA.find((c) => c[0] === k)[1];
    const s = sortearRondaRey(k, calcPrevDe[k]);
    if (!s) return;
    kk.setSorteo(s); kk.setRes({}); kk.o.reiniciar();
  };
  const simularRonda = (k) => {
    const [, kk, modo] = CADENA.find((c) => c[0] === k);
    aplicarRonda(kk, rellenarRonda(k, calcPrevDe[k], kk, modo));
  };
  const restaurarSorteoRonda = (k) => {
    const kk = CADENA.find((c) => c[0] === k)[1];
    if (!kk.sorteoReal) return;
    kk.setSorteo(kk.sorteoReal); kk.setRes({ ...kk.real });
    kk.o.reiniciar(); kk.o.marcarOrigen(origenesRealesRey(kk.real));
  };
  const restaurarRonda = (k) => {
    const kk = CADENA.find((c) => c[0] === k)[1];
    kk.setSorteo(kk.sorteoReal); kk.setRes({ ...kk.real }); kk.o.reiniciar(); kk.o.marcarOrigen(origenesRealesRey(kk.real));
  };
  const limpiar = () => { CADENA.forEach(([k]) => restaurarRonda(k)); restaurarPreviaTodo(); restaurarR1(); restaurarR2(); };
  // Toda la competición: se restaura y, ronda a ronda, se simula lo pendiente (sorteando cuando aún no hay sorteo).
  const nCruces = { R3: 16, R4: 8, R5: 4, SF: 2, F: 1 };
  const rondaCompleta = (calcX, n) => calcX.length === n && calcX.every((x) => x.estado === "resuelto");
  const calcDe = { R3: calc3, R4: calc4, R5: calc5, SF: calcS, F: calcF };
  const iniciarCadena = useSimularEnCadena(() => {
    if (!rondaCompleta(calc, R1_REY.length)) { simularR1Todo(); return true; }
    if (!rondaCompleta(calc2, 28)) { simularR2Todo(); return true; }
    const k = ["R3", "R4", "R5", "SF", "F"].find((x) => !rondaCompleta(calcDe[x], nCruces[x]));
    if (!k) return false;
    simularRonda(k);
    return true;
  });
  const simularTodo = () => { limpiar(); iniciarCadena(); };
  return { resPrevia, calc, porId, oP, oR, changePrevia, resetPrevia, restaurarPrevia, simular, editar, quitar, restaurar, simularTodo, simularR1Todo, simularR2Todo, limpiar,
    restaurarPreviaTodo, restaurarR1, restaurarR2,
    sorteoR2, calc2, oR2, r2, sortearR2, esSorteoRealR2, restaurarSorteoR2,
    t3: {
      R3: { calc: calc3, kk: k3, acc: acc3, prev: calc2 }, R4: { calc: calc4, kk: k4, acc: acc4, prev: calc3 }, R5: { calc: calc5, kk: k5, acc: acc5, prev: calc4 },
      SF: { calc: calcS, kk: kS, acc: accS, prev: calc5 }, F: { calc: calcF, kk: kF, acc: accF, prev: calcS },
      sortear: sortearRonda, simular: simularRonda, restaurarSorteo: restaurarSorteoRonda, restaurar: restaurarRonda,
    } };
}

// ronda: "R1" (1ª eliminatoria, por defecto) o "R2" (2ª). En la 2ª, sin participantes, los lados van en el orden
// de extracción (a, b) y el que falta se muestra como "Ganador R1-xx".
function CruceReyCard({ x, colores, origen, bloqueado, onSimular, onEditar, onQuitar, onRestaurar, onDesbloquear, ronda = "R1" }) {
  const { cruce, participantes, resultado, estado, ganador } = x;
  const esR2 = ronda !== "R1"; // rondas con lados que referencian cruces de la anterior (2ª en adelante)
  const PREV = { R2: "1ª eliminatoria", R3: "2ª eliminatoria", R4: "dieciseisavos", R5: "octavos", F: "semifinales" }[ronda];
  const DESTINO = { R1: "la 2ª eliminatoria", R2: "dieciseisavos", R3: "octavos", R4: "cuartos", R5: "semifinales" }[ronda];
  const refSlot = (sl) => (sl.startsWith("EQ:") ? "Supercopa" : sl);
  const nombre = (id) => EQ_REY[id].nombre;
  const nombreLado = (eq, ref) => (eq ? nombre(eq) : `Ganador ${ref}`);
  const catLado = (eq) => (eq ? CAT_REY[EQ_REY[eq].categoria] + (SUPERCOPA_SET_REY.has(eq) ? " · Supercopa" : "") : "Por decidir");
  const nombreLocal = participantes ? nombre(participantes[0]) : esR2 ? nombreLado(x.lados[0], cruce.a) : `Ganador ${cruce.local.previa}`;
  const nombreVisit = esR2 ? (participantes ? nombre(participantes[1]) : nombreLado(x.lados[1], cruce.b)) : nombre(cruce.visitante.equipo);
  const catLocal = participantes ? catLado(participantes[0]) : esR2 ? catLado(x.lados[0]) : CAT_REY.previa;
  const catVisit = esR2 ? (participantes ? catLado(participantes[1]) : catLado(x.lados[1])) : CAT_REY[EQ_REY[cruce.visitante.equipo].categoria];
  const est = estadoPartidoUnico(estado === "obsoleto" ? null : resultado);
  const hayBaseReal = origen === "real" || origen === "editado" || origen === "real-incompleto";
  const color = estado === "obsoleto" ? colores.alerta : estado === "resuelto" ? colores.acento : colores.textoSuave;
  const distintivo = estado === "obsoleto" ? "OBSOLETO" : origen === "editado" ? "EDITADO" : origen === "real" || origen === "real-incompleto" ? "REAL" : estado === "resuelto" ? "SIMULADO" : estado === "obsoleto" ? "OBSOLETO" : "PENDIENTE";
  const inputStyle = { width: 38, background: colores.inputBg, border: `1px solid ${colores.inputBorder}`, borderRadius: 4, color: colores.acento, padding: "3px 4px", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, textAlign: "center" };
  const campo = (k) => (
    <input type="number" min="0" data-campo={k} value={estado === "obsoleto" ? "" : (resultado?.[k] ?? "")} style={inputStyle}
      onChange={(e) => { const v = validar(e.target.value); if (v !== "INVALIDO") onEditar(cruce.id, k, v); }} />
  );
  const btnSec = { background: "none", border: `1px solid ${colores.inputBorder}`, color: colores.textoSuave, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" };
  const penIgual = resultado && estado !== "obsoleto" && resultado.penA !== undefined && resultado.penB !== undefined && Number(resultado.penA) === Number(resultado.penB);
  return (
    <div data-cruce={cruce.id} data-estado={estado} data-origen={distintivo} style={{ background: colores.tarjeta, border: `1px solid ${estado === "obsoleto" ? colores.alerta : colores.borde}`, borderRadius: 8, padding: "10px 14px", marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.acento, border: `1px solid ${colores.borde}`, borderRadius: 4, padding: "2px 6px" }}>{esR2 ? `${cruce.id} · ${refSlot(cruce.a)} / ${refSlot(cruce.b)}` : `${cruce.hora} · G${cruce.grupo}`}</span>
        <span style={{ color: colores.textoSuave, fontSize: 11 }}>{catLocal} vs {catVisit}</span>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color, border: `1px solid ${color}`, borderRadius: 4, padding: "2px 6px", marginLeft: "auto" }}>{distintivo}</span>
      </div>
      <div style={{ color: colores.texto, fontSize: 14 }}>
        <strong>{nombreLocal}</strong> <span style={{ color: colores.textoSuave }}>vs</span> {nombreVisit}
        {!esR2 && cruce.local.previa && participantes && <span style={{ color: colores.textoSuave, fontSize: 11 }}> · local: ganador de la previa</span>}
      </div>
      {estado === "esperando" && <div style={{ color: colores.alerta, fontSize: 12, fontStyle: "italic", marginTop: 6 }}>{esR2 ? `Esperando el ganador de ${[!x.lados[0] && cruce.a, !x.lados[1] && cruce.b].filter(Boolean).join(" y ")} (${PREV})` : `Esperando el ganador de la eliminatoria previa ${cruce.local.previa}`}</div>}
      {estado === "obsoleto" && <div style={{ color: colores.alerta, fontSize: 12, marginTop: 6 }}>{esR2
        ? (hayBaseReal ? `Resultado obsoleto: un equipo ya no es el ganador real de su cruce de la ${PREV}. Restaura la ${PREV} o vuelve a simular` : `Resultado obsoleto: ha cambiado un ganador de la ${PREV}. Deshaz ese cambio para recuperarlo o vuelve a simular`)
        : (hayBaseReal ? "Resultado obsoleto: el local ya no es el de la previa real. Restaura la previa o vuelve a simular" : "Resultado obsoleto: el local ha cambiado. Vuelve a simular")}</div>}
      {bloqueado && estado !== "obsoleto" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: "#5BBB7B", border: "1px solid #5BBB7B", borderRadius: 999, padding: "2px 8px" }}>✓ Confirmado</span>
          <span data-marcador style={{ color: colores.textoSuave, fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>{resumenReyR1(resultado)}</span>
          <button data-accion="modificar" onClick={() => onDesbloquear(cruce.id)} style={{ ...btnSec, marginLeft: "auto" }}>✏️ Modificar</button>
        </div>
      )}
      {!bloqueado && estado !== "esperando" && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          {origen === "editado" && <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: 1, color: colores.alerta, border: `1px solid ${colores.alerta}`, borderRadius: 999, padding: "2px 8px" }}>✎ Editado (resultado real modificado)</span>}
          {campo("gA")}<span style={{ color: colores.textoSuave }}>-</span>{campo("gB")}
          {est.empate && (<><span style={{ color: colores.alerta, fontSize: 11 }}>(prórroga)</span>{campo("etA")}<span style={{ color: colores.textoSuave }}>-</span>{campo("etB")}</>)}
          {est.etTied && (<><span style={{ color: colores.alerta, fontSize: 11 }}>(pen.)</span>{campo("penA")}<span style={{ color: colores.textoSuave }}>-</span>{campo("penB")}</>)}
          <BotonAleatorio onClick={() => onSimular(cruce.id)} label="Simular" colores={colores} />
          {hayBaseReal
            ? <button data-accion="restaurar" onClick={() => onRestaurar(cruce.id)} style={{ ...btnSec, marginLeft: "auto" }}>↩ Restaurar resultado real</button>
            : resultado && <button onClick={() => onQuitar(cruce.id)} style={{ ...btnSec, marginLeft: "auto" }}>↺ reiniciar</button>}
        </div>
      )}
      {penIgual && <div style={{ color: colores.alerta, fontSize: 11, marginTop: 4 }}>Los penaltis no pueden terminar en empate</div>}
      {ganador && <div data-ganador style={{ color: colores.acento, fontSize: 12, marginTop: 6 }}>{ronda === "F" ? <>🏆 Campeón de la Copa del Rey: <strong>{nombre(ganador)}</strong></> : <>✓ Pasa a {DESTINO}: <strong>{nombre(ganador)}</strong></>}</div>}
      {ronda === "R3" && participantes && prohibidoUefaRey(participantes[0], participantes[1]) && <div data-uefa-inevitable style={{ color: colores.alerta, fontSize: 11, marginTop: 4 }}>Cruce Conference–Champions/Europa League inevitable: no había intercambio posible</div>}
      {ronda === "F" && <div style={{ color: colores.textoSuave, fontSize: 11, marginTop: 4 }}>La Cartuja (Sevilla) · sábado 24/04/2027 · sin local</div>}
    </div>
  );
}

// Una ronda de T3 (dieciseisavos, octavos, cuartos, semifinales o final). cfg: textos y modo; t3 = rey.t3.
const CFG_T3_REY = {
  R3: { titulo: "DIECISEISAVOS", fecha: "MIÉRCOLES 16 DE DICIEMBRE", n: 16, prev: "2ª eliminatoria", nPrev: 28, sig: "octavos", modo: "unico",
    texto: "Entran los 4 de la Supercopa (Barcelona, Real Madrid, Real Sociedad y Atlético de Madrid), que se miden a los 4 supervivientes de menor categoría; el resto, inferior contra superior hasta donde se puede. Sin grupos geográficos. Restricción UEFA: un equipo de Conference League (Getafe) no se cruza con uno de Champions o Europa League; si no se puede evitar, el cruce se rotula como inevitable. Juega en casa el de categoría inferior; con la misma, el de la primera bola." },
  R4: { titulo: "OCTAVOS DE FINAL", fecha: "5, 6 Y 7 DE ENERO", n: 8, prev: "dieciseisavos", nPrev: 16, sig: "cuartos", modo: "unico",
    texto: "Inferior contra superior; los de la Supercopa que sigan vivos se miden a los supervivientes de menor categoría. Juega en casa el de categoría inferior; con la misma, el de la primera bola. La fecha viene de una sola fuente." },
  R5: { titulo: "CUARTOS DE FINAL", fecha: "ENERO (POR CONFIRMAR)", n: 4, prev: "octavos", nPrev: 8, sig: "semifinales", modo: "unico",
    texto: "Inferior contra superior, sin condición para la Supercopa. Juega en casa el de categoría inferior; con la misma, el de la primera bola." },
  SF: { titulo: "SEMIFINALES", fecha: "10 DE FEBRERO Y 3 DE MARZO", n: 2, prev: "cuartos", nPrev: 4, sig: "la final", modo: "doble",
    texto: "Doble partido, sorteo puro. La ida se juega en casa del primero que sale del bombo (🔴 supuesto, sin confirmar). Prórroga y penaltis si el global acaba empatado." },
  F: { titulo: "FINAL", fecha: "SÁBADO 24 DE ABRIL DE 2027 · LA CARTUJA (SEVILLA)", n: 1, prev: "semifinales", nPrev: 2, sig: "", modo: "final",
    texto: "Partido único en La Cartuja, sin local. Los dos finalistas salen de las semifinales." },
};
function RondaReyBloque({ k, t3, c, seccion }) {
  const cfg = CFG_T3_REY[k], r = t3[k];
  const calcR = r.calc, resueltos = calcR.filter((x) => x.estado === "resuelto").length;
  const prevCompleta = r.prev.length === cfg.nPrev && r.prev.every((x) => x.ganador);
  const faltan = cfg.nPrev - r.prev.filter((x) => x.ganador).length;
  const tieneSorteo = k === "F" ? true : !!r.kk.sorteo;
  const esReal = r.kk.sorteoReal ? r.kk.sorteo === r.kk.sorteoReal : false;
  const clasificados = calcR.filter((x) => x.ganador).map((x) => EQ_REY[x.ganador].nombre);
  return (
    <div data-ronda={k}>
      <div style={seccion}>{cfg.titulo} · {cfg.fecha} · {cfg.n} {cfg.n === 1 ? "CRUCE" : "CRUCES"} · {resueltos} {resueltos === 1 ? "RESUELTO" : "RESUELTOS"}</div>
      <div style={{ color: c.textoSuave, fontSize: 12, lineHeight: 1.6, marginBottom: 10 }}>
        {k !== "F" && <><span data-estado-sorteo style={{ color: c.texto, fontWeight: 600 }}>{r.kk.sorteo ? (esReal ? "Sorteo real." : "Sorteo simulado.") : "Sin sortear."}</span>{" "}</>}
        {cfg.texto}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        {k !== "F" && (prevCompleta
          ? <BotonAleatorio onClick={() => t3.sortear(k)} label={r.kk.sorteo ? "Sortear de nuevo" : `Sortear ${k === "SF" ? "las semifinales" : cfg.titulo.toLowerCase()}`} colores={c} />
          : <span data-sorteo-bloqueado style={{ color: c.alerta, fontSize: 12 }}>El sorteo simulado necesita los {cfg.nPrev} cruces de {cfg.prev} resueltos (faltan {faltan}).</span>)}
        {(tieneSorteo && (k === "F" ? r.prev.every((x) => x.ganador) && r.prev.length === 2 : true)) && (prevCompleta || r.kk.sorteo)
          ? <BotonAleatorio onClick={() => t3.simular(k)} label={k === "F" ? "Simular la final" : `Simular toda la ronda`} colores={c} /> : null}
        <BotonRestaurar onClick={() => t3.restaurar(k)} label={k === "F" ? "Restaurar la final" : "Restaurar toda la ronda"} colores={c} />
      </div>
      {calcR.map((x) => (k === "SF" ? (
        <div key={x.cruce.id} data-cruce={x.cruce.id} data-estado={x.estado} style={{ marginBottom: 8 }}>
          <TieCard nombreA={x.participantes ? EQ_REY[x.participantes[0]].nombre : `Ganador ${x.cruce.a}`} nombreB={x.participantes ? EQ_REY[x.participantes[1]].nombre : `Ganador ${x.cruce.b}`}
            tie={{ id: x.cruce.id }} resultado={x.estado === "obsoleto" ? undefined : x.resultado} definido={!!x.participantes} colores={c}
            onChange={r.acc.change} onReset={r.acc.reset} origen={r.kk.o.origen[x.cruce.id]} bloqueado={false} onDesbloquear={() => {}} onRestaurar={() => {}} />
          {x.estado === "obsoleto" && <div style={{ color: c.alerta, fontSize: 12, marginTop: 4 }}>Resultado obsoleto: ha cambiado un ganador de los cuartos. Deshaz ese cambio para recuperarlo o vuelve a simular</div>}
          {x.participantes && <div style={{ marginTop: 4 }}><BotonAleatorio onClick={() => r.acc.simular(x.cruce.id)} label="Simular" colores={c} /></div>}
          {x.ganador && <div data-ganador style={{ color: c.acento, fontSize: 12, margin: "4px 0 0 4px" }}>✓ Pasa a la final: <strong>{EQ_REY[x.ganador].nombre}</strong></div>}
        </div>
      ) : (
        <CruceReyCard key={x.cruce.id} ronda={k} x={x} colores={c} origen={r.kk.o.origen[x.cruce.id]} bloqueado={r.kk.o.esBloqueado(x.cruce.id)}
          onSimular={r.acc.simular} onEditar={r.acc.editar} onQuitar={r.acc.quitar} onRestaurar={r.acc.restaurar} onDesbloquear={r.kk.o.desbloquear} />
      )))}
      {k !== "F" && k !== "SF" && clasificados.length === cfg.n && (
        <div data-clasificados-ronda={k} style={{ marginTop: 16, background: c.inputBg, border: `1px solid ${c.acento}`, borderRadius: 8, padding: "12px 16px" }}>
          <div style={{ color: c.acento, fontSize: 16, fontWeight: 700, fontFamily: "'Oswald', sans-serif", marginBottom: 8 }}>Clasificados a {cfg.sig} ({clasificados.length} equipos · {clasificados.length / 2} {clasificados.length / 2 === 1 ? "cruce" : "cruces"})</div>
          <ol style={{ color: c.texto, fontSize: 13, lineHeight: 1.7, margin: 0, paddingLeft: 22, columnWidth: 220 }}>
            {clasificados.map((n) => <li key={n}>{n}</li>)}
          </ol>
        </div>
      )}
    </div>
  );
}

function SimuladorCopaDelReyPage() {
  const c = TEMA_REY;
  const rey = useCopaDelRey();
  useDocumentMeta({
    title: "Simulador Copa del Rey 2026/27 · Modo Competición",
    description: "Simula la Copa del Rey 2026/27 sobre la previa ya jugada: la 1ª eliminatoria (56 cruces), el sorteo y los 28 cruces de la segunda, y de dieciseisavos a la final hasta el campeón.",
  });
  const { calc } = rey;
  const resueltos = calc.filter((x) => x.estado === "resuelto").length;
  const clasificados = calc.filter((x) => x.ganador).map((x) => EQ_REY[x.ganador].nombre);
  const completo = resueltos === calc.length;
  const calc2 = rey.calc2;
  const resueltos2 = calc2.filter((x) => x.estado === "resuelto").length;
  const completo2 = calc2.length === 28 && resueltos2 === 28;
  const clasificados2 = calc2.filter((x) => x.ganador).map((x) => EQ_REY[x.ganador].nombre);
  const dias = Object.keys(DIAS_REY).filter((d) => calc.some((x) => x.cruce.dia === d)); // sin cabeceras de días sin cruces
  const hayCambios = Object.keys(rey.oP.origen).some((id) => rey.oP.origen[id] === "editado") || Object.keys(rey.oR.origen).some((id) => rey.oR.origen[id] === "editado") || Object.keys(rey.oR2.origen).some((id) => rey.oR2.origen[id] === "editado");
  const seccion = { fontFamily: "'JetBrains Mono', monospace", color: c.textoSuave, fontSize: 12, letterSpacing: 2, margin: "24px 0 10px" };
  return (
    <div style={{ minHeight: "100vh", background: c.fondo, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 20px 60px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", color: c.textoSuave, fontSize: 11, letterSpacing: 3 }}>SIMULADOR COPA DEL REY 2026/27</div>
          <div style={{ display: "flex", gap: 14 }}>
            <a href="#/" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>← Inicio</a>
            <a href="#/copa-del-rey" style={{ color: c.textoSuave, fontSize: 12, textDecoration: "none" }}>Cómo funciona</a>
          </div>
        </div>
        <h1 style={{ fontFamily: "'Oswald', sans-serif", color: c.texto, fontSize: 28, margin: "8px 0 6px" }}>Copa del Rey 2026/27</h1>
        <p style={{ color: c.textoSuave, fontSize: 13, lineHeight: 1.6, maxWidth: 700, marginBottom: 16 }}>
          La previa a doble partido ya se ha jugado: sus resultados se pueden modificar y el cambio de un ganador cambia el local de su cruce de la 1ª eliminatoria. La 1ª eliminatoria (56 cruces a partido único, del 27 de octubre al 13 de noviembre) se puede simular o rellenar a mano; empate, prórroga y penaltis. Con los 56 clasificados se sortea la segunda eliminatoria (28 cruces a partido único, 2 de diciembre): el sorteo es una simulación hasta que la RFEF celebre el real, y si cambia un clasificado de la 1ª eliminatoria su cruce de la 2ª queda obsoleto. Después vienen dieciseisavos (con los 4 de la Supercopa), octavos, cuartos, semifinales a doble partido y la final, todo simulado hasta el campeón.
        </p>
        <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap", alignItems: "center" }}>
          <BarraSimularRestaurar que="toda la competición" onSimular={rey.simularTodo} onRestaurar={rey.limpiar} colores={c} />
          <span data-progreso style={{ color: c.textoSuave, fontSize: 12, fontFamily: "'JetBrains Mono', monospace", marginLeft: "auto" }}>{resueltos}/{calc.length} cruces resueltos</span>
          <span data-progreso-r2 style={{ color: c.textoSuave, fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>2ª: {resueltos2}/28</span>
          <span data-progreso-t3 style={{ color: c.textoSuave, fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>16avos {rey.t3.R3.calc.filter((x) => x.estado === "resuelto").length}/16 · 8vos {rey.t3.R4.calc.filter((x) => x.estado === "resuelto").length}/8 · 4tos {rey.t3.R5.calc.filter((x) => x.estado === "resuelto").length}/4 · SF {rey.t3.SF.calc.filter((x) => x.estado === "resuelto").length}/2 · Final {rey.t3.F.calc.filter((x) => x.estado === "resuelto").length}/1</span>
        </div>
        {hayCambios && <div style={{ color: c.alerta, fontSize: 11, marginBottom: 8 }}>Hay resultados reales modificados: "Restaurar toda la competición" los devuelve a su estado real.</div>}

        <div style={seccion}>ELIMINATORIA PREVIA · DOBLE PARTIDO · 26/09–11/10 ({PREVIA_REY.length} de {PREVIA_REY.length} reales)</div>
        <div style={{ marginBottom: 10 }}><BotonRestaurar onClick={rey.restaurarPreviaTodo} label="Restaurar la previa" colores={c} /></div>
        {PREVIA_REY.map((p) => {
          const g = ganadorPreviaRey(p, rey.resPrevia[p.id]);
          return (
            <div key={p.id} data-previa={p.id} data-fiabilidad={p.fiabilidad} style={{ marginBottom: 10 }}>
              <div style={{ color: c.textoSuave, fontSize: 11, marginBottom: 3 }}>
                {p.fiabilidad === "🟡" ? <span data-rotulo style={{ color: "#D4A94C" }}>🟡 por confirmar con acta</span> : <span>🟢 confirmado en fuente oficial</span>}
              </div>
              <TieCard nombreA={EQ_REY[p.a].nombre} nombreB={EQ_REY[p.b].nombre} tie={{ id: p.id }} resultado={rey.resPrevia[p.id]} definido colores={c}
                onChange={rey.changePrevia} onReset={rey.resetPrevia} origen={rey.oP.origen[p.id]} bloqueado={rey.oP.esBloqueado(p.id)}
                onDesbloquear={rey.oP.desbloquear} onRestaurar={rey.restaurarPrevia} />
              {g && <div data-pasa style={{ color: c.acento, fontSize: 12, margin: "4px 0 0 4px" }}>✓ Pasa a la 1ª eliminatoria: <strong>{EQ_REY[g].nombre}</strong></div>}
            </div>
          );
        })}

        <div data-r1-acciones style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 24 }}>
          <BotonAleatorio onClick={rey.simularR1Todo} label="Simular toda la 1ª eliminatoria" colores={c} />
          <BotonRestaurar onClick={rey.restaurarR1} label="Restaurar la 1ª eliminatoria" colores={c} />
        </div>
        {dias.map((d) => {
          const cruces = calc.filter((x) => x.cruce.dia === d);
          return (
            <div key={d} data-dia={d}>
              <div style={seccion}>1ª ELIMINATORIA · {DIAS_REY[d].toUpperCase()} · {cruces.length} CRUCES · {cruces.filter((x) => x.estado === "resuelto").length} RESUELTOS</div>
              {cruces.map((x) => (
                <CruceReyCard key={x.cruce.id} x={x} colores={c} origen={rey.oR.origen[x.cruce.id]} bloqueado={rey.oR.esBloqueado(x.cruce.id)}
                  onSimular={rey.simular} onEditar={rey.editar} onQuitar={rey.quitar} onRestaurar={rey.restaurar} onDesbloquear={rey.oR.desbloquear} />
              ))}
            </div>
          );
        })}

        {completo && (
          <div data-clasificados style={{ marginTop: 16, background: c.inputBg, border: `1px solid ${c.acento}`, borderRadius: 8, padding: "12px 16px" }}>
            <div style={{ color: c.acento, fontSize: 16, fontWeight: 700, fontFamily: "'Oswald', sans-serif", marginBottom: 8 }}>Clasificados a la 2ª eliminatoria ({clasificados.length} equipos · {clasificados.length / 2} cruces)</div>
            <ol style={{ color: c.texto, fontSize: 13, lineHeight: 1.7, margin: 0, paddingLeft: 22, columnWidth: 220 }}>
              {clasificados.map((n) => <li key={n}>{n}</li>)}
            </ol>
          </div>
        )}
        <div data-r2 style={seccion}>2ª ELIMINATORIA · {DIA_R2_REY.toUpperCase()} · 28 CRUCES · {resueltos2} RESUELTOS</div>
        <div style={{ color: c.textoSuave, fontSize: 12, lineHeight: 1.6, marginBottom: 10 }}>
          <span data-estado-sorteo style={{ color: c.texto, fontWeight: 600 }}>{rey.sorteoR2 ? (rey.esSorteoRealR2 ? "Sorteo real." : "Sorteo simulado.") : "Sin sortear."}</span>{" "}
          {R2_SORTEO_REAL_REY ? "" : "El sorteo real todavía no se ha celebrado (anunciado para el lunes 23 de noviembre, por confirmar). "}
          La simulación empareja a los de categoría inferior con los de superior hasta donde se puede y no usa grupos geográficos, porque la RFEF no los ha publicado; los clubes de la Copa Federación cuentan como Segunda Federación. Juega en casa el de categoría inferior; con la misma categoría, el de la primera bola. Barcelona, Real Madrid, Real Sociedad y Atlético de Madrid no juegan esta ronda: entran en dieciseisavos.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          {completo
            ? <BotonAleatorio onClick={rey.sortearR2} label={rey.sorteoR2 ? "Sortear de nuevo" : "Sortear la 2ª eliminatoria"} colores={c} />
            : <span data-sorteo-bloqueado style={{ color: c.alerta, fontSize: 12 }}>El sorteo simulado necesita los 56 cruces de la 1ª eliminatoria resueltos (faltan {calc.length - resueltos}).</span>}
          {rey.sorteoR2 || completo ? <BotonAleatorio onClick={rey.simularR2Todo} label="Simular toda la 2ª eliminatoria" colores={c} /> : null}
          <BotonRestaurar onClick={rey.restaurarR2} label="Restaurar la 2ª eliminatoria" colores={c} />
        </div>
        {calc2.map((x) => (
          <CruceReyCard key={x.cruce.id} ronda="R2" x={x} colores={c} origen={rey.oR2.origen[x.cruce.id]} bloqueado={rey.oR2.esBloqueado(x.cruce.id)}
            onSimular={rey.r2.simular} onEditar={rey.r2.editar} onQuitar={rey.r2.quitar} onRestaurar={rey.r2.restaurar} onDesbloquear={rey.oR2.desbloquear} />
        ))}

        {completo2 && (
          <div data-clasificados-r2 style={{ marginTop: 16, background: c.inputBg, border: `1px solid ${c.acento}`, borderRadius: 8, padding: "12px 16px" }}>
            <div style={{ color: c.acento, fontSize: 16, fontWeight: 700, fontFamily: "'Oswald', sans-serif", marginBottom: 8 }}>Clasificados a dieciseisavos ({clasificados2.length} equipos + los 4 de la Supercopa = {clasificados2.length + 4} · {(clasificados2.length + 4) / 2} cruces)</div>
            <ol style={{ color: c.texto, fontSize: 13, lineHeight: 1.7, margin: 0, paddingLeft: 22, columnWidth: 220 }}>
              {clasificados2.map((n) => <li key={n}>{n}</li>)}
            </ol>
          </div>
        )}
        {["R3", "R4", "R5", "SF", "F"].map((k) => <RondaReyBloque key={k} k={k} t3={rey.t3} c={c} seccion={seccion} />)}

        <footer style={{ borderTop: `1px solid ${c.borde}`, paddingTop: 16, marginTop: 16, color: c.textoSuave, fontSize: 11, lineHeight: 1.6 }}>
          Modo Competición · Motor de partido aleatorio uniforme, sin ponderar por la fuerza de los equipos. Dieciseisavos, octavos, cuartos, semifinales y final son una simulación: la RFEF aún no ha celebrado esos sorteos.
        </footer>
      </div>
    </div>
  );
}

// ============================================================
// APP PRINCIPAL — landing + artículo + simulador (rutas por hash)
// ============================================================
function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

export default function App() {
  const { eliminatorias: datosReales } = useResultadosReales();
  const cl = useChampions(datosReales);
  const el = useEuropa(cl, datosReales);
  const co = useConference(cl, el, datosReales);
  const nl = useNationsLeague();
  const eq = useEuro2028(nl);
  const afc = useAFCChampionsElite();
  const [tab, setTab] = useState("CL");
  const [regionAFC, setRegionAFC] = useState("oeste");
  const hash = useHashRoute();

  // El simulador se comprueba antes que el artículo: "#/simulador-clasificacion-euro2028"
  // empieza por "#/simulador", así que el orden de las ramas es lo que las separa.
  // Mismo cuidado con el simulador de la ACL Elite: la rama de
  // "#/simulador-afc-champions-elite" va ANTES que la de "#/simulador".
  const vista = hash.startsWith("#/embed") ? "embed" : hash.startsWith("#/simulador-copa-del-rey") ? "simulador-rey" : hash.startsWith("#/simulador-afc-champions-elite") ? "simulador-afc" : hash.startsWith("#/simulador-copa-intercontinental") ? "simulador-copa" : hash.startsWith("#/simulador-clasificacion-euro2028") ? "simulador-eq" : hash.startsWith("#/simulador-selecciones") ? "simulador-nl" : hash.startsWith("#/simulador") ? "simulador" : hash.startsWith("#/formato-liga") ? "formato-liga" : hash.startsWith("#/formato") ? "formato" : hash.startsWith("#/nations-league") ? "nations-league" : hash.startsWith("#/euro2028") ? "euro2028" : hash.startsWith("#/afc-champions-elite") ? "afc-champions-elite" : hash.startsWith("#/procedimiento-sorteo-ucl") ? "procedimiento-sorteo-ucl" : hash.startsWith("#/copa-intercontinental") ? "copa-intercontinental" : hash.startsWith("#/copa-del-rey") ? "copa-del-rey" : hash.startsWith("#/resultados") ? "resultados" : "inicio";

  useEffect(() => {
    if (hash.startsWith("#/simulador/")) {
      const t = (hash.split("/")[2] || "").toUpperCase();
      if (["CL", "EL", "CO"].includes(t)) setTab(t);
    }
    window.scrollTo(0, 0);
  }, [hash]);

  const tabs = [
    { id: "CL", label: "Champions League", color: TEMA_CL.acento },
    { id: "EL", label: "Europa League", color: TEMA_EL.acento },
    { id: "CO", label: "Conference League", color: TEMA_CO.acento },
  ];
  const fondoActivo = tab === "CL" ? TEMA_CL.fondo : tab === "EL" ? TEMA_EL.fondo : TEMA_CO.fondo;

  return (
    <>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Oswald:wght@600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');`}</style>

      {vista !== "embed" && (
        <a href="https://forms.gle/Vyqkoy7G6daEJdX27" target="_blank" rel="noopener noreferrer" style={{
          position: "fixed", bottom: 20, right: 20, zIndex: 1000,
          display: "inline-flex", alignItems: "center", gap: 8,
          background: vista === "simulador" ? tabs.find((tb) => tb.id === tab).color
            : vista === "simulador-afc" ? (regionAFC === "oeste" ? TEMA_AFC_OESTE.acento : TEMA_AFC_ESTE.acento)
            : TEMA_CL.acento,
          color: "#0B1420",
          borderRadius: 8, padding: "12px 22px", fontSize: 15, fontWeight: 700,
          fontFamily: "'Oswald', sans-serif", textDecoration: "none",
          boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
        }}>
          💬 Danos tu opinión
        </a>
      )}

      {vista === "embed" && <EmbedPage hash={hash} eq={eq} />}
      {vista === "inicio" && <Landing />}
      {vista === "formato" && <Articulo />}
      {vista === "formato-liga" && <ArticuloFaseLiga />}
      {vista === "nations-league" && <ArticuloNationsLeague />}
      {vista === "euro2028" && <ArticuloEuro2028 />}
      {vista === "afc-champions-elite" && <ArticuloAFCChampionsElite />}
      {vista === "procedimiento-sorteo-ucl" && <ArticuloProcedimientoSorteoUCL />}
      {vista === "copa-intercontinental" && <ArticuloCopaIntercontinental />}
      {vista === "copa-del-rey" && <ArticuloCopaDelRey />}
      {vista === "resultados" && <ResultadosReales />}
      {vista === "simulador-nl" && <SimuladorNationsLeaguePage nl={nl} />}
      {vista === "simulador-eq" && <SimuladorEuro2028Page eq={eq} />}
      {vista === "simulador-copa" && <SimuladorCopaIntercontinentalPage />}
      {vista === "simulador-rey" && <SimuladorCopaDelReyPage />}
      {vista === "simulador-afc" && <SimuladorAFCPage afc={afc} region={regionAFC} setRegion={setRegionAFC} />}
      {vista === "simulador" && (
        <div style={{ minHeight: "100vh", background: fondoActivo, fontFamily: "'Inter', sans-serif" }}>
          <div style={{ position: "sticky", top: 0, zIndex: 10, background: fondoActivo, borderBottom: "1px solid #333", padding: "16px 20px 0" }}>
            <div style={{ maxWidth: 960, margin: "0 auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", color: "#888", fontSize: 11, letterSpacing: 3 }}>SIMULADOR UEFA 2026/27 · FASE PREVIA COMPLETA</div>
                <div style={{ display: "flex", gap: 14 }}>
                  <a href="#/" style={{ color: "#888", fontSize: 12, textDecoration: "none" }}>← Inicio</a>
                  <a href="#/formato" style={{ color: "#888", fontSize: 12, textDecoration: "none" }}>Formato: fases previas</a>
                  <a href="#/formato-liga" style={{ color: "#888", fontSize: 12, textDecoration: "none" }}>Formato: liga y eliminatorias</a>
                  <a href="#/nations-league" style={{ color: "#888", fontSize: 12, textDecoration: "none" }}>Nations League 2026/27</a>
                  <a href="#/euro2028" style={{ color: "#888", fontSize: 12, textDecoration: "none" }}>EURO 2028</a>
                  <a href="#/simulador-selecciones" style={{ color: "#888", fontSize: 12, textDecoration: "none" }}>Simulador selecciones</a>
                </div>
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                {tabs.map((tb) => (
                  <button key={tb.id} onClick={() => setTab(tb.id)}
                    style={{
                      background: tab === tb.id ? tb.color : "transparent",
                      color: tab === tb.id ? "#0B1420" : tb.color,
                      border: `1px solid ${tb.color}`,
                      borderBottom: tab === tb.id ? "none" : `1px solid ${tb.color}`,
                      borderRadius: "8px 8px 0 0",
                      padding: "10px 18px",
                      fontSize: 14,
                      fontWeight: 700,
                      fontFamily: "'Oswald', sans-serif",
                      cursor: "pointer",
                    }}>
                    {tb.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ padding: "24px 20px 40px" }}>
            <div style={{ maxWidth: 960, margin: "0 auto" }}>
              {tab === "CL" && <ChampionsView cl={cl} />}
              {tab === "EL" && <EuropaView el={el} cl={cl} />}
              {tab === "CO" && <ConferenceView co={co} cl={cl} el={el} />}

              <div style={{ borderTop: "1px solid #333", paddingTop: 16, marginTop: 12, color: "#666", fontSize: 11, lineHeight: 1.6 }}>
                Los datos fluyen en directo entre pestañas — resuelve un resultado en Champions y verás el efecto
                inmediatamente en Europa/Conference League sin guardar ni recargar nada. La fase de liga sigue los
                Artículos 16, 17 y 19 del reglamento UEFA de cada competición: sorteo, clasificación con sus
                desempates y sorteo de eliminatorias con el cuadro final. Próxima versión: resultados de las
                rondas eliminatorias.
              </div>

              <footer style={{ borderTop: "1px solid #333", paddingTop: 16, marginTop: 16, color: "#5A6678", fontSize: 11, lineHeight: 1.6 }}>
                <div>Modo Competición · Los coeficientes y listados de acceso proceden de la documentación oficial de la UEFA.</div>
                <div style={{ marginTop: 6 }}>
                  Modo Competición es un proyecto de Carlos Gil (<a href="https://x.com/CarlosGilAnalis" target="_blank" rel="noopener noreferrer" style={{ color: "#4A90D4" }}>@CarlosGilAnalis</a>), en construcción permanente. Si algo no funciona, te falta
                  una competición o simplemente tienes una idea mejor que la nuestra, <a href="mailto:feedback@modocompeticion.com" style={{ color: "#4A90D4" }}>escríbenos</a>.
                </div>
              </footer>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
