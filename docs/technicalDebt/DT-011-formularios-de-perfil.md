---
type: "Technical Debt"
title: "DT-011 · Duplicación de formularios y contratos de perfil"
description: "Las dos implementaciones de formulario y las rutas POST/PUT mantienen mapeos, validaciones y manejo de errores por separado."
x-ciarck-debt-status: "open"
---

# DT-011 · Duplicación de formularios y contratos de perfil

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

Las dos implementaciones de formulario y las rutas POST/PUT mantienen mapeos, validaciones y manejo de errores por separado.

## Por qué es deuda

Una modificación de campos puede aplicarse solo a creación o edición. Los datos opcionales quedan sujetos a normalizaciones distintas.

## Lineamiento de corrección

Reusar campos, validación y normalización del perfil y mantener separadas las operaciones de crear, editar y vincular autor.

## Archivos afectados

- [src/components/profile-form.tsx](../../src/components/profile-form.tsx)
- [src/app/profiles/[id]/profile-form.tsx](../../src/app/profiles/[id]/profile-form.tsx)
- [src/app/api/profiles/route.ts](../../src/app/api/profiles/route.ts)
