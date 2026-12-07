---
type: "Technical Debt"
title: "DT-014 · Configuración y contexto del contenedor"
description: "Docker copia el contexto completo, Compose carga .env.local y el conector de GA4 necesita una ruta accesible en el proceso. El repositorio no tiene .dockerignore."
x-ciarck-debt-status: "open"
---

# DT-014 · Configuración y contexto del contenedor

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

## Deuda observada

Docker copia el contexto completo, Compose carga .env.local y el conector de GA4 necesita una ruta accesible en el proceso. El repositorio no tiene .dockerignore.

## Por qué es deuda

La compilación puede incluir archivos locales innecesarios y el modo local y el contenedor pueden resolver credenciales de manera diferente.

## Lineamiento de corrección

Revisar exclusiones y montaje de secretos al tocar despliegue. Validar nombres y dependencias de configuración en un límite central y mantener el acceso local de desarrollo.

## Archivos afectados

- [Dockerfile](../../Dockerfile)
- [docker-compose.yml](../../docker-compose.yml)
- [src/lib/google-analytics.ts](../../src/lib/google-analytics.ts)
