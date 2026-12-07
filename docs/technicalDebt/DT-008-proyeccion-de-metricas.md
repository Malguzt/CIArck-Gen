---
type: "Technical Debt"
title: "DT-008 · Proyección de costos y evaluaciones"
description: "Cada consulta de métricas relee el historial JSONL y reconstruye publicaciones, costos, evaluaciones y recomendaciones en la misma operación."
x-ciarck-debt-status: "open"
---

# DT-008 · Proyección de costos y evaluaciones

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

Cada consulta de métricas relee el historial JSONL y reconstruye publicaciones, costos, evaluaciones y recomendaciones en la misma operación.

## Por qué es deuda

El costo crece con el historial y se mezclan reglas de atribución, almacenamiento y ponderación.

## Lineamiento de corrección

Extraer proyecciones puras y probar cronología, datos sin precio y comparaciones adoptadas. Evaluar un índice incremental al necesitarlo, manteniendo el historial como fuente verificable.

## Archivos afectados

- [src/lib/model-metrics.ts](../../src/lib/model-metrics.ts)
- [src/components/editorial-metrics.tsx](../../src/components/editorial-metrics.tsx)
