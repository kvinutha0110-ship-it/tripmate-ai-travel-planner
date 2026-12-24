import * as THREE from 'three';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeNoise2D(size: number, seed: number): Float32Array {
  const rand = seededRandom(seed);
  const grid = new Float32Array(size * size);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }
  return grid;
}

function sampleSmooth(grid: Float32Array, size: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const wrap = (n: number) => ((n % size) + size) % size;
  const x0 = wrap(xi);
  const x1 = wrap(xi + 1);
  const y0 = wrap(yi);
  const y1 = wrap(yi + 1);

  const a = grid[y0 * size + x0];
  const b = grid[y0 * size + x1];
  const c = grid[y1 * size + x0];
  const d = grid[y1 * size + x1];

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(
  grid: Float32Array,
  gridSize: number,
  x: number,
  y: number,
  octaves = 5
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += sampleSmooth(grid, gridSize, x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Procedural photorealistic solar photosphere texture with convective granulation,
 * subtle sunspot groups, and bright faculae patches.
 */
export function createSolarTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const gridSize = 64;
  const n1 = makeNoise2D(gridSize, 101);
  const n2 = makeNoise2D(gridSize, 307);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 8;
      const v = (y / size) * 8;
      const coarse = fbm(n1, gridSize, u, v, 4);
      const fine = fbm(n2, gridSize, u * 3.5, v * 3.5, 4);
      const gran = coarse * 0.55 + fine * 0.45;

      // Subtle sunspot darkening clusters
      const spotNoise = sampleSmooth(n1, gridSize, u * 1.15 + 3.2, v * 1.15 + 1.7);
      const spotFactor = spotNoise < 0.16 ? 0.55 + (spotNoise / 0.16) * 0.45 : 1.0;

      // Bright white-gold core, rich amber-orange granulation troughs
      const heat = Math.max(0, Math.min(1, gran * 1.15 * spotFactor));
      const r = 255;
      const g = Math.min(255, Math.round(170 + heat * 84));
      const b = Math.min(255, Math.round(70 + Math.pow(heat, 1.8) * 165));

      const idx = (y * size + x) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial corona glow sprite texture (additive blending).
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.04,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0.0, 'rgba(255, 252, 240, 1.0)');
  grad.addColorStop(0.14, 'rgba(255, 232, 185, 0.78)');
  grad.addColorStop(0.32, 'rgba(255, 198, 128, 0.34)');
  grad.addColorStop(0.6, 'rgba(255, 165, 95, 0.09)');
  grad.addColorStop(1.0, 'rgba(255, 140, 70, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural photorealistic lunar albedo + bump maps featuring basaltic maria plains,
 * highland terrain, crater rims, and subtle ejecta texture.
 */
export function createLunarTextures(maxAnisotropy = 4): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(size, size);

  const gridSize = 64;
  const mariaNoise = makeNoise2D(gridSize, 733);
  const regolithNoise = makeNoise2D(gridSize, 919);

  // Pre-generate realistic crater descriptors
  const rand = seededRandom(4242);
  const craters: Array<{ x: number; y: number; r: number; depth: number }> = [];
  for (let i = 0; i < 65; i++) {
    craters.push({
      x: rand() * size,
      y: (0.08 + rand() * 0.84) * size,
      r: 4 + Math.pow(rand(), 2.2) * 38,
      depth: 0.25 + rand() * 0.5,
    });
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 5;
      const v = (y / size) * 5;
      const maria = fbm(mariaNoise, gridSize, u, v, 4);
      const regolith = fbm(regolithNoise, gridSize, u * 4, v * 4, 4);

      // Dark basalt maria basins vs brighter highlands
      let h = maria * 0.72 + regolith * 0.28;
      if (maria < 0.44) {
        h *= 0.68 + (maria / 0.44) * 0.32;
      }

      // Apply craters (bowl interior + slightly brighter raised rim)
      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        let dx = Math.abs(x - c.x);
        if (dx > size * 0.5) dx = size - dx;
        const dy = y - c.y;
        const dist = Math.hypot(dx, dy);
        if (dist < c.r * 1.28) {
          const nd = dist / c.r;
          if (nd < 0.82) {
            const bowl = 1 - Math.pow(nd / 0.82, 2);
            h -= bowl * 0.14 * c.depth;
          } else {
            const rim = Math.sin(((nd - 0.82) / 0.46) * Math.PI);
            h += rim * 0.085 * c.depth;
          }
        }
      }

      const clamped = Math.max(0.08, Math.min(1, h));
      const base = Math.round(clamped * 238);
      const idx = (y * size + x) * 4;
      // Subtle cool silvery-stone lunar tint (realistic, never neon)
      albedoImg.data[idx] = Math.min(255, Math.round(base * 1.0));
      albedoImg.data[idx + 1] = Math.min(255, Math.round(base * 0.995));
      albedoImg.data[idx + 2] = Math.min(255, Math.round(base * 0.96));
      albedoImg.data[idx + 3] = 255;

      const bumpVal = Math.round(clamped * 255);
      bumpImg.data[idx] = bumpVal;
      bumpImg.data[idx + 1] = bumpVal;
      bumpImg.data[idx + 2] = bumpVal;
      bumpImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAnisotropy);
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Procedural soft layered cumulus/cirrus cloud texture with realistic billowy tops,
 * gentle flat base shadowing, and silky feathering edges.
 */
export function createCloudPuffTexture(seed = 12): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);

  const gridSize = 64;
  const noise = makeNoise2D(gridSize, seed);
  const detail = makeNoise2D(gridSize, seed + 97);

  for (let y = 0; y < height; y++) {
    const ny = (y / height) * 2 - 1; // -1 top, +1 bottom
    for (let x = 0; x < width; x++) {
      const nx = (x / width) * 2 - 1; // -1 left, +1 right
      const radial = Math.hypot(nx * 0.92, ny * 1.12);
      const mask = Math.max(0, 1 - Math.pow(radial, 2.0));

      const fCoarse = fbm(noise, gridSize, (x / width) * 4.8, (y / height) * 2.6, 5);
      const fFine = fbm(detail, gridSize, (x / width) * 9.5, (y / height) * 5.2, 4);
      const f = fCoarse * 0.72 + fFine * 0.28;

      // Soft flat cloud base, fuller billowy upper tufts
      const baseFlatten = ny > 0.16 ? Math.max(0, 1 - (ny - 0.16) * 1.35) : 1.0;
      const density = Math.max(0, (f - 0.29) * 2.45) * mask * baseFlatten;
      const alpha = Math.min(1, Math.pow(density, 1.02));

      // Bright sunlit top rims, softly shaded undersides
      const lightVal = Math.max(0.32, Math.min(1, 0.76 - ny * 0.34 + (f - 0.48) * 0.42));
      const shade = Math.round(lightVal * 255);

      const idx = (y * width + x) * 4;
      img.data[idx] = shade;
      img.data[idx + 1] = shade;
      img.data[idx + 2] = shade;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless distant mountain ridge geometry with realistic silhouette variation.
 */
export function buildMountainRidgeGeometry(
  width: number,
  maxHeight: number,
  depth: number,
  segments: number,
  seed: number
): THREE.BufferGeometry {
  const rand = seededRandom(seed);
  const p1 = rand() * 10;
  const p2 = rand() * 10;
  const p3 = rand() * 10;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = (t - 0.5) * width;

    // Gentle wide coastal-valley opening so sunrise, sunset, moon, and water shimmer stay clear
    const bayDip = 0.2 + 0.8 * Math.pow(Math.min(1, Math.abs(t - 0.5) * 2.05), 1.3);

    const ridge =
      (Math.sin(t * 8.5 + p1) * 0.36 +
        Math.sin(t * 21 + p2) * 0.25 +
        Math.sin(t * 49 + p3) * 0.14 +
        Math.sin(t * 103 + p1 * 2) * 0.07 +
        0.82) *
      0.58 *
      maxHeight *
      bayDip;

    const topY = Math.max(-1.5, ridge);
    // Top vertex
    positions.push(x, topY, depth);
    uvs.push(t, 1);
    // Base vertex (extends below water line so nothing floats)
    positions.push(x, -22, depth);
    uvs.push(t, 0);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
