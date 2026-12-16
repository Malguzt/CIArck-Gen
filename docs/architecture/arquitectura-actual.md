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

La programación escribe la misma fecha UTC en las versiones vinculadas. WordPress ejecuta la publicación programada. El escritorio se inicia manualmente, reúne evidencia, guarda notas intermedias y deja feedback por perfil. Las notas opcionales del usuario se conservan en el informe de esa ejecución y orientan la revisión inicial y el cierre. El mapa de pendientes está en el [registro de deuda técnica](../technicalDebt/index.md).

## Aprendizaje por perfil

Las nuevas memorias se incorporan al perfil antes de intentar su condensación con OpenRouter. El resultado debe referenciar todas las entradas una sola vez. Las entradas únicas conservan su texto, y una condensación incompleta o un cambio concurrente deja el contenido guardado disponible para la próxima ejecución.

Después de un análisis completo, la editora registra ajustes a su método con evidencia y una comprobación para más adelante. El escritorio vuelve a presentar esos ajustes y los indicadores de referencia en el siguiente análisis del mismo perfil. La orientación personalizada abre una conversación por escritor de tres a diez intervenciones alternadas. Cada turno identifica por perfil a su autor y a su destinatario. El modelo recibe el historial de esa pareja y las respuestas mal dirigidas se reintentan antes de guardarlas. A partir del tercer turno, quien responde puede cerrar el intercambio. Cada perfil evalúa por separado el diálogo frente a su personalidad y sus memorias y puede extraer aprendizajes, registrar una hipótesis o decidir que no hay nada nuevo. Las reflexiones seleccionadas se incorporan y luego se condensan. El informe conserva la conversación y el avance de ambas reflexiones. Desde la reunión se puede retomar una conversación pendiente o iniciar una en un informe anterior. Los ajustes orientan la evaluación editorial. La configuración del modelo sigue en la política de OpenRouter.

El escritorio revisa el proceso desde la búsqueda de temas hasta el seguimiento posterior a la publicación. El cierre guarda propuestas priorizadas con etapa, evidencia o hipótesis, acción y forma de medirla. El siguiente informe puede consultar las propuestas previas. Los intentos acumulados por tarea de OpenRouter aportan señales de fallos, latencia y costo, con una cobertura distinta de la del calendario o la participación de la audiencia.

## Evaluaciones automáticas y calibración

Las vistas solicitan un grader después de generar un lote de ideas, un borrador o revisión, una traducción o una imagen subida. La comparación de borradores envía opciones anónimas A/B. La evaluación de un artículo incluye una comprobación factual por separado. Las traducciones comparan los destinos de enlaces y medios, y las imágenes usan inspección multimodal del texto visible junto con dimensiones de la biblioteca de WordPress. La evaluación corresponde a la versión enviada al grader.

El grader guarda criterios, observaciones críticas y versión de la rúbrica. El usuario puede registrar aceptación o necesidad de cambios y modificar pesos de 1 a 5. La editora puede aplicar hasta dos ajustes incrementales por análisis cuando cita al menos dos evaluaciones de la misma rúbrica vigente con decisiones registradas. Los ajustes afectan evaluaciones futuras y conservan los criterios y las observaciones críticas. Las evaluaciones pueden consumir créditos de OpenRouter.

La redacción automática ordena modelos compatibles con al menos tres publicaciones evaluadas atribuibles al mismo modelo. Dentro de grupos de hasta 0,5 puntos de diferencia respecto de la mejor nota de cada grupo, usa el costo real de redacción, verificación, edición y reescritura hasta la publicación, incluidos intentos fallidos y alternativas comparadas. Una muestra con costos incompletos conserva su nota y deja el costo del modelo como desconocido. Otros modelos y las tareas sin historial comparable siguen el orden configurado. El catálogo aporta compatibilidad y precios de referencia. La elección explícita tiene prioridad y las comparaciones conservan su modelo seleccionado. El enrutamiento de proveedores permite recopilación de datos y favorece el precio dentro del modelo elegido.

### Trazabilidad de Trends

El historial registra los lotes de análisis de titulares, los candidatos eliminados por la validación de la app y los titulares recomendados con su posición. Un identificador une la apertura del editor y la generación con el borrador o la publicación cuando existe un workflow vinculado. El escritorio informa titulares únicos por etapa y por posición. Los candidatos que el modelo descarta internamente y las visitas públicas quedan fuera de estos contadores.

La sección **Titulares** combina noticias, archivo, calendario, comentarios aprobados y el último informe del escritorio para que la editora seleccione las señales pertinentes a un enfoque opcional. La generación se inicia por solicitud del usuario. Cada propuesta identifica sus señales y puede convertirse en un borrador con el mismo seguimiento que los titulares derivados de noticias.

## Calidad de artículos publicados

El catálogo agrupa versiones publicadas por los vínculos de WordPress. La evaluación manual por lotes reutiliza el grader por versión y aplica una rúbrica independiente al conjunto. Las huellas incluyen título, contenido e idioma, el conjunto de versiones para la nota general y la referencia original cuando se conoce por el registro de traducciones. Se conserva la última calificación anterior cuando cambia la huella o la versión de la rúbrica.

La cola de evaluaciones registra cada idioma y la nota general por separado en `data/published-evaluations.json`. Un trabajador por proceso Node ejecuta un trabajo a la vez y el panel consulta su estado. Los fallos transitorios tienen un reintento automático, con una espera que respeta `Retry-After`. Los fallos restantes se pueden retomar por trabajo o en lote. Al arrancar, el servidor retoma trabajos pendientes y reutiliza notas vigentes antes de volver a llamar al grader.

Los encargos se registran en `data/published-rewrites.jsonl`. La primera apertura solicita feedback nuevo. Generar la reescritura es una acción separada y guarda una propuesta privada junto a la copia del texto publicado que sirvió de base. Cada acción de generación comprueba que las evaluaciones sigan vigentes. El escritorio editorial recibe los grados y los eventos de revisión a través de sus fuentes habituales.

## Chat editorial

El panel lateral conserva conversaciones individuales y grupales al navegar. Los turnos del grupo tienen hasta dos rondas. La primera recibe aportes al mensaje del usuario y la segunda permite responder a otro participante. El límite de 200 tokens se aplica a cada respuesta visible. Las decisiones de participación y las fuentes se manejan por separado.

El servidor incorpora el contexto pertinente de WordPress, informes anteriores, métricas, titulares de la sesión y selección de la página. Los cambios del editor se incluyen al adjuntar el borrador. La búsqueda web puede enriquecer un turno y aporta enlaces cuando hay fuentes. El chat puede consultar estos datos y la publicación sigue su flujo de aprobación habitual.

El historial local guarda el avance por respuesta. Cada cinco respuestas de un perfil dentro de un chat, se revisan los posibles aprendizajes y se aplica la condensación de memoria. La incorporación guarda un identificador de lote en el perfil para impedir duplicados al reintentar. Los intentos se registran en las métricas por tarea.

### Corrección por idioma

El editor puede abrir por ID cada versión vinculada y corrige en el idioma registrado en WordPress. El guardado de una versión existente escribe únicamente título y contenido. En Artículos publicados, el orden ascendente usa la media de la nota general y las notas de cada versión publicada, todas con el mismo peso. Las notas ausentes o desactualizadas cuentan como cero para ordenar y conservan sus etiquetas.
