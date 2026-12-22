# SPEC-008 — Rediseño visual y design system

**Estado:** APROBADA (por el responsable, 22/12/2026: Figtree autoalojada, éxito en oliva dorado, menú inferior oculto durante la venta)
**Depende de:** SPEC-001 a SPEC-007 (implementadas) · Enmienda 1 (E10)

## Objetivo
Dar a El Trigal una identidad visual profesional y coherente, documentada como **design system** (tokens + componentes + reglas de movimiento), y aplicarla a todas las pantallas existentes **sin cambiar lógica de negocio ni endpoints**. Toda pantalla nueva de la Fase 2 usará este sistema (Enmienda 1, E10).

## Fuentes consultadas
- Skills: `tailwind-design-system` (tokens semánticos en `@theme` de Tailwind v4, jerarquía marca → semántico → componente, variantes y estados), `ui-animation` (cuándo animar, curvas y duraciones, `@starting-style`, `:active` a 0 ms, confirmar en el lugar), `design-motion-principles` (regla de frecuencia, lente de Emil Kowalski para herramientas de uso intensivo, accesibilidad obligatoria). `ui-skills` está instalada solo como ficha de catálogo (apunta a un repositorio externo, sin reglas locales): no aporta contenido.
- Referencia de estructura: `diseno/diseno-cobro-cajero-spec4.jpeg` (dos columnas en PC, una en celular, tarjetas de tipo de pan, atajos, guía de entrega, botón "Cobrar" grande). El resultado debe verse más profesional y moderno que la referencia.
- Decisiones ya tomadas por el responsable: colores del negocio **dorado y café**; la pantalla de venta muestra la ayuda "Entregar / Cobrar" **una sola vez** junto al botón Cobrar y **no** muestra stock.

## 1. Identidad
**Panadería artesanal: cálida, confiable, rápida de usar.**
- *Cálida:* crema de fondo, café y dorado, esquinas suaves, ilustraciones simples de pan.
- *Confiable:* cifras grandes y alineadas (números tabulares), jerarquía clara, estados inequívocos (éxito, error, pendiente), nada que "salte".
- *Rápida:* objetivos táctiles grandes, lo importante siempre visible, casi sin animación en lo que se usa cientos de veces al día.

## 2. Tokens (Tailwind v4, `@theme` en `frontend/src/index.css`)
Tres niveles (skill `tailwind-design-system`): **marca** (valores) → **semánticos** (propósito, los únicos que usan las pantallas) → **componente** (variantes).

### 2.1 Color (OKLCH, con equivalente hex)
| Token semántico | Uso | Valor propuesto |
|---|---|---|
| `fondo` | fondo de la app | crema `oklch(97.5% 0.012 85)` ≈ `#FBF6EC` |
| `superficie` | tarjetas, paneles | blanco cálido `oklch(99.5% 0.004 85)` |
| `superficie-hundida` | campos de solo lectura, filas alternas | `oklch(95.5% 0.018 85)` |
| `borde` | bordes y divisores decorativos | `oklch(90% 0.025 80)` ≈ `#EEE0C4` |
| `borde-control` | borde de campos y botones secundarios (≥ 3:1) | `oklch(60% 0.05 65)` |
| `texto` | texto principal | café oscuro `oklch(28% 0.035 55)` ≈ `#3A2A1C` |
| `texto-suave` | texto secundario | `oklch(48% 0.04 60)` ≈ `#7A6450` |
| `primario` | acción principal (Cobrar, Entrar), selección | café `oklch(45% 0.09 55)` ≈ `#7B4A1F` |
| `primario-hover` / `primario-presionado` | estados | un paso más oscuro / dos pasos |
| `sobre-primario` | texto sobre `primario` | blanco |
| `acento` | selección de tipo de pan, resaltados, indicador de pestaña | dorado `oklch(75% 0.15 80)` ≈ `#D4A017` |
| `acento-suave` | fondo de lo seleccionado | `oklch(95% 0.05 85)` ≈ `#FBEFCF` |
| `sobre-acento` | texto sobre `acento` | **café oscuro** (nunca blanco: no alcanza contraste) |
| `exito` / `exito-suave` | confirmaciones, arqueo exacto o sobrante | oliva dorado `oklch(48% 0.09 115)` / `oklch(95% 0.04 110)` |
| `peligro` / `peligro-suave` | errores, faltantes, anular | rojo ladrillo `oklch(50% 0.17 30)` / `oklch(95.5% 0.03 30)` |
| `aviso` / `aviso-suave` | pendientes, "Revisar" | ámbar oscuro `oklch(52% 0.12 65)` / `oklch(95% 0.05 80)` |
| `foco` | anillo de foco | dorado intenso `oklch(62% 0.15 70)` (ajustado: con 68 % no llegaba a 3:1) |

**Reglas de contraste (WCAG 2.2 AA):** texto normal ≥ 4.5:1, texto grande (≥ 24 px o 18.7 px negrita) y bordes de controles ≥ 3:1. Pares obligatorios verificados por prueba automática (ver §8). El estado nunca se comunica **solo** con color: siempre con texto o ícono (✓, ✕, !).

> `exito` es un oliva dorado, no el verde anterior, para respetar la paleta del negocio sin confundirse con la acción principal café.

### 2.2 Tipografía
- **Familia:** *Figtree* (sans-serif humanista, cálida y muy legible en tamaños grandes), **autoalojada** para que funcione sin internet (PWA y caja local-first, Enmienda 1 E8). Respaldo: `system-ui, sans-serif`.
- **Cifras:** siempre `tabular-nums` (montos y cantidades no "bailan" al cambiar).
- **Escala (rem / px):** `xs` 0.75/12 · `sm` 0.875/14 · `base` 1/16 (mínimo para texto de lectura en celular) · `lg` 1.125/18 · `xl` 1.25/20 · `2xl` 1.5/24 · `3xl` 1.875/30 · `4xl` 2.25/36 · `monto` 2.5/40 (total a cobrar, teclado).
- **Pesos:** 400 texto, 600 etiquetas y botones, 700 cifras clave y títulos.

### 2.3 Espaciado, tamaños y radios
- Grilla de **4 px** (escala de Tailwind). Separación entre bloques: 16 px celular / 24 px PC.
- **Objetivos táctiles:** mínimo **48 × 48 px** en toda la app; **64 px** de alto en el teclado numérico, botones de tipo de pan y "Cobrar"; separación mínima de 8 px entre objetivos.
- **Radios:** `sm` 8 px (badges, inputs pequeños) · `md` 12 px (botones, campos) · `lg` 16 px (tarjetas) · `xl` 24 px (paneles principales, modales).
- **Ancho máximo de contenido:** 1120 px; formularios 480 px.

### 2.4 Sombras (cálidas, con tinte café, nunca negras)
`sombra-sm` (tarjetas en reposo) · `sombra-md` (tarjetas al pasar el mouse, menú) · `sombra-lg` (modales, barra fija de cobro) · `sombra-interna` (campo enfocado). Opacidad baja; en celular se reduce.

### 2.5 Estados (todos los controles)
| Estado | Tratamiento |
|---|---|
| Reposo | color base |
| Hover (solo con mouse: `@media (hover: hover)`) | un paso de color; tarjetas `sombra-md` |
| Presionado (`:active`) | `scale(0.97)` a 0 ms + `primario-presionado`; regresa en 160 ms |
| Foco de teclado (`:focus-visible`) | anillo `foco` de 3 px con separación de 2 px; nunca se quita |
| Deshabilitado | opacidad 45 %, cursor no permitido, sin hover; motivo visible cerca si no es obvio |
| Seleccionado | `acento-suave` + borde `acento` 2 px + ícono ✓ cuando hay varias opciones |
| Error | borde y texto `peligro`, mensaje debajo del campo con ícono; el foco va al primer campo con error |
| Éxito | `exito-suave` + ✓ + texto |
| Cargando | Skeleton (bloques) o texto "Cargando…"; botones muestran su acción en gerundio ("Registrando…") sin cambiar de tamaño |

## 3. Componentes reutilizables (`frontend/src/ui/`)
Cada uno: variantes con un pequeño helper propio de clases (sin librerías nuevas), `forwardRef`, accesible por teclado, con los estados de §2.5. Las pantallas **solo** usan estos componentes y tokens semánticos (no colores sueltos).

| Componente | Variantes / API | Notas |
|---|---|---|
| **Boton** | `primario` · `secundario` (borde) · `fantasma` · `peligro`; tamaños `md` (48 px) · `lg` (56 px) · `xl` (64 px, Cobrar); `cargando`, `icono` | ancho completo opcional; texto nunca cambia el ancho del botón al cargar |
| **Tarjeta** | `normal` · `interactiva` (botón/enlace) · `resaltada` (borde `acento`) | encabezado, cuerpo, pie opcionales |
| **TecladoNumerico** | `modo="pin"` (puntos + Entrar) · `modo="cantidad"` (Limpiar/Borrar); atajos opcionales | reemplaza los dos teclados actuales; teclado físico en PC |
| **Selector** | segmentado (2–4 opciones: modo, pago, pestañas) · tarjetas (tipo de pan, con ilustración y precio) | `role="radiogroup"` / `tablist`; indicador que se desliza (§4) |
| **CampoMonto** | Bs con `parsearBs`; tamaño `lg`/`xl`; error en línea | reemplaza `EntradaBs` |
| **Campo** | texto, número, fecha, select; etiqueta, ayuda, error | une `Campo` + estilos `ENTRADA` actuales |
| **Badge** | `neutro` · `exito` · `aviso` · `peligro` · `acento`; con ícono | estados de venta, turno, cajero |
| **Modal** | título, cuerpo, acciones; cierra con Esc y fondo; foco atrapado y devuelto al disparador | reemplaza los `window.confirm` (desactivar cajero, eliminar carro, guardar precio) |
| **Toast** | `exito` · `error` · `info`; 4 s; `aria-live="polite"` | solo para resultados **sin origen en pantalla** (p. ej. sincronización de SPEC-015); las confirmaciones de acciones van **en el lugar** (§4) |
| **Tabla** | encabezado fijo, números a la derecha, fila de totales, desplazamiento horizontal propio en celular | reemplaza `TablaReporte` |
| **EstadoVacio** | ilustración simple + título + texto + acción opcional | listas sin datos |
| **Skeleton** | línea, bloque, tarjeta | carga de listas y tableros; pulso suave, sin animación con movimiento reducido |
| Extras ya existentes que se migran | Encabezado, Diferencia, Fila, TarjetaVenta, TarjetasStock, FormCliente, FiltrosVentas | se rehacen sobre los componentes base |

**Ilustraciones:** íconos SVG propios y simples (pan normal, pan hamburguesa, espiga, carro, caja), en café/dorado. Sin librerías de íconos.

## 4. Movimiento (sutil, con propósito)
Contexto: **herramienta de uso intensivo** (lente de Emil Kowalski como principal; Jakub Krehel para el pulido del portal y del admin). Regla de frecuencia: lo que se hace cientos de veces al día no se anima o es instantáneo.

| Momento | Frecuencia | Animación | Duración / curva |
|---|---|---|---|
| Presionar cualquier botón o tecla | altísima | `scale(0.97)` al presionar | 0 ms al bajar, 160 ms al soltar, `cubic-bezier(0.25,0.46,0.45,0.94)` |
| Escribir en el teclado / cambiar cantidad | altísima | **ninguna** (el número cambia al instante) | — |
| Confirmar venta | alta | **confirmación en el lugar:** el botón Cobrar pasa a "✓ Venta registrada" (fondo `exito`), se mantiene 1,2 s y vuelve; la cifra de entrega hace un fundido rápido | 150 ms entrada, `cubic-bezier(0.22,1,0.36,1)` |
| Cambio de pestaña / selector segmentado | media | el indicador se desliza a la opción elegida; el contenido cambia sin animación | 200 ms, `cubic-bezier(0.25,1,0.5,1)` |
| Toast | baja | entra desde abajo 8 px + opacidad; sale con opacidad | 200 ms entra / 150 ms sale |
| Modal | baja | fondo con opacidad + panel `scale(0.96)→1` | 200 ms, misma curva para ambos |
| Error de validación | media | el mensaje aparece con opacidad (sin sacudidas) | 150 ms |
| Skeleton | — | pulso de opacidad lento | se pausa con movimiento reducido |

**Ajuste "más vida" (pedido por el responsable el 22/12/2026, tras ver la Etapa A: "se siente muy estático").** Se agrega movimiento en transiciones y confirmaciones, siempre rápido (≤ 360 ms) y sin hacer esperar a la cajera:

| Momento | Animación | Duración / curva |
|---|---|---|
| Entrar a una pantalla (una vez) | las tarjetas suben 10 px y aparecen en cascada (40 ms entre una y otra) | 240 ms, curva de entrada |
| Elegir tipo de pan | el ✓ de la tarjeta "salta" (`scale 0.5→1`); los controles aparecen deslizándose 4 px | 220 ms / 160 ms |
| Escribir una cifra o tocar un atajo | el número sube como un contador (sustituye a "ninguna" de la tabla anterior) | 140 ms |
| Empezar una venta (celular) | la barra de Cobrar sube desde abajo; al terminar, el menú inferior vuelve subiendo | 240 ms, curva de movimiento |
| Cambia el total | "Entregar", los renglones de "Ambos", el monto de "Cobrar" y el cambio se actualizan con un deslizamiento corto | 140–160 ms |
| Venta registrada | el botón late una vez (`scale 1→1.03→1`), pasa a oliva y el ✓ se dibuja | 360 ms / 300 ms |
| Monto insuficiente o error del servidor | sacudida corta horizontal (5 px) | 320 ms |
| Pasar el mouse por las tarjetas de tipo (PC) | se levantan 2 px con sombra | 160 ms |

Con `prefers-reduced-motion: reduce`: entradas y contador quedan como fundido de opacidad; barra que sube, ✓ que salta, latido y sacudida se desactivan. Implementado con `@keyframes` en `@theme` (sin librerías).

**Reglas:** solo se animan `transform` y `opacity` (y colores en estados); nunca `width/height/top/left` ni `transition: all`; transiciones CSS (interrumpibles) antes que keyframes; `@starting-style` para entradas; sin animaciones al cargar una pantalla sin acción del usuario; sin librerías de animación.
**`prefers-reduced-motion: reduce`:** se eliminan desplazamientos y escalas; se mantienen cambios de color y opacidad instantáneos o ≤ 100 ms; el pulso del Skeleton se detiene. Todas las tareas se pueden completar igual.

## 5. Pantallas existentes y cómo se rediseña cada una
| Pantalla | Ruta | Rediseño |
|---|---|---|
| **Login** | `/login` | Panel centrado con ilustración de espiga, Selector segmentado Cajero/Administrador, tarjetas de cajero con inicial en círculo, TecladoNumerico `pin`. |
| **Cobro (venta)** — *Etapa A* | `/caja/vender` | Ver §6. |
| Abrir caja | `/caja` | Tarjeta con CampoMonto `xl`, Boton `xl`; stock como tarjetas compactas debajo. |
| Cerrar caja | `/caja/cerrar` | Resumen en Tabla compacta, CampoMonto, diferencia como Badge grande (`exito`/`peligro`), Modal de confirmación. |
| Mis ventas | `/caja/ventas` | Lista de Tarjetas con Badge de estado; solicitar anulación en Modal. |
| Clientes (caja) | `/caja/clientes` | Buscador con resultados en lista, FormCliente en Modal, aviso de duplicado dentro del Modal. |
| Carros | `/caja/carros` | Selector de tarjetas (tipo), Campos numéricos grandes, vista previa en Tarjeta `resaltada`, lista con EstadoVacio. |
| Navegación de la caja | — | Barra inferior fija en celular (Vender · Mis ventas · Clientes · Carros, con íconos); pestañas arriba en PC. |
| Inicio admin | `/admin` | Tablero: 4 cifras en Tarjetas, stock, pendientes como Tarjeta `aviso`, turnos con Badge. Skeleton al cargar. |
| Ventas | `/admin/ventas` | Filtros en panel plegable en celular, Tabla en PC / Tarjetas en celular, pie de totales fijo. |
| Reportes | `/admin/reportes` | Selector de reporte, filtros, Tabla, botones PDF/Excel; PDF y Excel con los mismos colores de marca. |
| Anulaciones | `/admin/anulaciones` | Selector segmentado de 3 pestañas, Tarjetas con acciones, Modal para aprobar/rechazar/anular. |
| Turnos | `/admin/turnos` | Filtros + Tarjetas/Tabla, diferencia como Badge. |
| Carros (admin) | `/admin/carros` | Igual que caja + Modal para corregir y para eliminar (reemplaza `confirm`). |
| Clientes (admin) | `/admin/clientes` | Lista con estadísticas, detalle en panel lateral (PC) o página (celular). |
| Panes | `/admin/panes` | Tarjeta por tipo con ilustración; confirmación en Modal. |
| Cajeros | `/admin/cajeros` | Lista con Badge activo/inactivo; crear/editar en Modal. |
| Cambiar contraseña | `/admin/password` | Formulario centrado de 480 px. |
| Navegación del admin | — | Barra lateral en PC (≥ 1024 px); en celular, menú deslizable actual con íconos. |

## 6. Etapa A — Pantalla de cobro (prototipo para aprobación)
Primero se rediseña **solo** `/caja/vender` (y los componentes base que necesita: Boton, Tarjeta, TecladoNumerico, Selector, CampoMonto, Badge). Se revisa en PC y en celular de 360 px en estos estados: vacío, Normal 100, Ambos 100 + 50, "Por Bs" con monto insuficiente, cliente elegido y venta confirmada. El responsable aprueba **antes** de la Etapa B (proceso de revisión en §7.1).

Diseño de la pantalla de cobro:
- **Celular (una columna):** barra superior (turno abierto + "Cerrar caja"); Selector de tarjetas de tipo de pan con ilustración y precio; Selector segmentado "Por cantidad / Por Bs"; visor grande del valor (`monto` 40 px, tabular); atajos como chips; TecladoNumerico; Cliente y Pago en una fila compacta; **barra fija inferior** con "Entregar: 115 panes (100 + 15 de vendaje)" y Boton `xl` "Cobrar Bs 80,00" (en "Ambos", un renglón por tipo encima). Navegación de la caja en barra inferior **oculta mientras hay una venta en curso**, para no competir con "Cobrar".
- **PC (dos columnas, como la referencia):** izquierda: tipo, modo, visor, atajos y teclado; derecha: Tarjeta "Resumen" con la entrega por tipo, cliente, pago, recibido/cambio y Boton `xl` "Cobrar". Atajos de teclado: números, Retroceso, Enter = Cobrar.
- Sin cambios de lógica: mismo cálculo de `/shared`, mismos endpoints y mismo flujo de ≤ 3 toques en el caso típico.

## 7. Etapa B — Resto de pantallas
Después de aprobada la Etapa A, se aplican tokens y componentes al resto según §5, por grupos (caja → login → admin).

### 7.1 Proceso de revisión visual (vale para esta spec y para todo cambio visual futuro)
_Cambio pedido por el responsable el 22/12/2026: no se toman capturas de pantalla._
1. Se implementa la etapa de diseño que toca.
2. Se compila y se deja lista para verla, con el comando exacto (por ejemplo `npm run produccion`).
3. Se entrega un resumen corto: qué pantallas cambiaron, qué paleta y tipografía se usaron, y qué revisar en PC y en celular.
4. Se **detiene** el trabajo hasta la confirmación del responsable, que lo revisa en su navegador y en su celular.
5. Con "me gusta" o "aprobado" se sigue con la siguiente etapa. Si pide cambios, se aplican y se vuelve al paso 2.

Nunca se avanza a la siguiente etapa de diseño sin la confirmación explícita del responsable.

## 8. Cambios técnicos
- **Modelo de datos:** ninguno. **Endpoints:** ninguno.
- **Archivos:** `frontend/src/index.css` (tokens), `frontend/src/ui/*` (componentes nuevos), pantallas existentes migradas; los componentes viejos se eliminan cuando ya no se usan.
- **Pruebas:** las existentes siguen pasando sin cambios en `shared` y `backend`. Nuevas en `frontend` (Vitest, sin librerías nuevas): (a) **contraste** — función que calcula la razón de contraste de cada par de tokens obligatorio y exige ≥ 4.5:1 (texto) o ≥ 3:1 (texto grande, bordes de controles); (b) helper de variantes de clases. La revisión visual la hace el responsable en su navegador y en su celular (§7.1).
- Se conservan los atributos `data-prueba` y los textos que usan las verificaciones.
- Los colores del PDF/Excel (SPEC-007) se toman de los mismos valores de marca.

## 9. Dependencias nuevas propuestas
| Paquete | Dónde | Justificación |
|---|---|---|
| `@fontsource-variable/figtree` (fuente variable, ~35 KB woff2, licencia OFL) | frontend | Tipografía autoalojada: funciona sin internet (PWA, local-first) y sin depender de Google Fonts. **Alternativa sin dependencia:** usar `system-ui` (Segoe UI en Windows, Roboto en Android) — menos identidad, cero costo. |

No se agregan librerías de componentes, íconos ni animación (sin `motion`, sin `class-variance-authority`): un helper propio de ~20 líneas cubre las variantes.

## 10. Límites y costos de servicios externos
Ninguno (todo es frontend local; la fuente va dentro del paquete).

## 11. Fuera de alcance
Modo oscuro · cambios de textos o flujos · pantallas de la Fase 2 (portal, reservas, etc.: nacen con este sistema en sus specs).

## Checklist de verificación
- [x] Tokens definidos en `@theme` y documentados en esta spec; las pantallas no usan colores sueltos.
- [x] Prueba automática de contraste: todos los pares obligatorios cumplen WCAG 2.2 AA.
- [x] Los 11 componentes base existen, son accesibles por teclado y muestran los estados de §2.5.
- [x] Etapa A: pantalla de cobro en PC y 360 px (6 estados) **aprobada por el responsable** antes de la Etapa B.
- [x] Todas las pantallas de §5 rediseñadas y **aprobadas por el responsable** (§7.1).
- [x] Ninguna pantalla tiene desplazamiento horizontal en 360 px; objetivos táctiles ≥ 48 px (≥ 64 px en teclado y Cobrar).
- [x] Animaciones según §4; con `prefers-reduced-motion` no hay desplazamientos ni escalas y todo funciona.
- [x] `window.confirm` reemplazado por Modal en todas las pantallas.
- [x] La venta típica sigue en ≤ 3 toques; los 10 casos de SPEC-001 se ven igual que antes.
- [x] `npm test` pasa en los tres paquetes sin cambiar pruebas de `shared` ni `backend`; ningún endpoint cambió.

_22/12/2026: Etapa B implementada; pruebas: shared 143, backend 157, frontend 42. Etapa B aprobada por el responsable el 22/12/2026._

## Etapa C — Inicio de sesión y entrada de clientes (tema noche) — implementada 22/12/2026
_Pedido del responsable (22/12/2026) con las referencias `login-pc.png` y `login-celular.png`._
- **Solo** `/login` y `/portal/entrar` usan el tema oscuro "noche". El resto del sistema no cambia.
- **Tokens nuevos** (variante oscura, `index.css`): `noche-fondo`, `noche-superficie`, `noche-elevada`, `noche-borde`, `noche-control`, `noche-texto`, `noche-texto-suave`, `oro`, `oro-intenso`, `sobre-oro`, `noche-exito`, `noche-aviso`, `noche-peligro`, `noche-peligro-suave` y `--font-marca`. Su contraste se verifica en `design-system.test.ts` (texto ≥ 4,5:1; bordes y foco ≥ 3:1).
- **Clases:** `.fondo-noche` (resplandor ámbar difuso), `.vidrio` (panel translúcido con desenfoque), `.brillo-oro` (halo dorado que respira; con movimiento reducido queda fijo) y `animate-panel` (entrada de los paneles).
- **Logo:** espiga dorada + "EL TRIGAL" en Cinzel (OFL, autoalojada) + "Panadería Tradicional · Potosí".
- **PC:** barra superior con conexión ("Servidor conectado" / "Sin conexión") y hora; paneles Administración (Google con "o entrar con usuario y contraseña") y Cajera / Mostrador ("¿Quién eres?" → PIN con casillas, teclado de 64 px con Borrar y ⌫, "Entrar a caja", "Cambiar de cajero", "Modo sin conexión disponible"); enlace "¿Eres cliente? Entra aquí".
- **Celular:** selector "Clientes | Personal" (en un dispositivo del personal abre en "Personal"); Clientes con título, tarjeta "Stock aproximado y reservas", Google e ilustración del horno (no había `diseno/fotos/login-pan.jpg`); Personal con el panel de la cajera y "¿Eres administrador?".
- La autenticación y los endpoints no cambian (SPEC-002, SPEC-009).
