---
type: "Technical Debt"
title: "DT-009 · Ciclo de vida del análisis editorial"
description: "La ejecución en curso se guarda en memoria mientras la solicitud espera recolección, relecturas y el informe. Las notas preliminares sí se persisten."
x-ciarck-debt-status: "open"
---

# DT-009 · Ciclo de vida del análisis editorial

## Estado actual

Abierta con avance parcial. Las notas del usuario se conservan desde el primer guardado del informe. El informe completo se guarda antes de actualizar memorias y registra cada intervención y la reflexión de cada participante. Un informe guardado permite retomar una conversación sin volver a generar las intervenciones o reflexiones persistidas. La coordinación de análisis y memoria sigue en el proceso de la solicitud. Persiste el riesgo de interrupción entre escrituras de archivos y sigue pendiente la exclusión compartida entre instancias.

## Deuda observada

La ejecución en curso se guarda en memoria mientras la solicitud espera recolección, relecturas y el informe. Las notas preliminares sí se persisten.

## Por qué es deuda

La coordinación no es compartida entre instancias y una interrupción puede dejar un informe intermedio sin estado final.

## Lineamiento de corrección

Separar coordinación y etapas, introducir estado recuperable y exclusión persistente según el despliegue. Conservar el inicio manual y evitar repetir llamadas a IA ya completadas.

## Archivos afectados

- [src/app/api/editorial-desk/route.ts](../../src/app/api/editorial-desk/route.ts)
- [src/lib/editorial-conversation.ts](../../src/lib/editorial-conversation.ts)
- [src/lib/editorial-desk.ts](../../src/lib/editorial-desk.ts)
- [src/app/editorial-desk/desk.tsx](../../src/app/editorial-desk/desk.tsx)
