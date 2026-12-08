---
type: "Technical Debt"
title: "DT-004 · Publicación multiversión y escrituras parciales"
description: "La coordinación usa una promesa en memoria. Programar un grupo requiere varias escrituras y traducir implica crear, enlazar y establecer la fecha."
x-ciarck-debt-status: "open"
---

# DT-004 · Publicación multiversión y escrituras parciales

## Estado actual

Abierta con avance parcial.

El guardado de contenido de una versión usa una única escritura sobre su ID. La coordinación y reconciliación de las escrituras de grupo siguen pendientes.

## Deuda observada

La coordinación usa una promesa en memoria. Programar un grupo requiere varias escrituras y traducir implica crear, enlazar y establecer la fecha.

## Por qué es deuda

El bloqueo solo coordina el proceso actual. Un reinicio, otra instancia o una respuesta perdida pueden dejar versiones desalineadas o reintentos ambiguos.

## Lineamiento de corrección

Separar el caso de uso de la ruta HTTP. Modelar idempotencia y reconciliación por grupo y persistir el progreso cuando un cambio requiera garantías entre procesos. Estado observado: la programación ya informa IDs fallidos y el reintento omite versiones confirmadas.

## Archivos afectados

- [src/lib/publication.ts](../../src/lib/publication.ts)
- [src/app/api/publication/route.ts](../../src/app/api/publication/route.ts)
- [src/app/api/publish/route.ts](../../src/app/api/publish/route.ts)
- [src/app/api/translate/route.ts](../../src/app/api/translate/route.ts)
