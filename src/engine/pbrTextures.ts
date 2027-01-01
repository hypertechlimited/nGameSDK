/**
 * Deterministic Seeded Procedural PBR Texture & ORM Pack Forge (AlpenCore SDK).
 * Zero Math.random() calls and zero external files: generates matched Albedo (sRGB),
 * Bump/Normal (linear), and Roughness/ORM data maps on HTML5 Canvas.
 */
import * as THREE from 'three';
import { RngStreams } from './rng';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export interface DeterministicPbrPack {
  brushedMetalAlbedo: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
  brushedMetalRough: THREE.CanvasTexture;
  panelAlbedo: THREE.CanvasTexture;
  panelBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  timberAlbedo: THREE.CanvasTexture;
  timberBump: THREE.CanvasTexture;
  studioFloorAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeMap(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createDeterministicPbrPack(
  seed = 707,
  maxAnisotropy = 4
): DeterministicPbrPack {
  const rng = new RngStreams(seed);
  const s = rng.stream('world');
  const texList: THREE.CanvasTexture[] = [];

  // 1. Brushed Anisotropic Metal (Albedo + Bump + Roughness)
  const [bmA, bmACtx] = makeCanvas(256, 256);
  const [bmB, bmBCtx] = makeCanvas(256, 256);
  const [bmR, bmRCtx] = makeCanvas(256, 256);
  bmACtx.fillStyle = '#adb8c4';
  bmACtx.fillRect(0, 0, 256, 256);
  bmBCtx.fillStyle = '#808080';
  bmBCtx.fillRect(0, 0, 256, 256);
  bmRCtx.fillStyle = '#484848';
  bmRCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const shade = Math.round(s.range(-18, 18));
    bmACtx.fillStyle = `rgb(${172 + shade},${184 + shade},${196 + shade})`;
    bmACtx.fillRect(0, y, 256, 1);
    const bVal = Math.max(60, Math.min(200, 128 + shade * 2));
    bmBCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bmBCtx.fillRect(0, y, 256, 1);
    const rVal = Math.max(42, Math.min(130, 74 + shade));
    bmRCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    bmRCtx.fillRect(0, y, 256, 1);
  }
  const brushedMetalAlbedo = finalizeMap(bmA, maxAnisotropy, true, 1, 1);
  const brushedMetalBump = finalizeMap(bmB, maxAnisotropy, false, 1, 1);
  const brushedMetalRough = finalizeMap(bmR, maxAnisotropy, false, 1, 1);
  texList.push(brushedMetalAlbedo, brushedMetalBump, brushedMetalRough);

  // 2. Riveted Industrial Armor Panel
  const [pA, pACtx] = makeCanvas(256, 256);
  const [pB, pBCtx] = makeCanvas(256, 256);
  pACtx.fillStyle = '#d47c24';
  pACtx.fillRect(0, 0, 256, 256);
  pBCtx.fillStyle = '#9a9a9a';
  pBCtx.fillRect(0, 0, 256, 256);
  pACtx.strokeStyle = 'rgba(20, 16, 14, 0.35)';
  pACtx.lineWidth = 4;
  pACtx.strokeRect(4, 4, 248, 248);
  pBCtx.strokeStyle = '#303030';
  pBCtx.lineWidth = 4;
  pBCtx.strokeRect(4, 4, 248, 248);

  // Panel rivets
  for (let i = 20; i <= 236; i += 36) {
    for (const [rx, ry] of [
      [i, 16],
      [i, 240],
      [16, i],
      [240, i],
    ]) {
      pACtx.fillStyle = 'rgba(255,255,255,0.22)';
      pACtx.beginPath();
      pACtx.arc(rx, ry, 3, 0, Math.PI * 2);
      pACtx.fill();
      pBCtx.fillStyle = '#dcdcdc';
      pBCtx.beginPath();
      pBCtx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      pBCtx.fill();
    }
  }
  const panelAlbedo = finalizeMap(pA, maxAnisotropy, true, 1, 1);
  const panelBump = finalizeMap(pB, maxAnisotropy, false, 1, 1);
  texList.push(panelAlbedo, panelBump);

  // 3. Weathered Granite / Stone Block
  const [sA, sACtx] = makeCanvas(256, 256);
  const [sB, sBCtx] = makeCanvas(256, 256);
  sACtx.fillStyle = '#5c6670';
  sACtx.fillRect(0, 0, 256, 256);
  sBCtx.fillStyle = '#7c7c7c';
  sBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = s.range(0, 256);
    const y = s.range(0, 256);
    const r = s.range(1.5, 9);
    const d = Math.round(s.range(-24, 28));
    sACtx.fillStyle = `rgba(${96 + d},${104 + d},${112 + d},0.42)`;
    sACtx.beginPath();
    sACtx.arc(x, y, r, 0, Math.PI * 2);
    sACtx.fill();
    const bv = Math.max(40, Math.min(220, 128 + d * 2));
    sBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    sBCtx.beginPath();
    sBCtx.arc(x, y, r, 0, Math.PI * 2);
    sBCtx.fill();
  }
  const stoneAlbedo = finalizeMap(sA, maxAnisotropy, true, 2, 2);
  const stoneBump = finalizeMap(sB, maxAnisotropy, false, 2, 2);
  texList.push(stoneAlbedo, stoneBump);

  // 4. Aged Alpine Timber
  const [tA, tACtx] = makeCanvas(256, 256);
  const [tB, tBCtx] = makeCanvas(256, 256);
  tACtx.fillStyle = '#6f482e';
  tACtx.fillRect(0, 0, 256, 256);
  tBCtx.fillStyle = '#8e8e8e';
  tBCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 8; p++) {
    const py = p * 32;
    const d = Math.round(s.range(-14, 14));
    tACtx.fillStyle = `rgb(${112 + d},${74 + Math.round(d * 0.7)},${48 + Math.round(d * 0.5)})`;
    tACtx.fillRect(0, py + 1, 256, 30);
    tACtx.strokeStyle = 'rgba(40, 24, 12, 0.28)';
    tACtx.lineWidth = 1.2;
    for (let g = 0; g < 6; g++) {
      const gy = py + 4 + s.range(0, 24);
      tACtx.beginPath();
      tACtx.moveTo(0, gy);
      tACtx.bezierCurveTo(85, gy + s.range(-3, 3), 170, gy + s.range(-3, 3), 256, gy);
      tACtx.stroke();
    }
    tBCtx.fillStyle = '#2d2d2d';
    tBCtx.fillRect(0, py, 256, 2);
  }
  const timberAlbedo = finalizeMap(tA, maxAnisotropy, true, 1, 2);
  const timberBump = finalizeMap(tB, maxAnisotropy, false, 1, 2);
  texList.push(timberAlbedo, timberBump);

  // 5. Architectural Studio Floor Grid
  const [fC, fCtx] = makeCanvas(512, 512);
  fCtx.fillStyle = '#14202b';
  fCtx.fillRect(0, 0, 512, 512);
  fCtx.strokeStyle = 'rgba(158, 182, 203, 0.14)';
  fCtx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    fCtx.beginPath();
    fCtx.moveTo(i, 0);
    fCtx.lineTo(i, 512);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, i);
    fCtx.lineTo(512, i);
    fCtx.stroke();
  }
  fCtx.strokeStyle = 'rgba(232, 141, 42, 0.18)';
  fCtx.lineWidth = 2;
  fCtx.strokeRect(0, 0, 512, 512);
  const studioFloorAlbedo = finalizeMap(fC, maxAnisotropy, true, 6, 6);
  texList.push(studioFloorAlbedo);

  // 6. Soft Radial Contact Shadow Plane
  const [csC, csCtx] = makeCanvas(256, 256);
  const grad = csCtx.createRadialGradient(128, 128, 16, 128, 128, 118);
  grad.addColorStop(0, 'rgba(5, 10, 16, 0.72)');
  grad.addColorStop(0.55, 'rgba(5, 10, 16, 0.34)');
  grad.addColorStop(1, 'rgba(5, 10, 16, 0.0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  texList.push(contactShadow);

  return {
    brushedMetalAlbedo,
    brushedMetalBump,
    brushedMetalRough,
    panelAlbedo,
    panelBump,
    stoneAlbedo,
    stoneBump,
    timberAlbedo,
    timberBump,
    studioFloorAlbedo,
    contactShadow,
    dispose: () => {
      for (const t of texList) t.dispose();
    },
  };
}
