---
type: "Technical Debt"
title: "DT-006 · Transporte de OpenRouter y tareas editoriales"
description: "Un servicio compone prompts por tarea, selecciona modelos, ejecuta llamadas, parsea salidas y registra métricas; algunos métodos interpretan JSON con contratos implícitos."
x-ciarck-debt-status: "open"
---

# DT-006 · Transporte de OpenRouter y tareas editoriales

## Estado actual

Abierta con avance parcial. El escritorio, Titulares, las conversaciones editoriales y sus reflexiones validan el JSON dentro del reintento y registran las respuestas rechazadas como fallidas. La selección automática para estas tareas exige que el catálogo anuncie soporte para el modo JSON. Otros consumidores aún parsean fuera del reintento y la separación del transporte queda pendiente.

## Deuda observada

Un servicio compone prompts por tarea, selecciona modelos, ejecuta llamadas, parsea salidas y registra métricas; algunos métodos interpretan JSON con contratos implícitos.

## Por qué es deuda

Un resultado con formato inválido puede pasar el transporte con éxito y fallar después. Probar prompts, respuestas y selección de modelos exige aislar demasiadas dependencias a la vez.

## Lineamiento de corrección

Separar transporte de casos de uso y validar salidas en el límite por tarea. Preservar planes de respaldo, aplicación del feedback y registro del modelo efectivo.

## Archivos afectados

- [src/lib/openrouter.ts](../../src/lib/openrouter.ts)
- [src/lib/model-policy.ts](../../src/lib/model-policy.ts)
- [src/lib/writer-prompt.ts](../../src/lib/writer-prompt.ts)
