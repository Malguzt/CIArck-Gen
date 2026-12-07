---
type: "Technical Debt"
title: "DT-003 · Construcción repetida de grupos multilingües"
description: "Varias vistas y servicios reconstruyen grupos a partir de mapas de traducciones y emplean criterios propios para elegir la versión representativa."
x-ciarck-debt-status: "open"
---

# DT-003 · Construcción repetida de grupos multilingües

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

El catálogo de calidad de publicados agrupa vínculos en ambas direcciones y usa referencias de traducción registradas para identificar un original. Aún falta compartir el agrupamiento con los otros flujos.

## Deuda observada

Varias vistas y servicios reconstruyen grupos a partir de mapas de traducciones y emplean criterios propios para elegir la versión representativa.

## Por qué es deuda

Una lista incompleta o una versión sin idioma puede dar resultados distintos entre el panel de imágenes, traducciones y análisis.

## Lineamiento de corrección

Centralizar reglas puras de identidad y representación, distinguiendo datos parciales de grupos confirmados por WordPress. Probar grupos incompletos, faltantes y sin idioma.

## Archivos afectados

- [src/app/images/page.tsx](../../src/app/images/page.tsx)
- [src/app/translations/translation-list.tsx](../../src/app/translations/translation-list.tsx)
- [src/lib/publication.ts](../../src/lib/publication.ts)
- [src/lib/editorial-desk.ts](../../src/lib/editorial-desk.ts)
- [src/lib/published-quality.ts](../../src/lib/published-quality.ts)
