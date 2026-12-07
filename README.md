# CIArck-Gen

Panel editorial para WordPress. Permite redactar y revisar con OpenRouter, gestionar autores, traducciones e imágenes, programar publicaciones y analizar métricas desde el escritorio de la editora.

## Desarrollo local

1. Ejecuta `npm ci`.
2. Configura `.env.local` con `WORDPRESS_URL`, `WORDPRESS_USERNAME`, `WORDPRESS_APP_PASSWORD` y `OPENROUTER_API_KEY`.
3. Ejecuta `npm run dev` y abre [localhost:3000](http://localhost:3000).

El plugin [CIArck Multilang](wordpress-plugins/ciarck-multilang/INSTALL_GUIDE.md) expone los vínculos entre versiones. El directorio `data/` contiene archivos de trabajo que el proceso debe poder escribir.

## Documentación

- [Arquitectura y requisitos](docs/index.md)
- [Deuda técnica y lineamientos de corrección](docs/technicalDebt/index.md)
- [Guía de trabajo en el repositorio](AGENTS.md)

## Google Analytics en el escritorio de la editora

Para incluir los resultados por versión de cada artículo, configura GA4 en el servidor:

1. Habilita **Google Analytics Data API** en Google Cloud. Crea una cuenta de servicio y agrégala como **Lector** en la propiedad de GA4.
2. Configura `GA4_PROPERTY_ID` con el ID **numérico** de la propiedad.
3. Configura `GOOGLE_APPLICATION_CREDENTIALS` con la ruta de la clave JSON de la cuenta de servicio, accesible al servidor o montada dentro del contenedor. También puedes inyectar el JSON compacto como secreto del servidor en `GA4_SERVICE_ACCOUNT_JSON`. Guarda la clave fuera del repositorio.
4. Reinicia CIArck-Gen y pulsa **Do the think**. La consulta compara los últimos 28 días completos con los 28 anteriores y relaciona los resultados por el enlace de cada versión de WordPress.
