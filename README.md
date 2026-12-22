# DOMA — Santiago 3D Estates (v0.1)

Demo presentable de una interfaz inmobiliaria geoespacial 3D para Santiago de Chile.

## Arrancar

```bash
cd /home/carlos/Documents/01-Proyects/santiago-3d-estates
npm install
npm run dev
```

Abrir http://127.0.0.1:5173

## Funcionalidad real de la demo

- Mapa georreferenciado con MapLibre GL JS y tiles vectoriales de OpenFreeMap.
- Extrusión de edificios 3D derivada de los vectores disponibles; **las alturas pueden ser estimadas o faltar**.
- Cámara inclinable, rotación, zoom, navegación y saltos animados a propiedades.
- Capa de relieve opcional mediante AWS Terrain Tiles (Terrarium, SRTM, puede tener limitaciones de resolución).
- Seis propiedades **ficticias** con coordenadas de demostración, búsqueda, filtros, favoritos en memoria, detalle contextual.
- UI responsive para escritorio y móvil. Controles de error de carga de mapa mediante consola.

## Importante: fidelidad y propiedad de datos

Este prototipo es un **mapa urbano extruido (2.5D/3D) y NO fotogrametría ultrarrealista**. Fotos de Unsplash son imágenes de ambientación, no fotos de inmuebles existentes ni testimonios de ofertas. Los precios y características son inventados. No se permite representar las fichas como anuncios verdaderos. No se descarga ni almacena masivamente contenido de servidores públicos de mapas. Para operar comercialmente hay que revisar atribución, límites de uso, licencias, fuentes fiables y términos del proveedor.

**Fuente vectorial:** OpenFreeMap (datos derivados de OpenStreetMap; atribución en el mapa). **Relieve:** AWS Terrain Tiles, usando endpoint S3; verificar términos y cargas de producción.

## Próximas fases

1. Medir WebGL FPS, memoria, errores, tiempo hasta primera vista navegable en dispositivos reales.
2. Validar capas vectoriales, atributos `render_height` y coberturas edificio por edificio.
3. Evaluar terreno y fotos satelitales con derechos de uso comercial y proveedores de 3D Tiles.
4. Crear API PostGIS con anuncios verificados y consentimiento del titular; separar datos de ejemplo.
5. Motor de fichas con capturas reales, GLB y gaussian splatting; prueba de carga progresiva.
6. Telemetría, CDN, culling, QA móvil, accesibilidad y documentación legal.

Ver `docs/ARCHITECTURE.md` para detalles.

## Fase 1 — Ciudad 3D local con assets propios

Los edificios ya no se dibujan como prismas grises: se generan **GLB locales texturizados**
a partir de los datos OSM del repo, sin pedir geometría a ningún proveedor externo.

```bash
npm run assets   # genera public/buildings/ (GLB + texturas + vialidad)
npm run dev      # también se ejecuta automáticamente antes de dev/build
```

- `scripts/build-buildings.mjs`: texturas procedurales de fachada/techo (PNG) y un GLB por
  chunk con UVs, normales, materiales por estilo (glass/office/residential/brick/
  industrial/plain) y techos triangulados.
- `src/city.ts`: carga los GLB por proximidad con `Cesium.Model`, ancla los edificios al
  terreno local (`public/geo/terrain.json`, 385×385, bilineal) y dibuja vialidad filtrada.
- **Rendimiento**: resolución adaptativa (mide FPS y ajusta `resolutionScale`), LOD de
  terreno configurable y presupuesto de chunks por dispositivo.
- **Modo fotorreal (opcional)**: si `.env.local` define `VITE_PHOTOREAL_TILESET_URL`, aparece
  el botón `Fotorreal` para alternar Google Photorealistic 3D Tiles (streaming con Map Tiles
  API). No se descarga ni almacena ese contenido (términos de Google Maps Platform).
- El modo por defecto y sin costo es la **ciudad local**; el fotorreal queda como opción.

Atribución: © OpenStreetMap contributors (ODbL), AWS Terrain Tiles, Esri World Imagery.

Ver `docs/ARCHITECTURE.md` y `docs/DATA-AND-QUALITY.md`.

## V0.2 — Cesium free flight
Motor CesiumJS, cámara libre WASD/QE, arrastre para mirar y controles táctiles. Datos locales de nueve teselas OpenFreeMap (OSM); cobertura parcial, geometría extruida y plano de referencia fijo de 570 m, NO terreno medido ni vistas verificadas. Imágenes Esri externas, sujetas a revisión de licencia para producción. No hay fotogrametría ni streaming 3D Tiles todavía. El selector de altura es relativo al plano de referencia, no al piso real. Los datos locales permiten visualizar geometría sin depender de solicitudes de teselas en el teléfono. Revisar cobertura y atribución antes de distribución comercial.
