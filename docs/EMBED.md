# EMBED — Simulador incrustable (capa 1)

Solo la clasificación para la EURO 2028, de la etapa 3 (sorteo) a la final. Sin cabecera ni menú.

## Fragmento para copiar

Cambia `ID` por el identificador del cliente.

```html
<iframe src="https://modocompeticion.com/#/embed/euro2028?cliente=ID" width="100%" height="800" style="border:0;max-width:800px" loading="lazy" title="Simulador de la clasificación para la EURO 2028 · Modo Competición"></iframe>
```

Altura recomendada: 800 px, con scroll interno. Ancho: de 320 a 800 px. Con `loading="lazy"`, la carga se cuenta cuando el navegador llega a cargar el iframe.

## Parámetros (después de `?`, dentro del hash)

| Parámetro | Formato | Efecto |
|---|---|---|
| `cliente` | `[a-z0-9-]{1,40}`, dado de alta en `src/data/embedClientes.js` | Logo y colores. Si falta o es desconocido: marca de Modo Competición |
| `c1` | 6 caracteres hexadecimales, sin `#` | Color de acento. Sustituye al del cliente |
| `c2` | 6 caracteres hexadecimales, sin `#` | Fondo de la banda del logo. Sustituye al del cliente |

- No hay parámetro de logo: el logo solo sale del módulo de clientes.
- Un `c1` o `c2` no válido se ignora (aviso en consola).
- El texto sobre los botones de acento es oscuro: usa un `c1` claro.
- La atribución «Simulador de Modo Competición» es fija y no se puede desactivar.

## Clientes

| id | Nombre | c1 | c2 | Logo |
|---|---|---|---|---|
| (por defecto, `mc`) | Modo Competición | `4A90D4` | `101827` | `public/favicon.svg` |
| `demo-a` | La Banda Izquierda (ficticio) | `F2B134` | `2A1A4A` | `public/embed/demo-a.svg` |
| `demo-b` | Radio Córner (ficticio) | `4FD1A5` | `F4F1E8` | `public/embed/demo-b.svg` |

Alta de un cliente: entrada en `src/data/embedClientes.js`, logo SVG en `public/embed/` y despliegue.

## Medición

Evento GA4 `embed_carga`, uno por carga del iframe, con `embed_comp`, `embed_cliente` y `embed_origen` (origen de la página que incrusta; `directo` si el navegador no lo da; `sin_iframe` fuera de un iframe). Para verlos en informes hay que registrar las tres dimensiones personalizadas (ámbito de evento). Los bloqueadores de publicidad impiden la medición.

## Prueba local

`npx vite build && npx vite preview --port 4173`, servir `scripts/` en otro puerto y abrir `embed-prueba.html?base=http://localhost:4173`. Sin `?base=` apunta a producción.
