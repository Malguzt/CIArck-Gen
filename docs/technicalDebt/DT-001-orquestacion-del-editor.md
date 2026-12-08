---
type: "Technical Debt"
title: "DT-001 · Orquestación del editor de artículos"
description: "El formulario combina selección de perfil y modelo, comparación, edición, validación, reescritura y publicación."
x-ciarck-debt-status: "open"
---

# DT-001 · Orquestación del editor de artículos

## Estado actual

Abierta con avance parcial.

La edición por idioma distingue la versión cargada de la selección y reinicia el contexto de revisión al cambiar de entrada. La carga y el guardado de una versión tienen contratos propios. El resto de los flujos del formulario sigue pendiente de extracción.

## Deuda observada

El formulario combina selección de perfil y modelo, comparación, edición, validación, reescritura y publicación.

## Por qué es deuda

Los estados y transiciones de un mismo borrador están repartidos entre handlers. Es difícil razonar sobre lo que se conserva al cambiar de modo o sobre qué resultado corresponde a qué borrador.

## Lineamiento de corrección

Al tocar un flujo, extraer sus transiciones a una unidad de aplicación del cliente y dejar a la vista el renderizado. Verificar cambios de modo, respuestas tardías y preservación de autor y contenido.

## Archivos afectados

- [src/app/new/post-form.tsx](../../src/app/new/post-form.tsx)
