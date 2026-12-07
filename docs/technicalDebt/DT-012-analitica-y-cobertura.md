---
type: "Technical Debt"
title: "DT-012 · Separación de analítica y atribución"
description: "El módulo de GA4 autentica, pagina, agrega y atribuye filas a WordPress. El escritorio selecciona simultáneamente evidencia y prepara los datos para IA."
x-ciarck-debt-status: "open"
---

# DT-012 · Separación de analítica y atribución

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

El módulo de GA4 autentica, pagina, agrega y atribuye filas a WordPress. El escritorio selecciona simultáneamente evidencia y prepara los datos para IA.

## Por qué es deuda

La atribución por URL normalizada y la cobertura son reglas que necesitan pruebas independientes; ausencia de filas no equivale a cero.

## Lineamiento de corrección

Aislar consulta y atribución pura, probar hosts, URLs ambiguas, variantes de idioma y períodos faltantes. Preservar la distinción entre tráfico general, portada y artículos.

## Archivos afectados

- [src/lib/google-analytics.ts](../../src/lib/google-analytics.ts)
- [src/lib/editorial-desk.ts](../../src/lib/editorial-desk.ts)
