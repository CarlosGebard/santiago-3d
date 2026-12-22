# DOMA v0.3 — data and quality
- Local OSM-derived OpenFreeMap vector sample: 9 tiles, 26,710 building polygon instances before deduplication; 56 spatial chunks. ODbL attribution required; review redistribution terms before release.
- Terrain: AWS Terrarium, 49 z12 tiles sampled to 129×129 grid across -70.85,-33.65,-70.35,-33.20. Approximate vertical datum and ~350–430 m sample spacing; not survey grade. Nearest-neighbor building bases; improve interpolation and higher-resolution DEM before real views.
- Photoreal candidate: Google Photorealistic 3D Tiles or Cesium ion. Coverage of Santiago not verified. API credentials, billing and policy review required. Do not extract or cache Google geometry. Google tiles are visualization only, not survey-grade measurements. https://developers.google.com/maps/documentation/tile/3d-tiles
- Alternative: own drone capture and licensed imagery; open footprints from Overture/OSM, Copernicus DEM GLO-30 for improved terrain, authoritative local datasets from IDE Chile.
- Mobile: chunk budget 5, desktop 10, periodic distance-based eviction, lower render scale. Not a measured GPU memory cap. Browser test uses Chromium software rendering, not Safari.
- Optional VITE_PHOTOREAL_TILESET_URL must be a licensed endpoint; no credentials committed. Browser-visible tokens must be restricted. Provider-specific globe/terrain alignment and attribution need validation before activation.
- No real listings, measured views or verified floor elevations. No commercial service activated.
