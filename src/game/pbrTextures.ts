import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createCanvasPair(size = 512) {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return { canvas: c, ctx: c.getContext('2d')! };
  };
  return {
    albedo: make(),
    bump: make(),
    rough: make(),
  };
}

const cache: Partial<
  Record<'asphalt' | 'wetAsphalt' | 'brick' | 'dirt' | 'baliStone' | 'wood', PbrTextureSet>
> = {};

/**
 * 1. WORN ASPHALT PBR (fine realistic Indonesian asphalt + subtle wear + crisp markings painted LAST)
 */
export function getWornAsphaltPbr(): PbrTextureSet {
  if (cache.asphalt) return cache.asphalt;

  const size = 512;
  const { albedo, bump, rough } = createCanvasPair(size);
  const rand = makeRng(4011);

  // Clean dark asphalt base
  albedo.ctx.fillStyle = '#2a2f38';
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#d4d4d4'; // ~0.83 roughness
  rough.ctx.fillRect(0, 0, size, size);

  // Soft, organic tonal variation (feathered radial gradients — no harsh circular blotches)
  for (let i = 0; i < 10; i++) {
    const x = 60 + rand() * (size - 120);
    const y = rand() * size;
    const rx = 44 + rand() * 58;
    const ry = 64 + rand() * 88;
    const strength = 0.05 + rand() * 0.06;

    const drawSoftTone = (dy: number) => {
      albedo.ctx.save();
      albedo.ctx.translate(x, y + dy);
      albedo.ctx.scale(1, ry / rx);
      const gA = albedo.ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gA.addColorStop(0, `rgba(22, 25, 32, ${strength})`);
      gA.addColorStop(0.6, `rgba(22, 25, 32, ${strength * 0.4})`);
      gA.addColorStop(1, 'rgba(22, 25, 32, 0)');
      albedo.ctx.fillStyle = gA;
      albedo.ctx.beginPath();
      albedo.ctx.arc(0, 0, rx, 0, Math.PI * 2);
      albedo.ctx.fill();
      albedo.ctx.restore();

      rough.ctx.save();
      rough.ctx.translate(x, y + dy);
      rough.ctx.scale(1, ry / rx);
      const gR = rough.ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gR.addColorStop(0, 'rgba(175, 175, 175, 0.22)');
      gR.addColorStop(0.65, 'rgba(175, 175, 175, 0.08)');
      gR.addColorStop(1, 'rgba(175, 175, 175, 0)');
      rough.ctx.fillStyle = gR;
      rough.ctx.beginPath();
      rough.ctx.arc(0, 0, rx, 0, Math.PI * 2);
      rough.ctx.fill();
      rough.ctx.restore();
    };
    drawSoftTone(0);
    drawSoftTone(-size);
    drawSoftTone(size);
  }

  // Fine, subtle 1px mineral aggregate grain
  for (let i = 0; i < 24000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const shade = Math.floor(34 + rand() * 22);
    albedo.ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`;
    albedo.ctx.fillRect(x, y, 1, 1);

    const b = Math.floor(110 + rand() * 36);
    bump.ctx.fillStyle = `rgb(${b},${b},${b})`;
    bump.ctx.fillRect(x, y, 1, 1);

    if (i % 3 === 0) {
      const r = Math.floor(196 + rand() * 34);
      rough.ctx.fillStyle = `rgb(${r},${r},${r})`;
      rough.ctx.fillRect(x, y, 1, 1);
    }
  }

  // Smooth longitudinal tire wear lanes (subtle darkening & slight polish)
  const drawWear = (cx: number) => {
    const gA = albedo.ctx.createLinearGradient(cx - 52, 0, cx + 52, 0);
    gA.addColorStop(0, 'rgba(16,19,25,0)');
    gA.addColorStop(0.5, 'rgba(16,19,25,0.18)');
    gA.addColorStop(1, 'rgba(16,19,25,0)');
    albedo.ctx.fillStyle = gA;
    albedo.ctx.fillRect(cx - 52, 0, 104, size);

    const gR = rough.ctx.createLinearGradient(cx - 48, 0, cx + 48, 0);
    gR.addColorStop(0, 'rgba(155,155,155,0)');
    gR.addColorStop(0.5, 'rgba(155,155,155,0.28)');
    gR.addColorStop(1, 'rgba(155,155,155,0)');
    rough.ctx.fillStyle = gR;
    rough.ctx.fillRect(cx - 48, 0, 96, size);
  };
  drawWear(145);
  drawWear(367);

  // Subtle hairline weathered cracks (drawn BEFORE road markings)
  for (let c = 0; c < 6; c++) {
    let cx = 60 + rand() * (size - 120);
    let cy = rand() * size;
    albedo.ctx.strokeStyle = 'rgba(16, 18, 24, 0.34)';
    albedo.ctx.lineWidth = 1.0;
    bump.ctx.strokeStyle = 'rgb(64, 64, 64)';
    bump.ctx.lineWidth = 1.3;

    albedo.ctx.beginPath();
    bump.ctx.beginPath();
    albedo.ctx.moveTo(cx, cy);
    bump.ctx.moveTo(cx, cy);
    const segs = 5 + Math.floor(rand() * 6);
    for (let s = 0; s < segs; s++) {
      cx += (rand() - 0.5) * 24;
      cy += (rand() - 0.3) * 22;
      albedo.ctx.lineTo(cx, cy);
      bump.ctx.lineTo(cx, cy);
    }
    albedo.ctx.stroke();
    bump.ctx.stroke();
  }

  // Paint crisp white outer edge lines LAST (clean, zero dark speckling)
  albedo.ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
  albedo.ctx.fillRect(22, 0, 14, size);
  albedo.ctx.fillRect(size - 36, 0, 14, size);

  // Paint crisp dashed yellow Indonesian center line LAST
  albedo.ctx.fillStyle = 'rgba(250, 204, 21, 0.96)';
  for (let y = 18; y < size; y += 256) {
    albedo.ctx.fillRect(250, y, 12, Math.min(148, size - y));
  }

  // Even out bump & roughness under road paint so markings never sparkle or look speckled
  bump.ctx.fillStyle = 'rgba(134, 134, 134, 0.85)';
  bump.ctx.fillRect(22, 0, 14, size);
  bump.ctx.fillRect(size - 36, 0, 14, size);
  rough.ctx.fillStyle = 'rgba(175, 175, 175, 0.8)';
  rough.ctx.fillRect(22, 0, 14, size);
  rough.ctx.fillRect(size - 36, 0, 14, size);
  for (let y = 18; y < size; y += 256) {
    const dashH = Math.min(148, size - y);
    bump.ctx.fillRect(250, y, 12, dashH);
    rough.ctx.fillRect(250, y, 12, dashH);
  }

  cache.asphalt = {
    map: finalizeTexture(albedo.canvas, true, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping),
    bumpMap: finalizeTexture(bump.canvas, false, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping),
    roughnessMap: finalizeTexture(rough.canvas, false, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping),
  };
  return cache.asphalt;
}

/**
 * 1B. RAIN-SLICKED WET ASPHALT PBR (smooth organic radial puddles + crisp markings painted LAST)
 */
export function getWetAsphaltPbr(): PbrTextureSet {
  if (cache.wetAsphalt) return cache.wetAsphalt;

  const size = 512;
  const { albedo, bump, rough } = createCanvasPair(size);
  const rand = makeRng(4099);

  // Darker rain-soaked asphalt base
  albedo.ctx.fillStyle = '#1b1f27';
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#787878'; // ~0.47 damp asphalt base roughness
  rough.ctx.fillRect(0, 0, size, size);

  // Fine, subtle 1px damp aggregate grain
  for (let i = 0; i < 18000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const shade = Math.floor(22 + rand() * 18);
    albedo.ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    albedo.ctx.fillRect(x, y, 1, 1);

    const b = Math.floor(112 + rand() * 32);
    bump.ctx.fillStyle = `rgb(${b},${b},${b})`;
    bump.ctx.fillRect(x, y, 1, 1);
  }

  // Smooth, organic rain puddle sheets (aspect-scaled radial gradients so every edge feathers to 0)
  for (let i = 0; i < 14; i++) {
    const x = 52 + rand() * (size - 104);
    const y = rand() * size;
    const rx = 44 + rand() * 58;
    const ry = 72 + rand() * 110;
    const angle = (rand() - 0.5) * 0.28;

    const drawPuddle = (dy: number) => {
      // Gentle wet darkening (no harsh dark circles)
      albedo.ctx.save();
      albedo.ctx.translate(x, y + dy);
      albedo.ctx.rotate(angle);
      albedo.ctx.scale(1, ry / rx);
      const gA = albedo.ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gA.addColorStop(0, 'rgba(10, 14, 22, 0.26)');
      gA.addColorStop(0.55, 'rgba(12, 16, 24, 0.12)');
      gA.addColorStop(1, 'rgba(12, 16, 24, 0)');
      albedo.ctx.fillStyle = gA;
      albedo.ctx.beginPath();
      albedo.ctx.arc(0, 0, rx, 0, Math.PI * 2);
      albedo.ctx.fill();
      albedo.ctx.restore();

      // Smooth mirror-like roughness transition (~0.07 at center -> damp base at edge)
      rough.ctx.save();
      rough.ctx.translate(x, y + dy);
      rough.ctx.rotate(angle);
      rough.ctx.scale(1, ry / rx);
      const gR = rough.ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gR.addColorStop(0, 'rgba(18, 18, 18, 0.88)');
      gR.addColorStop(0.5, 'rgba(36, 36, 36, 0.58)');
      gR.addColorStop(0.82, 'rgba(72, 72, 72, 0.22)');
      gR.addColorStop(1, 'rgba(120, 120, 120, 0)');
      rough.ctx.fillStyle = gR;
      rough.ctx.beginPath();
      rough.ctx.arc(0, 0, rx, 0, Math.PI * 2);
      rough.ctx.fill();
      rough.ctx.restore();

      // Softly flatten bump inside puddle water surface
      bump.ctx.save();
      bump.ctx.translate(x, y + dy);
      bump.ctx.rotate(angle);
      bump.ctx.scale(1, ry / rx);
      const gB = bump.ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gB.addColorStop(0, 'rgba(128, 128, 128, 0.72)');
      gB.addColorStop(0.65, 'rgba(128, 128, 128, 0.32)');
      gB.addColorStop(1, 'rgba(128, 128, 128, 0)');
      bump.ctx.fillStyle = gB;
      bump.ctx.beginPath();
      bump.ctx.arc(0, 0, rx, 0, Math.PI * 2);
      bump.ctx.fill();
      bump.ctx.restore();
    };

    drawPuddle(0);
    drawPuddle(-size);
    drawPuddle(size);
  }

  // Paint crisp wet lane markings LAST
  albedo.ctx.fillStyle = 'rgba(226, 232, 240, 0.90)';
  albedo.ctx.fillRect(22, 0, 14, size);
  albedo.ctx.fillRect(size - 36, 0, 14, size);

  albedo.ctx.fillStyle = 'rgba(250, 204, 21, 0.93)';
  for (let y = 18; y < size; y += 256) {
    albedo.ctx.fillRect(250, y, 12, Math.min(148, size - y));
  }

  // Smooth paint bump on wet road markings
  bump.ctx.fillStyle = 'rgba(130, 130, 130, 0.75)';
  bump.ctx.fillRect(22, 0, 14, size);
  bump.ctx.fillRect(size - 36, 0, 14, size);
  for (let y = 18; y < size; y += 256) {
    bump.ctx.fillRect(250, y, 12, Math.min(148, size - y));
  }

  cache.wetAsphalt = {
    map: finalizeTexture(albedo.canvas, true, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping),
    bumpMap: finalizeTexture(bump.canvas, false, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping),
    roughnessMap: finalizeTexture(rough.canvas, false, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping),
  };
  return cache.wetAsphalt;
}

/**
 * 2. WEATHERED RED/TERRACOTTA BRICK MASONRY PBR
 */
export function getBrickPbr(): PbrTextureSet {
  if (cache.brick) return cache.brick;

  const size = 512;
  const { albedo, bump, rough } = createCanvasPair(size);
  const rand = makeRng(7721);

  // Recessed mortar background
  albedo.ctx.fillStyle = '#8b857b';
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#282828'; // deep recessed mortar
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#f2f2f2'; // very rough mortar (~0.95)
  rough.ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 6;

  const brickPalette = ['#9a3412', '#b45309', '#991b1b', '#a83a1d', '#8c2d19', '#b84323'];

  for (let r = 0; r < rows; r++) {
    const offsetX = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offsetX + mortar * 0.5;
      const by = r * rowH + mortar * 0.5;
      const bw = colW - mortar;
      const bh = rowH - mortar;

      const baseHex = brickPalette[Math.floor(rand() * brickPalette.length)];
      const col = new THREE.Color(baseHex);
      col.offsetHSL((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08);

      albedo.ctx.fillStyle = `#${col.getHexString()}`;
      albedo.ctx.fillRect(bx, by, bw, bh);

      // Raised brick face in bump map
      const bVal = Math.floor(185 + rand() * 38);
      bump.ctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bump.ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      // Slightly smoother bevel transition
      bump.ctx.strokeStyle = 'rgb(130,130,130)';
      bump.ctx.lineWidth = 2;
      bump.ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

      // Brick roughness (0.70 - 0.84)
      const rVal = Math.floor(178 + rand() * 38);
      rough.ctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rough.ctx.fillRect(bx, by, bw, bh);

      // Surface grit & weathering per brick
      for (let g = 0; g < 65; g++) {
        const gx = bx + rand() * bw;
        const gy = by + rand() * bh;
        const dark = rand() > 0.45;
        albedo.ctx.fillStyle = dark ? 'rgba(30,15,10,0.18)' : 'rgba(255,220,190,0.12)';
        albedo.ctx.fillRect(gx, gy, 2 + rand() * 3, 2);

        const gb = dark ? 145 : 225;
        bump.ctx.fillStyle = `rgb(${gb},${gb},${gb})`;
        bump.ctx.fillRect(gx, gy, 2, 2);
      }
    }
  }

  cache.brick = {
    map: finalizeTexture(albedo.canvas, true),
    bumpMap: finalizeTexture(bump.canvas, false),
    roughnessMap: finalizeTexture(rough.canvas, false),
  };
  return cache.brick;
}

/**
 * 3. TROPICAL DIRT / EARTH PBR (pebbles, dust patches, organic grain)
 */
export function getDirtPbr(): PbrTextureSet {
  if (cache.dirt) return cache.dirt;

  const size = 512;
  const { albedo, bump, rough } = createCanvasPair(size);
  const rand = makeRng(9123);

  // Neutral-warm earth base so it works well both standalone and tinted with vertexColors
  albedo.ctx.fillStyle = '#c8b89d';
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#e5e5e5';
  rough.ctx.fillRect(0, 0, size, size);

  // Soft soil & dust blotches (wrapped seamlessly)
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 18 + rand() * 58;
    const isLight = rand() > 0.5;
    const colA = isLight ? 'rgba(232, 218, 192, 0.22)' : 'rgba(122, 98, 72, 0.22)';
    const colB = isLight ? 'rgba(165, 165, 165, 0.28)' : 'rgba(90, 90, 90, 0.28)';
    const colR = isLight ? 'rgba(245, 245, 245, 0.3)' : 'rgba(195, 195, 195, 0.3)';

    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        albedo.ctx.fillStyle = colA;
        albedo.ctx.beginPath();
        albedo.ctx.arc(x + dx, y + dy, rad, 0, Math.PI * 2);
        albedo.ctx.fill();

        bump.ctx.fillStyle = colB;
        bump.ctx.beginPath();
        bump.ctx.arc(x + dx, y + dy, rad * 0.85, 0, Math.PI * 2);
        bump.ctx.fill();

        rough.ctx.fillStyle = colR;
        rough.ctx.beginPath();
        rough.ctx.arc(x + dx, y + dy, rad, 0, Math.PI * 2);
        rough.ctx.fill();
      }
    }
  }

  // Fine earth speckles & pebbles
  for (let i = 0; i < 14000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const isPebble = rand() > 0.965;
    const r = isPebble ? 2 + rand() * 3 : 1.3;

    if (isPebble) {
      const pv = Math.floor(150 + rand() * 75);
      albedo.ctx.fillStyle = `rgb(${pv},${pv - 8},${pv - 18})`;
      albedo.ctx.beginPath();
      albedo.ctx.arc(x, y, r, 0, Math.PI * 2);
      albedo.ctx.fill();

      bump.ctx.fillStyle = 'rgb(235,235,235)';
      bump.ctx.beginPath();
      bump.ctx.arc(x, y, r, 0, Math.PI * 2);
      bump.ctx.fill();

      rough.ctx.fillStyle = 'rgb(170,170,170)';
      rough.ctx.fillRect(x - 1, y - 1, 3, 3);
    } else {
      const v = Math.floor(135 + rand() * 85);
      albedo.ctx.fillStyle = `rgba(${v},${v - 10},${v - 22},0.5)`;
      albedo.ctx.fillRect(x, y, 2, 2);

      const bv = Math.floor(90 + rand() * 80);
      bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bump.ctx.fillRect(x, y, 2, 2);
    }
  }

  cache.dirt = {
    map: finalizeTexture(albedo.canvas, true),
    bumpMap: finalizeTexture(bump.canvas, false),
    roughnessMap: finalizeTexture(rough.canvas, false),
  };
  return cache.dirt;
}

/**
 * 4. BALINESE CARVED VOLCANIC STONE PBR (Candi Bentar & highland boulders)
 */
export function getBaliStonePbr(): PbrTextureSet {
  if (cache.baliStone) return cache.baliStone;

  const size = 512;
  const { albedo, bump, rough } = createCanvasPair(size);
  const rand = makeRng(5531);

  albedo.ctx.fillStyle = '#57534e';
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#787878';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#dedede';
  rough.ctx.fillRect(0, 0, size, size);

  // Ashlar stone blocks + carved Balinese geometric border band
  const rows = 6;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = r % 2 === 0 ? 3 : 4;
    const colW = size / cols;
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const shade = Math.floor(72 + rand() * 32);
      albedo.ctx.fillStyle = `rgb(${shade + 4},${shade + 1},${shade - 3})`;
      albedo.ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      bump.ctx.fillStyle = 'rgb(185,185,185)';
      bump.ctx.fillRect(x + 4, y + 4, colW - 8, rowH - 8);
      bump.ctx.strokeStyle = 'rgb(30,30,30)';
      bump.ctx.lineWidth = 4;
      bump.ctx.strokeRect(x + 2, y + 2, colW - 4, rowH - 4);

      // Subtle carved diamond relief motif inside each stone block
      bump.ctx.strokeStyle = 'rgb(115,115,115)';
      bump.ctx.lineWidth = 2;
      bump.ctx.strokeRect(x + 12, y + 12, colW - 24, rowH - 24);
    }
  }

  // Volcanic pores & subtle moss crevices
  for (let i = 0; i < 8500; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = Math.floor(45 + rand() * 65);
    albedo.ctx.fillStyle =
      rand() > 0.94 ? 'rgba(63, 98, 18, 0.35)' : `rgba(${v},${v},${v - 2},0.45)`;
    albedo.ctx.fillRect(x, y, 2, 2);

    const bv = Math.floor(70 + rand() * 110);
    bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.ctx.fillRect(x, y, 2, 2);
  }

  cache.baliStone = {
    map: finalizeTexture(albedo.canvas, true),
    bumpMap: finalizeTexture(bump.canvas, false),
    roughnessMap: finalizeTexture(rough.canvas, false),
  };
  return cache.baliStone;
}

/**
 * 5. TROPICAL TEAK WOOD PLANKS PBR (Bale Bengong, Gapura Puncak, Warung frames)
 */
export function getWoodPlanksPbr(): PbrTextureSet {
  if (cache.wood) return cache.wood;

  const size = 512;
  const { albedo, bump, rough } = createCanvasPair(size);
  const rand = makeRng(3319);

  const planks = 6;
  const plankH = size / planks;

  for (let p = 0; p < planks; p++) {
    const y = p * plankH;
    const baseR = 115 + Math.floor(rand() * 35);
    const baseG = 66 + Math.floor(rand() * 24);
    const baseB = 30 + Math.floor(rand() * 16);

    albedo.ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    albedo.ctx.fillRect(0, y, size, plankH - 3);
    albedo.ctx.fillStyle = '#2c1608';
    albedo.ctx.fillRect(0, y + plankH - 3, size, 3);

    bump.ctx.fillStyle = 'rgb(175,175,175)';
    bump.ctx.fillRect(0, y, size, plankH - 3);
    bump.ctx.fillStyle = 'rgb(25,25,25)';
    bump.ctx.fillRect(0, y + plankH - 3, size, 3);

    const rv = Math.floor(175 + rand() * 32);
    rough.ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rough.ctx.fillRect(0, y, size, plankH - 3);
    rough.ctx.fillStyle = 'rgb(240,240,240)';
    rough.ctx.fillRect(0, y + plankH - 3, size, 3);

    // Wood grain streaks
    for (let g = 0; g < 120; g++) {
      const gy = y + rand() * (plankH - 4);
      const dark = rand() > 0.4;
      albedo.ctx.fillStyle = dark ? 'rgba(42, 20, 8, 0.2)' : 'rgba(195, 130, 72, 0.14)';
      albedo.ctx.fillRect(0, gy, size, 1 + rand() * 1.6);

      bump.ctx.fillStyle = dark ? 'rgb(145,145,145)' : 'rgb(200,200,200)';
      bump.ctx.fillRect(0, gy, size, 1);
    }
  }

  cache.wood = {
    map: finalizeTexture(albedo.canvas, true),
    bumpMap: finalizeTexture(bump.canvas, false),
    roughnessMap: finalizeTexture(rough.canvas, false),
  };
  return cache.wood;
}
