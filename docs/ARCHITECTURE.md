# Diseño inicial de DOMA

## Arquitectura actual
- React/TypeScript + Vite para UI.
- MapLibre GL JS para motor de mapa y extrusión de edificios.
- OpenFreeMap Liberty estilo vectorial (streaming por teselas).
- Terrarium (AWS elevation tiles) para relieve opcional.
- Datos mock en `src/data.ts` etiquetados explícitamente.

## Decisiones
- No usar claves privadas ni copiar recursos licenciados de Google Earth.
- No descargar masivamente tiles: el navegador solicita teselas según la vista, sin prefetch ilimitado.
- No presentar fotos de stock como representaciones verdaderas de inmuebles.
- `render_height` no siempre existe y algunas alturas se estiman a partir de niveles o 12m predeterminados. Requiere verificación.
- El backend comercial, los interiores y las simulaciones solares todavía NO están implementados.
- Para escalar: PostGIS + catálogo de tilesets, Cesium/3D Tiles para fotogrametría con licencia, glTF/meshopt/KTX2, splats por propiedad, observabilidad y diseño por presupuesto de memoria.
- Rendimiento y cobertura requieren benchmark de navegador real; `npm run build` solo valida compilación.

## Créditos de proveedores
- OpenStreetMap / OpenFreeMap, sujeto a sus términos/atribución.
- AWS Terrain Tiles.
- Unsplash (imágenes referenciales y no propiedades reales).

## Plan siguiente
Añadir telemetría WebGL, Playwright smoke tests, controles de rendimiento, API y modo fotogrametría por zona al obtener proveedor y licencia verificados.
