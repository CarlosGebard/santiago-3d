import * as C from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { properties } from './data';

const BASE = 570;
const rad = C.Math.toRadians;

// Elevación (m) aproximada; se reemplaza por el heightmap local cuando carga terrain.json
let elevation = (lng: number, lat: number) => {
  void lng;
  void lat;
  return BASE;
};

export type ChunkIndexEntry = { id: string; lng: number; lat: number; count: number };

export type HeroEntry = {
  id: string;
  title?: string;
  lng: number;
  lat: number;
  alt?: number;
  url: string;
  viewHeight?: number;
  heading?: number;
  pitch?: number;
  range?: number;
  targetHeight?: number;
  radius?: number;
};

export type CityMap = {
  viewer: C.Viewer;
  remove: () => void;
  setHeight: (h: number) => void;
  move: (k: string, a: boolean) => void;
  getHeight: () => number;
  jump: (lng: number, lat: number, h: number, heading: number, pitch: number) => void;
  setPhotoreal: (on: boolean) => void;
  isPhotoreal: () => boolean;
  flyToHero: (id: string) => void;
};

export const photorealConfigured = () => Boolean(import.meta.env.VITE_PHOTOREAL_TILESET_URL);

export function createMap(
  container: HTMLElement,
  onSelect: (id: number) => void,
  onLoaded: (m: CityMap) => void,
): CityMap {
  (window as any).CESIUM_BASE_URL = '/cesium/';

  const viewer = new C.Viewer(container, {
    baseLayer: false,
    geocoder: false,
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    scene3DOnly: true,
    msaaSamples: 1,
  });

  viewer.creditDisplay.addStaticCredit(
    new C.Credit('© OpenStreetMap contributors · Edificios 3D locales · AWS Terrain Tiles', true),
  );
  const baseScale = Math.min(1, 1.5 / window.devicePixelRatio);
  let resScale = baseScale;
  viewer.resolutionScale = resScale;

  // Modo fotorreal (Google 3D Tiles, opcional vía env)
  const tilesetUrl = import.meta.env.VITE_PHOTOREAL_TILESET_URL as string | undefined;
  let photorealOn = false;
  let tileset: C.Cesium3DTileset | null = null;
  let tilesetLoading: Promise<C.Cesium3DTileset | null> | null = null;
  viewer.scene.globe.baseColor = C.Color.fromCssColorString('#a6b5a4');
  // Balance detalle/fluidez del terreno procedural (más alto = menos tiles y más FPS)
  viewer.scene.globe.maximumScreenSpaceError = window.innerWidth < 700 ? 5 : 4;
  viewer.scene.screenSpaceCameraController.enableInputs = false;
  // Antialiasing barato (FXAA) para bordes suaves sin MSAA costoso
  viewer.scene.postProcessStages.fxaa.enabled = true;

  // Iluminación diurna fija: hace consistente el sombreado de los modelos 3D locales
  viewer.clock.shouldAnimate = false;
  viewer.clock.currentTime = C.JulianDate.fromIso8601('2024-12-21T19:30:00Z');

  const cam = viewer.camera;
  const keys = new Set<string>();
  let heading = rad(48);
  let pitch = rad(-18);
  let drag = false;
  let lx = 0;
  let ly = 0;
  let frame = 0;

  function orient() {
    cam.setView({ orientation: { heading, pitch, roll: 0 } });
  }

  function jump(lng: number, lat: number, h: number, hd: number, pt: number) {
    heading = rad(hd);
    pitch = rad(pt);
    cam.setView({
      destination: C.Cartesian3.fromDegrees(lng, lat, elevation(lng, lat) + h),
      orientation: { heading, pitch, roll: 0 },
    });
  }

  function setHeight(h: number) {
    const p = cam.positionCartographic;
    const lng = C.Math.toDegrees(p.longitude);
    const lat = C.Math.toDegrees(p.latitude);
    cam.setView({
      destination: C.Cartesian3.fromRadians(p.longitude, p.latitude, elevation(lng, lat) + h),
      orientation: { heading, pitch, roll: 0 },
    });
  }

  function down(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.matches('input,textarea')) return;
    if (e.key.length === 1 && 'wasdqe'.includes(e.key.toLowerCase())) {
      keys.add(e.key.toLowerCase());
      e.preventDefault();
    }
  }
  function up(e: KeyboardEvent) {
    keys.delete(e.key.toLowerCase());
  }
  function blur() {
    keys.clear();
    drag = false;
  }
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);

  const canvas = viewer.canvas;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    drag = true;
    lx = e.clientX;
    ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    heading -= (e.clientX - lx) * 0.004;
    pitch = C.Math.clamp(pitch + (e.clientY - ly) * 0.004, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    lx = e.clientX;
    ly = e.clientY;
    orient();
  });
  canvas.addEventListener('pointerup', () => (drag = false));
  canvas.addEventListener('pointercancel', () => (drag = false));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.moveForward(-e.deltaY * 0.3);
    },
    { passive: false },
  );

  const handler = new C.ScreenSpaceEventHandler(canvas);
  handler.setInputAction((e: { position: C.Cartesian2 }) => {
    const id = viewer.scene.pick(e.position)?.id?.id;
    if (typeof id === 'string' && id.startsWith('property-')) onSelect(Number(id.slice(9)));
  }, C.ScreenSpaceEventType.LEFT_CLICK);

  const api: CityMap = {
    viewer,
    jump,
    setHeight,
    getHeight: () =>
      Math.max(
        0,
        Math.round(
          cam.positionCartographic.height -
            elevation(
              C.Math.toDegrees(cam.positionCartographic.longitude),
              C.Math.toDegrees(cam.positionCartographic.latitude),
            ),
        ),
      ),
    move(k, a) {
      if (a) keys.add(k);
      else keys.delete(k);
    },
    setPhotoreal(on) {
      setPhotorealMode(on).catch((e) => console.warn('Photoreal toggle failed', e));
    },
    isPhotoreal: () => photorealOn,
    flyToHero(id: string) {
      const h = heroes.find((x) => x.id === id) || heroes[0];
      if (!h) return;
      ensureHero(h);
      if (photorealOn) setPhotorealMode(false).catch((e) => console.warn(e));
      const target = C.Cartesian3.fromDegrees(h.lng, h.lat, (h.alt ?? 0) + (h.targetHeight ?? 10));
      cam.lookAt(
        target,
        new C.HeadingPitchRange(rad(h.heading ?? 200), rad(h.pitch ?? -12), h.range ?? 60),
      );
      cam.lookAtTransform(C.Matrix4.IDENTITY);
      heading = cam.heading;
      pitch = cam.pitch;
      container.dataset.heroTarget = id;
    },
    remove() {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      handler.destroy();
      viewer.destroy();
    },
  };

  let prev = performance.now();
  let fpsFrames = 0;
  let fpsWindowStart = prev;
  function tick(t: number) {
    if (viewer.isDestroyed()) return;
    // Escalado adaptativo de resolución: mantiene fluidez en GPUs modestas
    fpsFrames++;
    if (t - fpsWindowStart > 2000) {
      const fps = (fpsFrames * 1000) / (t - fpsWindowStart);
      fpsFrames = 0;
      fpsWindowStart = t;
      // En modo fotorreal priorizamos nitidez: no se baja la resolución de render
      if (!photorealOn && document.visibilityState === 'visible' && fps > 5) {
        if (fps < 42 && resScale > 0.7) {
          resScale = Math.max(0.7, resScale - 0.08);
          viewer.resolutionScale = resScale;
        } else if (fps > 57 && resScale < baseScale) {
          resScale = Math.min(baseScale, resScale + 0.04);
          viewer.resolutionScale = resScale;
        }
      }
    }
    const dt = Math.min(0.05, (t - prev) / 1000);
    prev = t;
    const speed = Math.max(12, Math.min(350, api.getHeight() * 0.55)) * dt;
    const x = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    const y = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
    const z = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
    if (x || y || z) {
      const local = C.Transforms.eastNorthUpToFixedFrame(cam.position);
      const delta = C.Matrix4.multiplyByPointAsVector(
        local,
        new C.Cartesian3(
          (x * Math.cos(heading) + y * Math.sin(heading)) * speed,
          (-x * Math.sin(heading) + y * Math.cos(heading)) * speed,
          z * speed,
        ),
        new C.Cartesian3(),
      );
      const next = C.Cartographic.fromCartesian(C.Cartesian3.add(cam.position, delta, new C.Cartesian3()));
      const lng = C.Math.toDegrees(next.longitude);
      const lat = C.Math.toDegrees(next.latitude);
      cam.setView({
        destination: C.Cartesian3.fromRadians(
          next.longitude,
          next.latitude,
          Math.max(elevation(lng, lat) + 1.7, next.height),
        ),
        orientation: { heading, pitch, roll: 0 },
      });
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  flyHome(api);

  let imageryAdded = false;
  function addBaseImagery() {
    if (imageryAdded) return;
    imageryAdded = true;
    viewer.imageryLayers.addImageryProvider(
      new C.UrlTemplateImageryProvider({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        maximumLevel: 18,
        credit: 'Esri, Maxar, Earthstar Geographics and contributors',
      }),
    );
  }

  const ground = viewer.entities.add({
    rectangle: {
      coordinates: C.Rectangle.fromDegrees(-70.63, -33.44, -70.58, -33.4),
      height: BASE - 1,
      material: C.Color.fromCssColorString('#a8b1a1'),
    },
  });

  // -------------------------------------------------------------------------
  // Edificios locales (GLB texturizados) + vialidad (polilíneas)
  // -------------------------------------------------------------------------
  const models = new Map<string, C.Model>();
  const roads = new Map<string, C.Primitive>();
  const pending = new Set<string>();
  const desired = new Set<string>();
  let index: ChunkIndexEntry[] = [];
  let chunkIds = new Set<string>();
  let timer = 0;

  // Hero assets (fotogrametría / modelos de alta calidad)
  let heroes: HeroEntry[] = [];
  const heroModels = new Map<string, C.Model>();
  const heroPending = new Set<string>();

  function ensureHero(h: HeroEntry) {
    if (heroModels.has(h.id) || heroPending.has(h.id)) return;
    heroPending.add(h.id);
    const origin = C.Cartesian3.fromDegrees(h.lng, h.lat, h.alt ?? 0);
    C.Model.fromGltfAsync({
      url: h.url,
      modelMatrix: C.Transforms.eastNorthUpToFixedFrame(origin),
      // La textura de fotogrametría ya trae luz horneada: render sin iluminación extra
      customShader: new C.CustomShader({ lightingModel: C.LightingModel.UNLIT }),
    })
      .then((m) => {
        if (viewer.isDestroyed()) {
          m.destroy();
          return;
        }
        viewer.scene.primitives.add(m);
        heroModels.set(h.id, m);
        container.dataset.hero = String(heroModels.size);
      })
      .catch((e) => {
        container.dataset.heroError = String(e);
        console.warn('Hero unavailable', h.id, e);
      })
      .finally(() => heroPending.delete(h.id));
  }

  function refreshHeroes() {
    if (!heroes.length) return;
    const p = cam.positionCartographic;
    const lng = C.Math.toDegrees(p.longitude);
    const lat = C.Math.toDegrees(p.latitude);
    for (const h of heroes) {
      const d = Math.hypot(
        (h.lng - lng) * 111320 * Math.cos((lat * Math.PI) / 180),
        (h.lat - lat) * 110540,
      );
      if (d < (h.radius ?? 1500)) ensureHero(h);
    }
  }

  function removeChunk(id: string) {
    const model = models.get(id);
    if (model) {
      // remove() destruye el primitivo por defecto (destroyPrimitives = true)
      viewer.scene.primitives.remove(model);
      models.delete(id);
      container.dataset.chunks = String(models.size);
    }
    const road = roads.get(id);
    if (road) {
      viewer.scene.primitives.remove(road);
      roads.delete(id);
    }
  }

  function buildRoads(features: any[]): C.Primitive | null {
    const lines: C.GeometryInstance[] = [];
    const widths: Record<string, number> = { motorway: 4, trunk: 3.5, primary: 3, secondary: 2.5, tertiary: 2 };
    const colors: Record<string, string> = {
      motorway: '#a39a8f',
      trunk: '#a39a8f',
      primary: '#9d9a94',
      secondary: '#9a9c9c',
      tertiary: '#979a9d',
    };
    for (const f of features) {
      const p = f.properties;
      const g = f.geometry;
      if (!p || p.kind !== 'transportation' || !g) continue;
      const cls = p.class;
      if (!widths[cls]) continue;
      const paths = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const path of paths) {
        if (path.length < 2) continue;
        try {
          lines.push(
            new C.GeometryInstance({
              geometry: new C.PolylineGeometry({
                positions: C.Cartesian3.fromDegreesArrayHeights(
                  path.flatMap((a: number[]) => [a[0], a[1], elevation(a[0], a[1]) + 0.15]),
                ),
                width: widths[cls],
                vertexFormat: C.PolylineColorAppearance.VERTEX_FORMAT,
              }),
              attributes: {
                color: C.ColorGeometryInstanceAttribute.fromColor(C.Color.fromCssColorString(colors[cls])),
              },
            }),
          );
        } catch {
          /* geometría inválida */
        }
      }
    }
    if (!lines.length) return null;
    return viewer.scene.primitives.add(
      new C.Primitive({
        geometryInstances: lines,
        appearance: new C.PolylineColorAppearance({ translucent: false }),
        asynchronous: true,
      }),
    );
  }

  async function loadChunk(id: string) {
    pending.add(id);
    try {
      const entry = index.find((i) => i.id === id);
      if (!entry) return;
      const baseEl = elevation(entry.lng, entry.lat);
      const modelMatrix = C.Transforms.eastNorthUpToFixedFrame(
        C.Cartesian3.fromDegrees(entry.lng, entry.lat, baseEl),
      );
      const [model, geo] = await Promise.all([
        C.Model.fromGltfAsync({
          url: `/buildings/${id}.glb`,
          modelMatrix,
          lightColor: new C.Cartesian3(1.0, 0.99, 0.96),
        }),
        fetch(`/buildings/roads/${id}.json`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      if (viewer.isDestroyed() || !desired.has(id) || photorealOn) {
        model.destroy();
        return;
      }
      viewer.scene.primitives.add(model);
      models.set(id, model);
      if (geo?.features) {
        const road = buildRoads(geo.features);
        if (road) roads.set(id, road);
      }
      container.dataset.chunks = String(models.size);
    } catch (e) {
      container.dataset.assetsError = String(e);
      console.warn('Building chunk unavailable', id, e);
    } finally {
      pending.delete(id);
    }
  }

  function refresh() {
    if (viewer.isDestroyed() || photorealOn) return;
    const mobile = window.innerWidth < 700;
    const budget = mobile ? 6 : 12;
    const radius = mobile ? 0.018 : 0.032;
    const p = cam.positionCartographic;
    const lng = C.Math.toDegrees(p.longitude);
    const lat = C.Math.toDegrees(p.latitude);
    const wanted = index
      .map((i) => ({ ...i, d: Math.hypot(i.lng - lng, i.lat - lat) }))
      .filter((i) => i.d < radius && chunkIds.has(i.id))
      .sort((a, b) => a.d - b.d)
      .slice(0, budget);
    const ids = new Set(wanted.map((i) => i.id));
    desired.clear();
    ids.forEach((id) => desired.add(id));
    for (const id of [...models.keys()]) if (!ids.has(id)) removeChunk(id);
    for (const id of [...roads.keys()]) if (!ids.has(id)) removeChunk(id);
    for (const i of wanted) if (!models.has(i.id) && !pending.has(i.id)) loadChunk(i.id);
    refreshHeroes();
  }

  async function ensureTileset() {
    if (tileset) return tileset;
    if (!tilesetUrl) return null;
    if (!tilesetLoading) {
      tilesetLoading = C.Cesium3DTileset.fromUrl(tilesetUrl, {
        maximumScreenSpaceError: window.innerWidth < 700 ? 24 : 6,
        cacheBytes: window.innerWidth < 700 ? 96 * 1024 * 1024 : 256 * 1024 * 1024,
        maximumCacheOverflowBytes: 64 * 1024 * 1024,
        showCreditsOnScreen: true,
      })
        .then((t) => {
          tileset = t;
          t.show = false;
          viewer.scene.primitives.add(t);
          container.dataset.photoreal = 'ready';
          return t;
        })
        .catch((e) => {
          container.dataset.photoreal = 'failed';
          console.warn('Photoreal tiles unavailable', e);
          return null;
        });
    }
    return tilesetLoading;
  }

  async function setPhotorealMode(on: boolean) {
    if (on) {
      if (photorealOn) return;
      photorealOn = true;
      clearInterval(timer);
      timer = 0;
      resScale = baseScale;
      viewer.resolutionScale = baseScale;
      const t = await ensureTileset();
      if (!t) {
        photorealOn = false;
        timer = window.setInterval(refresh, 1200);
        return;
      }
      t.show = true;
      // ocultar ciudad local mientras está el fotorreal
      for (const id of [...models.keys()]) removeChunk(id);
      for (const id of [...roads.keys()]) removeChunk(id);
      container.dataset.photoreal = 'loaded';
    } else {
      if (!photorealOn) return;
      photorealOn = false;
      if (tileset) tileset.show = false;
      container.dataset.photoreal = 'ready';
      refresh();
      if (!timer) timer = window.setInterval(refresh, 1200);
    }
  }

  // -------------------------------------------------------------------------
  // Índice de chunks + terreno
  // -------------------------------------------------------------------------
  let readySent = false;
  const finishReady = () => {
    if (readySent || viewer.isDestroyed()) return;
    readySent = true;
    onLoaded(api);
  };

  timer = window.setInterval(refresh, 1200);
  Promise.all([
    fetch('/geo/index.json').then((r) => r.json()),
    fetch('/geo/terrain.json').then((r) => r.json()),
    fetch('/buildings/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch('/hero/heroes.json')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ])
    .then(([idx, t, manifest, heroList]) => {
      if (viewer.isDestroyed()) return;
      index = idx;
      chunkIds = new Set<string>((manifest?.chunks || []).map((c: { id: string }) => c.id));
      heroes = Array.isArray(heroList) ? heroList : [];
      if (t.values.every((v: number) => v > -100 && v < 7000)) {
        elevation = (lng, lat) => {
          const fx = Math.max(0, Math.min(t.width - 1, ((lng - t.west) / (t.east - t.west)) * (t.width - 1)));
          const fy = Math.max(0, Math.min(t.height - 1, ((t.north - lat) / (t.north - t.south)) * (t.height - 1)));
          const x0 = Math.floor(fx), y0 = Math.floor(fy);
          const x1 = Math.min(t.width - 1, x0 + 1), y1 = Math.min(t.height - 1, y0 + 1);
          const tx = fx - x0, ty = fy - y0;
          const v00 = t.values[y0 * t.width + x0], v10 = t.values[y0 * t.width + x1];
          const v01 = t.values[y1 * t.width + x0], v11 = t.values[y1 * t.width + x1];
          return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
        };
        ground.show = false;
        const tilingScheme = new C.GeographicTilingScheme();
        const terrain = new C.CustomHeightmapTerrainProvider({
          width: 33,
          height: 33,
          callback: (x, y, level) => {
            const rect = tilingScheme.tileXYToRectangle(x, y, level);
            const a = new Float32Array(33 * 33);
            for (let j = 0; j < 33; j++)
              for (let i = 0; i < 33; i++) {
                const lng = C.Math.toDegrees(rect.west + (rect.east - rect.west) * (i / 32));
                const lat = C.Math.toDegrees(rect.north - (rect.north - rect.south) * (j / 32));
                a[j * 33 + i] =
                  lng < t.west || lng > t.east || lat < t.south || lat > t.north ? 0 : elevation(lng, lat);
              }
            return a;
          },
        });
        viewer.terrainProvider = terrain;
        // anclar los marcadores de propiedades al terreno real
        for (const p of properties) {
          const ent = viewer.entities.getById('property-' + p.id);
          if (ent)
            ent.position = new C.ConstantPositionProperty(
              C.Cartesian3.fromDegrees(p.lng, p.lat, elevation(p.lng, p.lat) + 35),
            );
        }
        flyHome(api);
        container.dataset.terrain = 'loaded';
      }
      refresh();
      addBaseImagery();
      // Si hay tileset fotorreal configurado, es el modo principal por defecto
      if (tilesetUrl) setPhotorealMode(true);
      // Mantener el loader hasta que los primeros tiles (terreno + imagen) estén listos
      const started = performance.now();
      const readyPoll = window.setInterval(() => {
        if (viewer.isDestroyed()) {
          clearInterval(readyPoll);
          return;
        }
        const elapsed = performance.now() - started;
        if ((elapsed > 500 && viewer.scene.globe.tilesLoaded) || elapsed > 12000) {
          clearInterval(readyPoll);
          finishReady();
        }
      }, 200);
    })
    .catch((e) => {
      container.dataset.error = String(e);
      console.error(e);
      addBaseImagery();
      finishReady();
    });

  const baseRemove = api.remove;
  api.remove = () => {
    clearInterval(timer);
    baseRemove();
  };

  // Marcadores de propiedades
  for (const p of properties)
    viewer.entities.add({
      id: 'property-' + p.id,
      position: C.Cartesian3.fromDegrees(p.lng, p.lat, BASE + 35),
      point: {
        pixelSize: 10,
        color: C.Color.fromCssColorString('#43866a'),
        outlineColor: C.Color.WHITE,
        outlineWidth: 2,
      },
      label: {
        text: 'UF ' + p.uf.toLocaleString('es-CL'),
        font: '13px sans-serif',
        pixelOffset: new C.Cartesian2(0, -18),
        showBackground: true,
        backgroundColor: C.Color.fromCssColorString('#203c33'),
      },
    });

  (container as any).__city = api;
  (container as any).__Cesium = C;
  return api;
}

export function flyToProperty(m: CityMap, lat: number, lng: number) {
  m.jump(lng, lat, 60, 90, -3);
}

export function flyHome(m: CityMap) {
  m.jump(-70.6196, -33.4258, 230, 48, -18);
}

export function setTerrain(m: CityMap, active: boolean) {
  m.viewer.scene.globe.enableLighting = active;
}
