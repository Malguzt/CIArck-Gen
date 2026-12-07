---
type: "Technical Debt"
title: "DT-009 · Ciclo de vida del análisis editorial"
description: "La ejecución en curso se guarda en memoria mientras la solicitud espera recolección, relecturas y el informe. Las notas preliminares sí se persisten."
x-ciarck-debt-status: "open"
---

# DT-009 · Ciclo de vida del análisis editorial

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

La ejecución en curso se guarda en memoria mientras la solicitud espera recolección, relecturas y el informe. Las notas preliminares sí se persisten.

## Por qué es deuda

La coordinación no es compartida entre instancias y una interrupción puede dejar un informe intermedio sin estado final.

## Lineamiento de corrección

Separar coordinación y etapas, introducir estado recuperable y exclusión persistente según el despliegue. Conservar el inicio manual y evitar repetir llamadas a IA ya completadas.

## Archivos afectados

- [src/app/api/editorial-desk/route.ts](../../src/app/api/editorial-desk/route.ts)
- [src/lib/editorial-desk.ts](../../src/lib/editorial-desk.ts)
- [src/app/editorial-desk/desk.tsx](../../src/app/editorial-desk/desk.tsx)
