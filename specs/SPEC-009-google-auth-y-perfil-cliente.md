# SPEC-009 — Google Auth y perfil de cliente

**Estado:** APROBADO (22/12/2026; decisiones P1–P6 incorporadas). Lo marca APROBADA solo el responsable.
**Depende de:** SPEC-002 (autenticación y roles), SPEC-006 (clientes), SPEC-008 (design system)
**Constitución:** Enmienda 1: E2 (sin estado en memoria, secretos en el entorno), E4 (roles), E6 (privacidad), E10 (design system), E12 (modelo de datos)

---

## Decisiones del responsable (22/12/2026)
| # | Pregunta | Decisión |
|---|---|---|
| P1 | ¿Un cliente nuevo necesita aprobación del admin? | **No.** Al completar su perfil con "Soy nuevo" se crea su `Cliente` automáticamente. Solo pasa por el admin quien dice "Ya compro en El Trigal" (vincular con un cliente existente). |
| P2 | ¿Cómo se asocia el Google del admin? | Desde **Mi cuenta**, con "Vincular Google", y solo correos de `ADMIN_EMAILS`. Un correo de `ADMIN_EMAILS` que nadie vinculó debe entrar con contraseña. |
| P3 | ¿Qué puede hacer el cliente con el vínculo pendiente? | Ver el portal y editar su perfil; **no reserva** hasta estar vinculado. Aclaración del responsable para SPEC-011/012: la reserva es una **solicitud que espera respuesta**; la cajera revisa que el pan pedido exista de verdad y la confirma, para que el cliente **no venga en vano**. |
| P4 | ¿Qué pasa si se rechaza el vínculo? | El cliente ve el comentario del admin y puede elegir "Soy cliente nuevo" o pedir el vínculo otra vez. Solo puede tener una solicitud pendiente a la vez. |
| P5 | ¿Por dónde entran los clientes? | Por la página propia **`/portal/entrar`**. En `/login` solo se agrega el enlace "¿Eres cliente? Entra aquí". |
| P6 | ¿Qué formato de celular se exige en el portal? | Celular de Bolivia: 8 dígitos que empiezan con 6 o 7. **También acepta** `+591`, `591`, espacios y guiones (p. ej. `+591 7123 4567`), y **se guarda normalizado en 8 dígitos** (`71234567`). En caja sigue siendo texto libre (SPEC-006 no cambia). |

---

## 1. Objetivo
- Un **cliente** entra con su cuenta de Google.
- En su primer ingreso completa nombre, celular y nombre de su tienda.
- Si ya compraba en El Trigal, el admin aprueba vincular su cuenta con el `Cliente` que ya existe.
- El **admin** puede entrar con Google, si su correo está en `ADMIN_EMAILS` y lo vinculó, y su contraseña sigue funcionando como respaldo.
- El **cajero** sigue entrando con PIN, sin cambios.
- El rol lo decide **siempre el backend** (E4).

## 2. Dependencias
- **Specs:** SPEC-002 (guards, JWT, bloqueo), SPEC-006 (tabla `Cliente`), SPEC-008 (componentes `ui/`).
- **Variables de entorno nuevas** (se documentan en `backend/.env.example` sin valores reales, E2.5):

| Variable | Ejemplo | Para qué |
|---|---|---|
| `GOOGLE_CLIENT_ID` | `123-abc.apps.googleusercontent.com` | ID del cliente OAuth. **Si está vacío, el ingreso con Google se apaga**: el botón no se muestra y el endpoint responde 503. |
| `GOOGLE_CLIENT_SECRET` | `GOCSPX-…` | Secreto del cliente OAuth. Solo en el backend. |
| `GOOGLE_REDIRECT_URI` | `http://localhost:5173/api/auth/google/callback` | Dirección a la que Google devuelve al usuario. Debe estar registrada en Google Cloud tal cual (ver §8). |
| `URL_FRONTEND` | `http://localhost:5173` | Adónde vuelve el navegador después del callback. Debe tener el mismo origen que `GOOGLE_REDIRECT_URI`, por la cookie del §4.1. |
| `ADMIN_EMAILS` | `dueno@gmail.com,otro@gmail.com` | Correos con permiso de admin por Google. Se separan con comas; se comparan sin mayúsculas y sin espacios. |

- **Combinaciones válidas en local:**
  - Desarrollo (Vite en el puerto 5173 con proxy de `/api`): `GOOGLE_REDIRECT_URI=http://localhost:5173/api/auth/google/callback` y `URL_FRONTEND=http://localhost:5173`.
  - `npm run produccion` (todo en el puerto 3000): `GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback` y `URL_FRONTEND=http://localhost:3000`.
  - Se registran **las dos** direcciones en Google Cloud.

## 3. Cambios en el modelo de datos
Una sola migración Prisma versionada (`spec009_google_y_perfil_cliente`). Solo agrega; no borra ni renombra nada, y no toca ventas (E12).

**Enum `Rol`:** se agrega el valor `CLIENTE`.

**`Usuario`: columnas nuevas, todas opcionales**

| Columna | Tipo | Uso |
|---|---|---|
| `correo` | `String? @unique` | Correo de Google, guardado en minúsculas. Lo usan el admin vinculado y los clientes. |
| `googleSub` | `String? @unique` | ID estable de la cuenta de Google (`sub`). Con él se busca al usuario en cada ingreso; el correo puede cambiar. |

Los usuarios `CLIENTE` tienen `usuario`, `passwordHash` y `pinHash` en `null`. `nombre` se llena al principio con el nombre que entrega Google y se reemplaza con el del perfil.

**Tabla nueva `PerfilCliente`** (1 a 1 con un usuario `CLIENTE`)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `Int @id @default(autoincrement())` | |
| `usuarioId` | `Int @unique` → `Usuario` | |
| `nombre` | `String` | 2–80 caracteres |
| `celular` | `String` | Guardado normalizado: 8 dígitos, empieza con 6 o 7 (P6) |
| `nombreTienda` | `String` | 2–80 caracteres |
| `clienteId` | `Int? @unique` → `Cliente` | `null` hasta que tenga su `Cliente`. `@unique`: un `Cliente` solo puede tener una cuenta del portal. |
| `creadoEn` | `DateTime @default(now())` | |
| `actualizadoEn` | `DateTime @updatedAt` | |

**Tabla nueva `SolicitudVinculo`**

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `Int @id @default(autoincrement())` | |
| `perfilId` | `Int` → `PerfilCliente` | |
| `nota` | `String?` | Hasta 200 caracteres. Lo que escribe el cliente, p. ej. "Me conocen como Doña Rosa, tienda en la calle Bolívar". |
| `estado` | `EstadoSolicitud @default(PENDIENTE)` | Reutiliza el enum de SPEC-006 (`PENDIENTE` / `APROBADA` / `RECHAZADA`). |
| `clienteId` | `Int?` → `Cliente` | El `Cliente` existente que eligió el admin al aprobar. |
| `resueltaPorId` | `Int?` → `Usuario` | |
| `resueltaEn` | `DateTime?` | |
| `comentarioAdmin` | `String?` | Obligatorio al rechazar. |
| `creadaEn` | `DateTime @default(now())` | |

- Que haya **una sola solicitud pendiente por perfil** lo controla el servicio dentro de una transacción con bloqueo, abajo.
- **Bloqueo nuevo:** `pg_advisory_xact_lock(6, perfilId)`. Los espacios 3, 4 y 5 ya están en uso: turno por cajero, carros por fecha y anulación por venta.
- **`Cliente` no cambia.** Los clientes que se crean desde el portal tienen `creadoPorId` = el usuario `CLIENTE`, y así el admin ve "Registrado desde el portal".

## 4. Backend

### 4.1 Flujo OAuth (código de autorización, del lado del servidor, sin estado en memoria)
1. **Inicio:** `GET /api/auth/google?volver=portal|admin`
   - El backend arma un `estado`: un JWT firmado con `JWT_SECRET`, con `aud: "oauth-estado"`, vence en 10 min y contiene `{ nonce, volver, proposito: "ingreso" }`.
   - Guarda el `nonce` en la cookie `trigal_oauth`: `HttpOnly`, `SameSite=Lax`, `Path=/api/auth/google`, `Max-Age=600`, y `Secure` si `GOOGLE_REDIRECT_URI` empieza con `https`.
   - Responde 302 a Google con los scopes `openid email profile`, `state` y `nonce`.
2. **Callback:** `GET /api/auth/google/callback?code&state`
   - Verifica el `estado` (firma, vencimiento y `aud`) y que su `nonce` sea igual al de la cookie, que luego se borra.
   - Cambia el `code` por tokens con `POST https://oauth2.googleapis.com/token` (`fetch` nativo de Node 22).
   - Del `id_token` valida: `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}, `aud` = `GOOGLE_CLIENT_ID`, `exp` en el futuro, `nonce` igual, `email_verified = true`.
   - El `id_token` llega directo de Google por HTTPS, así que OpenID Connect permite no verificar su firma; por eso no hace falta ninguna librería.
3. **Quién es** (lo decide el backend; los datos de Google no deciden el rol):
   1. **El correo está en `ADMIN_EMAILS`:** busca el `Usuario` ADMIN con ese `googleSub`.
      - Si no existe: error `admin_sin_vincular`.
      - Si existe pero está inactivo: error `desactivado`.
      - Si existe y está activo: sesión de ADMIN (8 h).
   2. **El correo no está en `ADMIN_EMAILS`:**
      - Si su `googleSub` es de un ADMIN (lo sacaron de la lista): error `admin_sin_permiso`.
      - Si su `googleSub` es de un CAJERO: no puede pasar, porque los cajeros no tienen `googleSub`.
      - Si es de un CLIENTE: sesión de CLIENTE (30 días). Si está inactivo: error `desactivado`.
      - Si no existe: crea el `Usuario` CLIENTE (`nombre` = nombre de Google, `correo`, `googleSub`) y abre su sesión.
4. **Respuesta:** 302 a `URL_FRONTEND + /auth/google#token=<JWT>`, o `#error=<código>`.
   - El token va en el **fragmento** (`#`), que no se envía a ningún servidor ni queda en los logs.
   - El frontend lo guarda como hoy (SPEC-002) y borra el fragmento del historial.
5. Si el usuario cancela en Google (`error=access_denied`), se vuelve con `#error=cancelado`.

**Códigos de error y su mensaje** (el frontend muestra el texto con `Aviso`):

| Código | Mensaje |
|---|---|
| `cancelado` | "Cancelaste el ingreso con Google." |
| `estado_invalido` | "El ingreso tardó demasiado o se abrió en otra ventana. Inténtalo de nuevo." |
| `correo_no_verificado` | "Tu correo de Google no está verificado." |
| `admin_sin_vincular` | "Este correo de administrador aún no está vinculado. Entra con tu contraseña y vincúlalo en Mi cuenta." |
| `admin_sin_permiso` | "Este correo ya no tiene acceso de administrador." |
| `desactivado` | "Tu usuario fue desactivado" (el mismo mensaje de SPEC-002) |
| `google_fallo` | "No pudimos conectar con Google. Inténtalo de nuevo en un momento." |

### 4.2 Guard y sesiones
- **JWT:** se agrega `via: "pin" | "password" | "google"` al contenido. La duración del token pasa a ser ADMIN 8 h, CAJERO 12 h y CLIENTE 30 días.
- **`AutenticacionGuard`:** sigue consultando en cada petición que el usuario exista y esté activo (SPEC-002). Además, si el rol es ADMIN y `via = "google"`, vuelve a comprobar que su `correo` siga en `ADMIN_EMAILS`; si no, responde `401 "Este correo ya no tiene acceso de administrador"`.
  - `ADMIN_EMAILS` se lee del entorno, así que la comprobación no guarda estado (E2).
- **El CLIENTE no entra en nada de caja ni de admin.** Hoy todos los endpoints protegidos tienen `@Roles` explícito con CAJERO y/o ADMIN, así que el CLIENTE recibe `403 "No tienes permiso para esta acción"`. Para que esto no se rompa en el futuro:
  - Una **prueba automática** recorre todos los controladores y falla si algún endpoint no tiene `@Publico()` ni `@Roles(...)`. Única excepción: `GET /api/auth/yo`.
  - Otra prueba llama con un token CLIENTE a todos los endpoints de caja y admin, y espera 403.
- El bloqueo por intentos fallidos (SPEC-002) no se aplica a Google, porque ahí no hay clave.

### 4.3 Endpoints

**Autenticación (`auth`)**

| Método | Ruta | Rol | Cuerpo / consulta | Respuesta | Errores |
|---|---|---|---|---|---|
| GET | `/api/auth/google/estado` | público | — | `{ disponible: boolean }` | — |
| GET | `/api/auth/google` | público | `?volver=portal\|admin` | 302 a Google | 503 "El ingreso con Google no está configurado" · 400 "Destino de retorno no válido" |
| GET | `/api/auth/google/callback` | público | `?code&state` (los pone Google) | 302 a `URL_FRONTEND/auth/google#…` | Los de §4.1, por `#error=` |
| POST | `/api/auth/google/vincular` | ADMIN | — | `{ url }`: el frontend navega a esa dirección de Google; el `estado` lleva `proposito: "vincular"` y el id del admin | 503 "El ingreso con Google no está configurado" |
| DELETE | `/api/auth/google/vincular` | ADMIN | — | `{ ok: true }`: borra `googleSub` y `correo` del admin | 409 "Tu cuenta no tiene Google vinculado" |
| GET | `/api/auth/yo` | cualquiera con sesión | — | Agrega `googleVinculado: string \| null` (correo) para el ADMIN y `perfilCompleto: boolean` para el CLIENTE | — |

**Callback con `proposito: "vincular"`.** La cookie, el `estado` y el `id_token` se validan igual que en el ingreso. Después:
- Si el correo no está en `ADMIN_EMAILS`: `#error=vincular_no_permitido` ("Ese correo no está autorizado como administrador (ADMIN_EMAILS).").
- Si el `googleSub` ya es de otro usuario: `#error=vincular_ocupado` ("Esa cuenta de Google ya está vinculada a otro usuario.").
- Si todo está bien: guarda `googleSub` y `correo` en el admin y vuelve a `/admin/cuenta#vinculado=1`.

**Portal: perfil y vínculo (rol CLIENTE)**

| Método | Ruta | Cuerpo | Respuesta | Errores |
|---|---|---|---|---|
| GET | `/api/portal/perfil` | — | `{ correo, perfil: {nombre, celular, nombreTienda} \| null, vinculo: { estado: "SIN_CLIENTE" \| "PENDIENTE" \| "VINCULADO" \| "RECHAZADA", comentarioAdmin? } }` | — |
| PUT | `/api/portal/perfil` | `{ nombre, celular, nombreTienda }` | perfil guardado; también actualiza `Usuario.nombre` | 400 "El nombre debe tener entre 2 y 80 caracteres" · 400 "El celular debe tener 8 dígitos y empezar con 6 o 7 (puedes escribir +591 adelante)" · 400 "El nombre de la tienda debe tener entre 2 y 80 caracteres" |
| POST | `/api/portal/vinculo` | `{ yaCompro: false }` o `{ yaCompro: true, nota? }` | `false`: crea su `Cliente` (nombre y celular del perfil) y lo vincula → `VINCULADO`. `true`: crea una `SolicitudVinculo` → `PENDIENTE`. | 409 "Primero completa tu perfil" · 409 "Tu cuenta ya está vinculada" · 409 "Ya tienes una solicitud pendiente" · 400 "La nota puede tener hasta 200 caracteres" |

**Admin: solicitudes y cuentas del portal (rol ADMIN)**

| Método | Ruta | Cuerpo / consulta | Respuesta | Errores |
|---|---|---|---|---|
| GET | `/api/vinculos` | `?estado=PENDIENTE` (por defecto) | `[{ id, creadaEn, nota, perfil: {nombre, celular, nombreTienda, correo}, coincidencias: [{id, nombre, celular}] }]`. Las coincidencias son clientes con el mismo celular o un nombre parecido, como sugerencia. | — |
| POST | `/api/vinculos/:id/aprobar` | `{ clienteId }` | `{ ok: true }`: vincula el perfil con ese `Cliente` | 404 "Solicitud no encontrada" · 409 "La solicitud ya fue resuelta" · 404 "Cliente no encontrado" · 409 "Ese cliente ya está vinculado a otra cuenta" |
| POST | `/api/vinculos/:id/rechazar` | `{ comentario }` (5–200) | `{ ok: true }` | 404 · 409 "La solicitud ya fue resuelta" · 400 "Escribe un comentario para el cliente" |
| GET | `/api/cuentas-portal` | `?buscar=` | `[{ usuarioId, nombre, correo, nombreTienda, activo, vinculo, clienteId }]` | — |
| PATCH | `/api/cuentas-portal/:usuarioId` | `{ activo: boolean }` | `{ ok: true }`. Si se desactiva, pierde el acceso al instante (guard). | 404 "Cuenta no encontrada" |

- **Concurrencia:** aprobar o rechazar actualiza con `WHERE estado = 'PENDIENTE'`. Si no cambia ninguna fila, responde 409. El `@unique` de `PerfilCliente.clienteId` impide vincular dos cuentas al mismo `Cliente`; si dos admins lo intentan a la vez, uno recibe 409.
- **Auditoría:** el evento `AUDITORIA` "cliente vinculado" lo agrega SPEC-013. Aquí no se envía nada afuera.
- Los esquemas Zod se escriben en `/shared/src/esquemas/portal.ts` y los usan el backend y el frontend.
- **Celular (P6):** el esquema primero normaliza (quita espacios, guiones y puntos, y un prefijo `+591` o `591` si quedan 11 dígitos) y después valida `^[67]\d{7}$`. El backend guarda el valor normalizado. Ejemplos válidos: `71234567`, `7123 4567`, `+591 71234567`, `591-6123-4567`. No válidos: `21234567` (fijo), `7123456` (7 dígitos), `+54 71234567`.

## 5. Pantallas (design system SPEC-008)

| Ruta | Quién | Contenido |
|---|---|---|
| `/portal/entrar` | público | Fondo con gradiente cálido (como el login), espiga, "El Trigal", el subtítulo "Reserva tu pan desde el celular" y el botón **"Entrar con Google"**. El botón es blanco con borde y el logo "G" de Google, según las reglas de marca de Google; mide 56 px de alto y ocupa todo el ancho. Abajo, en letra chica: "Solo usamos tu nombre y tu correo para identificarte." Si Google está apagado: `EstadoVacio` "El ingreso de clientes aún no está disponible". |
| `/auth/google` | público | Lee el fragmento `#`. Mientras procesa muestra un `Skeleton`. Con token: el ADMIN va a `/admin`; el CLIENTE con perfil incompleto, a `/portal/bienvenida`; el resto, a `/portal`. Con error: `Aviso` con el mensaje del §4.1 y el botón "Volver a intentar". |
| `/portal/bienvenida` | CLIENTE | Formulario con `Campo`: nombre (prellenado con el de Google), celular (`inputMode="tel"`, ayuda "8 dígitos, puedes poner +591"; al salir del campo se muestra ya normalizado) y nombre de la tienda. Debajo, `SelectorSegmentado` "¿Ya compras en El Trigal?" **Sí / Soy nuevo**; con "Sí" aparece la nota opcional. Botón principal "Guardar y continuar". Hace PUT del perfil y luego POST del vínculo. |
| `/portal/cuenta` (antes `/portal`; cambiado por SPEC-010) | CLIENTE | Mi cuenta: "Hola, {nombre}", `Badge` con el estado del vínculo (Pendiente = aviso, Vinculado = éxito, Rechazada = peligro con el comentario y las acciones de P4), "Editar perfil" y "Salir". |
| `/login` (cambio) | público | En la pestaña **Administrador**, arriba del formulario, el botón "Entrar con Google" y el separador "o con tu contraseña". Al pie de la tarjeta, el enlace "¿Eres cliente? Entra aquí" → `/portal/entrar`. **La pestaña Cajero no cambia.** Los dos elementos se ocultan si `disponible = false`. |
| `/admin/cuenta` (antes `/admin/password`) | ADMIN | Página "Mi cuenta". Tarjeta **Google**: "Vincular Google" o "Vinculado como x@gmail.com · Desvincular", con `ModalConfirmar` para desvincular. Debajo, el cambio de contraseña actual, sin cambios. `/admin/password` redirige a `/admin/cuenta`. |
| `/admin/clientes` (cambio) | ADMIN | `SelectorSegmentado`: **Clientes / Solicitudes del portal (N) / Cuentas del portal**. Solicitudes: tarjetas con los datos del perfil y la nota. Aprobar abre un `Modal` con las coincidencias sugeridas arriba y un buscador de clientes; Rechazar abre un `Modal` con comentario obligatorio. Cuentas: lista con `Badge` activo o inactivo y "Desactivar" con `ModalConfirmar`. El menú lateral muestra el contador de solicitudes pendientes (como el de anulaciones). |

**Rutas protegidas**
- Un CLIENTE que intenta abrir `/caja` o `/admin` va a `/portal`.
- ~~Un ADMIN o CAJERO que abre `/portal` va a su inicio.~~ Desde SPEC-010, `/portal` es la portada pública: cualquiera la ve, y el personal ve "Ir a mi panel".
- Un CLIENTE con perfil incompleto siempre va a `/portal/bienvenida`.

**Criterios visuales (como SPEC-008):** sin desplazamiento horizontal en 360 px, controles de al menos 48 px y animaciones de §4 de SPEC-008 con `prefers-reduced-motion`.

## 6. Dependencias nuevas propuestas
**Ninguna.**
- El intercambio con Google se hace con el `fetch` nativo de Node 22.
- El `estado` firmado usa `@nestjs/jwt`, que ya está instalado.
- La cookie se lee del encabezado `Cookie` con una función propia de pocas líneas.
- No se usan Passport, `google-auth-library` ni `cookie-parser`, ni librerías de Google en el frontend.

## 7. Límites y costos de servicios externos
- **Google OAuth (inicio de sesión): gratis**, sin cuota que pagar para `openid email profile`.
- **Modo "Prueba" (Testing)** de la pantalla de consentimiento: solo pueden entrar los correos agregados como usuarios de prueba, **hasta 100**. Sirve para desarrollar.
- **Para que entre cualquier cliente** hay que pasar la app a **"En producción"**. Con estos tres permisos básicos, Google no exige revisión de seguridad. Si se sube un logo, Google puede pedir verificar la marca (unos días). Esto se confirma en la consola cuando toque, en SPEC-016.
- **Limitación en local:** Google solo acepta direcciones de retorno `https://…` o `http://localhost`; **no acepta una IP de la red local** (`http://192.168.x.x`). En local, el ingreso con Google funciona **solo desde la PC**. Desde el celular por IP:
  - el botón de Google muestra el aviso "Disponible solo desde la PC mientras el sistema está en la red local";
  - el cajero (PIN) y el admin con contraseña siguen funcionando desde el celular como hoy.
  - Se resuelve con HTTPS en SPEC-016.

## 8. Guía: crear las credenciales en Google Cloud Console
> Los nombres de los menús son los de la consola actual ("Google Auth Platform"). Si Google los cambió, se ajusta la guía al implementar.

1. Entra a **https://console.cloud.google.com** con la cuenta de Google del negocio.
2. Arriba, en el selector de proyectos: **Nuevo proyecto** → nombre `El Trigal` → **Crear** → selecciónalo.
3. Menú ☰ → **APIs y servicios** → **Pantalla de consentimiento de OAuth** (o **Google Auth Platform**) → **Comenzar**:
   - Nombre de la app: `El Trigal`. Correo de asistencia: el del negocio.
   - Público: **Externo**.
   - Información de contacto: tu correo → acepta la política → **Crear**.
4. **Público (Audience)** → **Usuarios de prueba** → **Agregar usuarios**: tu correo y los de quienes vayan a probar (hasta 100).
5. **Acceso a datos (Data access)** → **Agregar o quitar permisos**: marca `openid`, `.../auth/userinfo.email` y `.../auth/userinfo.profile` → **Actualizar** → **Guardar**.
6. **Clientes (Clients)** → **Crear cliente**:
   - Tipo: **Aplicación web**. Nombre: `El Trigal local`.
   - **URI de redireccionamiento autorizados**, agrega las dos:
     - `http://localhost:5173/api/auth/google/callback`
     - `http://localhost:3000/api/auth/google/callback`
   - **Crear**.
7. Copia el **ID de cliente** y el **Secreto del cliente** y pégalos **tú mismo** en `backend/.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`). No los pegues en el chat.
8. En `backend/.env` completa también `GOOGLE_REDIRECT_URI`, `URL_FRONTEND` (§2) y `ADMIN_EMAILS` con tu correo.
9. Reinicia el backend. Entra a `/login` → Administrador → con tu contraseña → **Mi cuenta** → **Vincular Google**.

## 9. Fuera de alcance
- Portal completo (stock, reservas): SPEC-010 y SPEC-011.
- Unir dos `Cliente` duplicados.
- Ingreso de cajeros con Google.
- `DIRECT_URL` de Prisma y redirect de producción: SPEC-016.
- Correos o avisos al cliente cuando se aprueba su vínculo: el estado se ve en el portal.

## 10. Pruebas automáticas
- **Backend (Jest):** el intercambio con Google va en un proveedor `ClienteGoogle` que en las pruebas se reemplaza por uno falso, sin red. Se prueba:
  - `estado` vencido, alterado o con `nonce` distinto al de la cookie → `estado_invalido`;
  - `aud`, `iss`, `nonce` o `email_verified` incorrectos → error;
  - `ADMIN_EMAILS` sin vincular, vinculado, inactivo y sacado de la lista (también con una sesión ya abierta);
  - cliente nuevo y cliente que vuelve;
  - vincular y desvincular el admin;
  - validaciones del perfil;
  - `yaCompro` sí y no;
  - aprobar, rechazar, doble resolución (409) y un `Cliente` ya vinculado (409);
  - token CLIENTE contra todos los endpoints de caja y admin → 403;
  - todo endpoint tiene `@Publico` o `@Roles`.
- **Shared (Vitest):** esquemas de `portal.ts`: normalización del celular con todos los ejemplos de §4.3 y los largos.
- **Frontend (Vitest):** lectura del fragmento `#token` / `#error`, redirección por rol y por perfil incompleto.
- Las pruebas que ya existen siguen pasando sin cambios.

## Checklist de verificación
- [x] Migración `spec009_google_y_perfil_cliente` aplicada: `Rol.CLIENTE`, `Usuario.correo`, `Usuario.googleSub`, `PerfilCliente` y `SolicitudVinculo`. Ninguna columna existente cambió y los datos se conservan.
- [x] `backend/.env.example` documenta las 5 variables nuevas sin valores reales.
- [ ] Sin `GOOGLE_CLIENT_ID`, el botón de Google no aparece y todo lo de SPEC-002 funciona igual.
- [x] El celular acepta `+591 7xxxxxxx`, espacios o guiones y se guarda en 8 dígitos; un fijo o un número de 7 dígitos muestran el error.
- [ ] Con el vínculo pendiente, el cliente ve el portal y su perfil, pero no puede reservar (la regla se aplica en SPEC-011).
- [ ] Un cliente nuevo entra con Google desde la PC, completa su perfil y, con "Soy nuevo", queda vinculado a un `Cliente` creado automáticamente que aparece en la búsqueda de clientes de caja.
- [ ] Con "Ya compro", el admin ve la solicitud con las coincidencias, la aprueba eligiendo un cliente existente y el portal muestra "Vinculado".
- [ ] Rechazar exige un comentario; el cliente lo ve y puede elegir "Soy cliente nuevo" o pedir el vínculo otra vez.
- [x] Un `Cliente` no se puede vincular a dos cuentas; una solicitud no se resuelve dos veces.
- [ ] El admin vincula Google desde Mi cuenta y después entra con Google; su contraseña sigue funcionando.
- [x] Un correo de `ADMIN_EMAILS` sin vincular no entra como admin y recibe el mensaje de "Entra con tu contraseña…".
- [x] Si se saca el correo del admin de `ADMIN_EMAILS`, su sesión de Google deja de servir en la siguiente petición.
- [x] Un CLIENTE recibe 403 en todos los endpoints de caja y admin, y en el frontend lo mandan a `/portal`.
- [x] Desactivar una cuenta del portal le quita el acceso al instante.
- [ ] Desde el celular por IP se ve el aviso "Disponible solo desde la PC…" y cajero y admin con contraseña funcionan igual.
- [x] Ningún dato del flujo se guarda en memoria ni en disco: el `estado` va firmado y en una cookie, y la sesión en el JWT (E2).
- [ ] Las pantallas nuevas usan el design system: sin desplazamiento horizontal en 360 px, controles de al menos 48 px y `prefers-reduced-motion`.
- [x] `npm test` pasa en los tres paquetes.

_22/12/2026: implementada. Pruebas: shared 168, backend 185 (28 nuevas de SPEC-009) y frontend 48. Los puntos sin marcar ya están cubiertos por pruebas automáticas del backend, pero necesitan la **prueba del responsable con credenciales reales de Google**, en la PC y en el celular (§8)._
