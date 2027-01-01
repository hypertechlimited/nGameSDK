/**
 * AlpenCore glTF / GLB Asset Library.
 * Stores imported 3D model binaries in memory for instant PBR rendering inside
 * Viewport3D, persists binaries across sessions via IndexedDB, and exposes
 * lightweight metadata to Hierarchy & Inspector panels.
 */
import {
  idbClearModels,
  idbDeleteModel,
  idbListModels,
  idbPutModel,
} from './idbStore';

export interface ModelAssetMeta {
  id: string;
  name: string;
  format: 'glb' | 'gltf';
  sizeBytes: number;
  addedAt: number;
  meshCount?: number;
  triangleCount?: number;
}

export class ModelAssetLibrary {
  private metas = new Map<string, ModelAssetMeta>();
  private buffers = new Map<string, ArrayBuffer>();
  private listeners = new Set<() => void>();
  private seq = 1;
  private hydrated = false;

  get count(): number {
    return this.metas.size;
  }

  list(): ModelAssetMeta[] {
    return Array.from(this.metas.values()).sort((a, b) => b.addedAt - a.addedAt);
  }

  getMeta(id: string): ModelAssetMeta | undefined {
    return this.metas.get(id);
  }

  getBuffer(id: string): ArrayBuffer | undefined {
    return this.buffers.get(id);
  }

  async hydrateFromStorage(): Promise<ModelAssetMeta[]> {
    if (this.hydrated) return this.list();
    this.hydrated = true;
    const records = await idbListModels();
    let changed = false;
    for (const rec of records) {
      if (!this.metas.has(rec.id)) {
        this.metas.set(rec.id, {
          id: rec.id,
          name: rec.name,
          format: rec.format,
          sizeBytes: rec.sizeBytes,
          addedAt: rec.addedAt,
          meshCount: rec.meshCount,
          triangleCount: rec.triangleCount,
        });
        this.buffers.set(rec.id, rec.buffer);
        changed = true;
      }
    }
    if (changed) this.emit();
    return this.list();
  }

  register(name: string, buffer: ArrayBuffer): ModelAssetMeta {
    const ext = name.toLowerCase().endsWith('.gltf') ? 'gltf' : 'glb';
    const cleanName = name.trim().replace(/[^\w.\- ]/g, '').slice(0, 48) || `model_${this.seq}.${ext}`;
    const id = `mdl_${Date.now().toString(36)}_${this.seq++}`;
    const meta: ModelAssetMeta = {
      id,
      name: cleanName,
      format: ext,
      sizeBytes: buffer.byteLength,
      addedAt: Date.now(),
    };
    this.metas.set(id, meta);
    this.buffers.set(id, buffer);
    this.emit();
    void idbPutModel({ ...meta, buffer });
    return { ...meta };
  }

  updateStats(id: string, meshCount: number, triangleCount: number): void {
    const meta = this.metas.get(id);
    if (!meta) return;
    meta.meshCount = meshCount;
    meta.triangleCount = triangleCount;
    this.emit();
    const buffer = this.buffers.get(id);
    if (buffer) {
      void idbPutModel({ ...meta, buffer });
    }
  }

  remove(id: string): boolean {
    const existed = this.metas.delete(id);
    this.buffers.delete(id);
    if (existed) {
      this.emit();
      void idbDeleteModel(id);
    }
    return existed;
  }

  clear(): void {
    this.metas.clear();
    this.buffers.clear();
    this.emit();
    void idbClearModels();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}
