# AGENTS.md

- Lee el [README](README.md) y la [arquitectura](docs/architecture/index.md) antes de cambiar un flujo.
- Aplica la regla del Boy Scout en el área que ya estás modificando. Usa el [registro de deuda](docs/technicalDebt/index.md) para conocer el comportamiento que debes preservar y el lineamiento de corrección.
- Para registrar deuda, deja `TODO:` con un enlace relativo a su ficha. Documenta el problema, su impacto, el estado, el lineamiento y los archivos afectados. Actualiza o cierra la ficha al verificar una corrección y retira el TODO cuando corresponda.
- Preserva autoría, vínculos de traducción y fechas de WordPress al cambiar publicación. Distingue datos ausentes de valores cero en métricas.
- Mantén las credenciales fuera del repositorio. Usa integraciones simuladas para comprobar cambios que publicarían contenido o gastarían créditos.
- Para cambios TypeScript, ejecuta `npx tsc --noEmit` y comprueba el flujo afectado. Para documentación, verifica rutas y enlaces.

- Trata `docs/` como un bundle OKF 0.3. Usa `index.md` para navegación y frontmatter YAML con `type`, `title` y `description` para los conceptos.
