# SPEC-002 — Autenticación y roles

**Estado:** APROBADA
**Depende de:** SPEC-001

## Objetivo
Login diferenciado: admin con usuario + contraseña y cajero con PIN rápido. Rutas protegidas por rol.

## Dependencias nuevas (aprobadas para esta spec)
| Paquete | Versión | Dónde | Para qué |
|---|---|---|---|
| `@nestjs/jwt` | 11.0.2 | backend | Firmar y verificar los JWT (Constitución §2: "JWT"). Compatible con NestJS 11. (La 12.x solo se distribuye como ESM y Jest no puede cargarla en Node 22; cambio aprobado por el responsable.) |
| `react-router` | 8.5.5 | frontend | Rutas `/login`, `/caja`, `/admin` y redirecciones por rol. Se usa solo como librería de rutas (modo declarativo), sin el modo framework ni su plugin de Vite. |

No se agregan otras dependencias (nada de Passport ni librerías de íconos).

## Backend (módulo `auth`)
| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| POST | `/api/auth/admin` | `{ usuario, password }` | `{ token, usuario: {id, nombre, rol} }` |
| POST | `/api/auth/pin` | `{ cajeroId, pin }` | `{ token, usuario }` |
| GET | `/api/auth/cajeros` | — | `[{ id, nombre }]` solo cajeros activos (para la pantalla de PIN) |
| GET | `/api/auth/yo` | — (token) | usuario actual |
| PATCH | `/api/auth/admin/password` | `{ passwordActual, passwordNueva }` (token ADMIN) | `{ ok: true }` |

- JWT con expiración: 12 h (cajero), 8 h (admin).
- Guard `@Roles('ADMIN')` / `@Roles('CAJERO')`.
- **Usuario activo en cada petición:** el guard de autenticación, además de validar el JWT, consulta en cada petición protegida que el usuario del token exista y tenga `activo = true` (consulta por `id`, sin columnas nuevas). Si no: `401 "Tu usuario fue desactivado"`. Así un cajero desactivado pierde acceso al instante aunque su token no haya expirado.
- PIN: 4–6 dígitos, hash argon2.
- **Bloqueo por intentos fallidos (cajero y admin):** 5 intentos fallidos seguidos → bloqueo de 5 minutos para ese usuario. Aplica a `POST /api/auth/pin` (por `cajeroId`) y a `POST /api/auth/admin` (por `usuario`). Usa los campos `intentosFallidos` y `bloqueadoHasta` de `Usuario` (sin cambios de esquema). Un login correcto pone `intentosFallidos = 0`. Mientras dure el bloqueo se responde 423 aunque la clave sea correcta.
- Si el `usuario` del admin no existe, se responde igual `401 "Usuario o contraseña incorrectos"` (no se revela si el usuario existe).
- Errores: `401 "Usuario o contraseña incorrectos"`, `401 "PIN incorrecto"`, `423 "Demasiados intentos. Espera 5 minutos."`

### Cambio de contraseña del admin
- `PATCH /api/auth/admin/password`, solo con token de ADMIN (un cajero recibe 403).
- Verifica `passwordActual` con argon2. Si no coincide: `401 "La contraseña actual no es correcta"`.
- **Una `passwordActual` incorrecta cuenta como intento fallido** del admin (mismo contador que el login). Al llegar a 5 se bloquea por 5 minutos: durante el bloqueo, tanto este endpoint como `POST /api/auth/admin` responden `423 "Demasiados intentos. Espera 5 minutos."`. Una `passwordActual` correcta reinicia el contador.
- `passwordNueva`: mínimo 8 caracteres y distinta de la actual. Si no cumple: `400` con mensaje en español (`"La contraseña nueva debe tener al menos 8 caracteres"` / `"La contraseña nueva debe ser distinta de la actual"`).
- Se guarda el nuevo `passwordHash` (argon2). Nunca se registra la contraseña en logs.

### Esquemas Zod (`/shared/src/esquemas/auth.ts`)
`LoginAdminSchema { usuario, password }`, `LoginPinSchema { cajeroId, pin (4–6 dígitos) }`, `CambioPasswordAdminSchema { passwordActual, passwordNueva (mín. 8) }`. Los usan backend y frontend.

## Gestión de cajeros (admin)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/usuarios/cajeros` | lista |
| POST | `/api/usuarios/cajeros` | `{ nombre, pin }` crea cajero |
| PATCH | `/api/usuarios/cajeros/:id` | `{ nombre?, pin?, activo? }` |

No se borran usuarios: se desactivan.

## Frontend
- `/login`: dos pestañas, **"Cajero"** (selecciona tu nombre → teclado numérico grande para el PIN) y **"Administrador"** (usuario + contraseña).
- Tras login: cajero → `/caja`, admin → `/admin`.
- Token en memoria + `localStorage`; al expirar vuelve a `/login`.
- Si una petición **con token** responde 401 (token vencido o `"Tu usuario fue desactivado"`): se borra el token, se vuelve a `/login` y se muestra el mensaje del servidor. Los 401 de las pantallas de login (PIN o contraseña incorrectos) no redirigen: solo muestran el error.
- Botón "Salir" visible siempre.
- Menú del admin (en `/admin`): incluye **"Cambiar contraseña"** y **"Salir"**. "Cambiar contraseña" abre un formulario con contraseña actual, nueva y repetir nueva; valida con `CambioPasswordAdminSchema` y que las dos nuevas coincidan; muestra "Contraseña cambiada" al terminar.
- Menú del admin también incluye **"Cajeros"** (pantalla simple, agregada con aprobación del responsable): lista con nombre y estado (activo/inactivo); botón "Nuevo cajero" (nombre + PIN de 4–6 dígitos); editar nombre y/o PIN; activar/desactivar. Usa `/api/usuarios/cajeros`. Nunca muestra PINes ni hashes.

### Diseño del login
Referencia visual: `diseno/diseno-cobro-cajero-spec4.jpeg` (se toma solo el estilo, no el contenido de cobro).
- **Estilo:** fondo crema; encabezado con ícono de espiga y título **"El Trigal"**; tarjetas blancas con bordes redondeados y sombra suave; **café** para acciones principales ("Entrar") y estado seleccionado de pestañas, **dorado** para acentos (colores del negocio; cambio pedido por el responsable, antes verde); textos grandes y claros. Sin librerías de íconos nuevas (SVG o emoji).
- **Pestaña "Cajero":**
  1. Lista de cajeros activos como **tarjetas grandes** (alto mínimo 64 px) con el nombre en letra grande. Una columna en celular, rejilla de 2–3 columnas en PC.
  2. Al tocar un nombre: se muestra su nombre arriba, botón "Cambiar" para volver a la lista, y el **teclado numérico**:
     - Botones 0–9, **"Borrar"** y **"Entrar"**, cada uno de **al menos 64 × 64 px**, en rejilla de 3 columnas.
     - **Puntos** que muestran cuántos dígitos se escribieron (uno lleno por dígito, hasta 6). No se muestran los dígitos.
     - "Entrar" se activa con 4 a 6 dígitos (el PIN no tiene largo fijo, por eso no entra solo).
     - En PC también se puede escribir con el teclado físico (números, Retroceso, Enter).
  3. Errores (PIN incorrecto, bloqueo) en un aviso visible sobre el teclado; tras un error se limpian los puntos.
- **Pestaña "Administrador":** usuario y contraseña con campos y botón "Entrar" grandes (alto mínimo 48 px), mismo estilo.
- **Tamaños de pantalla:** funciona igual en celular de **360 px** de ancho y en PC: sin desplazamiento horizontal, todo usable con el dedo; en PC el contenido se centra con ancho máximo (sin estirarse a toda la pantalla).

## Limitaciones conocidas
- **Tokens después de cambiar la contraseña:** los JWT ya emitidos siguen siendo válidos hasta que expiran (máximo 8 h para el admin). Invalidarlos al instante requeriría una columna nueva en `Usuario`, y SPEC-001 no permite columnas adicionales. Aceptado por el responsable del proyecto; se puede revisar en una spec futura.

## Checklist de verificación
- [x] Admin entra con usuario/contraseña; cajero con PIN.
- [x] Un cajero no puede llamar rutas de admin (403).
- [x] 5 PIN incorrectos bloquean 5 minutos.
- [x] 5 contraseñas de admin incorrectas bloquean 5 minutos; durante el bloqueo responde 423 aunque la contraseña sea correcta.
- [x] Un login correcto reinicia el contador de intentos (cajero y admin).
- [x] Admin cambia su contraseña con `PATCH /api/auth/admin/password`: con la actual incorrecta da 401; con nueva < 8 caracteres o igual a la actual da 400; tras el cambio entra con la nueva y no con la anterior.
- [x] Un cajero no puede usar `PATCH /api/auth/admin/password` (403).
- [x] 5 `passwordActual` incorrectas al cambiar contraseña bloquean al admin 5 minutos (también el login del admin responde 423).
- [x] Solo se agregaron las dependencias `@nestjs/jwt` y `react-router` en las versiones indicadas.
- [x] Opción "Cambiar contraseña" visible en el menú del admin y funcionando.
- [x] Admin crea, edita y desactiva cajeros; un cajero desactivado no puede entrar.
- [x] Un cajero desactivado pierde acceso inmediatamente, aunque tenga sesión abierta.
- [x] Login con el estilo de `diseno/diseno-cobro-cajero-spec4.jpeg`: fondo crema, título "El Trigal", colores del negocio (café y dorado), botones grandes.
- [x] Cajeros como tarjetas grandes con su nombre.
- [x] Teclado de PIN con botones de al menos 64 px y puntos que muestran cuántos dígitos se escribieron.
- [ ] Teclado de PIN usable con el dedo en celular.
- [x] El login funciona igual en celular de 360 px de ancho (sin desplazamiento horizontal) y en PC.
