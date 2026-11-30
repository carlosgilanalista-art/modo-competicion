// Marcas del simulador incrustable (#/embed/...). Módulo puro, sin React.
// El logo SOLO sale de aquí: no existe parámetro "logo" en la URL (ESTADO.md §6, 26/11/2026).
// c1 = acento del simulador; c2 = fondo de la banda de cabecera donde va el logo.
// demo-a y demo-b son clientes de prueba ficticios.

export const EMBED_CLIENTE_DEFECTO = { id: "mc", nombre: "Modo Competición", logo: "/favicon.svg", c1: "4A90D4", c2: "101827" };

export const EMBED_CLIENTES = {
  "demo-a": { nombre: "La Banda Izquierda (demo)", logo: "/embed/demo-a.svg", c1: "F2B134", c2: "2A1A4A" },
  "demo-b": { nombre: "Radio Córner (demo)", logo: "/embed/demo-b.svg", c1: "4FD1A5", c2: "F4F1E8" },
};

const HEX = /^[0-9a-fA-F]{6}$/;
const ID = /^[a-z0-9-]{1,40}$/;

// Devuelve la marca a pintar a partir de la parte del hash tras "?" (URLSearchParams).
export function resolverMarcaEmbed(params) {
  const id = params.get("cliente") ?? "";
  const conocido = ID.test(id) && Object.hasOwn(EMBED_CLIENTES, id);
  const marca = conocido ? { id, ...EMBED_CLIENTES[id] } : { ...EMBED_CLIENTE_DEFECTO };
  for (const clave of ["c1", "c2"]) {
    const valor = params.get(clave);
    if (valor === null) continue;
    if (HEX.test(valor)) marca[clave] = valor;
    else console.warn(`Embed: parámetro ${clave} ignorado (se esperan 6 caracteres hexadecimales sin #).`);
  }
  return marca;
}
