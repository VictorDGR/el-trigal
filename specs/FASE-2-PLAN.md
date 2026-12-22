# Fase 2 — Plan y reglas de redacción

> Archivo de trabajo. Guarda lo que pidió el responsable para la Fase 2, para no tener que buscarlo en conversaciones anteriores.
> Cada spec pendiente tiene su propio archivo `SPEC-0NN-*.md` con estado **PENDIENTE DE REDACTAR** y los requisitos del responsable.

## Objetivo de la Fase 2
Pasar de un sistema de caja a un ciclo completo: **demanda** (portal de clientes y reservas) → **operación** (mostrador) → **análisis** (cierre con IA), con un diseño visual mucho mejor. Todo se construye y prueba **en local**. El despliegue en Vercel es la **última** spec, pero todo se diseña desde ahora para funcionar en Vercel sin reescribir (Constitución, Enmienda 1, E2).

## Estado
| Paso | Estado |
|---|---|
| Enmienda 1 a la Constitución | Aprobada y aplicada (`CONSTITUTION.md`, E1–E12) |
| SPEC-008 Rediseño visual y design system | APROBADA e implementada. Etapa A aprobada; Etapa B aprobada (22/12/2026). **Terminada** |
| SPEC-009 Google Auth y perfil de cliente | APROBADA e implementada (22/12/2026). Falta la prueba del responsable con Google real |
| SPEC-010 Portal del cliente (portada pública) | APROBADA e implementada; Etapas A y B aprobadas (22/12/2026). **Terminada** |
| SPEC-011 Reservas y stock aproximado | APROBADA e implementada (22/12/2026); el responsable pidió seguir (aprobada) |
| SPEC-012 Reservas en el mostrador | APROBADA e implementada (22/12/2026). **Terminada** |
| SPEC-013 Automatización con Make.com | APROBADA e implementada (22/12/2026), salvo lo que se activa con SPEC-014 (M4). **Espera la revisión visual del panel** |
| SPEC-014 Cierre de día + IA + informe | APROBADA e implementada (22/12/2026), incluida la rama de Make. **Espera la revisión visual y una prueba real de cierre** |
| SPEC-015 Caja local-first | APROBADA e implementada (22/12/2026). **Espera la revisión visual y la prueba sin conexión** |
| SPEC-016 Despliegue en Vercel (siempre la última) | Pendiente de redactar |

Cuando una spec se redacte, actualiza esta tabla (BORRADOR → APROBADA lo cambia **solo el responsable**).

## Qué hacer cuando el responsable dice "siguiente spec"
1. Lee `CONSTITUTION.md` completo (incluida la Enmienda 1).
2. Abre la spec de número más bajo con estado **PENDIENTE DE REDACTAR**.
3. Si la spec anterior no está APROBADA, avísalo antes de seguir.
4. Revisa el código implementado que toca (modelo Prisma, endpoints, pantallas) para no chocar con lo que ya existe.
5. Redacta la spec completa **en el mismo archivo**, con estado `BORRADOR`, y muéstrasela al responsable.
6. **No escribas código** hasta que el responsable la marque APROBADA.

## Secciones obligatorias de cada spec
1. Objetivo
2. Dependencias (specs previas, variables de entorno)
3. Cambios en el modelo de datos (tablas y columnas nuevas; migración Prisma versionada; Enmienda 1, E12)
4. Endpoints, con sus errores en español
5. Pantallas, con el design system de SPEC-008
6. Dependencias nuevas propuestas, con su justificación (se aprueban en la spec)
7. Límites o costos de servicios externos
8. Checklist de verificación

## Reglas del responsable
- **"No marques nada como APROBADA: eso lo hago yo."**
- **"Si algo choca con lo implementado o es ambiguo, detente y pregúntame."**
- Las specs se redactan **una por una**, mostrando cada una antes de pasar a la siguiente.
- Decisiones ya tomadas (están en la Constitución):
  - **Privacidad (E6):** a Make.com o a la IA nunca van el nombre real, CI/NIT, celular, dirección ni correo de un cliente: se usa el alias estable "Cliente #ID". Los cajeros van con su nombre real a Make.com y como "Cajero #ID" a la IA.
  - **Modelo de datos (E12):** no se borran ni se renombran columnas con datos; las columnas nuevas son opcionales o tienen valor por defecto; nunca se reescriben ventas.
  - **Reservas vs. stock (E9):** aviso "Faltan N panes [tipo] para cubrir las reservas confirmadas de hoy".
