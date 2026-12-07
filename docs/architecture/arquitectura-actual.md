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

## Aprendizaje por perfil

Las nuevas memorias se incorporan al perfil antes de intentar su condensación con OpenRouter. El resultado debe referenciar todas las entradas una sola vez. Las entradas únicas conservan su texto, y una condensación incompleta o un cambio concurrente deja el contenido guardado disponible para la próxima ejecución.

Después de un análisis completo, la editora registra ajustes a su método con evidencia y una comprobación para más adelante. El escritorio vuelve a presentar esos ajustes y los indicadores de referencia en el siguiente análisis del mismo perfil. Los ajustes orientan la evaluación editorial. La configuración del modelo sigue en la política de OpenRouter.

El escritorio revisa el proceso desde la búsqueda de temas hasta el seguimiento posterior a la publicación. El cierre guarda propuestas priorizadas con etapa, evidencia o hipótesis, acción y forma de medirla. El siguiente informe puede consultar las propuestas previas. Los intentos acumulados por tarea de OpenRouter aportan señales de fallos, latencia y costo, con una cobertura distinta de la del calendario o la participación de la audiencia.
