---
type: "Technical Debt"
title: "DT-006 · Transporte de OpenRouter y tareas editoriales"
description: "Un servicio compone prompts por tarea, selecciona modelos, ejecuta llamadas, parsea salidas y registra métricas; algunos métodos interpretan JSON con contratos implícitos."
x-ciarck-debt-status: "open"
---

# DT-006 · Transporte de OpenRouter y tareas editoriales

## Estado actual

Abierta con avance parcial. El escritorio, Titulares, las conversaciones editoriales y sus reflexiones validan el JSON dentro del reintento y registran las respuestas rechazadas como fallidas. Estas tareas solicitan el modo JSON cuando el catálogo anuncia soporte. La política de modelos comparte el orden de redacción automática con el catálogo del selector, permite inyectar catálogo e historial y usa la calidad publicada antes del costo. El chat valida sus decisiones y reflexiones antes de dar un intento por exitoso. Las respuestas y la búsqueda tienen presupuestos independientes y registran el uso por tarea. El grader valida la rúbrica antes de contabilizar el intento como exitoso. El transporte distingue fallos HTTP, de conectividad y de formato. Otros consumidores aún parsean fuera del reintento y la separación del transporte queda pendiente.

La reescritura del editor valida su estructura y el código de idioma declarado dentro del reintento.

## Deuda observada

Un servicio compone prompts por tarea, selecciona modelos, ejecuta llamadas, parsea salidas y registra métricas; algunos métodos interpretan JSON con contratos implícitos.

## Por qué es deuda

Un resultado con formato inválido puede pasar el transporte con éxito y fallar después. Probar prompts, respuestas y selección de modelos exige aislar demasiadas dependencias a la vez.

## Lineamiento de corrección

Separar transporte de casos de uso y validar salidas en el límite por tarea. Preservar planes de respaldo, aplicación del feedback y registro del modelo efectivo.

## Archivos afectados

- [src/lib/openrouter.ts](../../src/lib/openrouter.ts)
- [src/lib/writer-prompt.ts](../../src/lib/writer-prompt.ts)
