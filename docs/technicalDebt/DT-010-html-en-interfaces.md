---
type: "Technical Debt"
title: "DT-010 · Límite para HTML de fuentes externas"
description: "Las vistas insertan HTML de WordPress o de respuestas del modelo mediante dangerouslySetInnerHTML, sin un límite de saneamiento explícito en esos puntos."
x-ciarck-debt-status: "open"
---

# DT-010 · Límite para HTML de fuentes externas

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

Las vistas insertan HTML de WordPress o de respuestas del modelo mediante dangerouslySetInnerHTML, sin un límite de saneamiento explícito en esos puntos.

## Por qué es deuda

La confianza en el HTML depende de cada origen y es difícil revisar qué etiquetas y atributos necesita cada superficie.

## Lineamiento de corrección

Renderizar campos de texto como texto y, donde se necesite HTML enriquecido, centralizar el saneamiento con una política explícita y pruebas de contenido permitido.

## Archivos afectados

- [src/app/new/post-form.tsx](../../src/app/new/post-form.tsx)
- [src/app/comments/page.tsx](../../src/app/comments/page.tsx)
- [src/app/translations/translation-list.tsx](../../src/app/translations/translation-list.tsx)
- [src/app/translations/publication-dialog.tsx](../../src/app/translations/publication-dialog.tsx)
