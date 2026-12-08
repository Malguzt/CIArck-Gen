---
type: "Technical Debt"
title: "DT-007 · Persistencia local sin garantías uniformes"
description: "Los repositorios locales usan JSON o JSONL y tienen estrategias distintas para escritura, lectura y recuperación ante errores."
x-ciarck-debt-status: "open"
---

# DT-007 · Persistencia local sin garantías uniformes

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

El chat guarda cada conversación mediante reemplazo atómico, persiste cada respuesta y usa identificadores de lote para la incorporación a perfiles. La coordinación del turno sigue dentro del proceso. Los encargos registran lotes y transiciones por anexado en un archivo JSONL. La exclusión de generaciones simultáneas de un encargo opera dentro del proceso. Queda pendiente coordinar instancias y unificar las garantías de persistencia.

## Deuda observada

Los repositorios locales usan JSON o JSONL y tienen estrategias distintas para escritura, lectura y recuperación ante errores.

## Por qué es deuda

Las operaciones de leer-modificar-escribir pueden perder actualizaciones entre procesos y la corrupción puede parecer ausencia de datos.

## Lineamiento de corrección

Introducir contratos de repositorio según el caso de uso. Para datos locales, unificar validación y escrituras recuperables; evaluar almacenamiento transaccional cuando se requiera concurrencia. Estado observado: el escritorio ya reemplaza sus informes mediante renombre.

## Archivos afectados

- [src/lib/profiles.ts](../../src/lib/profiles.ts)
- [src/lib/logs.ts](../../src/lib/logs.ts)
- [src/lib/analysis.ts](../../src/lib/analysis.ts)
- [src/lib/editorial-desk-store.ts](../../src/lib/editorial-desk-store.ts)
- [src/lib/image-feedback.ts](../../src/lib/image-feedback.ts)
- [src/lib/published-store.ts](../../src/lib/published-store.ts)
- [src/lib/editorial-chat-store.ts](../../src/lib/editorial-chat-store.ts)
