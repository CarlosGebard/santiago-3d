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
