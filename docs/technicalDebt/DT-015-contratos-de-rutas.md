---
type: "Technical Debt"
title: "DT-015 · Validación y errores en rutas HTTP"
description: "Las rutas desestructuran JSON en formatos propios y tienen convenciones diferentes para errores y resultados parciales."
x-ciarck-debt-status: "open"
---

# DT-015 · Validación y errores en rutas HTTP

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

Las rutas desestructuran JSON en formatos propios y tienen convenciones diferentes para errores y resultados parciales.

## Por qué es deuda

El cliente debe interpretar mensajes y estados caso por caso; los casos de uso quedan acoplados a NextResponse y a proveedores concretos.

## Lineamiento de corrección

Introducir contratos validados por operación y traducir errores de dominio o infraestructura a respuestas estables en el borde HTTP. Mantener compatibilidad con callers existentes.

## Archivos afectados

- [src/app/api/publish/route.ts](../../src/app/api/publish/route.ts)
- [src/app/api/generate/route.ts](../../src/app/api/generate/route.ts)
- [src/app/api/translate/route.ts](../../src/app/api/translate/route.ts)
- [src/app/api/media/route.ts](../../src/app/api/media/route.ts)
