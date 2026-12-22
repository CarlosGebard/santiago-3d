# Pipeline de fotogrametría (demo hero asset)

Demo real con **OpenDroneMap (ODM) 3.6.2 en Docker** sobre el dataset abierto
`odm_data_aukerman` (Aukerman Park, Ohio; 77 fotos aéreas; **CC0**).

## Pasos ejecutados
```bash
# 1) Herramientas
docker pull opendronemap/odm:latest
git clone --depth 1 https://github.com/OpenDroneMap/odm_data_aukerman.git /tmp/odm_aukerman

# 2) Reconstrucción (rápida: feature medium, pc-quality low, 3D Tiles)
docker run --rm -v /tmp/odm_aukerman:/datasets/code opendronemap/odm \
  --project-path /datasets --feature-quality medium --pc-quality low \
  --mesh-size 150000 --skip-orthophoto --skip-report --3d-tiles

# 3) El texturizado (texrecon) agotó RAM con 77 imágenes 4896x3672 + seam leveling.
#    Se reintentó solo texrecon con menos memoria:
docker run --rm -v /tmp/odm_aukerman:/datasets/code \
  --entrypoint /code/SuperBuild/install/bin/texrecon opendronemap/odm \
  /datasets/code/opensfm/undistorted/reconstruction.nvm \
  /datasets/code/odm_meshing/odm_mesh.ply \
  /datasets/code/odm_texturing/odm_textured_model_geo \
  -d gmi -o gauss_clamping -t none --no_intermediate_results \
  --num_threads=6 --max_texture_size=4096 \
  --skip_global_seam_leveling --skip_local_seam_leveling

# 4) Texturas PNG→JPEG (1024) y GLB con Blender headless (recentrado en el edificio,
#    rotado -90° en Z para compensar el mapeo glTF→ENU de Cesium).
#    → public/hero/aukerman.glb (214k caras, 45 materiales)
```

## Integración en la app
- `public/hero/heroes.json`: manifiesto de hero assets (lng/lat/alt, url GLB, cámara).
- `src/city.ts`: `ensureHero()` carga el GLB como `Cesium.Model` con
  `CustomShader({ lightingModel: UNLIT })` (la textura ya trae luz horneada),
  `flyToHero()` apunta la cámara con `lookAt`, y el botón **Fotogrametría** de la UI
  enciende/apaga el modo fotorreal y viaja al hero.
- **Hallazgo importante**: Cesium mapea las coordenadas glTF de `Model` a ENU como
  `(x,y,z)_gltf → ENU (z, x, y)`. Por eso:
  - El GLB del hero se rotó -90° en Z y se re-centró en el edificio real.
  - `scripts/build-buildings.mjs` ahora escribe `glTF = (north, up, east)`
    (antes estaba rotado 90°; la ciudad local quedó alineada con las calles reales).

## Resultado
- Capturas: `docs/screenshots/fotogrametria-aukerman-contexto.png`,
  `fotogrametria-aukerman-edificio.png`.
- Es una corrida **de calidad baja/rápida**: hay huecos (caras no vistas), árboles
  deformes y el techo del pabellón se ve simple. Con `--pc-quality high`,
  `--feature-quality high`, seam leveling y texturas 4K el resultado sube mucho
  (requiere más RAM/tiempo), y para un hero real conviene recortar solo el edificio
  y re-texturizarlo en un atlas único.

## Datasets abiertos para Santiago (resumen)
- **OpenAerialMap**: 37 ortofotos 2D en el bbox de Santiago (SECTRA + UAV U. de Chile), CC-BY 4.0.
- **IDE Chile / Geoportal de Chile**: DEM ALOS PALSAR 12,5 m, ortofotos (GeoTIFF/WMS); LiDAR urbano del SAF-FACH no es abierto (se cotiza).
- **GlobalBuildingAtlas (ETH, 2025)**: polígonos + alturas + LoD1 global (tile `w75_s30_w70_s35`).
- **Google Open Buildings 2.5D Temporal**: presencia + altura estimada anual 2016–2023 (incluye Chile), vía Earth Engine.
- **Mapillary**: fotos de calle CC BY-SA en Centro/Providencia/Las Condes (texturas de fachada).
- No existe malla 3D fotorreal abierta de toda Santiago.
