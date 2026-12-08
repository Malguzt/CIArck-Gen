---
type: "Technical Debt"
title: "DT-005 · Responsabilidades del adaptador WordPress"
description: "El servicio reúne transporte, mapeos, respuestas de demostración, media, comentarios y posts. Las lecturas de posts también observan el estado de publicaciones programadas para las métricas."
x-ciarck-debt-status: "open"
---

# DT-005 · Responsabilidades del adaptador WordPress

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

La lectura de colecciones distingue errores de configuración, red, HTTP y formato. Las demás responsabilidades del adaptador siguen pendientes de separación.

## Deuda observada

El servicio reúne transporte, mapeos, respuestas de demostración, media, comentarios y posts. Las lecturas de posts también observan el estado de publicaciones programadas para las métricas.

## Por qué es deuda

Las reglas editoriales dependen del transporte y los errores de varias lecturas se confunden con listas legítimamente vacías.

## Lineamiento de corrección

Extraer contratos por caso de uso al tocar cada operación, conservar la paginación y separar el registro de cambios del mapeo HTTP. Distinguir ausencia, error remoto y error de configuración.

## Archivos afectados

- [src/lib/wordpress.ts](../../src/lib/wordpress.ts)
- [src/lib/types.ts](../../src/lib/types.ts)
