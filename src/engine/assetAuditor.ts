/**
 * 3D Procedural Asset Quality & Hardening Auditor (AlpenCore SDK).
 * Inspects any THREE.Object3D hierarchy and enforces realism + mobile budget gates:
 * - Bottom-center grounding flush to y = 0
 * - Zero NaN/Infinity vertices
 * - Composite multi-part silhouette depth (>= 4 meshes)
 * - PBR roughness contrast (>= 0.25 spread across adjacent materials)
 * - Triangle & draw-call mobile-first budget caps
 */
import * as THREE from 'three';

export interface AssetAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface AssetAuditReport {
  meshCount: number;
  drawCalls: number;
  triangleCount: number;
  vertexCount: number;
  uniqueMaterials: number;
  roughnessRange: number;
  dimensions: { width: number; height: number; depth: number };
  minY: number;
  passedCount: number;
  totalCount: number;
  checks: AssetAuditCheck[];
}

export interface AssetBudget {
  maxTriangles: number;
  maxDrawCalls: number;
  minParts: number;
  minRoughnessContrast: number;
}

export const DEFAULT_HERO_BUDGET: AssetBudget = {
  maxTriangles: 42000,
  maxDrawCalls: 48,
  minParts: 6,
  minRoughnessContrast: 0.25,
};

export function auditProceduralAsset(
  root: THREE.Object3D,
  budget: AssetBudget = DEFAULT_HERO_BUDGET
): AssetAuditReport {
  root.updateMatrixWorld(true);

  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  let nanVertices = 0;
  let missingNormals = 0;

  const materials = new Set<THREE.Material>();
  let minRough = Infinity;
  let maxRough = -Infinity;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;

    const geo = obj.geometry;
    if (geo instanceof THREE.BufferGeometry) {
      const pos = geo.getAttribute('position');
      if (pos) {
        vertexCount += pos.count;
        for (let i = 0; i < pos.count; i++) {
          if (
            !Number.isFinite(pos.getX(i)) ||
            !Number.isFinite(pos.getY(i)) ||
            !Number.isFinite(pos.getZ(i))
          ) {
            nanVertices += 1;
          }
        }
        const index = geo.getIndex();
        triangleCount += index ? index.count / 3 : pos.count / 3;
      }
      if (!geo.getAttribute('normal')) {
        missingNormals += 1;
      }
    }

    const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of matList) {
      if (!m) continue;
      materials.add(m);
      if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
        minRough = Math.min(minRough, m.roughness);
        maxRough = Math.max(maxRough, m.roughness);
      }
    }
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
  const roughnessRange =
    Number.isFinite(minRough) && Number.isFinite(maxRough) ? Math.max(0, maxRough - minRough) : 0;

  const checks: AssetAuditCheck[] = [
    {
      id: 'grounding',
      label: 'Grounded pivot flush at y = 0',
      passed: Math.abs(minY) <= 0.06,
      detail: `minY=${minY.toFixed(3)}m`,
    },
    {
      id: 'finite-geometry',
      label: 'Zero NaN vertices & valid normals',
      passed: nanVertices === 0 && missingNormals === 0,
      detail:
        nanVertices === 0 && missingNormals === 0
          ? `${vertexCount.toLocaleString()} verts clean`
          : `${nanVertices} NaN, ${missingNormals} missing normals`,
    },
    {
      id: 'silhouette-depth',
      label: 'Multi-part composite silhouette',
      passed: meshCount >= budget.minParts,
      detail: `${meshCount} meshes (min ${budget.minParts})`,
    },
    {
      id: 'roughness-contrast',
      label: 'PBR roughness contrast',
      passed: roughnessRange >= budget.minRoughnessContrast,
      detail: `spread=${roughnessRange.toFixed(2)} (min ${budget.minRoughnessContrast.toFixed(2)})`,
    },
    {
      id: 'triangle-budget',
      label: 'Mobile triangle budget',
      passed: Math.round(triangleCount) <= budget.maxTriangles,
      detail: `${Math.round(triangleCount).toLocaleString()} / ${budget.maxTriangles.toLocaleString()} tris`,
    },
    {
      id: 'drawcall-budget',
      label: 'Mobile draw-call budget',
      passed: meshCount <= budget.maxDrawCalls,
      detail: `${meshCount} / ${budget.maxDrawCalls} draws`,
    },
  ];

  return {
    meshCount,
    drawCalls: meshCount,
    triangleCount: Math.round(triangleCount),
    vertexCount,
    uniqueMaterials: materials.size,
    roughnessRange: Number(roughnessRange.toFixed(2)),
    dimensions: {
      width: Number(size.x.toFixed(2)),
      height: Number(size.y.toFixed(2)),
      depth: Number(size.z.toFixed(2)),
    },
    minY: Number(minY.toFixed(3)),
    passedCount: checks.filter((c) => c.passed).length,
    totalCount: checks.length,
    checks,
  };
}
