---
type: "Technical Debt"
title: "DT-001 · Orquestación del editor de artículos"
description: "El formulario combina selección de perfil y modelo, comparación, edición, validación, reescritura y publicación."
x-ciarck-debt-status: "open"
---

# DT-001 · Orquestación del editor de artículos

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

El formulario combina selección de perfil y modelo, comparación, edición, validación, reescritura y publicación.

## Por qué es deuda

Los estados y transiciones de un mismo borrador están repartidos entre handlers. Es difícil razonar sobre lo que se conserva al cambiar de modo o sobre qué resultado corresponde a qué borrador.

## Lineamiento de corrección

Al tocar un flujo, extraer sus transiciones a una unidad de aplicación del cliente y dejar a la vista el renderizado. Verificar cambios de modo, respuestas tardías y preservación de autor y contenido.

## Archivos afectados

- [src/app/new/post-form.tsx](../../src/app/new/post-form.tsx)
