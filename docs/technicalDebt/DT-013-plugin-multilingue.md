---
type: "Technical Debt"
title: "DT-013 · Fronteras internas del plugin multilingüe"
description: "El archivo principal contiene esquema SQL, escritura de grupos, REST, hooks de listado y selectores de interfaz. La desinstalación también conoce la tabla."
x-ciarck-debt-status: "open"
---

# DT-013 · Fronteras internas del plugin multilingüe

## Estado actual

Abierta. El comportamiento actual sigue vigente y el lineamiento está pendiente de implementar.

La versión 1.0.3 excluye los enlaces individuales del filtro de idioma del listado. La separación de responsabilidades y la consistencia de grupos siguen pendientes.

## Deuda observada

El archivo principal contiene esquema SQL, escritura de grupos, REST, hooks de listado y selectores de interfaz. La desinstalación también conoce la tabla.

## Por qué es deuda

Cambiar una regla de clasificación puede afectar consultas públicas o REST con un alcance difícil de anticipar. La escritura de un grupo toca varias filas.

## Lineamiento de corrección

Separar registro de hooks, acceso a tablas y presentación según se modifiquen. Mantener compatibilidad de campos REST y documentar migraciones y consistencia de grupos antes de cambiar la estructura.

## Archivos afectados

- [wordpress-plugins/ciarck-multilang/ciarck-multilang.php](../../wordpress-plugins/ciarck-multilang/ciarck-multilang.php)
- [wordpress-plugins/ciarck-multilang/uninstall.php](../../wordpress-plugins/ciarck-multilang/uninstall.php)
