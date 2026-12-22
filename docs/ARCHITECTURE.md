# Arquitectura DOMA — Fase 1 (ciudad 3D local)

## Stack
- **React + TypeScript + Vite** para la UI.
- **CesiumJS** como motor 3D (globo, cámara libre WASD/QE, terreno).
- **Assets locales propios** para los edificios (geometría + texturas procedurales).
- **Datos mock** en `src/data.ts` etiquetados explícitamente como demostración.

## Flujo de datos
```
public/geo/chunks/*.json   (OSM/OpenFreeMap, ya en el repo)
        │  scripts/build-buildings.mjs
        ▼
public/buildings/
  ├─ <chunk>.glb          (geometría 3D con UVs y materiales, ~1 KB/edificio)
  ├─ roads/<chunk>.json   (vialidad filtrada)
  ├─ textures/*.png       (texturas procedurales de fachada + techo)
  └─ manifest.json
```
- `scripts/build-buildings.mjs`:
  - Lee `public/geo/terrain.json` y asigna la base de cada edificio al terreno.
  - Proyecta a ENU local por chunk y escribe el GLB en **Y-up** (`east, up, -north`), el
    chunk se posiciona en Cesium con `Transforms.eastNorthUpToFixedFrame`.
  - Triangula techos con `earcut` (soporta huecos) y genera muros con UVs por bahía/piso.
  - Asigna estilo por altura + hash determinista: `glass`, `office`, `residential`,
    `brick`, `industrial`, `plain`; techo aparte.
  - Texturas PNG 100% procedurales (sin assets externos ni marcas).
- `src/city.ts`:
  - Carga `index.json`, `terrain.json` y `buildings/manifest.json`.
  - **Chunk streaming** por distancia (6 móvil / 12 escritorio) con presupuesto y evicción;
    cada chunk es un `Cesium.Model` (GLB) + un `Primitive` de vialidad.
  - El GLB referencia las texturas por URI relativa (se cachean una sola vez en GPU).
  - **Terreno**: `CustomHeightmapTerrainProvider` 33×33 muestreando `terrain.json`
    (385×385, ~110 m/celda, bilineal).
  - **Base de imagen**: Esri World Imagery (externa, sujeta a licencia para producción).
  - **Resolución adaptativa**: mide FPS cada 2 s y ajusta `viewer.resolutionScale`
    (0.55–1.0) para mantener fluidez; `globe.maximumScreenSpaceError` 4/5.
  - **Modo fotorreal opcional** (`VITE_PHOTOREAL_TILESET_URL`, `Cesium3DTileset` de
    Google): botón que alterna, carga diferida y oculta la ciudad local; nunca se
    descarga ni cachea en disco (solo streaming según términos del proveedor).
  - **Atribución**: OpenStreetMap (ODbL), AWS Terrain Tiles, Esri; Google/ion si aplica.

## Rendimiento (Chromium + Intel UHD 620, 1366×820)
- 12 chunks cargados (~6–10 MB de GLB), ~41 FPS con resolución adaptativa en 0.55.
- Los modelos no son el cuello de botella; el costo está en el terreno/imágenes del globo.

## Decisiones
- No usar claves privadas ni copiar recursos licenciados de Google Earth.
- No descargar masivamente tiles de proveedores: los edificios fotoreal de Google no se
  almacenan; alternativa propia = este pipeline local.
- No presentar fotos de stock como representaciones verdaderas de inmuebles.
- Alturas: `render_height` de OSM; algunas faltan y se usa un mínimo (3 m). Requiere
  verificación antes de uso comercial.
- Backend comercial, interiores y simulaciones solares no implementados.

## Créditos de proveedores
- OpenStreetMap / OpenFreeMap (ODbL), AWS Terrain Tiles, Esri World Imagery.
- Unsplash (imágenes referenciales, no propiedades reales).

## Próximos pasos
- LOD propio por distancia (GLB simplificado), más estilos de fachada, normales/ambient
  occlusion, terreno local más fino o quantized-mesh, telemetría y smoke tests.
