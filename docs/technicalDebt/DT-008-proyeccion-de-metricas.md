---
type: "Technical Debt"
title: "DT-008 · Proyección de costos y evaluaciones"
description: "Cada consulta relee el historial JSONL y calcula sus proyecciones en memoria."
x-ciarck-debt-status: "open"
---

# DT-008 · Proyección de costos y evaluaciones

## Estado actual

Abierta con avance parcial. La selección de modelos consume una proyección pura de notas y costos de redacción. El panel separa actividad, uso por modelo y recorrido de titulares. Los costos ausentes se conservan como desconocidos en el ranking. Cada consulta todavía relee el historial. Queda pendiente un índice incremental si el volumen lo requiere.

## Deuda observada

Cada consulta relee el historial JSONL y calcula sus proyecciones en memoria.

## Por qué es deuda

El costo de lectura y recomputación crece con el historial.

## Lineamiento de corrección

Medir la lectura y recomputación con un historial representativo. Evaluar un índice incremental cuando haga falta y preservar los eventos como fuente verificable.

## Archivos afectados

- [src/lib/model-metrics.ts](../../src/lib/model-metrics.ts)
