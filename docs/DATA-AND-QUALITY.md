# DOMA v0.4 — data and quality

- **Edificios locales (Fase 1)**: 25.846 polígonos de edificio en 55 chunks con GLB
  (`public/buildings/`), derivados de los 26.710 registros OSM/OpenFreeMap del repo
  (ODbL, atribución obligatoria). Texturas 100 % procedurales. Alturas `render_height`
  de OSM; faltantes = mínimo 3 m (no verificado). Sin datos de fachada reales.
- **Terreno**: AWS Terrarium z12 muestreado a **385×385** (~110 m/celda) sobre
  -70.85,-33.65,-70.35,-33.20; interpolación bilineal para bases de edificios.
  Datum aproximado, no de precisión topográfica.
- **Rendimiento**: `resolutionScale` adaptativo 0.55–1.0, `maximumScreenSpaceError`
  4/5, 12 chunks escritorio / 6 móvil. Medición en Chromium con Intel UHD 620 y carga
  de máquina variable (~40 FPS en vista general). No es benchmark de GPU dedicada.
- **Imagen base**: Esri World Imagery (externa; revisar licencia antes de producción).
- **Fotorreal opcional**: Google Photorealistic 3D Tiles vía `VITE_PHOTOREAL_TILESET_URL`
  (Map Tiles API). Solo streaming; **descargar/cachear/almacenar está prohibido** por los
  términos de Google Maps Platform. Costo: solo *root tileset requests*, 1.000 gratis/mes
  y luego USD 6 por 1.000 (hasta 100k). Las texturas del mapa no son de nuestro ownership.
- **Alternativa propia**: pipeline local (`npm run assets`) → sin requests externos de
  edificios y control total del render. Mejoras futuras: LOD, GLB de propiedades
  individuales, DEM más fino, datasets con licencia offline.
- **Móvil**: chunk budget 6, menor resolución adaptativa. WebGL2 requerido.
- Sin anuncios reales, vistas verificadas ni elevaciones de piso comprobadas.
