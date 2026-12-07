---
type: "Architecture"
title: "Arquitectura actual"
description: "Fronteras y responsabilidades actuales de CIArck-Gen."
---

# Arquitectura actual

CIArck-Gen es una aplicación Next.js con App Router y un plugin de WordPress. Las vistas y componentes viven en `src/app` y `src/components`. Los handlers de `src/app/api` llaman servicios concretos de `src/lib`. Esta estructura describe el código existente y sus fronteras, sin presuponer una separación estricta por capas.

| Frontera | Responsabilidad actual |
| --- | --- |
| WordPress y CIArck Multilang | Posts, autores, medios, comentarios, grupos de traducción y programación |
| OpenRouter | Generación, verificación, revisión y tareas editoriales y visuales |
| Google Analytics Data API | Métricas agregadas por ruta cuando la propiedad está configurada |
| Archivos bajo `data/` | Perfiles, actividad, caché, evaluaciones e informes locales de la editora |

La programación escribe la misma fecha UTC en las versiones vinculadas. WordPress ejecuta la publicación programada. El escritorio se inicia manualmente, reúne evidencia, guarda notas intermedias y deja feedback por perfil. El mapa de pendientes está en el [registro de deuda técnica](../technicalDebt/index.md).
