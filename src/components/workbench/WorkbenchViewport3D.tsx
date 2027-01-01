import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  AdaptiveDprController,
  type AlpenEngine,
  type PhysicalMaterialId,
  type SwarmRuntime,
} from '../../engine';

export type LightingPreset = 'studio' | 'sunset' | 'arctic' | 'wireframe';
export type GizmoMode = 'off' | 'translate' | 'rotate';

interface WorkbenchViewport3DProps {
  engineRef: React.MutableRefObject<AlpenEngine | null>;
  swarmRef: React.MutableRefObject<SwarmRuntime | null>;
  liveRef: React.MutableRefObject<{
    showGrid: boolean;
    showLinks: boolean;
    showGizmos: boolean;
    selectedId: number | null;
    selectedIds?: number[];
    lightingPreset: LightingPreset;
    gizmoMode: GizmoMode;
    bloomEnabled?: boolean;
    gridSnap?: number;
  }>;
  onSelect: (id: number | null, additive?: boolean) => void;
  onMutate: (newSelectedId?: number | null) => void;
  onBeforeDragEdit?: () => void;
  onDropModelFile?: (file: File) => void;
}

type ShapeKind = 'sphere' | 'box' | 'capsule';

const MAX_PARTICLES = 320;
const MAX_LINE_VERTICES = 1024;
const MAX_SWARM_INSTANCES = 1500;

interface LightingConfig {
  bg: string;
  fogDensity: number;
  floorColor: string;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  wireframe: boolean;
  exposure: number;
}

const LIGHTING_PRESETS: Record<LightingPreset, LightingConfig> = {
  studio: {
    bg: '#111d27',
    fogDensity: 0.032,
    floorColor: '#16232e',
    keyColor: 0xfff1dc,
    keyIntensity: 2.3,
    keyPos: [7, 12, 8],
    hemiSky: 0x9ec9ee,
    hemiGround: 0x22303c,
    hemiIntensity: 0.9,
    rimColor: 0x7ac7f5,
    rimIntensity: 0.75,
    wireframe: false,
    exposure: 1.08,
  },
  sunset: {
    bg: '#231726',
    fogDensity: 0.036,
    floorColor: '#2a1f29',
    keyColor: 0xff9a54,
    keyIntensity: 2.7,
    keyPos: [12, 5.5, 6],
    hemiSky: 0xffb38a,
    hemiGround: 0x2f1c3b,
    hemiIntensity: 0.82,
    rimColor: 0x9c72e8,
    rimIntensity: 1.05,
    wireframe: false,
    exposure: 1.12,
  },
  arctic: {
    bg: '#c7dceb',
    fogDensity: 0.022,
    floorColor: '#dce8f2',
    keyColor: 0xfffaf0,
    keyIntensity: 2.45,
    keyPos: [8, 13, 9],
    hemiSky: 0xaed5f5,
    hemiGround: 0x7a96ab,
    hemiIntensity: 1.1,
    rimColor: 0x7bbce8,
    rimIntensity: 0.65,
    wireframe: false,
    exposure: 1.0,
  },
  wireframe: {
    bg: '#0a1219',
    fogDensity: 0.015,
    floorColor: '#0e1922',
    keyColor: 0xffffff,
    keyIntensity: 1.8,
    keyPos: [6, 12, 10],
    hemiSky: 0x5ec4f2,
    hemiGround: 0x182836,
    hemiIntensity: 1.1,
    rimColor: 0x5dd39e,
    rimIntensity: 0.9,
    wireframe: true,
    exposure: 1.05,
  },
};

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralBumpMap(kind: PhysicalMaterialId): THREE.CanvasTexture | null {
  if (kind === 'energy' || kind === 'snow') return null;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (kind === 'metal') {
    for (let y = 0; y < size; y++) {
      const shade = 112 + ((y * 17) % 34);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else if (kind === 'wood') {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(x * 0.28) * 18 + Math.sin(x * 0.09) * 12;
      const shade = Math.max(40, Math.min(220, Math.round(128 + wave)));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, 0, 1, size);
    }
  } else if (kind === 'stone') {
    let s = 1337;
    for (let i = 0; i < 950; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const x = s % size;
      s = (s * 1664525 + 1013904223) >>> 0;
      const y = s % size;
      s = (s * 1664525 + 1013904223) >>> 0;
      const v = 70 + (s % 120);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 3, 3);
    }
  } else {
    // rubber micro-dimples
    for (let y = 4; y < size; y += 8) {
      for (let x = 4; x < size; x += 8) {
        ctx.fillStyle = '#606060';
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'rubber' ? 2 : 1, kind === 'rubber' ? 2 : 1);
  return tex;
}

function getMaterialSurface(materialId: PhysicalMaterialId): {
  roughness: number;
  metalness: number;
  emissiveIntensity: number;
  bumpScale: number;
} {
  switch (materialId) {
    case 'metal':
      return { roughness: 0.24, metalness: 0.9, emissiveIntensity: 0, bumpScale: 0.025 };
    case 'rubber':
      return { roughness: 0.68, metalness: 0.04, emissiveIntensity: 0, bumpScale: 0.03 };
    case 'wood':
      return { roughness: 0.78, metalness: 0.02, emissiveIntensity: 0, bumpScale: 0.04 };
    case 'stone':
      return { roughness: 0.88, metalness: 0.02, emissiveIntensity: 0, bumpScale: 0.055 };
    case 'snow':
      return { roughness: 0.84, metalness: 0.0, emissiveIntensity: 0.05, bumpScale: 0 };
    case 'energy':
      return { roughness: 0.18, metalness: 0.15, emissiveIntensity: 0.68, bumpScale: 0 };
  }
}

function createRoadAsphaltTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Rich dark Alpine tarmac
    ctx.fillStyle = '#252d36';
    ctx.fillRect(0, 0, w, h);
    // Subtle gravel aggregate grain
    let s = 4242;
    for (let i = 0; i < 1600; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const gx = s % w;
      s = (s * 1664525 + 1013904223) >>> 0;
      const gy = s % h;
      const shade = 28 + (s % 26);
      ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
      ctx.fillRect(gx, gy, 2, 2);
    }
    // Frost/salted shoulder edge strips
    ctx.fillStyle = 'rgba(218, 232, 244, 0.36)';
    ctx.fillRect(0, 0, 8, h);
    ctx.fillRect(w - 8, 0, 8, h);
    // Yellow Alpine pass dashed centerline
    ctx.fillStyle = '#f2b84b';
    ctx.fillRect(w / 2 - 4, 24, 8, 84);
    ctx.fillRect(w / 2 - 4, 152, 8, 84);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSnowplowGroup(bodyColor: string, radius: number, castShadow: boolean, wireframe: boolean): THREE.Group {
  const group = new THREE.Group();
  const s = radius / 0.48;
  group.scale.setScalar(s);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1b2631',
    roughness: 0.65,
    metalness: 0.55,
    wireframe,
  });
  const cabMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.32,
    metalness: 0.25,
    wireframe,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#102436',
    roughness: 0.14,
    metalness: 0.85,
    wireframe,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    roughness: 0.28,
    metalness: 0.72,
    wireframe,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#8aa0b4',
    roughness: 0.3,
    metalness: 0.88,
    wireframe,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#14181d',
    roughness: 0.88,
    metalness: 0.06,
    wireframe,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#ffaa22',
    emissive: new THREE.Color('#ff8800'),
    emissiveIntensity: 1.3,
    roughness: 0.2,
    wireframe,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff6d6',
    emissive: new THREE.Color('#ffe89e'),
    emissiveIntensity: 1.2,
    roughness: 0.15,
    wireframe,
  });

  const markMesh = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    group.add(m);
  };

  // 1. Rugged under-chassis frame
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 0.92), chassisMat);
  chassis.position.set(0, -0.18, -0.02);
  markMesh(chassis);

  // 2. Main operator cab + rear hopper
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.56), cabMat);
  cab.position.set(0, 0.1, -0.08);
  markMesh(cab);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.24, 0.34), cabMat);
  hood.position.set(0, 0.01, 0.26);
  markMesh(hood);

  // 3. Tinted panoramic cab windshield
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.2, 0.42), glassMat);
  glass.position.set(0, 0.16, -0.02);
  markMesh(glass);

  // 4. Amber roof warning beacon
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.11, 12), beaconMat);
  beacon.position.set(0, 0.36, -0.08);
  markMesh(beacon);

  // 5. Dual LED front headlights
  for (const sx of [-0.18, 0.18]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.05), headlightMat);
    lamp.position.set(sx, 0.04, 0.44);
    markMesh(lamp);
  }

  // 6. Four heavy treaded tires
  const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelOffsets: Array<[number, number]> = [
    [-0.33, 0.24],
    [0.33, 0.24],
    [-0.33, -0.26],
    [0.33, -0.26],
  ];
  for (const [wx, wz] of wheelOffsets) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, -0.24, wz);
    markMesh(wheel);
  }

  // 7. Twin hydraulic push arms
  for (const sx of [-0.16, 0.16]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.28), steelMat);
    arm.position.set(sx, -0.18, 0.48);
    markMesh(arm);
  }

  // 8. Angled V-plow steel moldboard wings facing +Z
  const wingGeo = new THREE.BoxGeometry(0.48, 0.34, 0.08);
  const leftWing = new THREE.Mesh(wingGeo, bladeMat);
  leftWing.position.set(-0.21, -0.18, 0.62);
  leftWing.rotation.y = 0.28;
  markMesh(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, bladeMat);
  rightWing.position.set(0.21, -0.18, 0.62);
  rightWing.rotation.y = -0.28;
  markMesh(rightWing);

  return group;
}

function createEntityGeometry(shape: ShapeKind, radius: number): THREE.BufferGeometry {
  if (shape === 'box') {
    const s = radius * 1.75;
    return new THREE.BoxGeometry(s, s, s);
  }
  if (shape === 'capsule') {
    return new THREE.CapsuleGeometry(radius * 0.72, radius * 0.76, 8, 16);
  }
  return new THREE.SphereGeometry(radius, 24, 18);
}

// Module-scope reusable scratch objects (zero per-frame GC allocation)
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _slowColor = new THREE.Color('#38bdf8');
const _midColor = new THREE.Color('#5dd39e');
const _fastColor = new THREE.Color('#f7a948');
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

export const WorkbenchViewport3D: React.FC<WorkbenchViewport3DProps> = ({
  engineRef,
  swarmRef,
  liveRef,
  onSelect,
  onMutate,
  onBeforeDragEdit,
  onDropModelFile,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !engineRef.current) return;

    const isSoftwareGl = detectSoftwareGl();
    const initialMaxDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const dprCtrl = new AdaptiveDprController({
      minDpr: 0.85,
      maxDpr: initialMaxDpr,
      initialDpr: initialMaxDpr,
      isSoftwareGl,
    });

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(dprCtrl.currentDpr);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(Math.max(10, container.clientWidth), Math.max(10, container.clientHeight));
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(LIGHTING_PRESETS.studio.bg);
    scene.background = bgColor;
    const fog = new THREE.FogExp2(LIGHTING_PRESETS.studio.bg, LIGHTING_PRESETS.studio.fogDensity);
    scene.fog = fog;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(10, container.clientWidth) / Math.max(10, container.clientHeight),
      0.1,
      90
    );
    camera.position.set(0, 5.2, 13.5);

    const pbrBumpCache = new Map<PhysicalMaterialId, THREE.CanvasTexture | null>();
    const getBump = (matId: PhysicalMaterialId): THREE.CanvasTexture | null => {
      if (!pbrBumpCache.has(matId)) {
        pbrBumpCache.set(matId, createProceduralBumpMap(matId));
      }
      return pbrBumpCache.get(matId) ?? null;
    };

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      const w = Math.max(10, container.clientWidth);
      const h = Math.max(10, container.clientHeight);
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.42, 0.78);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2.4, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.3);
    keyLight.position.set(7, 12, 8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x9ec9ee, 0x22303c, 0.9);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x7ac7f5, 0.75);
    rimLight.position.set(-8, 6, -6);
    scene.add(rimLight);

    const floorGeo = new THREE.PlaneGeometry(42, 42);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#16232e',
      roughness: 0.9,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const gridHelper = new THREE.GridHelper(16, 16, 0xe88d2a, 0x2e4558);
    gridHelper.position.y = 0.004;
    scene.add(gridHelper);

    const bounds = engineRef.current.worldBounds;
    const bw = bounds.maxX - bounds.minX;
    const bh = bounds.maxY - bounds.minY;
    const boundsGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(bw, bh, 1.8));
    const boundsMat = new THREE.LineBasicMaterial({ color: 0x5ec4f2, transparent: true, opacity: 0.28 });
    const boundsBox = new THREE.LineSegments(boundsGeo, boundsMat);
    boundsBox.position.set((bounds.minX + bounds.maxX) * 0.5, bh * 0.5, 0);
    scene.add(boundsBox);

    // Interactive 3D TransformControls gizmo (translate/rotate constrained to 2D XY plane)
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.82);
    transformControls.showZ = false;
    const transformHelper = transformControls.getHelper();
    scene.add(transformHelper);

    let isGizmoDragging = false;
    transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      isGizmoDragging = dragging;
      controls.enabled = !dragging;
      if (dragging) {
        onBeforeDragEdit?.();
      }
    });

    transformControls.addEventListener('objectChange', () => {
      const eng = engineRef.current;
      const obj = transformControls.object;
      if (!eng || !obj) return;
      const id = obj.userData.entityId as number | undefined;
      if (typeof id !== 'number') return;
      const b = eng.bodies.get(id);
      if (!b) return;
      const mode = liveRef.current.gizmoMode;
      const hasZ = eng.terrain.config.enabled || eng.road.config.enabled;
      const halfD = eng.terrain.config.enabled ? eng.terrain.config.depth * 0.5 : 5.5;
      if (mode === 'translate') {
        const clampedX = Math.max(bounds.minX + b.radius, Math.min(bounds.maxX - b.radius, obj.position.x));
        const clampedY = Math.max(bounds.minY + b.radius, Math.min(bounds.maxY - b.radius, obj.position.y));
        const clampedZ = hasZ
          ? Math.max(-halfD + b.radius, Math.min(halfD - b.radius, obj.position.z))
          : 0;
        const parentId = eng.sceneGraph.getParent(id);
        if (parentId !== null) {
          const parentW = eng.sceneGraph.computeWorldTransform(eng.ecs, parentId);
          b.x = clampedX - parentW.x;
          b.y = clampedY - parentW.y;
        } else {
          b.x = clampedX;
          b.y = clampedY;
        }
        b.z = clampedZ;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        obj.position.z = clampedZ;
      } else if (mode === 'rotate') {
        b.angle = b.tag === 'plow' ? obj.rotation.y : -obj.rotation.z;
      }
      eng.ecs.setComponent(id, 'transform', { x: b.x, y: b.y, z: b.z ?? 0, rotY: b.angle, scale: 1 });
      onMutate(id);
    });

    // Shared procedural radial contact shadow texture
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);

    // Procedural Perlin Terrain + Snow Layer Mesh
    let terrainMesh: THREE.Mesh | null = null;
    let terrainGeo: THREE.PlaneGeometry | null = null;
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    let builtTerrainVersion = -1;
    let builtTerrainRes = -1;
    let builtTerrainW = -1;
    let builtTerrainD = -1;
    let builtSnowVersion = -1;

    // Spline Road Ribbon Mesh & Procedural Asphalt Texture
    const roadTex = createRoadAsphaltTexture();
    roadTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    let roadGeo: THREE.BufferGeometry | null = null;
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.78,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    const roadMesh = new THREE.Mesh(new THREE.BufferGeometry(), roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.visible = false;
    scene.add(roadMesh);
    let builtRoadVersion = -1;
    let builtRoadTerrainVersion = -1;

    // Instanced Road Snow Drift Mounds (up to 32 interactive drifts in 1 draw call)
    const MAX_DRIFT_INSTANCES = 32;
    const driftGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const driftMat = new THREE.MeshStandardMaterial({
      color: '#f1f7ff',
      roughness: 0.86,
      metalness: 0.02,
      emissive: new THREE.Color('#dbeafe'),
      emissiveIntensity: 0.08,
    });
    const driftMesh = new THREE.InstancedMesh(driftGeo, driftMat, MAX_DRIFT_INSTANCES);
    driftMesh.count = 0;
    driftMesh.castShadow = !isSoftwareGl;
    driftMesh.receiveShadow = true;
    driftMesh.frustumCulled = false;
    scene.add(driftMesh);

    const _rockColor = new THREE.Color('#4d5e6d');
    const _peakColor = new THREE.Color('#778899');
    const _roadBedColor = new THREE.Color('#27323d');
    const _snowColor = new THREE.Color('#eef6ff');
    const _bermColor = new THREE.Color('#d7e9fc');
    const _vertexColor = new THREE.Color();

    const syncTerrainGeometry = (eng: AlpenEngine) => {
      const t = eng.terrain;
      if (!t.config.enabled) {
        if (terrainMesh) terrainMesh.visible = false;
        floor.visible = true;
        return;
      }
      floor.visible = false;
      const cfg = t.config;
      const needsNewGeo =
        !terrainGeo ||
        builtTerrainRes !== cfg.resolution ||
        Math.abs(builtTerrainW - cfg.width) > 0.01 ||
        Math.abs(builtTerrainD - cfg.depth) > 0.01;

      if (needsNewGeo) {
        if (terrainMesh) {
          scene.remove(terrainMesh);
          terrainGeo?.dispose();
        }
        terrainGeo = new THREE.PlaneGeometry(cfg.width, cfg.depth, cfg.resolution, cfg.resolution);
        terrainGeo.rotateX(-Math.PI / 2);
        const count = terrainGeo.attributes.position.count;
        terrainGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
        terrainMesh.receiveShadow = true;
        terrainMesh.castShadow = false;
        scene.add(terrainMesh);
        builtTerrainRes = cfg.resolution;
        builtTerrainW = cfg.width;
        builtTerrainD = cfg.depth;
        builtTerrainVersion = -1;
        builtSnowVersion = -1;
      }

      if (!terrainMesh || !terrainGeo) return;
      terrainMesh.visible = true;

      if (builtTerrainVersion === t.version && builtSnowVersion === t.snowVersion) return;

      const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
      const col = terrainGeo.attributes.color as THREE.BufferAttribute;
      const total = pos.count;
      const hGrid = t.heightGrid;
      const sGrid = t.snowGrid;
      const rGrid = t.roadMaskGrid;

      for (let i = 0; i < total && i < hGrid.length; i++) {
        const baseH = hGrid[i];
        const snowD = sGrid[i];
        const roadM = rGrid[i];
        const y = baseH + snowD * 0.45;
        pos.setY(i, y);

        // Blend alpine granite/slate -> salted roadbed -> crisp snow/berm layer
        const rockMix = Math.min(1, Math.max(0, (baseH - 0.15) / 1.8));
        _vertexColor.copy(_rockColor).lerp(_peakColor, rockMix);
        if (roadM > 0.05) {
          _vertexColor.lerp(_roadBedColor, Math.min(1, roadM));
        }
        const snowBlend = Math.min(1, Math.max(0, snowD / 0.16));
        if (snowBlend > 0.01) {
          const isBerm = snowD > cfg.snowBaseDepth * 1.15;
          _vertexColor.lerp(isBerm ? _bermColor : _snowColor, snowBlend);
        }
        col.setXYZ(i, _vertexColor.r, _vertexColor.g, _vertexColor.b);
      }

      pos.needsUpdate = true;
      col.needsUpdate = true;
      terrainGeo.computeVertexNormals();
      builtTerrainVersion = t.version;
      builtSnowVersion = t.snowVersion;
    };

    const syncRoadAndDrifts = (eng: AlpenEngine) => {
      const r = eng.road;
      if (!r.config.enabled || r.samples.length < 2) {
        roadMesh.visible = false;
        driftMesh.count = 0;
        return;
      }

      if (builtRoadVersion !== r.version || builtRoadTerrainVersion !== eng.terrain.version) {
        const samples = r.samples;
        const halfW = r.config.roadWidth * 0.5;
        const count = samples.length;
        const positions = new Float32Array(count * 2 * 3);
        const uvs = new Float32Array(count * 2 * 2);
        const indices: number[] = [];

        let distAcc = 0;
        for (let i = 0; i < count; i++) {
          const s = samples[i];
          if (i > 0) {
            const p = samples[i - 1];
            distAcc += Math.hypot(s.x - p.x, s.z - p.z);
          }
          const baseY = (eng.terrain.config.enabled ? eng.terrain.sampleRawHeight(s.x, s.z) : s.y) + 0.025;
          const lx = s.x - s.nx * halfW;
          const lz = s.z - s.nz * halfW;
          const rx = s.x + s.nx * halfW;
          const rz = s.z + s.nz * halfW;

          const vOff = i * 6;
          positions[vOff] = lx;
          positions[vOff + 1] = baseY;
          positions[vOff + 2] = lz;
          positions[vOff + 3] = rx;
          positions[vOff + 4] = baseY;
          positions[vOff + 5] = rz;

          const uOff = i * 4;
          uvs[uOff] = 0;
          uvs[uOff + 1] = distAcc * 0.65;
          uvs[uOff + 2] = 1;
          uvs[uOff + 3] = distAcc * 0.65;

          if (i < count - 1) {
            const a = i * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            indices.push(a, c, b, b, c, d);
          }
        }

        roadGeo?.dispose();
        roadGeo = new THREE.BufferGeometry();
        roadGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        roadGeo.setIndex(indices);
        roadGeo.computeVertexNormals();
        roadMesh.geometry.dispose();
        roadMesh.geometry = roadGeo;
        builtRoadVersion = r.version;
        builtRoadTerrainVersion = eng.terrain.version;
      }
      roadMesh.visible = true;

      // Sync active road snow drift mounds
      let dCount = 0;
      for (let i = 0; i < r.drifts.length && dCount < MAX_DRIFT_INSTANCES; i++) {
        const d = r.drifts[i];
        if (d.cleared || d.mass <= 0.001) continue;
        const frac = Math.max(0.18, d.mass / Math.max(0.05, d.initialMass));
        const hScale = r.config.driftHeight * (0.45 + 0.75 * frac);
        const rScale = d.radius * (0.65 + 0.35 * frac);
        const surfY = eng.terrain.config.enabled ? eng.terrain.sampleRawHeight(d.x, d.z) : d.y;
        _dummy.position.set(d.x, surfY + 0.01, d.z);
        _dummy.rotation.set(0, d.id * 1.1, 0);
        _dummy.scale.set(rScale, hScale, rScale * 0.85);
        _dummy.updateMatrix();
        driftMesh.setMatrixAt(dCount, _dummy.matrix);
        dCount += 1;
      }
      driftMesh.count = dCount;
      if (dCount > 0) {
        driftMesh.instanceMatrix.needsUpdate = true;
      }
    };

    interface MeshEntry {
      mesh: THREE.Mesh;
      shadow: THREE.Mesh;
      shape: ShapeKind;
      radius: number;
      materialId: PhysicalMaterialId;
      tag: string;
      modelAssetId?: string;
      modelGroup: THREE.Group | null;
      plowGroup: THREE.Group | null;
    }
    interface WorldCoord {
      x: number;
      y: number;
      z: number;
      rotY: number;
    }
    const meshMap = new Map<number, MeshEntry>();
    const zoneMap = new Map<number, THREE.Mesh>();
    const worldCoords = new Map<number, WorldCoord>();
    const activeZoneIds = new Set<number>();
    const rayTargets: THREE.Object3D[] = [];

    // glTF / GLB loader & normalized prototype cache
    const gltfLoader = new GLTFLoader();
    interface CachedModel {
      scene: THREE.Group;
      radius: number;
    }
    const modelCache = new Map<string, CachedModel>();
    const loadingModels = new Set<string>();
    const failedModels = new Set<string>();

    const disposeObjectTree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            for (const m of obj.material) m.dispose();
          } else {
            obj.material?.dispose();
          }
        }
      });
    };

    const ensureModelLoaded = (assetId: string) => {
      const eng = engineRef.current;
      if (!eng || modelCache.has(assetId) || loadingModels.has(assetId) || failedModels.has(assetId)) {
        return;
      }
      const buf = eng.modelAssets.getBuffer(assetId);
      if (!buf) return;
      loadingModels.add(assetId);
      gltfLoader.parse(
        buf.slice(0),
        '',
        (gltf) => {
          loadingModels.delete(assetId);
          if (disposed) {
            disposeObjectTree(gltf.scene);
            return;
          }
          const wrapper = new THREE.Group();
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(0.001, size.x, size.y, size.z);
          const scale = 2.0 / maxDim;
          gltf.scene.scale.setScalar(scale);
          gltf.scene.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

          let meshCount = 0;
          let triCount = 0;
          gltf.scene.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = !isSoftwareGl;
              child.receiveShadow = true;
              meshCount += 1;
              const idx = child.geometry.getIndex();
              const pos = child.geometry.getAttribute('position');
              if (idx) triCount += Math.round(idx.count / 3);
              else if (pos) triCount += Math.round(pos.count / 3);
            }
          });
          wrapper.add(gltf.scene);
          modelCache.set(assetId, { scene: wrapper, radius: 1.0 });
          eng.modelAssets.updateStats(assetId, meshCount, triCount);
        },
        () => {
          loadingModels.delete(assetId);
          failedModels.add(assetId);
        }
      );
    };

    const selGeo = new THREE.RingGeometry(0.95, 1.12, 36);
    const selMat = new THREE.MeshBasicMaterial({
      color: 0xf7c883,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const selRing = new THREE.Mesh(selGeo, selMat);
    selRing.visible = false;
    scene.add(selRing);

    // Pre-allocated dynamic line buffers (zero per-frame BufferAttribute allocations)
    const linkPositions = new Float32Array(MAX_LINE_VERTICES * 3);
    const linkAttr = new THREE.BufferAttribute(linkPositions, 3);
    linkAttr.setUsage(THREE.DynamicDrawUsage);
    const linkGeo = new THREE.BufferGeometry();
    linkGeo.setAttribute('position', linkAttr);
    linkGeo.setDrawRange(0, 0);
    const linkMat = new THREE.LineBasicMaterial({ color: 0x5ec4f2, transparent: true, opacity: 0.75 });
    const linkLines = new THREE.LineSegments(linkGeo, linkMat);
    linkLines.frustumCulled = false;
    scene.add(linkLines);

    const jointPositions = new Float32Array(MAX_LINE_VERTICES * 3);
    const jointAttr = new THREE.BufferAttribute(jointPositions, 3);
    jointAttr.setUsage(THREE.DynamicDrawUsage);
    const jointGeo = new THREE.BufferGeometry();
    jointGeo.setAttribute('position', jointAttr);
    jointGeo.setDrawRange(0, 0);
    const jointMat = new THREE.LineBasicMaterial({ color: 0xf7c883, transparent: true, opacity: 0.9 });
    const jointLines = new THREE.LineSegments(jointGeo, jointMat);
    jointLines.frustumCulled = false;
    scene.add(jointLines);

    const rayPositions = new Float32Array(6);
    const rayAttr = new THREE.BufferAttribute(rayPositions, 3);
    rayAttr.setUsage(THREE.DynamicDrawUsage);
    const rayGeo = new THREE.BufferGeometry();
    rayGeo.setAttribute('position', rayAttr);
    const rayMat = new THREE.LineBasicMaterial({ color: 0x5dd39e });
    const rayLine = new THREE.Line(rayGeo, rayMat);
    rayLine.visible = false;
    rayLine.frustumCulled = false;
    scene.add(rayLine);

    // Instanced particle cloud (1 draw call)
    const pGeo = new THREE.SphereGeometry(1, 8, 6);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    pMesh.count = 0;
    pMesh.frustumCulled = false;
    pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(pMesh);

    // Instanced 3D SoA Swarm (1,500 colliding rigid bodies in 1 draw call!)
    const swarmGeo = new THREE.IcosahedronGeometry(1, 1);
    const swarmMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.38,
    });
    const swarmMesh = new THREE.InstancedMesh(swarmGeo, swarmMat, MAX_SWARM_INSTANCES);
    swarmMesh.count = 0;
    swarmMesh.frustumCulled = false;
    swarmMesh.castShadow = false;
    swarmMesh.receiveShadow = false;
    swarmMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(swarmMesh);

    let appliedPreset: LightingPreset = 'studio';
    const applyLightingPreset = (preset: LightingPreset) => {
      const cfg = LIGHTING_PRESETS[preset];
      bgColor.set(cfg.bg);
      fog.color.set(cfg.bg);
      fog.density = cfg.fogDensity;
      floorMat.color.set(cfg.floorColor);
      floorMat.wireframe = cfg.wireframe;
      keyLight.color.setHex(cfg.keyColor);
      keyLight.intensity = cfg.keyIntensity;
      keyLight.position.set(cfg.keyPos[0], cfg.keyPos[1], cfg.keyPos[2]);
      hemiLight.color.setHex(cfg.hemiSky);
      hemiLight.groundColor.setHex(cfg.hemiGround);
      hemiLight.intensity = cfg.hemiIntensity;
      rimLight.color.setHex(cfg.rimColor);
      rimLight.intensity = cfg.rimIntensity;
      renderer.toneMappingExposure = cfg.exposure;
      terrainMat.wireframe = cfg.wireframe;
      roadMat.wireframe = cfg.wireframe;
      driftMat.wireframe = cfg.wireframe;
      swarmMat.wireframe = cfg.wireframe;
      for (const entry of meshMap.values()) {
        (entry.mesh.material as THREE.MeshStandardMaterial).wireframe = cfg.wireframe;
        if (entry.plowGroup) {
          entry.plowGroup.traverse((child) => {
            if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
              child.material.wireframe = cfg.wireframe;
            }
          });
        }
      }
      appliedPreset = preset;
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onPointerDown = (e: PointerEvent) => {
      if (isGizmoDragging || transformControls.axis) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);

      rayTargets.length = 0;
      for (const entry of meshMap.values()) {
        rayTargets.push(entry.mesh);
      }
      const hits = _raycaster.intersectObjects(rayTargets, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.entityId as number;
        if (typeof hitId === 'number') {
          onSelect(hitId, e.shiftKey || e.ctrlKey || e.metaKey);
          onMutate(hitId);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const ro = new ResizeObserver(() => {
      const w = Math.max(10, container.clientWidth);
      const h = Math.max(10, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
    });
    ro.observe(container);

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let lastTickMs = performance.now();
    const glCtx = renderer.getContext() as WebGL2RenderingContext;
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const hasHeapApi = Boolean(perfMem && typeof perfMem.usedJSHeapSize === 'number');
    const timerExt =
      !isSoftwareGl && typeof glCtx.createQuery === 'function'
        ? (glCtx.getExtension('EXT_disjoint_timer_query_webgl2') as {
            TIME_ELAPSED_EXT: number;
            GPU_DISJOINT_EXT: number;
          } | null)
        : null;
    const pendingGpuQueries: WebGLQuery[] = [];

    const afterDraw = (cb: () => void) => {
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              timeoutId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              timeoutId = window.setTimeout(cb, 80);
            }
          };
          timeoutId = window.setTimeout(poll, 5);
        } else {
          gl.finish();
          timeoutId = window.setTimeout(cb, 80);
        }
      } else {
        rafId = requestAnimationFrame(cb);
      }
    };

    const tick = () => {
      if (disposed) return;
      const eng = engineRef.current;
      if (!eng) return;

      const frameStart = performance.now();
      const frameDeltaMs = Math.max(0.5, frameStart - lastTickMs);
      lastTickMs = frameStart;

      if (liveRef.current.lightingPreset !== appliedPreset) {
        applyLightingPreset(liveRef.current.lightingPreset);
      }

      gridHelper.visible = liveRef.current.showGrid;
      linkLines.visible = liveRef.current.showLinks;
      jointLines.visible = liveRef.current.showLinks;

      // Sync procedural Perlin terrain + snow layer + spline road + drift mounds
      syncTerrainGeometry(eng);
      syncRoadAndDrifts(eng);

      // Remove stale meshes & contact shadows
      for (const [id, entry] of meshMap.entries()) {
        if (!eng.bodies.has(id)) {
          if (transformControls.object === entry.mesh) {
            transformControls.detach();
          }
          if (entry.modelGroup) {
            entry.mesh.remove(entry.modelGroup);
            disposeObjectTree(entry.modelGroup);
            entry.modelGroup = null;
          }
          if (entry.plowGroup) {
            entry.mesh.remove(entry.plowGroup);
            disposeObjectTree(entry.plowGroup);
            entry.plowGroup = null;
          }
          scene.remove(entry.mesh);
          scene.remove(entry.shadow);
          entry.mesh.geometry.dispose();
          (entry.mesh.material as THREE.Material).dispose();
          (entry.shadow.material as THREE.Material).dispose();
          meshMap.delete(id);
          worldCoords.delete(id);
        }
      }

      const isWire = LIGHTING_PRESETS[appliedPreset].wireframe;

      // Sync entities & height-attenuated soft contact shadows
      for (const b of eng.bodies.values()) {
        const wt = eng.sceneGraph.computeWorldTransform(eng.ecs, b.id);
        const bz = b.z ?? 0;
        let coord = worldCoords.get(b.id);
        if (!coord) {
          coord = { x: wt.x, y: wt.y, z: bz, rotY: wt.rotY };
          worldCoords.set(b.id, coord);
        } else {
          coord.x = wt.x;
          coord.y = wt.y;
          coord.z = bz;
          coord.rotY = wt.rotY;
        }

        const existing = meshMap.get(b.id);
        let entry: MeshEntry;
        if (!existing || existing.shape !== b.shape || Math.abs(existing.radius - b.radius) > 0.005) {
          if (existing) {
            if (transformControls.object === existing.mesh) transformControls.detach();
            if (existing.modelGroup) {
              existing.mesh.remove(existing.modelGroup);
              disposeObjectTree(existing.modelGroup);
            }
            if (existing.plowGroup) {
              existing.mesh.remove(existing.plowGroup);
              disposeObjectTree(existing.plowGroup);
            }
            scene.remove(existing.mesh);
            scene.remove(existing.shadow);
            existing.mesh.geometry.dispose();
            (existing.mesh.material as THREE.Material).dispose();
            (existing.shadow.material as THREE.Material).dispose();
          }
          const geo = createEntityGeometry(b.shape, b.radius);
          const surf = getMaterialSurface(b.materialId);
          const mat = new THREE.MeshStandardMaterial({
            color: b.color,
            roughness: surf.roughness,
            metalness: surf.metalness,
            bumpMap: getBump(b.materialId),
            bumpScale: surf.bumpScale,
            emissive: surf.emissiveIntensity > 0 ? new THREE.Color(b.color) : new THREE.Color(0x000000),
            emissiveIntensity: surf.emissiveIntensity,
            wireframe: isWire,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = true;
          mesh.userData.entityId = b.id;
          scene.add(mesh);

          const sMat = new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.45,
          });
          const shadow = new THREE.Mesh(shadowGeo, sMat);
          shadow.position.y = 0.012;
          scene.add(shadow);

          entry = {
            mesh,
            shadow,
            shape: b.shape,
            radius: b.radius,
            materialId: b.materialId,
            tag: b.tag ?? 'prop',
            modelAssetId: undefined,
            modelGroup: null,
            plowGroup: null,
          };
          meshMap.set(b.id, entry);
        } else {
          entry = existing;
          if (entry.materialId !== b.materialId) {
            const surf = getMaterialSurface(b.materialId);
            const mat = entry.mesh.material as THREE.MeshStandardMaterial;
            mat.color.set(b.color);
            mat.roughness = surf.roughness;
            mat.metalness = surf.metalness;
            mat.bumpMap = getBump(b.materialId);
            mat.bumpScale = surf.bumpScale;
            mat.emissive.set(surf.emissiveIntensity > 0 ? b.color : '#000000');
            mat.emissiveIntensity = surf.emissiveIntensity;
            mat.needsUpdate = true;
            entry.materialId = b.materialId;
          }
        }

        // Sync optional attached glTF / GLB model or composite procedural snowplow rig
        const targetModelId = b.modelAssetId;
        const wantsPlowRig = !targetModelId && b.tag === 'plow';
        if (targetModelId && !eng.modelAssets.getMeta(targetModelId)) {
          if (entry.modelGroup) {
            entry.mesh.remove(entry.modelGroup);
            disposeObjectTree(entry.modelGroup);
            entry.modelGroup = null;
          }
          entry.modelAssetId = undefined;
        } else if (targetModelId) {
          if (entry.plowGroup) {
            entry.mesh.remove(entry.plowGroup);
            disposeObjectTree(entry.plowGroup);
            entry.plowGroup = null;
          }
          ensureModelLoaded(targetModelId);
          const cached = modelCache.get(targetModelId);
          if (cached && entry.modelAssetId !== targetModelId) {
            if (entry.modelGroup) {
              entry.mesh.remove(entry.modelGroup);
              disposeObjectTree(entry.modelGroup);
            }
            const clone = cached.scene.clone(true);
            clone.scale.setScalar(b.radius / cached.radius);
            entry.mesh.add(clone);
            entry.modelGroup = clone;
            entry.modelAssetId = targetModelId;
          }
        } else {
          if (entry.modelGroup) {
            entry.mesh.remove(entry.modelGroup);
            disposeObjectTree(entry.modelGroup);
            entry.modelGroup = null;
            entry.modelAssetId = undefined;
          }
          if (wantsPlowRig && (!entry.plowGroup || entry.tag !== 'plow')) {
            if (entry.plowGroup) {
              entry.mesh.remove(entry.plowGroup);
              disposeObjectTree(entry.plowGroup);
            }
            const plowRig = createSnowplowGroup(b.color, b.radius, !isSoftwareGl, isWire);
            entry.mesh.add(plowRig);
            entry.plowGroup = plowRig;
          } else if (!wantsPlowRig && entry.plowGroup) {
            entry.mesh.remove(entry.plowGroup);
            disposeObjectTree(entry.plowGroup);
            entry.plowGroup = null;
          }
        }
        entry.tag = b.tag ?? 'prop';

        const hideBasePrimitive = Boolean(entry.modelGroup || entry.plowGroup);
        const pMat = entry.mesh.material as THREE.MeshStandardMaterial;
        if (hideBasePrimitive && pMat.colorWrite) {
          pMat.colorWrite = false;
          pMat.depthWrite = false;
          pMat.transparent = true;
          pMat.opacity = 0;
        } else if (!hideBasePrimitive && !pMat.colorWrite) {
          pMat.colorWrite = true;
          pMat.depthWrite = true;
          pMat.transparent = false;
          pMat.opacity = 1;
        }

        if (!(isGizmoDragging && transformControls.object === entry.mesh)) {
          if (eng.physicsBackend === 'rapier3d' && eng.rapier.ready) {
            const pose = eng.rapier.getPose(b.id);
            if (pose) {
              entry.mesh.position.set(pose.x, pose.y, pose.z);
              entry.mesh.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
            } else {
              entry.mesh.position.set(wt.x, wt.y, bz);
              entry.mesh.rotation.set(0, b.tag === 'plow' ? b.angle : wt.rotY * 0.35, b.tag === 'plow' ? 0 : -wt.rotY);
            }
          } else {
            entry.mesh.position.set(wt.x, wt.y, bz);
            if (b.tag === 'plow') {
              entry.mesh.rotation.set(0, b.angle, 0);
            } else {
              entry.mesh.rotation.set(0, wt.rotY * 0.35, -wt.rotY);
            }
          }
        }
        const sq = b.squash.amount;
        entry.mesh.scale.set(1 + sq * 0.45, Math.max(0.65, 1 - sq * 0.55), 1 + sq * 0.45);

        // Update soft contact shadow directly under each body (clamped to terrain height if active)
        const floorY = eng.terrain.config.enabled
          ? eng.terrain.sampleSurfaceHeight(wt.x, entry.mesh.position.z)
          : 0;
        const heightAboveFloor = Math.max(0, wt.y - b.radius - floorY);
        const fade = Math.max(0.08, 1 - heightAboveFloor / 6.2);
        entry.shadow.visible = !isWire;
        entry.shadow.position.set(wt.x, floorY + 0.014, entry.mesh.position.z);
        const shadowScale = b.radius * (2.25 + heightAboveFloor * 0.22);
        entry.shadow.scale.set(shadowScale, 1, shadowScale);
        (entry.shadow.material as THREE.MeshBasicMaterial).opacity = fade * 0.52;
      }

      // Attach or detach 3D TransformControls gizmo cleanly & sync Grid Snap
      const snapVal = liveRef.current.gridSnap ?? 0;
      transformControls.setTranslationSnap(snapVal > 0 ? snapVal : null);
      transformControls.setRotationSnap(snapVal > 0 ? Math.PI / 12 : null);
      const selId = liveRef.current.selectedId;
      const gMode = liveRef.current.gizmoMode;
      const selEntry = selId !== null ? meshMap.get(selId) : undefined;
      if (gMode !== 'off' && selEntry && eng.mode === 'edit') {
        if (transformControls.mode !== gMode) {
          transformControls.setMode(gMode);
        }
        const allowZ = eng.terrain.config.enabled || eng.road.config.enabled;
        transformControls.showZ = gMode === 'translate' && allowZ;
        transformControls.showX = gMode === 'translate';
        transformControls.showY = gMode === 'translate';
        if (transformControls.object !== selEntry.mesh) {
          transformControls.attach(selEntry.mesh);
        }
        transformHelper.visible = true;
      } else {
        if (transformControls.object) {
          transformControls.detach();
        }
        transformHelper.visible = false;
      }

      // Sync trigger zones without Set reallocation
      const zones = eng.triggers.list();
      activeZoneIds.clear();
      for (let i = 0; i < zones.length; i++) activeZoneIds.add(zones[i].id);
      for (const [id, zm] of zoneMap.entries()) {
        if (!activeZoneIds.has(id)) {
          scene.remove(zm);
          zm.geometry.dispose();
          (zm.material as THREE.Material).dispose();
          zoneMap.delete(id);
        }
      }
      for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        let zm = zoneMap.get(z.id);
        if (!zm) {
          const zGeo = new THREE.TorusGeometry(1, 0.04, 10, 32);
          const zColor =
            z.action === 'impulse_up' ? 0x5dd39e : z.action === 'emit_burst' ? 0xe88d2a : 0x5ec4f2;
          const zMat = new THREE.MeshBasicMaterial({
            color: zColor,
            transparent: true,
            opacity: 0.72,
          });
          zm = new THREE.Mesh(zGeo, zMat);
          scene.add(zm);
          zoneMap.set(z.id, zm);
        }
        zm.visible = liveRef.current.showGizmos && z.enabled;
        const zoneY = eng.terrain.config.enabled ? Math.max(z.y, eng.terrain.sampleSurfaceHeight(z.x, 0) + 0.35) : z.y;
        zm.position.set(z.x, zoneY, 0);
        zm.scale.setScalar(z.radius);
      }

      // Sync hierarchy & joint lines directly into pre-allocated Float32Arrays
      if (liveRef.current.showLinks) {
        let lv = 0;
        for (const id of eng.bodies.keys()) {
          if (lv + 2 > MAX_LINE_VERTICES) break;
          const parentId = eng.sceneGraph.getParent(id);
          if (parentId === null) continue;
          const p = worldCoords.get(parentId);
          const c = worldCoords.get(id);
          if (p && c) {
            const off = lv * 3;
            linkPositions[off] = p.x;
            linkPositions[off + 1] = p.y;
            linkPositions[off + 2] = p.z;
            linkPositions[off + 3] = c.x;
            linkPositions[off + 4] = c.y;
            linkPositions[off + 5] = c.z;
            lv += 2;
          }
        }
        linkGeo.setDrawRange(0, lv);
        if (lv > 0) linkAttr.needsUpdate = true;

        let jv = 0;
        const joints = eng.joints.list();
        for (let i = 0; i < joints.length; i++) {
          if (jv + 2 > MAX_LINE_VERTICES) break;
          const j = joints[i];
          const a = worldCoords.get(j.aId);
          const b = worldCoords.get(j.bId);
          if (a && b) {
            const off = jv * 3;
            jointPositions[off] = a.x;
            jointPositions[off + 1] = a.y;
            jointPositions[off + 2] = a.z;
            jointPositions[off + 3] = b.x;
            jointPositions[off + 4] = b.y;
            jointPositions[off + 5] = b.z;
            jv += 2;
          }
        }
        jointGeo.setDrawRange(0, jv);
        if (jv > 0) jointAttr.needsUpdate = true;
      }

      // Sync raycast line via pre-allocated buffer
      if (eng.lastRaycast && liveRef.current.showGizmos) {
        const rc = eng.lastRaycast;
        const len = Math.hypot(rc.dirX, rc.dirY) || 1;
        const ex = rc.hit ? rc.hit.hitX : rc.ox + (rc.dirX / len) * rc.maxDist;
        const ey = rc.hit ? rc.hit.hitY : rc.oy + (rc.dirY / len) * rc.maxDist;
        rayPositions[0] = rc.ox;
        rayPositions[1] = rc.oy;
        rayPositions[2] = 0.05;
        rayPositions[3] = ex;
        rayPositions[4] = ey;
        rayPositions[5] = 0.05;
        rayAttr.needsUpdate = true;
        rayMat.color.set(rc.hit ? 0x5dd39e : 0xf59d7a);
        rayLine.visible = true;
      } else {
        rayLine.visible = false;
      }

      // Sync instanced particles
      const pCount = Math.min(MAX_PARTICLES, eng.particles.items.length);
      pMesh.count = pCount;
      for (let i = 0; i < pCount; i++) {
        const p = eng.particles.items[i];
        const lifeRatio = Math.max(0.05, 1 - p.age / p.life);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.scale.setScalar(p.size * lifeRatio * 1.15);
        _dummy.updateMatrix();
        pMesh.setMatrixAt(i, _dummy.matrix);
        _tmpColor.set(p.color);
        pMesh.setColorAt(i, _tmpColor);
      }
      if (pCount > 0) {
        pMesh.instanceMatrix.needsUpdate = true;
        if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
      }

      // Sync live instanced 3D SoA Swarm (backed by Web Worker or main thread)
      const swarm = swarmRef.current;
      if (swarm && swarm.active) {
        const sSnap = swarm.getSnapshot();
        const sCount = Math.min(MAX_SWARM_INSTANCES, sSnap.count);
        swarmMesh.count = sCount;
        for (let i = 0; i < sCount; i++) {
          const zLane = ((i % 9) - 4) * 0.28;
          _dummy.position.set(sSnap.x[i], sSnap.y[i], zLane);
          _dummy.rotation.set(0, 0, i * 0.37);
          _dummy.scale.setScalar(sSnap.r[i]);
          _dummy.updateMatrix();
          swarmMesh.setMatrixAt(i, _dummy.matrix);
          const spNorm = Math.min(1, sSnap.speed[i] / 7.5);
          if (spNorm < 0.5) {
            _tmpColor.copy(_slowColor).lerp(_midColor, spNorm * 2);
          } else {
            _tmpColor.copy(_midColor).lerp(_fastColor, (spNorm - 0.5) * 2);
          }
          swarmMesh.setColorAt(i, _tmpColor);
        }
        if (sCount > 0) {
          swarmMesh.instanceMatrix.needsUpdate = true;
          if (swarmMesh.instanceColor) swarmMesh.instanceColor.needsUpdate = true;
        }
      } else {
        swarmMesh.count = 0;
      }

      // Selection ring
      const selBody = selId !== null ? eng.bodies.get(selId) : undefined;
      const selWorld = selId !== null ? worldCoords.get(selId) : undefined;
      if (selBody && selWorld && gMode === 'off') {
        selRing.visible = true;
        selRing.position.set(selWorld.x, selWorld.y, selWorld.z);
        selRing.scale.setScalar(selBody.radius * 1.35);
        selRing.quaternion.copy(camera.quaternion);
      } else {
        selRing.visible = false;
      }

      // Camera Rig follow target & trauma shake in Play mode
      if (eng.mode === 'play') {
        const followId = eng.cameraRig.followEntityId;
        const followWorld = followId !== null ? worldCoords.get(followId) : undefined;
        if (followWorld) {
          const dtSec = Math.min(0.08, frameDeltaMs / 1000);
          const a = 1 - Math.exp(-Math.max(1, eng.cameraRig.followSmoothing) * dtSec);
          const tx = followWorld.x * 0.65;
          const ty = Math.max(1.2, followWorld.y + eng.cameraRig.offsetY);
          const tz = followWorld.z * 0.65;
          controls.target.x += (tx - controls.target.x) * a;
          controls.target.y += (ty - controls.target.y) * a;
          controls.target.z += (tz - controls.target.z) * a;
          const distZ = 13.5 / Math.max(0.5, eng.cameraRig.zoom);
          camera.position.x += (tx - camera.position.x) * a * 0.65;
          camera.position.y += (ty + 2.6 - camera.position.y) * a * 0.65;
          camera.position.z += (tz + distZ - camera.position.z) * a * 0.5;
        }
        if (eng.cameraRig.shakeEnabled && eng.shake.trauma > 0.002) {
          camera.position.x += eng.shake.offsetX * 1.25;
          camera.position.y += eng.shake.offsetY * 1.25;
        }
      }

      if (!isSoftwareGl) controls.update();

      let gpuMsSample: number | undefined;
      if (timerExt && pendingGpuQueries.length > 0) {
        const disjoint = glCtx.getParameter(timerExt.GPU_DISJOINT_EXT);
        if (disjoint) {
          while (pendingGpuQueries.length > 0) {
            const q = pendingGpuQueries.shift();
            if (q) glCtx.deleteQuery(q);
          }
        } else {
          const oldest = pendingGpuQueries[0];
          if (glCtx.getQueryParameter(oldest, glCtx.QUERY_RESULT_AVAILABLE)) {
            const ns = Number(glCtx.getQueryParameter(oldest, glCtx.QUERY_RESULT));
            if (Number.isFinite(ns) && ns > 0) {
              gpuMsSample = ns / 1_000_000;
            }
            glCtx.deleteQuery(oldest);
            pendingGpuQueries.shift();
          }
        }
      }

      const renderStart = performance.now();
      let activeQuery: WebGLQuery | null = null;
      if (timerExt && pendingGpuQueries.length < 4) {
        activeQuery = glCtx.createQuery();
        if (activeQuery) glCtx.beginQuery(timerExt.TIME_ELAPSED_EXT, activeQuery);
      }

      const useBloom = Boolean(composer && bloomPass && liveRef.current.bloomEnabled !== false && !isWire);
      if (useBloom && composer && bloomPass) {
        bloomPass.strength = appliedPreset === 'sunset' ? 0.42 : appliedPreset === 'arctic' ? 0.16 : 0.3;
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (timerExt && activeQuery) {
        glCtx.endQuery(timerExt.TIME_ELAPSED_EXT);
        pendingGpuQueries.push(activeQuery);
      }
      const renderMs = performance.now() - renderStart;

      // Record zero-GC profiler telemetry & apply adaptive DPR on real GPUs
      eng.lastRenderMs = renderMs;
      eng.lastDrawCalls = renderer.info.render.calls;
      eng.lastTriangles = renderer.info.render.triangles;
      eng.profiler.setTelemetrySources(
        timerExt ? 'webgl-timer' : 'render-proxy',
        hasHeapApi ? 'heap-api' : 'hitch-detector'
      );
      eng.profiler.recordExtended({
        frameMs: frameDeltaMs,
        simMs: eng.lastSimMs,
        physicsMs: eng.lastPhysicsMs,
        renderMs,
        gpuMs: gpuMsSample !== undefined ? gpuMsSample : renderMs,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        heapMb: hasHeapApi && perfMem ? perfMem.usedJSHeapSize / 1_048_576 : undefined,
      });

      const nextDpr = dprCtrl.recordFrame(frameDeltaMs);
      if (nextDpr !== null) {
        renderer.setPixelRatio(nextDpr);
        const w = Math.max(10, container.clientWidth);
        const h = Math.max(10, container.clientHeight);
        renderer.setSize(w, h);
        if (composer) composer.setSize(w, h);
      }
      eng.activeDpr = dprCtrl.currentDpr;

      afterDraw(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      transformControls.dispose();
      transformHelper.dispose();
      controls.dispose();
      for (const entry of meshMap.values()) {
        if (entry.modelGroup) disposeObjectTree(entry.modelGroup);
        if (entry.plowGroup) disposeObjectTree(entry.plowGroup);
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
        (entry.shadow.material as THREE.Material).dispose();
      }
      meshMap.clear();
      terrainGeo?.dispose();
      terrainMat.dispose();
      roadMesh.geometry.dispose();
      roadGeo?.dispose();
      roadMat.dispose();
      roadTex.dispose();
      driftGeo.dispose();
      driftMat.dispose();
      for (const cached of modelCache.values()) {
        disposeObjectTree(cached.scene);
      }
      modelCache.clear();
      for (const zm of zoneMap.values()) {
        zm.geometry.dispose();
        (zm.material as THREE.Material).dispose();
      }
      zoneMap.clear();
      shadowGeo.dispose();
      shadowTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      boundsGeo.dispose();
      boundsMat.dispose();
      selGeo.dispose();
      selMat.dispose();
      linkGeo.dispose();
      linkMat.dispose();
      jointGeo.dispose();
      jointMat.dispose();
      rayGeo.dispose();
      rayMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      swarmGeo.dispose();
      swarmMat.dispose();
      for (const tex of pbrBumpCache.values()) {
        tex?.dispose();
      }
      pbrBumpCache.clear();
      while (pendingGpuQueries.length > 0) {
        const q = pendingGpuQueries.shift();
        if (q) glCtx.deleteQuery(q);
      }
      if (composer) composer.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [engineRef, swarmRef, liveRef, onSelect, onMutate, onBeforeDragEdit]);

  return (
    <div
      ref={mountRef}
      data-testid="engine-canvas-3d"
      className="w-full h-full"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        const files = e.dataTransfer.files;
        if (!files || files.length === 0) return;
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          if (/\.(glb|gltf)$/i.test(f.name)) {
            e.preventDefault();
            onDropModelFile?.(f);
            break;
          }
        }
      }}
    />
  );
};
