// Lista los docs/*.md que han cambiado desde la última sincronización con el Project editorial
// (CONVENCIONES.md §5, cierre de sesión). Solo lee git: no sube nada ni modifica el repositorio.
//
// Uso:
//   node scripts/docs-pendientes-project.mjs [desde] [--hasta <ref>]
//
//   desde   commit, rama o etiqueta de la última sincronización. Por defecto, la etiqueta local
//           `sync-project`.
//   --hasta referencia final; por defecto HEAD.
//
// Tras subir los archivos al Project (reemplazando, sin duplicar), se marca el punto de sincronización:
//   git tag -f sync-project <hasta>
// La etiqueta es local: no se empuja, así que no genera commits ni ramas.
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const falla = (msg) => { console.error(`ERROR: ${msg}`); process.exit(1); };

const argv = process.argv.slice(2);
let desde = null;
let hasta = "HEAD";
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--hasta") {
    hasta = argv[++i];
    if (!hasta) falla("--hasta necesita una referencia.");
  } else if (argv[i].startsWith("-")) {
    falla(`opción desconocida: ${argv[i]}`);
  } else if (desde === null) {
    desde = argv[i];
  } else {
    falla(`argumento sobrante: ${argv[i]}`);
  }
}

const resuelve = (ref) => {
  try { return git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`); } catch { return null; }
};

if (desde === null) {
  if (!resuelve("sync-project")) {
    falla("no hay punto de partida. Pásalo como argumento (commit, rama o etiqueta) o crea la etiqueta " +
      "con `git tag sync-project <commit de la última sincronización>`.");
  }
  desde = "sync-project";
}
const shaDesde = resuelve(desde);
const shaHasta = resuelve(hasta);
if (!shaDesde) falla(`no existe la referencia "${desde}".`);
if (!shaHasta) falla(`no existe la referencia "${hasta}".`);

// Sin detección de renombrados: un renombrado sale como borrado + alta, que es lo que hay que hacer en el Project.
const salida = git("diff", "--name-status", "--no-renames", `${shaDesde}..${shaHasta}`, "--", "docs/");
const cambios = salida
  .split("\n")
  .filter(Boolean)
  .map((l) => { const [estado, ruta] = l.split("\t"); return { estado, ruta }; })
  .filter((c) => c.ruta.endsWith(".md"));

const corto = (s) => s.slice(0, 7);
console.log(`docs/*.md cambiados entre ${desde} (${corto(shaDesde)}) y ${hasta} (${corto(shaHasta)}):\n`);

if (cambios.length === 0) {
  console.log("Nada pendiente: no hay cambios en docs/*.md.");
  process.exit(0);
}

const ETIQUETA = { A: "nuevo      ", M: "modificado ", D: "BORRAR     " };
for (const c of cambios) {
  const nota = c.estado === "D" ? "  (quitar del Project)"
    : c.ruta.startsWith("docs/borradores/") ? "  (borrador: decide si cuenta)" : "";
  console.log(`  ${ETIQUETA[c.estado] ?? c.estado} ${c.ruta}${nota}`);
}
console.log(`\nTotal: ${cambios.length}. Súbelos al Project reemplazando, sin duplicar. Después:`);
console.log(`  git tag -f sync-project ${corto(shaHasta)}`);
