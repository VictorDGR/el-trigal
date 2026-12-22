# SPEC-010 — Portal del cliente (portada pública)

**Estado:** APROBADA (por el responsable, 22/12/2026, con las decisiones P1–P6 confirmadas)
**Depende de:** SPEC-005 (carros y stock), SPEC-008 (design system), SPEC-009 (Google Auth y perfil de cliente)
**Constitución:** Enmienda 1: E2 (sin disco, sin estado en memoria), E4 (roles), E6 (privacidad), E9 (reservas y stock), E10 (diseño), E12 (modelo de datos)
**Skills de diseño leídas:** tailwind-design-system, ui-skills, ui-animation, design-motion-principles. Es una portada que se visita **poco** (una vez al día como mucho), así que se permite movimiento expresivo. Pesan más las ideas de Jakub (pulido) y de Jhey (encanto) que las de Emil (rapidez), salvo en los controles, que responden al instante.

---

## Decisiones del responsable (22/12/2026)

| # | Decisión | Recomiendo |
|---|---|---|
| P1 | ¿Qué muestra la raíz `/`? | **La portada pública** cuando no hay sesión, que es la dirección que se comparte. Con sesión de cajero o admin va a su panel. Los equipos de la tienda usan `/login` con un acceso directo (ver §6.5, nota para el personal). La PWA de clientes usa `start_url: "/"`. |
| P2 | Un cajero o admin con sesión, ¿puede ver `/portal`? | **Sí.** Es pública. En la barra, en lugar de "Entrar" ve "Ir a mi panel". Esto cambia la regla de SPEC-009 §5 que mandaba a esos roles a su inicio. |
| P3 | ¿Dónde se guardan las fotos? | **En la base de datos**, redimensionadas y comprimidas al subir: **1600 px como máximo de lado y unos 300 KB, en WebP o JPEG**. Sin librerías (ver §3.3). |
| P4 | Título del hero y palabra en dorado | "Pan **calientito**, recién salido del horno". Se edita en `/admin`. |
| P5 | Fotos iniciales | **Ilustraciones SVG originales** por ahora; el responsable subirá sus fotos desde el admin. |
| P6 | WhatsApp, dirección y horario | Hasta que el responsable los complete en "Página del negocio", los botones de WhatsApp y Maps **no se muestran**. Horario inicial: lunes a sábado de 06:00 a 20:00 y domingo de 06:00 a 12:00, editable. |

---

## 1. Objetivo
- Hacer una portada pública y atractiva, al estilo de una página moderna de producto, con la identidad de El Trigal: café, dorado, crema y Figtree.
- La portada muestra el pan que hay ahora, de forma aproximada y sin cifras exactas, y la información del negocio.
- Invita a reservar. Reservar y ver "Mis reservas" exige entrar con Google (SPEC-009); las reservas reales llegan en SPEC-011.
- El admin edita los textos, el horario, los contactos y las fotos sin tocar código.

## 2. Dependencias
- **Specs:** SPEC-005 (`stock()`), SPEC-008 (tokens y componentes), SPEC-009 (sesión CLIENTE, `/portal/entrar`, `/portal/bienvenida`).
- **Variables de entorno:** ninguna obligatoria. Opcional: `VITE_URL_PUBLICA`, la dirección pública para las etiquetas Open Graph (§6). En local queda vacía.
- **Cambios a SPEC-009** (se actualiza esa spec al implementar):
  - `/portal` pasa a ser **pública** (P2).
  - El inicio provisional del cliente (saludo, vínculo y perfil) se muda a **`/portal/cuenta`**, que es protegida.
  - `/portal/bienvenida` y `/portal/cuenta` siguen exigiendo sesión CLIENTE.

## 3. Modelo de datos
Una migración versionada (`spec010_pagina_del_negocio`). Solo agrega tablas; no toca nada que ya exista (E12).

### 3.1 `ConfiguracionNegocio` (una sola fila, `id = 1`)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `Int @id @default(1)` | Siempre 1. |
| `heroTitulo` | `String` | 10–80 caracteres. Por defecto: "Pan calientito, recién salido del horno". |
| `heroDestacado` | `String` | Palabra o frase del título que va en dorado; debe estar dentro de `heroTitulo`. Por defecto: "calientito". |
| `heroSubtitulo` | `String` | 10–160 caracteres. Por defecto: "Pan normal y de hamburguesa, hecho cada mañana en Potosí. Resérvalo desde tu celular y recógelo calientito." |
| `historia` | `String` | 0–1200 caracteres. Por defecto, un texto corto genérico, editable. |
| `direccion` | `String?` | Hasta 150 caracteres. |
| `enlaceMaps` | `String?` | Debe empezar con `https://maps.app.goo.gl/`, `https://goo.gl/maps/` o `https://www.google.com/maps`. |
| `whatsapp` | `String?` | Guardado normalizado como `591` + 8 dígitos. Acepta `+591 7…`, espacios y guiones (la misma regla que el celular de SPEC-009). |
| `franja` | `String[]` | De 2 a 8 frases de 3–40 caracteres. Por defecto: "Recién horneado", "15 % de yapa en pan normal", "Reserva desde tu celular", "Pan para hamburguesa", "Hecho en Potosí". |
| `horario` | `Json` | 7 días, `[{ dia: 1..7, abierto: bool, abre: "HH:MM", cierra: "HH:MM" }]`. Se valida con Zod y `abre < cierra`. |
| `actualizadoEn` | `DateTime @updatedAt` | |
| `actualizadoPorId` | `Int?` → `Usuario` | |

- El seed crea la fila con los valores por defecto si no existe.
- Si la fila faltara, los endpoints públicos responden con los mismos valores por defecto, que viven en `/shared`.

### 3.2 `FotoNegocio`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `Int @id @default(autoincrement())` | |
| `categoria` | `CategoriaFoto` (enum nuevo: `PAN`, `LOCAL`) | |
| `tipoPanId` | `Int?` → `TipoPan` | Obligatorio si `categoria = PAN`. |
| `mime` | `String` | `image/webp` o `image/jpeg`. El admin puede elegir JPG, PNG o WebP; el navegador lo convierte antes de subir. |
| `datos` | `Bytes` | Unos 300 KB; el servidor rechaza más de 350 KB. |
| `ancho`, `alto` | `Int` | Evitan saltos de diseño mientras carga la foto. |
| `version` | `String` | Hash corto del contenido, para la caché. |
| `textoAlternativo` | `String` | 3–150 caracteres, **obligatorio** (accesibilidad). |
| `orden` | `Int @default(0)` | |
| `creadaEn` | `DateTime @default(now())` | |
| `creadaPorId` | `Int?` → `Usuario` | |

- Límites: **2 fotos por tipo de pan** (se usa la primera según `orden`) y **8 fotos del local** (galería).
- Índice: `@@index([categoria, tipoPanId, orden])`.

### 3.3 Por qué las fotos van en la base (P3)
- **E2** prohíbe escribir en el disco del servidor; en la nube ese disco se borra.
- En la base las fotos viven con el resto de los datos, entran en los respaldos y en la migración a la nube (SPEC-016), y no suman un servicio externo con su propia cuenta y su propio costo.
- El tamaño es chico: 8 + 2 × tipos ≈ 12 fotos × 300 KB = **menos de 4 MB**. El plan gratuito de Neon o Supabase da 500 MB.
- **La optimización se hace en el navegador del admin:**
  - `canvas` redimensiona a **1600 px como máximo de lado** y exporta **WebP** (o **JPEG** si el navegador no sabe exportar WebP).
  - Empieza con calidad 0,82 y la baja de a 0,08 (hasta 0,5) hasta que pese **unos 300 KB**; si aún pesa más, reduce el tamaño un 15 % y repite.
  - **No hace falta librería:** `canvas.toBlob` viene en todos los navegadores actuales. Si se usara una librería como `browser-image-compression` (unos 40 KB), solo agregaría lo mismo que ya da el navegador.
  - El servidor no necesita librerías de imágenes, y además se borran los datos EXIF, como la ubicación GPS del celular.
- **El servidor solo verifica:** los primeros bytes (que de verdad sea WebP o JPEG), el tamaño de **350 KB como máximo** (margen sobre los 300 KB) y el ancho y alto (1600 px como máximo).
- **Entrega:** `GET /api/publico/fotos/:id?v=<version>` con `Cache-Control: public, max-age=31536000, immutable`. Así el navegador (y luego la CDN) la descarga una sola vez.
- **Si un día hacen falta muchas fotos:** se cambia a un servicio de almacenamiento sin tocar las pantallas, porque las URLs ya pasan por el endpoint.

### 3.4 Fotos iniciales (P5)
- Se usan **ilustraciones SVG originales** dentro del frontend: un pan normal redondo dorado, un pan de hamburguesa con sésamo, granos de trigo y migas. No se usa ninguna imagen de internet.

## 4. Disponible aproximado (sin depender de SPEC-011)
- **Fórmula:** `disponible(tipo) = carros del día − panes entregados en ventas VÁLIDAS del día`. Reutiliza el `stock()` de SPEC-005, sin duplicar la cuenta.
- **Se publica redondeado hacia abajo a decenas:** `aprox = floor(disponible / 10) × 10`.
  - Si `aprox ≥ 10`: "~120 u. · Aproximado, sujeto a confirmación en mostrador".
  - Si `aprox ≤ 0` o no hay carros: "Consultar en mostrador".
- **SPEC-011** le restará las reservas pendientes y confirmadas no entregadas.
- **Privacidad (E6):** el endpoint público **nunca** devuelve cifras exactas, ventas, montos ni datos de clientes; solo el número redondeado. `actualizadoEn` es el momento del cálculo, redondeado al minuto, y no revela cuándo fue la última venta.

## 5. Endpoints

**Públicos (`@Publico()`, solo lectura)**

| Método | Ruta | Respuesta | Errores |
|---|---|---|---|
| GET | `/api/publico/negocio` | `{ heroTitulo, heroDestacado, heroSubtitulo, historia, direccion, enlaceMaps, whatsapp, franja, horario, fotos: [{ id, categoria, tipoPanId, ancho, alto, textoAlternativo, url }] }` | — |
| GET | `/api/publico/pan` | `{ actualizadoEn, tipos: [{ id, nombre, precioCentavos, vendajePorcentaje, umbralVendajeCentavos, disponibleAprox: number \| null }] }`. Solo tipos activos. `null` = "Consultar en mostrador". | — |
| GET | `/api/publico/fotos/:id` | La imagen, con su `Content-Type`, la caché de §3.3 y `ETag` | 404 "Foto no encontrada" |

**Admin (`@Roles('ADMIN')`)**

| Método | Ruta | Cuerpo | Respuesta | Errores (en español) |
|---|---|---|---|---|
| GET | `/api/negocio` | — | Igual que el público, más `actualizadoEn` | — |
| PUT | `/api/negocio` | Todos los textos, el horario, la franja y los contactos | La configuración guardada | 400, por ejemplo: "El título debe tener entre 10 y 80 caracteres" · "La palabra destacada debe estar dentro del título" · "El enlace de Maps debe ser de Google Maps" · "El WhatsApp debe ser un celular de Bolivia (8 dígitos, empieza con 6 o 7)" · "La franja debe tener entre 2 y 8 frases" · "El horario del lunes: la hora de apertura debe ser antes del cierre" |
| POST | `/api/negocio/fotos?categoria=PAN&tipoPanId=1&alt=…` | Bytes de la imagen ya optimizada; `Content-Type: image/webp` o `image/jpeg` | La foto creada (sin bytes) | 415 "Formato no permitido: usa JPG o WebP" · 413 "La foto pesa demasiado (máximo 350 KB). Vuelve a elegirla para optimizarla." · 400 "La foto mide más de 1600 px de lado" · 400 "Escribe una descripción de la foto" · 400 "Elige el tipo de pan" · 409 "Ya hay 8 fotos del local: borra una antes de subir otra" · 409 "Ese pan ya tiene 2 fotos" |
| PATCH | `/api/negocio/fotos/:id` | `{ textoAlternativo?, orden? }` | La foto | 404 "Foto no encontrada" · 400 |
| DELETE | `/api/negocio/fotos/:id` | — | `{ ok: true }` | 404 "Foto no encontrada" |

- La subida usa `express.raw` (Express ya viene con NestJS; no es una dependencia nueva), con un límite de 350 KB **solo en esa ruta**.
- Los esquemas Zod van en `/shared/src/esquemas/negocio.ts`.

## 6. Pantallas (design system SPEC-008)

### 6.1 Rutas

| Ruta | Acceso | Contenido |
|---|---|---|
| `/` | público | La portada si no hay sesión (P1); con sesión de cajero o admin, su panel. |
| `/portal` | público | La portada (§6.2). |
| `/portal/entrar` | público | Sin cambios (SPEC-009). |
| `/portal/bienvenida` | CLIENTE | Sin cambios (SPEC-009). |
| `/portal/cuenta` | CLIENTE | El antiguo inicio provisional: saludo, estado del vínculo con sus acciones, perfil y editar. |
| `/admin/negocio` | ADMIN | "Página del negocio" (§6.4). Se agrega al menú del admin. |

### 6.2 Portada: secciones en orden
1. **Barra superior** (fija, con fondo translúcido y desenfoque al bajar):
   - espiga + "El Trigal";
   - enlaces que llevan con desplazamiento suave a cada sección: Inicio · Nuestro pan · Mis reservas · Nosotros;
   - a la derecha, **"Entrar"** (→ `/portal/entrar`), o el **avatar** del cliente con un menú (Mi cuenta, Salir), o **"Ir a mi panel"** para cajero o admin (P2);
   - **en el celular:** logo + botón "Entrar" o avatar + botón de menú (48 px) que abre un `Modal` de hoja con los enlaces.
2. **Hero** (2 columnas en PC; en el celular, texto arriba y pan abajo):
   - **Texto:**
     - título grande, `clamp(2.5rem, 7vw, 4.5rem)`, con `heroDestacado` en dorado (token nuevo `acento-texto`, §6.6);
     - subtítulo;
     - botones **"Reservar pan"** (principal, `lg`) y **"Escríbenos por WhatsApp"** (secundario, con ícono; solo si hay número).
   - **Escena del pan:**
     - el pan en grande (foto del tipo elegido o SVG) sobre un círculo dorado suave con un halo;
     - alrededor flotan **como máximo 10 partículas** (granos de trigo, migas y puntos de harina) en 3 capas con distinta velocidad.
   - **Selector de producto** debajo del pan (`SelectorSegmentado` Pan normal / Pan hamburguesa, leído de `/api/publico/pan`). Al cambiar:
     - el pan sale (baja 24 px, gira −8° y se desvanece en 180 ms) y entra el nuevo (sube desde 24 px con un leve rebote en 260 ms);
     - el nombre y el precio cambian con un fundido vertical;
     - la etiqueta muestra **"+15 % de yapa desde Bs 10"** o **"Sin vendaje"**, calculada con `vendajePorcentaje` y `umbralVendajeCentavos` de la base.
   - **Interacción:**
     - **PC** (`hover: hover` y `pointer: fine`): el pan se inclina hacia el cursor (como máximo 10°), se eleva 8 px y suelta 3 migas que caen con gravedad.
     - **Celular:** un toque produce el mismo efecto una vez (rebote + 3 migas); en reposo el pan flota suave (sube y baja 6 px en 4 s).
   - **Datos rápidos** (3 chips con ícono): "Recién horneado" · "Reserva desde tu celular" · "Hoy: 06:00–20:00", con el horario de hoy en la hora de La Paz, o "Hoy cerrado".
   - **"Reservar pan":**
     - sin sesión → `/portal/entrar`;
     - con sesión → va a **Mis reservas** (§6.2.5), que en SPEC-010 muestra "Muy pronto podrás reservar aquí".
3. **Franja animada:**
   - las frases de `franja` en mayúsculas, separadas por "·", sobre fondo café con texto crema;
   - se desliza en bucle de forma continua (40 s por vuelta) y se detiene al pasar el mouse;
   - el contenido se duplica para que el bucle no tenga corte, y la copia lleva `aria-hidden`.
4. **"Hay pan ahora"** (`#pan`):
   - una `Tarjeta` por tipo activo: foto o SVG, nombre, precio "Bs 0,80 c/u", vendaje (`Badge` acento) y el disponible aproximado de §4 con un `Badge` éxito ("~120 u.") o neutro ("Consultar en mostrador");
   - debajo, en letra chica: "Aproximado, sujeto a confirmación en mostrador · Actualizado 10:42";
   - se actualiza cada 60 s mientras la pestaña está visible;
   - mientras carga: `Skeleton`.
5. **Mis reservas** (`#reservas`):
   - **con sesión:** "Tus próximas reservas" con un `EstadoVacio`: "Aún no tienes reservas. Muy pronto podrás reservar desde aquí." y el botón "Nueva reserva" desactivado con la ayuda "Disponible pronto". Los datos reales llegan con SPEC-011.
   - **sin sesión:** tarjeta "Entra para reservar" con el botón de Google (`BotonGoogle`). Desde el celular por IP aparece el aviso de SPEC-009.
6. **Cómo funciona:** 3 pasos con número grande, ícono y texto; se conectan con una línea punteada en PC y quedan en columna en el celular.
   1. **Elige tu pan**: tipo y cantidad.
   2. **Reserva**: desde tu celular.
   3. **Recógelo calientito**: "La cajera confirma que tu pan está listo, para que no vengas en vano."
7. **Sobre El Trigal** (`#nosotros`):
   - la historia;
   - una **galería** de las fotos del local: grilla de 2 columnas en el celular y 3–4 en PC; al tocar una foto se abre ampliada en un `Modal` con su texto alternativo como pie;
   - la dirección con "Cómo llegar" (enlace a Google Maps en una pestaña nueva; no se incrusta el mapa, por privacidad y rendimiento);
   - una **tabla de horario** por día con el día de hoy resaltado;
   - el botón de WhatsApp.
8. **Pie:** espiga + "El Trigal", horario resumido, WhatsApp y "Hecho en Potosí".

### 6.3 Mensajes y estados
- **Sin conexión:** `Aviso` "No pudimos cargar la información. Revisa tu conexión." con "Reintentar".
- **Galería vacía:** la galería no se muestra.
- **WhatsApp o Maps sin completar:** sus botones no se muestran (P6).

### 6.4 `/admin/negocio`: Página del negocio
Formulario por secciones en `Tarjeta`, con "Guardar cambios" (confirmación en el mismo lugar: el botón pasa a "Guardado ✓" durante 1,2 s) y "Ver página" (abre `/portal` en una pestaña nueva).
1. **Portada:** título, palabra destacada (con vista previa en vivo del título con la palabra en dorado) y subtítulo.
2. **Franja:** lista de frases con agregar, quitar y reordenar (botones ↑ ↓, accesibles por teclado).
3. **Historia:** área de texto con contador de 1200 caracteres.
4. **Contacto:** WhatsApp (se normaliza al salir del campo), dirección y enlace de Maps con su ayuda: "En Google Maps: Compartir → Copiar vínculo".
5. **Horario:** 7 filas con día, interruptor Abierto/Cerrado y horas de apertura y cierre (`input type="time"`).
6. **Fotos:**
   - **Pan:** por cada tipo, su foto principal con "Cambiar" y "Quitar".
   - **Local:** grilla con "+ Subir foto", texto alternativo editable, ↑ ↓ y quitar (`ModalConfirmar`).
   - **Al subir:**
     1. se elige el archivo;
     2. se optimiza en el navegador (`Skeleton` con "Optimizando…");
     3. se pide la descripción (obligatoria);
     4. se sube;
     5. se muestra el peso final ("Optimizada: 180 KB").

### 6.5 Nota para el personal (P1)
- **El acceso directo del celular o la PC de caja se crea desde `/login`, no desde `/`.** En `/login`, debajo de la tarjeta, aparece el texto: "Agrega esta página a tu pantalla de inicio para entrar rápido."
- **Para que un dispositivo de la tienda nunca caiga en la portada:**
  - cuando alguien entra con PIN o con contraseña, el navegador guarda la marca `el-trigal.dispositivo = personal` (en `localStorage`, en el propio dispositivo; el servidor no guarda nada);
  - en ese dispositivo, `/` sin sesión lleva a `/login`;
  - la marca se borra con "Este dispositivo es de un cliente" (enlace pequeño en `/login`).
- **La PWA usa `start_url: "/"`:** el cliente que la instala abre la portada.
- El pie de la portada tiene un enlace discreto **"Acceso del personal"** → `/login`.

### 6.6 Diseño y movimiento
- **Token nuevo `--color-acento-texto: oklch(55% 0.12 68)`:** un dorado oscuro para texto sobre crema, con **4,65:1** de contraste, medido con `contraste.ts`. Se agrega a la prueba de contraste. El `acento` actual queda para fondos, bordes y decoración (2,1:1, no apto para texto).
- **Fondo de la portada:** crema (`fondo`) con un degradado radial dorado suave detrás del pan y una textura de "harina" en SVG (puntos muy tenues).
- **Movimiento:** CSS (`@keyframes` y transiciones) y un hook propio de unas 40 líneas para la inclinación, que actualiza variables CSS con `requestAnimationFrame`. **No hace falta Motion ni otra librería.**
  - Solo se animan `transform` y `opacity`.
  - `will-change` se pone únicamente mientras el pan está en movimiento.
  - Las partículas y la franja se **pausan fuera de pantalla** (`IntersectionObserver` + `animation-play-state`) y cuando la pestaña está oculta.
  - Hay como máximo 10 partículas y 3 migas por interacción. Las migas son nodos reutilizados, no se crean en cada toque.
  - La inclinación y el halo siguen al cursor sin retraso (sin curva de aceleración) y vuelven con un resorte suave de 300 ms al salir.
  - La primera carga del hero entra en cascada: título, subtítulo, botones y pan, 60 ms entre cada uno, una sola vez.
- **`prefers-reduced-motion`:** no hay flotación, partículas, inclinación, cascada ni franja en movimiento (queda fija, con las frases en una fila que se puede desplazar). El cambio de producto es un fundido de 150 ms.
- **Imágenes:** el pan del hero carga primero (`fetchpriority="high"`, con `width` y `height`); la galería se carga al bajar (`loading="lazy"`).
- **Rendimiento:** no se descarga ninguna fuente nueva (Figtree ya está). Las ilustraciones SVG van dentro del código y pesan menos de 15 KB en total.

## 7. SEO y vista previa al compartir
- En `index.html`:
  - `<title>`: "El Trigal · Panadería en Potosí";
  - `meta description`;
  - `theme-color` café;
  - Open Graph (`og:title`, `og:description`, `og:image`, `og:type=website`, `og:locale=es_BO`) y `twitter:card=summary_large_image`.
- **`og:image`:** `frontend/public/og-el-trigal.png`, de 1200 × 630, con una ilustración original (espiga, pan, "El Trigal · Potosí"). Se genera una vez desde un SVG propio y se guarda en el repositorio.
- **Dirección absoluta:** WhatsApp necesita la dirección completa de la imagen. Se arma con `VITE_URL_PUBLICA` al compilar. **En local la vista previa no funciona**, porque WhatsApp no llega a `localhost` ni a una IP privada; queda lista para SPEC-016.
- Cada ruta del portal cambia `document.title` ("Mi cuenta · El Trigal", etc.).

## 8. Accesibilidad
- Contraste del design system más el nuevo `acento-texto`.
- Toda imagen lleva texto alternativo; las partículas, el halo y la copia de la franja son decorativos (`aria-hidden`).
- Navegación completa con teclado:
  - enlaces de la barra, selector de producto (grupo de radio), galería y `Modal`;
  - foco visible (SPEC-008);
  - la inclinación no se activa con el teclado ni es necesaria para usar nada.
- "Saltar al contenido" como primer elemento enfocable.
- Títulos en orden (un solo `h1` en el hero).

## 9. Dependencias nuevas propuestas
**Ninguna.**
- El movimiento se hace con CSS y un hook propio.
- La optimización de imágenes se hace con `canvas` en el navegador.
- La subida usa `express.raw`, que ya viene con NestJS.
- No se usan Motion, sharp ni multer.

## 10. Límites y costos de servicios externos
- **No usa servicios externos.**
- WhatsApp y Google Maps son solo enlaces (`wa.me` y la URL de Maps): sin API, sin claves y sin costo.
- La base guarda menos de 5 MB de fotos (§3.3).

## 11. Fuera de alcance
- Crear, ver o cancelar reservas: SPEC-011.
- Ver las reservas en el mostrador: SPEC-012.
- Mapa incrustado, reseñas, chat y blog.
- Vista previa real en WhatsApp: SPEC-016.
- Varios idiomas.

## 12. Etapas de implementación (proceso visual de CLAUDE.md, sin capturas)
- **Etapa A:**
  - migración y seed de `ConfiguracionNegocio` (solo lectura todavía);
  - `GET /api/publico/pan` y `GET /api/publico/negocio`;
  - barra superior + hero completo (selector, interacción, partículas, datos rápidos);
  - token `acento-texto`;
  - cambio de rutas (`/`, `/portal` pública, `/portal/cuenta`).
  - → Te doy el comando y qué revisar, y **me detengo** hasta tu "aprobado".
- **Etapa B:**
  - franja, "Hay pan ahora", Mis reservas, Cómo funciona, Sobre El Trigal y pie;
  - `FotoNegocio` y sus endpoints;
  - `/admin/negocio`;
  - SEO / Open Graph.
  - → Otra pausa hasta tu "aprobado".

## 13. Pruebas automáticas
- **Backend:**
  - disponible redondeado (0, 9, 10, 127, sin carros, ventas anuladas que no descuentan, tipo inactivo oculto);
  - el endpoint público no devuelve montos ni cifras exactas: se revisan las claves de la respuesta;
  - validación del PUT con cada mensaje;
  - subida de fotos: formato por los primeros bytes, más de 350 KB, más de 1600 px, falta de descripción, límites de 8 y 2, y cajero o cliente → 403;
  - caché (`Cache-Control`, `ETag`, 304);
  - todos los endpoints nuevos con `@Publico` o `@Roles` (la prueba de SPEC-009 ya lo exige).
- **Shared:** esquemas de `negocio.ts` (horario, WhatsApp, Maps, franja, título con la palabra destacada).
- **Frontend:**
  - etiqueta de vendaje ("+15 % de yapa desde Bs 10" / "Sin vendaje");
  - texto del disponible;
  - horario de hoy en la hora de La Paz;
  - contraste de `acento-texto`.
- Las pruebas que ya existen siguen pasando.

## Checklist de verificación
- [x] Migración `spec010_pagina_del_negocio` aplicada (`ConfiguracionNegocio`, `FotoNegocio`, `CategoriaFoto`) sin tocar datos existentes; el seed crea la configuración por defecto.
- [x] `/` y `/portal` muestran la portada sin sesión, también desde el celular por IP; `/portal/cuenta` exige sesión de cliente.
- [x] En `/login` aparece "Agrega esta página a tu pantalla de inicio para entrar rápido"; un dispositivo donde ya entró el personal abre `/login` desde `/`; el pie tiene "Acceso del personal".
- [x] El hero se ve espectacular en PC y en 360 px, sin desplazamiento horizontal: título con la palabra en dorado, pan grande con partículas y selector de producto con transición.
- [x] El precio y la etiqueta de vendaje del hero y de las tarjetas salen de la base: si el admin cambia el precio, la portada lo muestra.
- [x] Inclinación con el mouse y migas en PC; un toque con el mismo efecto y flotación suave en el celular.
- [x] Con `prefers-reduced-motion` no hay flotación, partículas, inclinación ni franja en movimiento, y todo funciona.
- [x] "Hay pan ahora" muestra "~N u. · Aproximado…" redondeado a decenas, o "Consultar en mostrador", con la hora de actualización; el endpoint público no expone cifras exactas, montos ni clientes.
- [x] Mis reservas: sin sesión invita a entrar; con sesión muestra el estado vacío.
- [x] El admin edita textos, franja, historia, contacto y horario en "Página del negocio", y la portada los muestra sin tocar código.
- [x] El admin sube fotos (redimensionadas a 1600 px y comprimidas a unos 300 KB en WebP o JPEG en el navegador, con descripción obligatoria); se ven en la portada con caché; nada se escribe en el disco del servidor.
- [x] Sin WhatsApp o Maps completados, sus botones no aparecen.
- [x] Título, descripción y etiquetas Open Graph presentes en `index.html`, con `og-el-trigal.png` original.
- [x] Navegación completa con teclado, textos alternativos y "Saltar al contenido".
- [x] Fluido en un celular de gama media: solo `transform` y `opacity`, como máximo 10 partículas, y pausa fuera de pantalla.
- [x] Etapa A (hero) aprobada por el responsable (22/12/2026); Etapa B aprobada por el responsable (22/12/2026).
- [x] `npm test` pasa en los tres paquetes.


_22/12/2026: Etapas A y B implementadas. Pruebas: shared, backend y frontend en verde. Los puntos visuales los revisó y aprobó el responsable (Etapa B aprobada el 22/12/2026). WhatsApp cargado por el responsable: 73891331._

---

## Anexo: pedido original del responsable (22/12/2026)

> Redacta SPEC-010 (Portal del cliente) en APROBADO. No escribas código todavía. Antes de redactar, lee las skills de diseño (tailwind-design-system, ui-skills, ui-animation, design-motion-principles) y el design system de SPEC-008.
> 
> ## Idea
> Un inicio para clientes que se vea muy atractivo, estilo landing moderna de producto, inspirado en páginas de bebidas con el producto grande y elementos flotantes, pero con la identidad de El Trigal (café, dorado, crema, Figtree).
> 
> ## Acceso
> - /portal es PÚBLICO: cualquiera ve la portada, el pan disponible y la información del negocio.
> - Reservar y "Mis reservas" requieren entrar con Google (SPEC-009). Si no hay sesión, se muestra "Entra para reservar".
> 
> ## Secciones del inicio (en este orden)
> 1. Barra superior: logo de la espiga + "El Trigal", enlaces (Inicio, Nuestro pan, Mis reservas, Nosotros) y botón "Entrar" o el avatar del cliente. En el celular, menú compacto.
> 2. Hero:
>    - Título grande con una palabra destacada en dorado (propuesta: "Pan calientito, recién salido del horno"), subtítulo corto y botones "Reservar pan" (principal) y "Escríbenos por WhatsApp" (secundario).
>    - A la derecha (debajo en el celular): el pan en grande con granos de trigo, migas y harina flotando suavemente alrededor.
>    - Selector de producto debajo del pan (Pan normal / Pan hamburguesa): al cambiar, el pan sale y entra con una transición, y cambian el nombre, el precio y la etiqueta ("+15 % de yapa" o "Sin vendaje").
>    - Interacción: al pasar el mouse sobre el pan, se inclina y se eleva levemente siguiendo el cursor, y suelta algunas migas. En el celular (sin hover), un toque produce el mismo efecto y en reposo el pan flota suave.
>    - Datos rápidos con íconos: "Recién horneado", "Reserva desde tu celular", horario de hoy.
> 3. Franja animada que se desliza en bucle: "RECIÉN HORNEADO · 15 % DE YAPA EN PAN NORMAL · RESERVA DESDE TU CELULAR · PAN PARA HAMBURGUESA · ...".
> 4. "Hay pan ahora": una tarjeta por tipo de pan con foto, precio, vendaje y disponible aproximado ("~120 u. · Aproximado, sujeto a confirmación en mostrador", o "Consultar en mostrador" si es ≤ 0), con la hora de la última actualización. Precio y vendaje se leen de la BD.
> 5. Mis reservas (si hay sesión): resumen de las próximas reservas con su estado (pendiente / confirmada) y botón "Nueva reserva". Sin sesión: tarjeta que invita a entrar. En SPEC-010 esta sección muestra el estado vacío; los datos reales llegan con SPEC-011.
> 6. "Cómo funciona" en 3 pasos: Elige tu pan → Reserva → Recógelo calientito (la cajera confirma que el pan está listo, para que no vengas en vano).
> 7. Sobre El Trigal: historia corta, galería de fotos, dirección con enlace a Google Maps, horario por día y botón de WhatsApp.
> 8. Pie: logo, horario, WhatsApp y "Hecho en Potosí".
> 
> ## Contenido editable (para no tocar código)
> - Nueva sección en /admin "Página del negocio" para editar: título y subtítulo del hero, historia, dirección, enlace de Maps, horario por día, número de WhatsApp, textos de la franja y fotos (subida de imágenes del pan y del local).
> - Define el modelo de datos (por ejemplo, ConfiguracionNegocio y FotoNegocio) cumpliendo E12. Las imágenes deben guardarse de forma compatible con la nube (E2: nada en disco del servidor); propón cómo (por ejemplo, en la base como bytes optimizados por ahora, o un servicio de almacenamiento) y justifica.
> - Imágenes: se usan mis fotos de diseno/fotos/ como iniciales. Si no hay, ilustraciones SVG originales. Nada de imágenes de internet sin licencia.
> 
> ## Disponibilidad
> - Para no depender de SPEC-011, SPEC-010 incluye un endpoint público de solo lectura con el disponible aproximado = carros del día − panes entregados en ventas válidas, redondeado hacia abajo a decenas. SPEC-011 le sumará el descuento de reservas.
> - No exponer cifras exactas de ventas ni datos de clientes en endpoints públicos.
> 
> ## Animaciones
> - Todas con propósito y suaves, siguiendo las skills de animación. Respetan prefers-reduced-motion (sin flotación ni partículas; solo transiciones mínimas).
> - Rendimiento: deben ir fluidas en un celular de gama media. Limita el número de partículas y anima solo transform y opacity.
> - Si necesitas una librería de animación (por ejemplo, Motion), propónla en la spec con justificación y versión; si se puede con CSS, prefiere CSS.
> 
> ## Requisitos generales
> - Celular primero (360 px sin desplazamiento horizontal), y que se vea espectacular en PC.
> - SEO básico: título, descripción y vista previa al compartir por WhatsApp (Open Graph).
> - Accesible: contraste del design system, textos alternativos en las imágenes y navegación con teclado.
> - La limitación de SPEC-009 se mantiene (en local, Google solo funciona desde la PC); la portada pública sí debe verse desde el celular.
> 
> ## Proceso
> - Muéstrame la spec en borrador para aprobarla.
> - Al implementarla, sigue el proceso visual de CLAUDE.md: sin capturas; primero solo el hero (Etapa A), me dices cómo verlo y te detienes hasta que yo diga "aprobado"; después el resto de las secciones (Etapa B), con otra pausa.