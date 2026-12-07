---
type: "Architecture Decision"
title: "ADR-001 · WordPress como fuente de publicaciones"
description: "División de responsabilidades entre WordPress y CIArck-Gen."
---

# ADR-001 · WordPress como fuente de publicaciones

**Estado:** vigente, documentado retrospectivamente.

## Contexto

El equipo editorial gestiona versiones multilingües de artículos desde CIArck-Gen y las publica en WordPress.

## Decisión observada

Guardar artículos, medios, autorías, vínculos de traducción y fechas en WordPress. CIArck-Gen coordina el flujo mediante la API REST y almacena localmente los datos auxiliares del proceso editorial.

## Consecuencias

WordPress ejecuta las publicaciones programadas y devuelve el estado de cada versión. Los cambios de grupo se coordinan mediante varias operaciones remotas y requieren reconciliación ante fallos parciales. Véase [DT-004](../technicalDebt/DT-004-publicacion-multiversion.md).
