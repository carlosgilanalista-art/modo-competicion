import React, { useState, useRef, useEffect } from "react";
import useDocumentMeta from "./useDocumentMeta.js";

// ============================================================
// PÁGINA DE INICIO — presentación genérica del sitio
// ============================================================
const C = {
  fondo: "#0A0E17", tarjeta: "#101827", borde: "#1E2A3C",
  texto: "#F4F1E8", textoSuave: "#8A97A8",
  oro: "#D4A94C", naranja: "#E8734A", azul: "#4A90D4", verde: "#5BBB7B",
};
const MONO = "'JetBrains Mono', monospace";
const OSWALD = "'Oswald', sans-serif";

function Seccion({ etiqueta, titulo, children }) {
  return (
    <section style={{ marginBottom: 52 }}>
      <div style={{ fontFamily: MONO, color: C.azul, fontSize: 11, letterSpacing: 3, marginBottom: 8 }}>{etiqueta}</div>
      <h2 style={{ fontFamily: OSWALD, color: C.texto, fontSize: 26, margin: "0 0 14px" }}>{titulo}</h2>
      {children}
    </section>
  );
}

function Parrafo({ children }) {
  return <p style={{ color: C.textoSuave, fontSize: 15, lineHeight: 1.7, margin: "0 0 12px", maxWidth: 720 }}>{children}</p>;
}

function TarjetaAccion({ icono, titulo, texto, href, onClick }) {
  const contenido = (
    <div style={{ background: C.tarjeta, border: `1px solid ${C.borde}`, borderRadius: 12, padding: 20, height: "100%", boxSizing: "border-box" }}>
      <div style={{ fontSize: 24, marginBottom: 10 }}>{icono}</div>
      <div style={{ fontFamily: OSWALD, color: C.texto, fontSize: 17, marginBottom: 6 }}>{titulo}</div>
      <div style={{ color: C.textoSuave, fontSize: 13, lineHeight: 1.6 }}>{texto}</div>
      {(href || onClick) && <div style={{ color: C.azul, fontSize: 12, marginTop: 10 }}>Ir ahora →</div>}
    </div>
  );
  if (onClick) {
    return (
      <button onClick={onClick} style={{ textDecoration: "none", background: "none", border: "none", padding: 0, margin: 0, textAlign: "left", cursor: "pointer", width: "100%", font: "inherit" }}>
        {contenido}
      </button>
    );
  }
  return href ? <a href={href} style={{ textDecoration: "none" }}>{contenido}</a> : contenido;
}

function BotonEnlace({ href, label, color }) {
  return (
    <a href={href} style={{ display: "inline-block", background: "transparent", color, border: `1px solid ${color}`, borderRadius: 8, padding: "10px 18px", fontSize: 14, fontWeight: 600, fontFamily: OSWALD, textDecoration: "none" }}>
      {label}
    </a>
  );
}

// Tarjeta de una competición: nombre, sus enlaces de Explicación y su Simulador.
// Es la unidad que se repite dentro de cada grupo (Clubes / Selecciones).
function TarjetaCompeticion({ color, titulo, sub, explicacion, simulador }) {
  return (
    <div style={{ background: C.tarjeta, border: `1px solid ${C.borde}`, borderRadius: 12, padding: 22 }}>
      <div style={{ fontFamily: OSWALD, color, fontSize: 19, marginBottom: sub ? 6 : 14 }}>{titulo}</div>
      {sub && <div style={{ color: C.textoSuave, fontSize: 13, lineHeight: 1.6, marginBottom: 14, maxWidth: 640 }}>{sub}</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        <div>
          <div style={{ fontFamily: MONO, color: C.textoSuave, fontSize: 10, letterSpacing: 2, marginBottom: 6 }}>EXPLICACIÓN</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {explicacion.map((e) => (
              <a key={e.href} href={e.href} style={{ color: C.azul, fontSize: 13, textDecoration: "none" }}>📖 {e.label}</a>
            ))}
          </div>
        </div>
        <div>
          <div style={{ fontFamily: MONO, color: C.textoSuave, fontSize: 10, letterSpacing: 2, marginBottom: 6 }}>SIMULADOR</div>
          {simulador
            ? <BotonEnlace href={simulador} label="🎮 Abrir simulador" color={color} />
            : <div style={{ color: C.textoSuave, fontSize: 13, border: `1px dashed ${C.borde}`, borderRadius: 8, padding: "10px 18px" }}>Próximamente</div>}
        </div>
      </div>
    </div>
  );
}

// Grupo de competiciones (Clubes / Selecciones): etiqueta + tarjetas.
function GrupoCompeticiones({ etiqueta, children }) {
  return (
    <div style={{ marginBottom: 26 }}>
      <div style={{ fontFamily: MONO, color: C.azul, fontSize: 11, letterSpacing: 3, marginBottom: 12 }}>{etiqueta}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{children}</div>
    </div>
  );
}

// Enlace del nav con un panel desplegable, por clic (funciona igual en escritorio y táctil).
// Agrupa páginas relacionadas — p. ej. las competiciones de clubes o los simuladores —
// bajo una sola entrada del menú. Se cierra al hacer clic fuera.
function NavDropdown({ label, children }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    const onClickFuera = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(false); };
    document.addEventListener("click", onClickFuera);
    return () => document.removeEventListener("click", onClickFuera);
  }, [abierto]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setAbierto((v) => !v)}
        style={{ background: "none", border: "none", padding: 0, color: C.textoSuave, fontSize: 13, fontFamily: "'Inter', sans-serif", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
      >
        {label} <span style={{ fontSize: 10 }}>▾</span>
      </button>
      {abierto && (
        <div style={{ position: "absolute", top: "100%", left: 0, marginTop: 10, background: C.tarjeta, border: `1px solid ${C.borde}`, borderRadius: 10, padding: 10, minWidth: 220, maxWidth: "calc(100vw - 40px)", width: "max-content", zIndex: 20, boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
          {children}
        </div>
      )}
    </div>
  );
}

function NavDropdownEtiqueta({ children }) {
  return <div style={{ fontFamily: MONO, color: C.azul, fontSize: 10, letterSpacing: 2, padding: "4px 10px 6px" }}>{children}</div>;
}

function NavDropdownEnlace({ href, children }) {
  return (
    <a href={href} style={{ display: "block", color: C.texto, fontSize: 13, textDecoration: "none", padding: "8px 10px", borderRadius: 6 }}>
      {children}
    </a>
  );
}

// Entrada de dropdown sin enlace, para confederaciones que aún no tienen
// ninguna ruta publicada (ver inventario-rutas-pre-menu.md).
function NavDropdownProximamente({ children }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, color: C.textoSuave, fontSize: 13, padding: "8px 10px", borderRadius: 6, opacity: 0.6, cursor: "default" }}>
      <span>{children}</span>
      <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: 1 }}>PRÓXIMAMENTE</span>
    </div>
  );
}

// Modal que se abre desde cualquier enlace "ambiguo" del sitio (uno que no
// nombra una competición concreta) para que el usuario elija a qué
// competición se refiere, en vez de asumir Champions League por defecto.
function SelectorCompeticion({ abierto, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    const onTecla = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onTecla);
    return () => document.removeEventListener("keydown", onTecla);
  }, [abierto, onClose]);

  if (!abierto) return null;

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, background: "rgba(5,8,14,0.75)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 20px", overflowY: "auto" }}
    >
      <div ref={ref} style={{ background: C.fondo, border: `1px solid ${C.borde}`, borderRadius: 14, padding: 24, maxWidth: 640, width: "100%", boxShadow: "0 12px 40px rgba(0,0,0,0.5)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 18 }}>
          <div>
            <div style={{ fontFamily: MONO, color: C.azul, fontSize: 11, letterSpacing: 3, marginBottom: 6 }}>ELIGE COMPETICIÓN</div>
            <h3 style={{ fontFamily: OSWALD, color: C.texto, fontSize: 20, margin: 0 }}>¿Cuál te interesa?</h3>
          </div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: "none", border: "none", color: C.textoSuave, fontSize: 20, cursor: "pointer", lineHeight: 1, padding: 4 }}>✕</button>
        </div>

        <GrupoCompeticiones etiqueta="CLUBES · FASE PREVIA Y FASE DE LIGA 2026/27">
          <TarjetaCompeticion color={C.oro} titulo="Champions League"
            explicacion={[{ href: "#/formato", label: "Fases previas" }, { href: "#/formato-liga", label: "Liga y eliminatorias" }]}
            simulador="#/simulador/cl" />
          <TarjetaCompeticion color={C.naranja} titulo="Europa League"
            explicacion={[{ href: "#/formato", label: "Fases previas" }, { href: "#/formato-liga", label: "Liga y eliminatorias" }]}
            simulador="#/simulador/el" />
          <TarjetaCompeticion color={C.azul} titulo="Conference League"
            explicacion={[{ href: "#/formato", label: "Fases previas" }, { href: "#/formato-liga", label: "Liga y eliminatorias" }]}
            simulador="#/simulador/co" />
        </GrupoCompeticiones>

        <GrupoCompeticiones etiqueta="CLUBES · AFC 2026/27">
          <TarjetaCompeticion color={C.verde} titulo="AFC Champions League Elite"
            explicacion={[{ href: "#/afc-champions-elite", label: "Cómo funciona" }]}
            simulador="#/simulador-afc-champions-elite" />
        </GrupoCompeticiones>

        <GrupoCompeticiones etiqueta="CLUBES · FIFA 2026">
          <TarjetaCompeticion color={C.azul} titulo="Copa Intercontinental FIFA"
            explicacion={[{ href: "#/copa-intercontinental", label: "Cómo funciona" }]}
            simulador="#/simulador-copa-intercontinental" />
        </GrupoCompeticiones>

        <GrupoCompeticiones etiqueta="SELECCIONES">
          <TarjetaCompeticion color={C.azul} titulo="Nations League 2026/27"
            explicacion={[{ href: "#/nations-league", label: "Cómo funciona" }]}
            simulador="#/simulador-selecciones" />
          <TarjetaCompeticion color={C.azul} titulo="Clasificación Euro 2028"
            explicacion={[{ href: "#/euro2028", label: "Cómo funciona" }, { href: "#/nations-league", label: "Nations League" }]}
            simulador="#/simulador-clasificacion-euro2028" />
        </GrupoCompeticiones>
      </div>
    </div>
  );
}

export default function Landing() {
  useDocumentMeta({
    title: "Modo Competición · Simuladores y formatos de competición",
    description: "Explicaciones claras y simuladores interactivos, competición a competición. Empezamos por las fases previas europeas de la temporada 2026/27.",
  });
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  return (
    <div style={{ minHeight: "100vh", background: C.fondo, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "0 20px 60px" }}>

        {/* Cabecera */}
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 0 0", flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontFamily: MONO, color: C.texto, fontSize: 13, letterSpacing: 3 }}>MODO COMPETICIÓN</div>
          <nav style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "center" }}>
            <NavDropdown label="Clubes">
              <NavDropdownEtiqueta>UEFA</NavDropdownEtiqueta>
              <NavDropdownEtiqueta>Champions League</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador/cl">Simulador / Resultados</NavDropdownEnlace>
              <NavDropdownEtiqueta>Europa League</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador/el">Simulador / Resultados</NavDropdownEnlace>
              <NavDropdownEtiqueta>Conference League</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador/co">Simulador / Resultados</NavDropdownEnlace>
              <NavDropdownEnlace href="#/formato">Explicación: fases previas</NavDropdownEnlace>
              <NavDropdownEnlace href="#/formato-liga">Explicación: liga y eliminatorias</NavDropdownEnlace>
              <NavDropdownEtiqueta>AFC</NavDropdownEtiqueta>
              <NavDropdownEtiqueta>Champions League Elite 2026/27</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador-afc-champions-elite">Simulador</NavDropdownEnlace>
              <NavDropdownEnlace href="#/afc-champions-elite">Explicación</NavDropdownEnlace>
              <NavDropdownEtiqueta>CAF</NavDropdownEtiqueta>
              <NavDropdownProximamente>Competiciones africanas</NavDropdownProximamente>
              <NavDropdownEtiqueta>CONMEBOL</NavDropdownEtiqueta>
              <NavDropdownProximamente>Copa Libertadores</NavDropdownProximamente>
              <NavDropdownEtiqueta>FIFA</NavDropdownEtiqueta>
              <NavDropdownEtiqueta>Copa Intercontinental 2026</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador-copa-intercontinental">Simulador</NavDropdownEnlace>
              <NavDropdownEnlace href="#/copa-intercontinental">Explicación</NavDropdownEnlace>
              <NavDropdownEtiqueta>España</NavDropdownEtiqueta>
              <NavDropdownEtiqueta>Copa del Rey 2026/27</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador-copa-del-rey">Simulador</NavDropdownEnlace>
              <NavDropdownEnlace href="#/copa-del-rey">Explicación</NavDropdownEnlace>
            </NavDropdown>
            <NavDropdown label="Selecciones">
              <NavDropdownEtiqueta>NATIONS LEAGUE 2026/27</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador-selecciones">Simulador</NavDropdownEnlace>
              <NavDropdownEnlace href="#/nations-league">Explicación</NavDropdownEnlace>
              <NavDropdownEtiqueta>CLASIFICACIÓN EURO 2028</NavDropdownEtiqueta>
              <NavDropdownEnlace href="#/simulador-clasificacion-euro2028">Simulador</NavDropdownEnlace>
              <NavDropdownEnlace href="#/euro2028">Explicación</NavDropdownEnlace>
            </NavDropdown>
          </nav>
        </header>

        {/* Hero */}
        <div style={{ padding: "70px 0 60px", maxWidth: 760 }}>
          <h1 style={{ fontFamily: OSWALD, color: C.texto, fontSize: 42, lineHeight: 1.15, margin: "0 0 16px" }}>
            Entiende y simula los formatos de las competiciones de fútbol
          </h1>
          <p style={{ color: C.textoSuave, fontSize: 17, lineHeight: 1.7, margin: "0 0 28px" }}>
            Explicaciones claras y simuladores interactivos, competición a competición.
            Empezamos por las fases previas europeas de la temporada 2026/27.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button onClick={() => setSelectorAbierto(true)} style={{ background: C.azul, color: C.fondo, border: "none", borderRadius: 8, padding: "12px 22px", fontSize: 15, fontWeight: 600, fontFamily: OSWALD, cursor: "pointer" }}>Entiende el formato</button>
            <button onClick={() => setSelectorAbierto(true)} style={{ background: "transparent", color: C.azul, border: `1px solid ${C.azul}`, borderRadius: 8, padding: "12px 22px", fontSize: 15, fontWeight: 600, fontFamily: OSWALD, cursor: "pointer" }}>Abrir el simulador</button>
          </div>
        </div>

        {/* Por qué existe esto */}
        <Seccion etiqueta="01" titulo="¿Por qué existe esto?">
          <Parrafo>
            Los formatos de las competiciones son cada vez más complejos: rondas previas, rutas paralelas,
            sorteos con cabezas de serie, coeficientes y equipos que cambian de torneo a mitad de camino.
            Seguir todo eso con un reglamento en la mano es difícil.
          </Parrafo>
          <Parrafo>
            Este sitio reúne en un solo lugar explicaciones y simuladores de esos formatos. Abarca — e irá
            abarcando — distintas competiciones: la primera es la fase previa de los tres torneos europeos
            de clubes (Champions League, Europa League y Conference League) de la temporada 2026/27.
          </Parrafo>
        </Seccion>

        {/* Qué puedes hacer */}
        <Seccion etiqueta="02" titulo="¿Qué puedes hacer?">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
            <TarjetaAccion icono="🏆" titulo="Elige tu competición" onClick={() => setSelectorAbierto(true)}
              texto="De clubes a selecciones: cada competición tiene su propia explicación y su propio simulador, y se irán sumando más." />
            <TarjetaAccion icono="📖" titulo="Entiende el formato" onClick={() => setSelectorAbierto(true)}
              texto="Dos artículos con gráficos y ejemplos: las fases previas del verano, y la fase de liga y las eliminatorias que vienen después." />
            <TarjetaAccion icono="⚽" titulo="Simula las rondas"
              texto="Introduce los resultados que quieras o genera simulaciones automáticas partido a partido." />
            <TarjetaAccion icono="🎲" titulo="Sortea los cruces"
              texto="Reproduce los sorteos oficiales: cabezas de serie por coeficiente y restricciones por país." />
            <TarjetaAccion icono="🔀" titulo="Sigue las conexiones"
              texto="Observa en directo cómo los eliminados de una competición entran en la siguiente." />
          </div>
        </Seccion>

        {/* De qué va */}
        <Seccion etiqueta="03" titulo="¿De qué va?">
          <Parrafo>
            Cada competición incluida en el sitio se presenta con dos piezas: una explicación del formato
            pensada para todos los públicos y un simulador fiel a las reglas oficiales — coeficientes,
            rutas, sorteos y redistribución de eliminados entre torneos.
          </Parrafo>
          <Parrafo>
            En el simulador los datos fluyen en directo entre competiciones: si resuelves una eliminatoria
            de Champions League, sus efectos aparecen al instante en Europa League y Conference League,
            sin guardar ni recargar nada.
          </Parrafo>
        </Seccion>

        {/* Empieza por aquí */}
        <Seccion etiqueta="04" titulo="Empieza por aquí">
          <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 720 }}>
            {[
              { n: "1", texto: <>Lee <button onClick={() => setSelectorAbierto(true)} style={{ color: C.azul, background: "none", border: "none", padding: 0, font: "inherit", cursor: "pointer", textDecoration: "underline" }}>Entiende el formato</button> de la competición que te interese: rondas, rutas y caminos entre competiciones.</> },
              { n: "2", texto: <>Abre el simulador de la competición que te interese: cada partido está numerado (R1-1, EL1-2, CO1-3…) para que puedas localizar cualquier referencia.</> },
              { n: "3", texto: <>Introduce resultados reales o pulsa «Simular» en cada ronda, y sortea las rondas siguientes cuando se completen.</> },
            ].map((paso) => (
              <div key={paso.n} style={{ display: "flex", gap: 14, alignItems: "flex-start", background: C.tarjeta, border: `1px solid ${C.borde}`, borderRadius: 10, padding: "14px 16px" }}>
                <span style={{ fontFamily: MONO, color: C.azul, fontSize: 16, border: `1px solid ${C.azul}`, borderRadius: 6, padding: "2px 9px" }}>{paso.n}</span>
                <span style={{ color: C.textoSuave, fontSize: 14, lineHeight: 1.6 }}>{paso.texto}</span>
              </div>
            ))}
          </div>
        </Seccion>

        {/* Competiciones */}
        <Seccion etiqueta="05" titulo="Competiciones">
          <Parrafo>
            Todo lo del sitio se organiza en dos grupos — clubes y selecciones— y, dentro de cada
            competición, en las mismas dos piezas: una explicación del formato y un simulador fiel a las
            reglas oficiales.
          </Parrafo>

          <GrupoCompeticiones etiqueta="CLUBES · FASE PREVIA Y FASE DE LIGA 2026/27">
            <TarjetaCompeticion color={C.oro} titulo="Champions League"
              explicacion={[{ href: "#/formato", label: "Fases previas" }, { href: "#/formato-liga", label: "Liga y eliminatorias" }]}
              simulador="#/simulador/cl" />
            <TarjetaCompeticion color={C.naranja} titulo="Europa League"
              explicacion={[{ href: "#/formato", label: "Fases previas" }, { href: "#/formato-liga", label: "Liga y eliminatorias" }]}
              simulador="#/simulador/el" />
            <TarjetaCompeticion color={C.azul} titulo="Conference League"
              explicacion={[{ href: "#/formato", label: "Fases previas" }, { href: "#/formato-liga", label: "Liga y eliminatorias" }]}
              simulador="#/simulador/co" />
          </GrupoCompeticiones>

          <GrupoCompeticiones etiqueta="CLUBES · AFC 2026/27">
            <TarjetaCompeticion color={C.verde} titulo="AFC Champions League Elite"
              sub="La Champions asiática pasa de 24 a 32 equipos: dos ligas paralelas por región, ocho jornadas, corte seco en el top 8 y un play-off aprobado que no se aplica todavía."
              explicacion={[{ href: "#/afc-champions-elite", label: "Cómo funciona" }]}
              simulador="#/simulador-afc-champions-elite" />
          </GrupoCompeticiones>

          <GrupoCompeticiones etiqueta="CLUBES · FIFA 2026">
            <TarjetaCompeticion color={C.azul} titulo="Copa Intercontinental FIFA"
              explicacion={[{ href: "#/copa-intercontinental", label: "Cómo funciona" }]}
              simulador="#/simulador-copa-intercontinental" />
          </GrupoCompeticiones>

          <GrupoCompeticiones etiqueta="SELECCIONES">
            <TarjetaCompeticion color={C.azul} titulo="Nations League 2026/27"
              sub="El mecanismo que conecta la Nations League con la repesca de la Eurocopa 2028: formato, ascensos y descensos, y qué se juega cada selección."
              explicacion={[{ href: "#/nations-league", label: "Cómo funciona" }]}
              simulador="#/simulador-selecciones" />
            <TarjetaCompeticion color={C.azul} titulo="Clasificación Euro 2028"
              sub="Las 5 etapas hasta los 24 clasificados: fase de liga NL, ranking provisional, sorteo, fase de grupos y repesca de marzo de 2028."
              explicacion={[{ href: "#/euro2028", label: "Cómo funciona" }, { href: "#/nations-league", label: "Nations League" }]}
              simulador="#/simulador-clasificacion-euro2028" />
          </GrupoCompeticiones>

          <div style={{ border: `1px dashed ${C.borde}`, borderRadius: 12, padding: 20, color: C.textoSuave, fontSize: 13 }}>
            Próximamente: más competiciones, con sus simuladores y explicaciones.
          </div>
        </Seccion>

        <footer style={{ borderTop: `1px solid ${C.borde}`, paddingTop: 16, color: "#5A6678", fontSize: 11, lineHeight: 1.6 }}>
          <div>Modo Competición · Los coeficientes y listados de acceso proceden de la documentación oficial de la UEFA.</div>
          <div style={{ marginTop: 6 }}>
            Modo Competición es un proyecto de Carlos Gil (<a href="https://x.com/CarlosGilAnalis" target="_blank" rel="noopener noreferrer" style={{ color: C.azul }}>@CarlosGilAnalis</a>), en construcción permanente. Si algo no funciona, te falta
            una competición o simplemente tienes una idea mejor que la nuestra, <a href="mailto:feedback@modocompeticion.com" style={{ color: C.azul }}>escríbenos</a>.
          </div>
        </footer>
      </div>

      <SelectorCompeticion abierto={selectorAbierto} onClose={() => setSelectorAbierto(false)} />
    </div>
  );
}
