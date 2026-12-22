// Genera assets locales de edificios (Fase 1, sin dependencias externas de mapas):
//   public/buildings/textures/*.png  -> texturas procedurales de fachada/techo (tileables)
//   public/buildings/<chunk>.glb     -> geometría 3D con UVs y materiales por estilo
//
// Fuente: public/geo/chunks/*.json (OpenStreetMap/OpenFreeMap, ya en el repo)
// Terreno: public/geo/terrain.json (SRTM local)
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import earcutMod from 'earcut';
const earcut = earcutMod.default || earcutMod;

const ROOT = path.resolve(import.meta.dirname, '..');
const GEO = path.join(ROOT, 'public/geo');
const OUT = path.join(ROOT, 'public/buildings');
const TEX = path.join(OUT, 'textures');
const ROADS = path.join(OUT, 'roads');
const ROAD_CLASSES = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);

// ---------------------------------------------------------------------------
// Estilos de fachada
// ---------------------------------------------------------------------------
const STYLES = {
  glass:       { texture: 'facade_glass',       bay: 1.6, floor: 3.6 },
  office:      { texture: 'facade_office',      bay: 3.0, floor: 3.4 },
  residential: { texture: 'facade_residential', bay: 3.4, floor: 3.0 },
  brick:       { texture: 'facade_brick',       bay: 3.2, floor: 3.0 },
  industrial:  { texture: 'facade_industrial',  bay: 4.0, floor: 4.5 },
  plain:       { texture: 'facade_plain',       bay: 4.0, floor: 4.0 },
};
const STYLE_NAMES = Object.keys(STYLES);
const ROOF_TEXTURE = 'roof';

// ---------------------------------------------------------------------------
// PNG encoder (RGB, 8 bits, sin dependencias)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filtro None
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Helpers de dibujo procedural
// ---------------------------------------------------------------------------
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
function hash2(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}
class Canvas {
  constructor(w, h, base) {
    this.w = w; this.h = h;
    this.px = new Uint8Array(w * h * 3);
    if (base) this.fill(base);
  }
  fill([r, g, b]) {
    for (let i = 0; i < this.px.length; i += 3) {
      this.px[i] = clamp255(r); this.px[i + 1] = clamp255(g); this.px[i + 2] = clamp255(b);
    }
  }
  set(x, y, [r, g, b], a = 1) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    if (a >= 1) {
      this.px[i] = clamp255(r); this.px[i + 1] = clamp255(g); this.px[i + 2] = clamp255(b);
    } else {
      this.px[i] = clamp255(this.px[i] * (1 - a) + r * a);
      this.px[i + 1] = clamp255(this.px[i + 1] * (1 - a) + g * a);
      this.px[i + 2] = clamp255(this.px[i + 2] * (1 - a) + b * a);
    }
  }
  rect(x0, y0, w, h, color, a = 1) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, color, a);
  }
  noise(amount, seed = 1) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const n = (hash2(x, y, seed) - 0.5) * amount;
      const i = (y * this.w + x) * 3;
      this.px[i] = clamp255(this.px[i] + n);
      this.px[i + 1] = clamp255(this.px[i + 1] + n);
      this.px[i + 2] = clamp255(this.px[i + 2] + n);
    }
  }
  vgrad(y0, y1, topDelta, bottomDelta) {
    // Aplica un degradado aditivo por filas entre y0..y1 (útil para dar volumen)
    for (let y = y0; y < y1; y++) {
      const t = (y - y0) / Math.max(1, y1 - y0 - 1);
      const d = topDelta * (1 - t) + bottomDelta * t;
      for (let x = 0; x < this.w; x++) {
        const i = (y * this.w + x) * 3;
        this.px[i] = clamp255(this.px[i] + d);
        this.px[i + 1] = clamp255(this.px[i + 1] + d);
        this.px[i + 2] = clamp255(this.px[i + 2] + d);
      }
    }
  }
}

function drawWindow(c, x, y, w, h, opts = {}) {
  const frame = opts.frame ?? [236, 236, 232];
  const glassTop = opts.glassTop ?? [92, 120, 138];
  const glassBottom = opts.glassBottom ?? [36, 52, 66];
  const frameW = opts.frameW ?? 4;
  // marco
  c.rect(x, y, w, h, frame);
  // vidrio con leve degradado vertical
  for (let yy = 0; yy < h - frameW * 2; yy++) {
    const t = yy / Math.max(1, h - frameW * 2 - 1);
    const r = glassTop[0] * (1 - t) + glassBottom[0] * t;
    const g = glassTop[1] * (1 - t) + glassBottom[1] * t;
    const b = glassTop[2] * (1 - t) + glassBottom[2] * t;
    c.rect(x + frameW, y + frameW + yy, w - frameW * 2, 1, [r, g, b]);
  }
  // reflejo diagonal sutil
  for (let yy = 0; yy < h - frameW * 2; yy++) {
    const xx = x + frameW + Math.floor((yy * 0.6) % Math.max(1, w - frameW * 2));
    if (xx < x + w - frameW - 2) c.set(xx, y + frameW + yy, [255, 255, 255], 0.10);
  }
  // parteluz central vertical
  if (opts.mullion !== false) {
    const mx = x + Math.floor((w - 2) / 2);
    c.rect(mx, y + frameW, 2, h - frameW * 2, frame, 0.9);
  }
}

// ---------------------------------------------------------------------------
// Texturas (256x256, tileables; 1 bahía x 1 piso)
// ---------------------------------------------------------------------------
function makeTextures() {
  const S = 256;
  const out = {};

  // --- Glass curtain wall (torres) ---
  {
    const c = new Canvas(S, S, [42, 62, 78]);
    // panel de vidrio con degradado vertical
    for (let y = 0; y < S; y++) {
      const t = y / (S - 1);
      const r = 80 * (1 - t) + 44 * t;
      const g = 112 * (1 - t) + 66 * t;
      const b = 136 * (1 - t) + 88 * t;
      c.rect(0, y, S, 1, [r, g, b]);
    }
    // reflejo diagonal amplio
    for (let y = 0; y < S; y++) {
      const bx = (y * 1.7) % S;
      for (let k = 0; k < 30; k++) c.set((bx + k) % S, y, [200, 220, 235], 0.07 * (1 - k / 30));
    }
    // palillería (mullions): borde izquierdo y borde superior
    c.rect(0, 0, 8, S, [54, 62, 68]);       // montante vertical
    c.rect(0, 0, S, 10, [54, 62, 68]);       // travesaño
    c.rect(0, 0, 8, S, [70, 80, 88]);
    c.rect(0, 0, 2, S, [88, 98, 106]);
    c.rect(0, 0, S, 10, [68, 76, 84]);
    c.rect(0, 0, S, 2, [86, 94, 102]);
    c.noise(9, 11);
    out.facade_glass = encodePNG(S, S, c.px);
  }

  // --- Office: franja de hormigón + ventanal ---
  {
    const c = new Canvas(S, S, [196, 192, 184]);
    // hormigón con juntas
    c.rect(0, 0, S, 96, [198, 194, 185]);
    c.rect(0, 92, S, 4, [150, 148, 142], 0.8);
    c.rect(0, 0, 4, S, [170, 166, 158], 0.9);
    // ventanal superior (y=12..88) con parteluz
    drawWindow(c, 10, 10, S - 20, 80, {
      frame: [58, 64, 68], glassTop: [96, 126, 146], glassBottom: [34, 50, 66], frameW: 5,
    });
    // subdivisiones del ventanal
    for (let x = 10 + Math.floor(S / 4); x < S - 12; x += Math.floor(S / 4)) {
      c.rect(x, 15, 4, 70, [58, 64, 68]);
    }
    // sombra bajo el dintel
    c.rect(8, 94, S - 16, 6, [40, 40, 40], 0.10);
    c.noise(8, 22);
    out.facade_office = encodePNG(S, S, c.px);
  }

  // --- Residential: estuco claro + ventana ---
  {
    const c = new Canvas(S, S, [224, 214, 198]);
    // manchas sutiles de estuco
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = hash2(x >> 3, y >> 3, 5) * 14 - 7;
      const i = (y * S + x) * 3;
      c.px[i] = clamp255(c.px[i] + n);
      c.px[i + 1] = clamp255(c.px[i + 1] + n);
      c.px[i + 2] = clamp255(c.px[i + 2] + n);
    }
    // ventana
    drawWindow(c, 62, 40, 132, 132, {
      frame: [246, 246, 242], glassTop: [104, 132, 150], glassBottom: [42, 60, 76], frameW: 7,
    });
    // alféizar
    c.rect(54, 172, 148, 8, [200, 195, 186]);
    c.rect(54, 180, 148, 5, [150, 146, 138], 0.6);
    c.noise(7, 31);
    out.facade_residential = encodePNG(S, S, c.px);
  }

  // --- Brick: ladrillo + ventana ---
  {
    const c = new Canvas(S, S, [150, 86, 66]);
    const bh = 16, bw = 44;
    for (let y = 0; y < S; y += bh) {
      const row = y / bh;
      for (let x = 0; x < S; x += bw) {
        const x0 = x + (row % 2 ? bw >> 1 : 0);
        for (let yy = y; yy < y + bh; yy++) {
          for (let xx = x0; xx < x0 + bw; xx++) {
            const px = ((xx % S) + S) % S;
            const shade = 150 + hash2(px, yy, 7) * 26 - 13;
            const isMortar = yy === y + bh - 2 || yy === y + bh - 1 || xx === x0 || xx === x0 + 1;
            if (isMortar) c.set(px, yy, [206, 196, 182]);
            else c.set(px, yy, [shade + 10, shade * 0.58, shade * 0.44]);
          }
        }
      }
    }
    drawWindow(c, 66, 46, 124, 120, {
      frame: [240, 238, 232], glassTop: [100, 126, 144], glassBottom: [40, 56, 72], frameW: 7,
    });
    c.rect(58, 164, 140, 8, [178, 170, 160]);
    c.noise(6, 41);
    out.facade_brick = encodePNG(S, S, c.px);
  }

  // --- Industrial: calamina acanalada ---
  {
    const c = new Canvas(S, S, [150, 158, 162]);
    for (let x = 0; x < S; x++) {
      const phase = (x % 32) / 32;
      const d = Math.sin(phase * Math.PI * 2) * 16;
      for (let y = 0; y < S; y++) c.set(x, y, [150 + d, 158 + d, 162 + d]);
    }
    // franja de ventanas altas
    drawWindow(c, 24, 36, 208, 44, {
      frame: [70, 76, 80], glassTop: [104, 124, 136], glassBottom: [52, 66, 78], frameW: 4,
    });
    // línea de techo
    c.rect(0, 0, S, 12, [96, 104, 108]);
    c.noise(8, 51);
    out.facade_industrial = encodePNG(S, S, c.px);
  }

  // --- Plain: hormigón con juntas ---
  {
    const c = new Canvas(S, S, [188, 184, 176]);
    c.rect(0, 0, S, 4, [150, 148, 142], 0.8);
    c.rect(0, 0, 4, S, [150, 148, 142], 0.8);
    c.rect(S / 2, 0, 3, S, [166, 162, 154], 0.7);
    c.rect(0, S / 2, S, 3, [166, 162, 154], 0.7);
    c.noise(10, 61);
    out.facade_plain = encodePNG(S, S, c.px);
  }

  // --- Techos: grava clara, bitumen oscuro, teja terracota ---
  const makeRoof = (rgb, seed) => {
    const c = new Canvas(128, 128, rgb);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const n = (hash2(x, y, seed) + hash2(x >> 1, y >> 1, seed + 1)) * 22 - 22;
      c.set(x, y, [rgb[0] + n, rgb[1] + n, rgb[2] + n]);
    }
    c.rect(0, 0, 128, 2, [Math.max(0, rgb[0] - 30), Math.max(0, rgb[1] - 30), Math.max(0, rgb[2] - 30)], 0.6);
    c.rect(0, 0, 2, 128, [Math.max(0, rgb[0] - 30), Math.max(0, rgb[1] - 30), Math.max(0, rgb[2] - 30)], 0.6);
    return encodePNG(128, 128, c.px);
  };
  out.roof = makeRoof([158, 155, 149], 71);
  out.roof_dark = makeRoof([84, 86, 90], 81);
  out.roof_terra = makeRoof([156, 98, 72], 91);

  return out;
}

// ---------------------------------------------------------------------------
// Terreno local
// ---------------------------------------------------------------------------
async function loadTerrain() {
  const t = JSON.parse(await fs.readFile(path.join(GEO, 'terrain.json'), 'utf8'));
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const elevation = (lng, lat) => {
    const fx = clampN(((lng - t.west) / (t.east - t.west)) * (t.width - 1), 0, t.width - 1);
    const fy = clampN(((t.north - lat) / (t.north - t.south)) * (t.height - 1), 0, t.height - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(t.width - 1, x0 + 1), y1 = Math.min(t.height - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const v00 = t.values[y0 * t.width + x0], v10 = t.values[y0 * t.width + x1];
    const v01 = t.values[y1 * t.width + x0], v11 = t.values[y1 * t.width + x1];
    return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
  };
  return elevation;
}

// ---------------------------------------------------------------------------
// Geometría: construcción de un chunk
// ---------------------------------------------------------------------------
const DEG = Math.PI / 180;
const M_PER_DEG_LAT = 110540;
function metersPerDegLng(lat) { return 111320 * Math.cos(lat * DEG); }

function buildingStyle(h, seed) {
  const r = hash2(seed, 1, 3);
  if (h >= 55) return r < 0.8 ? 'glass' : 'office';
  if (h >= 26) return r < 0.55 ? 'office' : (r < 0.8 ? 'glass' : 'plain');
  if (h >= 12) return r < 0.45 ? 'office' : (r < 0.8 ? 'residential' : 'brick');
  // bajos
  if (r < 0.38) return 'residential';
  if (r < 0.62) return 'brick';
  if (r < 0.82) return 'plain';
  return 'industrial';
}

function buildChunk(features, originLng, originLat, baseElev, elevation) {
  const mLng = metersPerDegLng(originLat);
  const mLat = M_PER_DEG_LAT;
  const toLocal = (lng, lat) => [(lng - originLng) * mLng, (lat - originLat) * mLat];

  // por estilo: arrays de posiciones (xyz), normales, uvs e índices
  const groups = new Map(); // style -> {pos:[],nor:[],uv:[],idx:[]}
  const roofGroups = new Map(); // roof style -> grupo
  const fresh = () => ({ pos: [], nor: [], uv: [], idx: [] });
  const groupFor = (s) => {
    if (!groups.has(s)) groups.set(s, fresh());
    return groups.get(s);
  };
  const roofFor = (s) => {
    if (!roofGroups.has(s)) roofGroups.set(s, fresh());
    return roofGroups.get(s);
  };

  for (const f of features) {
    const p = f.properties || {};
    const g = f.geometry;
    if (p.kind !== 'building' || !g) continue;
    let rings;
    if (g.type === 'Polygon') rings = g.coordinates;
    else if (g.type === 'MultiPolygon') rings = g.coordinates.flat();
    else continue;
    if (!Array.isArray(rings) || !rings.length) continue;

    const outer = rings[0];
    if (!Array.isArray(outer) || outer.length < 4) continue;

    // limpiar anillo exterior (quitar cierre y duplicados consecutivos)
    const ring = [];
    for (let i = 0; i < outer.length; i++) {
      const pt = outer[i];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const prev = ring[ring.length - 1];
      if (prev && Math.abs(prev[0] - pt[0]) < 1e-9 && Math.abs(prev[1] - pt[1]) < 1e-9) continue;
      ring.push([Number(pt[0]), Number(pt[1])]);
    }
    if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
    if (ring.length < 3) continue;

    // a coordenadas locales (ENU, metros)
    let pts = ring.map(([lng, lat]) => toLocal(lng, lat));

    // asegurar orientación CCW (para que las normales de muro apunten afuera)
    let signedArea = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      signedArea += x1 * y2 - x2 * y1;
    }
    if (signedArea < 0) pts.reverse();
    const area = Math.abs(signedArea) / 2;
    if (area < 1) continue; // descartar polígonos degenerados

    let h = Number(p.h);
    if (!isFinite(h) || h <= 0) h = 4;
    h = Math.max(3, Math.min(300, h));

    // elevación: usar el mínimo de los vértices para que el edificio "entierre" la ladera
    let minElev = Infinity;
    for (const [lng, lat] of ring) {
      const e = elevation(lng, lat);
      if (e < minElev) minElev = e;
    }
    const z0 = minElev - baseElev; // relativo al origen del chunk
    const zTop = z0 + h;

    // estilo determinista (hash por centroide)
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x; cy += y; }
    cx /= pts.length; cy /= pts.length;
    const seed = Math.abs(Math.floor(cx * 13.7 + cy * 7.3 + area));
    const style = buildingStyle(h, seed);
    const S = STYLES[style];
    const grp = groupFor(style);

    // --- muros ---
    let cum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      const dx = x2 - x1, dy = y2 - y1;
      const L = Math.hypot(dx, dy);
      if (L < 0.05) continue;
      const nx = dy / L, ny = -dx / L; // normal exterior (polígono CCW)
      const u0 = cum / S.bay;
      const u1 = (cum + L) / S.bay;
      const v0 = 0;
      const v1 = h / S.floor;

      const base = grp.pos.length / 3;
      // 4 vértices: A_bottom, B_bottom, B_top, A_top
      // Cesium Model mapea glTF (x,y,z) -> ENU (z,x,y); para ENU (east, north, up)
      // el glTF debe ser (x=north, y=up, z=east)
      grp.pos.push(y1, z0, x1,  y2, z0, x2,  y2, zTop, x2,  y1, zTop, x1);
      for (let k = 0; k < 4; k++) grp.nor.push(ny, 0, nx);
      grp.uv.push(u0, v0,  u1, v0,  u1, v1,  u0, v1);
      // dos triángulos con winding CCW visto desde afuera
      grp.idx.push(base, base + 1, base + 3,  base + 1, base + 2, base + 3);
      cum += L;
    }

    // --- techo: triangulación con earcut (soporta huecos) ---
    const flat = [];
    const holes = [];
    // rings[0] es el exterior; rings[1..] huecos (raros)
    pts.forEach(([x, y]) => flat.push(x, y));
    for (let r = 1; r < rings.length; r++) {
      const holeRing = [];
      for (const pt of rings[r]) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const prev = holeRing[holeRing.length - 1];
        if (prev && Math.abs(prev[0] - pt[0]) < 1e-9 && Math.abs(prev[1] - pt[1]) < 1e-9) continue;
        holeRing.push([Number(pt[0]), Number(pt[1])]);
      }
      if (holeRing.length > 1 && holeRing[0][0] === holeRing[holeRing.length - 1][0] && holeRing[0][1] === holeRing[holeRing.length - 1][1]) holeRing.pop();
      if (holeRing.length < 3) continue;
      let hp = holeRing.map(([lng, lat]) => toLocal(lng, lat));
      // orientación de hueco: contraria al exterior (CW) para earcut
      let ha = 0;
      for (let i = 0; i < hp.length; i++) {
        const [x1, y1] = hp[i]; const [x2, y2] = hp[(i + 1) % hp.length];
        ha += x1 * y2 - x2 * y1;
      }
      if (ha > 0) hp.reverse();
      holes.push(flat.length / 2);
      hp.forEach(([x, y]) => flat.push(x, y));
    }
    const tri = earcut(flat, holes, 2);
    if (tri.length) {
      const roofStyle =
        style === 'residential'
          ? hash2(seed, 2, 9) < 0.62
            ? 'roof_terra'
            : hash2(seed, 2, 10) < 0.5
              ? 'roof_dark'
              : 'roof'
          : style === 'brick'
            ? 'roof_terra'
            : style === 'industrial'
              ? 'roof_dark'
              : style === 'plain'
                ? 'roof'
                : h >= 40
                  ? 'roof_dark'
                  : 'roof';
      const roof = roofFor(roofStyle);
      const base = roof.pos.length / 3;
      const nPts = flat.length / 2;
      for (let i = 0; i < nPts; i++) {
        const x = flat[i * 2], y = flat[i * 2 + 1];
        roof.pos.push(y, zTop, x);
        roof.nor.push(0, 1, 0);
        roof.uv.push(x / 8, y / 8);
      }
      for (let i = 0; i < tri.length; i += 3) {
        roof.idx.push(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
      }
    }
  }

  return { groups, roofGroups };
}

// ---------------------------------------------------------------------------
// GLB writer (glTF 2.0 binario, texturas externas por URI relativa)
// ---------------------------------------------------------------------------
function buildGLB({ groups, roofGroups }) {
  // material list: uno por estilo usado + roof
  const materials = [];
  const used = [...groups.entries()].filter(([, g]) => g.idx.length > 0);
  const primitives = [];

  // buffer accumulators
  const chunks = [];
  let byteLength = 0;
  const bufferViews = [];
  const accessors = [];

  function pushBytes(buf) {
    const pad = (4 - (byteLength % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); byteLength += pad; }
    const offset = byteLength;
    chunks.push(buf); byteLength += buf.length;
    return offset;
  }
  function addAccessor(typedArray, componentType, type, target, opts = {}) {
    const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const byteOffset = pushBytes(buf);
    const bv = { buffer: 0, byteOffset, byteLength: buf.length, target };
    bufferViews.push(bv);
    const acc = {
      bufferView: bufferViews.length - 1,
      componentType,
      count: opts.count,
      type,
    };
    if (opts.min) acc.min = opts.min;
    if (opts.max) acc.max = opts.max;
    accessors.push(acc);
    return accessors.length - 1;
  }
  function addPrimitive(g, materialIndex, texCoordScale) {
    if (!g.idx.length) return;
    const pos = new Float32Array(g.pos);
    const nor = new Float32Array(g.nor);
    const uv = new Float32Array(g.uv);
    // índices: uint32 si hace falta
    const maxIndex = g.pos.length / 3 - 1;
    const idx = maxIndex > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx);
    const idxAcc = addAccessor(idx, maxIndex > 65535 ? 5125 : 5123, 'SCALAR', 34963, { count: idx.length });
    const posArr = pos;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < posArr.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = posArr[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
    const posAcc = addAccessor(posArr, 5126, 'VEC3', 34962, { count: posArr.length / 3, min, max });
    const norAcc = addAccessor(nor, 5126, 'VEC3', 34962, { count: nor.length / 3 });
    const uvAcc = addAccessor(uv, 5126, 'VEC2', 34962, { count: uv.length / 2 });
    primitives.push({
      attributes: { POSITION: posAcc, NORMAL: norAcc, TEXCOORD_0: uvAcc },
      indices: idxAcc,
      material: materialIndex,
      mode: 4,
    });
  }

  for (const [style, g] of used) {
    const S = STYLES[style];
    materials.push({
      name: style,
      pbrMetallicRoughness: {
        baseColorTexture: { index: materials.length },
        metallicFactor: 0.0,
        roughnessFactor: style === 'glass' ? 0.35 : 0.85,
      },
      doubleSided: false,
    });
    addPrimitive(g, materials.length - 1);
  }
  for (const [name, g] of [...roofGroups.entries()].filter(([, g]) => g.idx.length > 0)) {
    materials.push({
      name,
      pbrMetallicRoughness: {
        baseColorTexture: { index: materials.length },
        metallicFactor: 0.0,
        roughnessFactor: 0.95,
      },
      doubleSided: false,
    });
    addPrimitive(g, materials.length - 1);
  }
  if (!primitives.length) return null;

  // textures/images: una por material (misma cantidad); imagen por URI relativa
  const textures = materials.map((_, i) => ({ sampler: 0, source: i }));
  const images = materials.map((m) => ({
    uri: `textures/${STYLES[m.name] ? STYLES[m.name].texture : m.name}.png`,
  }));

  const gltf = {
    asset: { version: '2.0', generator: 'santiago-3d build-buildings' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'buildings' }],
    meshes: [{ primitives }],
    materials,
    textures,
    images,
    samplers: [{
      magFilter: 9729,
      minFilter: 9987,
      wrapS: 10497,
      wrapT: 10497,
    }],
    accessors,
    bufferViews,
    buffers: [{ byteLength }],
  };

  // BIN chunk (con padding 4)
  let binLen = byteLength;
  const binPad = (4 - (binLen % 4)) % 4;
  if (binPad) { chunks.push(Buffer.alloc(binPad)); binLen += binPad; }
  const bin = Buffer.concat(chunks, binLen);
  gltf.buffers[0].byteLength = byteLength;

  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (json.length % 4)) % 4;
  if (jsonPad) json = Buffer.concat([json, Buffer.alloc(jsonPad, 0x20)]);

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(json.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'
  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(bin.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'
  return Buffer.concat([header, jsonHdr, json, binHdr, bin]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  await fs.mkdir(TEX, { recursive: true });
  await fs.mkdir(ROADS, { recursive: true });
  const elevation = await loadTerrain();

  // 1) texturas
  const textures = makeTextures();
  for (const [name, buf] of Object.entries(textures)) {
    await fs.writeFile(path.join(TEX, `${name}.png`), buf);
  }
  console.log('textures:', Object.keys(textures).join(', '));

  // 2) chunks
  const index = JSON.parse(await fs.readFile(path.join(GEO, 'index.json'), 'utf8'));
  const stats = [];
  let totalBuildings = 0, totalBytes = 0;

  for (const entry of index) {
    const id = entry.id;
    const chunkPath = path.join(GEO, 'chunks', `${id}.json`);
    let data;
    try { data = JSON.parse(await fs.readFile(chunkPath, 'utf8')); }
    catch { continue; }
    const features = data.features || [];
    // vialidad precomputada (solo clases relevantes, sin edificios)
    const roadFeatures = features.filter(
      (f) => (f.properties || {}).kind === 'transportation' && ROAD_CLASSES.has(f.properties.class),
    );
    await fs.writeFile(path.join(ROADS, `${id}.json`), JSON.stringify({ features: roadFeatures }), 'utf8');
    const baseElev = elevation(entry.lng, entry.lat);
    const built = buildChunk(features, entry.lng, entry.lat, baseElev, elevation);
    const glb = buildGLB(built);
    if (!glb) continue;
    await fs.writeFile(path.join(OUT, `${id}.glb`), glb);
    totalBuildings += features.filter((f) => (f.properties || {}).kind === 'building').length;
    totalBytes += glb.length;
    stats.push({ id, size: glb.length, styles: [...built.groups.keys()] });
  }

  // manifest
  await fs.writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    styleUnit: Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, { bay: v.bay, floor: v.floor, texture: v.texture }])),
    chunks: stats.map((s) => ({ id: s.id, bytes: s.size })),
  }, null, 0));

  console.log(`chunks: ${stats.length}, buildings: ${totalBuildings}, glb total: ${(totalBytes / 1048576).toFixed(2)} MB`);
  const big = stats.sort((a, b) => b.size - a.size).slice(0, 5);
  console.log('mayores:', big.map((s) => `${s.id}:${(s.size / 1024).toFixed(0)}KB`).join(' '));
}

main().catch((e) => { console.error(e); process.exit(1); });
