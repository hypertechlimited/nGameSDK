import React, { useEffect, useRef } from 'react';
import type { AlpenEngine } from '../../engine';

interface WorkbenchCanvas2DProps {
  engineRef: React.MutableRefObject<AlpenEngine | null>;
  liveRef: React.MutableRefObject<{
    showGrid: boolean;
    showLinks: boolean;
    showGizmos: boolean;
    selectedId: number | null;
    selectedIds?: number[];
    gridSnap?: number;
  }>;
  spawnConfigRef: React.MutableRefObject<{
    materialId: 'rubber' | 'metal' | 'wood' | 'stone' | 'snow' | 'energy';
    shape: 'sphere' | 'box' | 'capsule';
    isStatic: boolean;
  }>;
  onSelect: (id: number | null, additive?: boolean) => void;
  onMutate: (newSelectedId?: number | null) => void;
  onBeforeDragEdit: () => void;
}

export const WorkbenchCanvas2D: React.FC<WorkbenchCanvas2DProps> = ({
  engineRef,
  liveRef,
  spawnConfigRef,
  onSelect,
  onMutate,
  onBeforeDragEdit,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    entityId: number;
    offsetX: number;
    offsetY: number;
    snapshotTaken: boolean;
    peers: Array<{ id: number; startX: number; startY: number }>;
    leadStartX: number;
    leadStartY: number;
  } | null>(null);
  const camStateRef = useRef({ focusX: 0, focusY: 3.1, zoom: 1, lastMs: 0 });

  const getProjection = (canvas: HTMLCanvasElement, eng: AlpenEngine) => {
    const rect = canvas.getBoundingClientRect();
    const bounds = eng.worldBounds;
    const worldW = bounds.maxX - bounds.minX;
    const worldH = bounds.maxY - bounds.minY;
    const pad = 34;
    const baseScale = Math.min((rect.width - pad * 2) / worldW, (rect.height - pad * 2) / worldH);
    const scale = baseScale * camStateRef.current.zoom;
    const originX = rect.width * 0.5 - camStateRef.current.focusX * scale;
    const floorY = rect.height * 0.5 + worldH * scale * 0.48 + (camStateRef.current.focusY - worldH * 0.5) * scale;
    return { rect, scale, originX, floorY };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = containerRef.current;
    if (!canvas || !box) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(10, box.clientWidth);
      const h = Math.max(10, box.clientHeight);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    const draw = (now: number) => {
      const eng = engineRef.current;
      if (!eng) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.width / dpr;
      const ch = canvas.height / dpr;
      const bounds = eng.worldBounds;
      const worldW = bounds.maxX - bounds.minX;
      const worldH = bounds.maxY - bounds.minY;
      const pad = 34;

      const cs = camStateRef.current;
      const frameDt = cs.lastMs > 0 ? Math.min(0.08, (now - cs.lastMs) / 1000) : 1 / 60;
      cs.lastMs = now;
      const followTarget =
        eng.mode === 'play' && eng.cameraRig.followEntityId !== null
          ? eng.bodies.get(eng.cameraRig.followEntityId)
          : undefined;
      const targetX = followTarget ? followTarget.x * 0.55 : 0;
      const targetY = followTarget ? Math.max(2.2, followTarget.y + eng.cameraRig.offsetY) : worldH * 0.5;
      const targetZoom = eng.mode === 'play' ? eng.cameraRig.zoom : 1;
      const alpha = 1 - Math.exp(-Math.max(1, eng.cameraRig.followSmoothing) * frameDt);
      cs.focusX += (targetX - cs.focusX) * alpha;
      cs.focusY += (targetY - cs.focusY) * alpha;
      cs.zoom += (targetZoom - cs.zoom) * alpha;

      const baseScale = Math.min((cw - pad * 2) / worldW, (ch - pad * 2) / worldH);
      const scale = baseScale * cs.zoom;
      const shakeMult = eng.cameraRig.shakeEnabled ? 14 : 0;
      const originX = cw * 0.5 - cs.focusX * scale + eng.shake.offsetX * shakeMult;
      const floorY = ch * 0.5 + worldH * scale * 0.48 + (cs.focusY - worldH * 0.5) * scale + eng.shake.offsetY * shakeMult;

      const toX = (wx: number) => originX + wx * scale;
      const toY = (wy: number) => floorY - wy * scale;

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#0c1620';
      ctx.fillRect(0, 0, cw, ch);

      const left = toX(bounds.minX);
      const right = toX(bounds.maxX);
      const top = toY(bounds.maxY);
      const bottom = toY(bounds.minY);

      ctx.fillStyle = '#101d28';
      ctx.fillRect(left, top, right - left, bottom - top);

      // Spatial hash grid
      if (liveRef.current.showGrid) {
        ctx.strokeStyle = 'rgba(158, 182, 203, 0.1)';
        ctx.lineWidth = 1;
        const cell = eng.spatial.cellSize;
        for (let x = Math.ceil(bounds.minX / cell) * cell; x <= bounds.maxX; x += cell) {
          const sx = toX(x);
          ctx.beginPath();
          ctx.moveTo(sx, top);
          ctx.lineTo(sx, bottom);
          ctx.stroke();
        }
        for (let y = 0; y <= bounds.maxY; y += cell) {
          const sy = toY(y);
          ctx.beginPath();
          ctx.moveTo(left, sy);
          ctx.lineTo(right, sy);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(158, 182, 203, 0.42)';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        for (let x = Math.ceil(bounds.minX); x <= Math.floor(bounds.maxX); x += 2) {
          ctx.fillText(`${x}m`, toX(x), bottom + 14);
        }
      }

      // Procedural Perlin Terrain + Snow Layer Cross-Section (along active plow Z or Z=0)
      if (eng.terrain.config.enabled) {
        let sliceZ = 0;
        for (const b of eng.bodies.values()) {
          if (b.tag === 'plow') {
            sliceZ = b.z ?? 0;
            break;
          }
        }
        const steps = 48;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(left, bottom);
        for (let i = 0; i <= steps; i++) {
          const wx = bounds.minX + (i / steps) * worldW;
          const gy = eng.terrain.sampleRawHeight(wx, sliceZ);
          ctx.lineTo(toX(wx), toY(gy));
        }
        ctx.lineTo(right, bottom);
        ctx.closePath();
        ctx.fillStyle = '#334454';
        ctx.fill();

        // Snow layer atop terrain rock
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const wx = bounds.minX + (i / steps) * worldW;
          const sy = eng.terrain.sampleSurfaceHeight(wx, sliceZ);
          if (i === 0) ctx.moveTo(toX(wx), toY(sy));
          else ctx.lineTo(toX(wx), toY(sy));
        }
        for (let i = steps; i >= 0; i--) {
          const wx = bounds.minX + (i / steps) * worldW;
          const gy = eng.terrain.sampleRawHeight(wx, sliceZ);
          ctx.lineTo(toX(wx), toY(gy));
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(232, 244, 255, 0.86)';
        ctx.fill();
        ctx.restore();
      }

      // Ground strip
      ctx.fillStyle = '#172736';
      ctx.fillRect(left, bottom, right - left, 8);
      ctx.strokeStyle = eng.mode === 'play' ? 'rgba(93, 211, 158, 0.65)' : 'rgba(232, 141, 42, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left, bottom);
      ctx.lineTo(right, bottom);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(158, 182, 203, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(left, top, right - left, bottom - top);

      // Trigger sensor zones
      if (liveRef.current.showGizmos) {
        const zones = eng.triggers.list();
        for (let i = 0; i < zones.length; i++) {
          const z = zones[i];
          const zx = toX(z.x);
          const zy = toY(z.y);
          const zr = z.radius * scale;
          const color =
            z.action === 'impulse_up'
              ? '93, 211, 158'
              : z.action === 'emit_burst'
              ? '232, 141, 42'
              : '94, 196, 242';
          ctx.save();
          ctx.fillStyle = z.enabled ? `rgba(${color}, 0.12)` : 'rgba(158,182,203,0.05)';
          ctx.strokeStyle = z.enabled ? `rgba(${color}, 0.65)` : 'rgba(158,182,203,0.28)';
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(zx, zy, zr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = `rgba(${color}, 0.9)`;
          ctx.fillText(z.label, zx, zy - zr - 5);
          ctx.restore();
        }
      }

      const worldMap = new Map<number, { x: number; y: number; rotY: number }>();
      for (const id of eng.bodies.keys()) {
        const wt = eng.sceneGraph.computeWorldTransform(eng.ecs, id);
        worldMap.set(id, { x: wt.x, y: wt.y, rotY: wt.rotY });
      }

      // Physics joints (zig-zag springs & solid distance rods)
      if (liveRef.current.showLinks) {
        const joints = eng.joints.list();
        for (let i = 0; i < joints.length; i++) {
          const j = joints[i];
          const a = worldMap.get(j.aId);
          const b = worldMap.get(j.bId);
          if (!a || !b) continue;
          const ax = toX(a.x);
          const ay = toY(a.y);
          const bx = toX(b.x);
          const by = toY(b.y);
          ctx.save();
          if (j.kind === 'spring') {
            ctx.strokeStyle = 'rgba(247, 200, 131, 0.85)';
            ctx.lineWidth = 1.6;
            const segs = 9;
            const dx = bx - ax;
            const dy = by - ay;
            const len = Math.max(1, Math.hypot(dx, dy));
            const nx = -dy / len;
            const ny = dx / len;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            for (let s = 1; s < segs; s++) {
              const t = s / segs;
              const off = s % 2 === 0 ? 5.5 : -5.5;
              ctx.lineTo(ax + dx * t + nx * off, ay + dy * t + ny * off);
            }
            ctx.lineTo(bx, by);
            ctx.stroke();
          } else {
            ctx.strokeStyle = 'rgba(238, 244, 249, 0.72)';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
          ctx.restore();
        }

        // SceneGraph hierarchy links
        ctx.save();
        ctx.strokeStyle = 'rgba(94, 196, 242, 0.65)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        for (const [id] of eng.bodies.entries()) {
          const parentId = eng.sceneGraph.getParent(id);
          if (parentId === null) continue;
          const pPos = worldMap.get(parentId);
          const cPos = worldMap.get(id);
          if (!pPos || !cPos) continue;
          ctx.beginPath();
          ctx.moveTo(toX(pPos.x), toY(pPos.y));
          ctx.lineTo(toX(cPos.x), toY(cPos.y));
          ctx.stroke();
        }
        ctx.restore();
      }

      // Raycast beam preview
      if (eng.lastRaycast && liveRef.current.showGizmos) {
        const rc = eng.lastRaycast;
        const len = Math.hypot(rc.dirX, rc.dirY) || 1;
        const ex = rc.hit ? rc.hit.hitX : rc.ox + (rc.dirX / len) * rc.maxDist;
        const ey = rc.hit ? rc.hit.hitY : rc.oy + (rc.dirY / len) * rc.maxDist;
        ctx.save();
        ctx.strokeStyle = rc.hit ? '#5dd39e' : '#f59d7a';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(toX(rc.ox), toY(rc.oy));
        ctx.lineTo(toX(ex), toY(ey));
        ctx.stroke();
        ctx.setLineDash([]);
        if (rc.hit) {
          ctx.fillStyle = '#5dd39e';
          ctx.beginPath();
          ctx.arc(toX(ex), toY(ey), 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Contact shadows
      for (const b of eng.bodies.values()) {
        const wt = worldMap.get(b.id);
        if (!wt) continue;
        const groundY = eng.terrain.config.enabled
          ? eng.terrain.sampleSurfaceHeight(wt.x, b.z ?? 0)
          : 0;
        const height = Math.max(0, wt.y - b.radius - groundY);
        const alpha = Math.max(0.06, 0.36 - height * 0.055);
        const sr = b.radius * scale * (0.85 + Math.min(0.4, height * 0.08));
        ctx.fillStyle = `rgba(4, 9, 14, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(toX(wt.x), toY(groundY) + 1, sr, Math.max(3, sr * 0.16), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Entities
      const flat = eng.sceneGraph.flatten();
      for (let i = 0; i < flat.length; i++) {
        const b = eng.bodies.get(flat[i].id);
        if (!b) continue;
        const wt = worldMap.get(b.id)!;
        const sx = toX(wt.x);
        const sy = toY(wt.y);
        const pr = b.radius * scale;
        const isPrimarySel = liveRef.current.selectedId === b.id;
        const isMultiSel = !isPrimarySel && Boolean(liveRef.current.selectedIds?.includes(b.id));
        const isSel = isPrimarySel || isMultiSel;

        if (isSel) {
          ctx.strokeStyle = isPrimarySel ? '#f7c883' : '#5ec4f2';
          ctx.lineWidth = isPrimarySel ? 2 : 1.6;
          ctx.beginPath();
          ctx.arc(sx, sy, pr + 7, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (!b.isStatic && eng.sceneGraph.getParent(b.id) === null) {
          const vx = b.vx ?? 0;
          const vy = b.vy ?? 0;
          if (Math.hypot(vx, vy) > 0.35) {
            ctx.strokeStyle = 'rgba(93, 211, 158, 0.72)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + vx * 9, sy - vy * 9);
            ctx.stroke();
          }
        }

        ctx.save();
        ctx.translate(sx, sy);
        const sqAmt = b.squash.amount;
        if (sqAmt > 0.005) {
          ctx.rotate(-b.squash.angle);
          ctx.scale(1 - sqAmt * 0.65, 1 + sqAmt * 0.65);
          ctx.rotate(b.squash.angle);
        }
        ctx.rotate(-wt.rotY);

        ctx.fillStyle = b.color;
        ctx.strokeStyle = isSel ? '#eef4f9' : 'rgba(12, 22, 32, 0.65)';
        ctx.lineWidth = 1.6;

        if (b.shape === 'box') {
          const side = pr * 1.7;
          ctx.beginPath();
          ctx.roundRect(-side / 2, -side / 2, side, side, 4);
          ctx.fill();
          ctx.stroke();
        } else if (b.shape === 'capsule') {
          const cwCap = pr * 1.3;
          const chCap = pr * 1.9;
          ctx.beginPath();
          ctx.roundRect(-cwCap / 2, -chCap / 2, cwCap, chCap, cwCap / 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, pr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(15, 27, 36, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(pr * 0.72, 0);
        ctx.stroke();
        ctx.restore();

        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isSel ? '#f7c883' : 'rgba(238, 244, 249, 0.85)';
        ctx.fillText(b.name, sx, sy - pr - 10);
        ctx.fillStyle = 'rgba(158, 182, 203, 0.68)';
        ctx.fillText(b.isStatic ? 'static' : b.fsm.state, sx, sy + pr + 13);
      }

      // Deterministic particles
      for (let i = 0; i < eng.particles.items.length; i++) {
        const p = eng.particles.items[i];
        const alpha = Math.max(0, 1 - p.age / p.life);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(toX(p.x), toY(p.y), Math.max(1.8, p.size * scale * alpha), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Top-down XZ Pass Mini-Map when Terrain or Spline Road is enabled
      if ((eng.terrain.config.enabled || eng.road.config.enabled) && cw > 260 && ch > 200) {
        const mmSize = Math.min(150, cw * 0.28);
        const mx = cw - mmSize - 14;
        const my = 14;
        const tW = eng.terrain.config.enabled ? eng.terrain.config.width : 12;
        const tD = eng.terrain.config.enabled ? eng.terrain.config.depth : 12;
        const toMx = (wx: number) => mx + ((wx + tW * 0.5) / tW) * mmSize;
        const toMz = (wz: number) => my + ((wz + tD * 0.5) / tD) * mmSize;

        ctx.save();
        ctx.fillStyle = 'rgba(12, 22, 32, 0.88)';
        ctx.strokeStyle = 'rgba(94, 196, 242, 0.35)';
        ctx.lineWidth = 1;
        ctx.fillRect(mx, my, mmSize, mmSize);
        ctx.strokeRect(mx, my, mmSize, mmSize);

        // Snow thickness tint cells
        if (eng.terrain.config.enabled) {
          const dim = eng.terrain.gridDim;
          const step = Math.max(2, Math.floor(dim / 24));
          const cellPx = (mmSize / eng.terrain.config.resolution) * step;
          for (let iz = 0; iz < dim; iz += step) {
            for (let ix = 0; ix < dim; ix += step) {
              const snow = eng.terrain.snowGrid[iz * dim + ix];
              if (snow > 0.03) {
                const a = Math.min(0.65, snow * 1.1);
                ctx.fillStyle = `rgba(226, 241, 255, ${a.toFixed(2)})`;
                ctx.fillRect(
                  mx + (ix / eng.terrain.config.resolution) * mmSize,
                  my + (iz / eng.terrain.config.resolution) * mmSize,
                  cellPx + 0.5,
                  cellPx + 0.5
                );
              }
            }
          }
        }

        // Spline Road Polyline
        if (eng.road.config.enabled && eng.road.samples.length > 1) {
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = Math.max(4, (eng.road.config.roadWidth / tW) * mmSize);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          for (let i = 0; i < eng.road.samples.length; i++) {
            const s = eng.road.samples[i];
            if (i === 0) ctx.moveTo(toMx(s.x), toMz(s.z));
            else ctx.lineTo(toMx(s.x), toMz(s.z));
          }
          ctx.stroke();

          ctx.strokeStyle = 'rgba(242, 184, 75, 0.85)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);

          for (const d of eng.road.drifts) {
            ctx.fillStyle = d.cleared ? '#5dd39e' : '#f8fafc';
            ctx.beginPath();
            ctx.arc(toMx(d.x), toMz(d.z), d.cleared ? 2 : 3.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Entities on X-Z plane
        for (const b of eng.bodies.values()) {
          const bx = toMx(b.x);
          const bz = toMz(b.z ?? 0);
          ctx.fillStyle = b.tag === 'plow' ? '#e88d2a' : b.color;
          ctx.beginPath();
          ctx.arc(bx, bz, b.tag === 'plow' ? 4 : 2.5, 0, Math.PI * 2);
          ctx.fill();
          if (b.tag === 'plow') {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(bx, bz);
            ctx.lineTo(bx + Math.sin(b.angle) * 7, bz + Math.cos(b.angle) * 7);
            ctx.stroke();
          }
        }

        ctx.fillStyle = 'rgba(158, 182, 203, 0.8)';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('PASS TOP-DOWN (XZ)', mx + 5, my + 11);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [engineRef, liveRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const eng = engineRef.current;
    if (!canvas || !eng) return;
    const { rect, scale, originX, floorY } = getProjection(canvas, eng);
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const wx = (px - originX) / scale;
    const wy = (floorY - py) / scale;

    let hitId: number | null = null;
    let bestDist = Infinity;
    for (const b of eng.bodies.values()) {
      const wt = eng.sceneGraph.computeWorldTransform(eng.ecs, b.id);
      const d = Math.hypot(wx - wt.x, wy - wt.y);
      if (d <= b.radius + 0.28 && d < bestDist) {
        bestDist = d;
        hitId = b.id;
      }
    }

    if (hitId !== null) {
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      onSelect(hitId, additive);
      const b = eng.bodies.get(hitId)!;
      const isRoot = eng.sceneGraph.getParent(hitId) === null;
      if (isRoot && !additive) {
        canvas.setPointerCapture(e.pointerId);
        const selIds = liveRef.current.selectedIds ?? [];
        const peers = selIds.includes(hitId)
          ? selIds
              .filter((pid) => pid !== hitId && eng.sceneGraph.getParent(pid) === null)
              .map((pid) => {
                const pb = eng.bodies.get(pid);
                return pb ? { id: pid, startX: pb.x, startY: pb.y } : null;
              })
              .filter((x): x is { id: number; startX: number; startY: number } => x !== null)
          : [];
        dragRef.current = {
          entityId: hitId,
          offsetX: b.x - wx,
          offsetY: b.y - wy,
          snapshotTaken: false,
          peers,
          leadStartX: b.x,
          leadStartY: b.y,
        };
      }
      onMutate(hitId);
    } else if (e.shiftKey) {
      onBeforeDragEdit();
      const sc = spawnConfigRef.current;
      const bounds = eng.worldBounds;
      const snap = liveRef.current.gridSnap ?? 0;
      const snapVal = (v: number) => (snap > 0 ? Math.round(v / snap) * snap : v);
      const newId = eng.spawnEntity({
        materialId: sc.materialId,
        shape: sc.shape,
        isStatic: sc.isStatic,
        x: Math.max(bounds.minX + 0.4, Math.min(bounds.maxX - 0.4, snapVal(wx))),
        y: Math.max(bounds.minY + 0.4, Math.min(bounds.maxY - 0.4, snapVal(wy))),
      });
      onSelect(newId, false);
      onMutate(newId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    const eng = engineRef.current;
    if (!drag || !canvas || !eng) return;
    const b = eng.bodies.get(drag.entityId);
    if (!b) return;
    if (!drag.snapshotTaken) {
      onBeforeDragEdit();
      drag.snapshotTaken = true;
    }
    const { rect, scale, originX, floorY } = getProjection(canvas, eng);
    const wx = (e.clientX - rect.left - originX) / scale;
    const wy = (floorY - (e.clientY - rect.top)) / scale;
    const bounds = eng.worldBounds;
    const snap = liveRef.current.gridSnap ?? 0;
    const snapVal = (v: number) => (snap > 0 ? Math.round(v / snap) * snap : v);
    const nextX = Math.max(bounds.minX + b.radius, Math.min(bounds.maxX - b.radius, snapVal(wx + drag.offsetX)));
    const nextY = Math.max(bounds.minY + b.radius, Math.min(bounds.maxY - b.radius, snapVal(wy + drag.offsetY)));
    const dx = nextX - drag.leadStartX;
    const dy = nextY - drag.leadStartY;

    b.x = nextX;
    b.y = nextY;
    b.vx = 0;
    b.vy = 0;
    eng.ecs.setComponent(b.id, 'transform', { x: b.x, y: b.y, z: b.z ?? 0, rotY: b.angle, scale: 1 });

    for (const peer of drag.peers) {
      const pb = eng.bodies.get(peer.id);
      if (!pb) continue;
      pb.x = Math.max(bounds.minX + pb.radius, Math.min(bounds.maxX - pb.radius, snapVal(peer.startX + dx)));
      pb.y = Math.max(bounds.minY + pb.radius, Math.min(bounds.maxY - pb.radius, snapVal(peer.startY + dy)));
      pb.vx = 0;
      pb.vy = 0;
      eng.ecs.setComponent(pb.id, 'transform', { x: pb.x, y: pb.y, z: pb.z ?? 0, rotY: pb.angle, scale: 1 });
    }
    onMutate(b.id);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      canvasRef.current?.releasePointerCapture(e.pointerId);
      dragRef.current = null;
    }
  };

  return (
    <div ref={containerRef} className="w-full h-full relative">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        data-testid="engine-canvas-2d"
        className="w-full h-full block cursor-crosshair touch-none"
      />
    </div>
  );
};
