---
type: "Technical Debt"
title: "DT-002 · Galería y flujos de imágenes"
description: "La página coordina cadena de descripción, traducción, generación y subida, selecciona portadas y administra una galería con descartes. La ruta de media combina comandos, consultas y telemetría."
x-ciarck-debt-status: "open"
---

# DT-002 · Galería y flujos de imágenes

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

La página coordina cadena de descripción, traducción, generación y subida, selecciona portadas y administra una galería con descartes. La ruta de media combina comandos, consultas y telemetría.

## Por qué es deuda

Cambiar de entrada durante una operación o fallar tras generar puede mezclar selección, mensajes y efectos externos.

## Lineamiento de corrección

Aislar la selección de galería de los comandos por versión, conservar el ID de la operación y modelar resultados parciales de generación, subida y asignación.

## Archivos afectados

- [src/app/images/page.tsx](../../src/app/images/page.tsx)
- [src/app/api/media/route.ts](../../src/app/api/media/route.ts)
