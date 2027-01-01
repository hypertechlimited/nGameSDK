/**
 * Local Project Slot Store (AlpenCore Engine).
 * Persists named projects and an autosave slot safely in localStorage with
 * asynchronous IndexedDB backup and surfaced quota diagnostics.
 */
import type { EngineProjectSnapshot } from './engineRuntime';
import { idbDeleteProjectSlot, idbListProjectSlots, idbPutProjectSlot } from './idbStore';

const STORE_KEY = 'alpencore_engine_projects_v1';
const AUTOSAVE_ID = '__autosave__';
const MAX_SLOTS = 24;

export interface SavedProjectSlot {
  id: string;
  name: string;
  updatedAt: string;
  isAutosave: boolean;
  snapshot: EngineProjectSnapshot;
}

interface StoredEnvelope {
  version: 1;
  slots: SavedProjectSlot[];
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    return null;
  } catch {
    return null;
  }
}

function readEnvelope(): StoredEnvelope {
  const storage = getStorage();
  if (!storage) return { version: 1, slots: [] };
  try {
    const raw = storage.getItem(STORE_KEY);
    if (!raw) return { version: 1, slots: [] };
    const parsed = JSON.parse(raw) as Partial<StoredEnvelope>;
    if (!Array.isArray(parsed.slots)) return { version: 1, slots: [] };
    return {
      version: 1,
      slots: parsed.slots.filter(
        (s): s is SavedProjectSlot =>
          Boolean(s && typeof s.id === 'string' && typeof s.name === 'string' && s.snapshot)
      ),
    };
  } catch {
    return { version: 1, slots: [] };
  }
}

function writeEnvelope(env: StoredEnvelope): { ok: true } | { ok: false; error: string } {
  const storage = getStorage();
  if (!storage) return { ok: false, error: 'Local storage is unavailable in this environment.' };
  try {
    storage.setItem(STORE_KEY, JSON.stringify(env));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Storage quota exceeded; delete an old slot and retry.' };
  }
}

export function listProjectSlots(): SavedProjectSlot[] {
  const env = readEnvelope();
  return [...env.slots].sort((a, b) => {
    if (a.isAutosave !== b.isAutosave) return a.isAutosave ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function saveProjectSlot(
  name: string,
  snapshot: EngineProjectSnapshot,
  slotId?: string
): { ok: true; slot: SavedProjectSlot } | { ok: false; error: string } {
  const cleanName = name.trim() || 'Untitled Project';
  const env = readEnvelope();
  const id = slotId || `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const slot: SavedProjectSlot = {
    id,
    name: cleanName,
    updatedAt: new Date().toISOString(),
    isAutosave: id === AUTOSAVE_ID,
    snapshot,
  };

  const existingIdx = env.slots.findIndex((s) => s.id === id);
  if (existingIdx >= 0) {
    env.slots[existingIdx] = slot;
  } else {
    env.slots.push(slot);
  }

  // Enforce bounded slot cap while keeping autosave intact
  if (env.slots.length > MAX_SLOTS) {
    const autosave = env.slots.filter((s) => s.isAutosave);
    const named = env.slots
      .filter((s) => !s.isAutosave)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_SLOTS - autosave.length);
    env.slots = [...autosave, ...named];
  }

  const res = writeEnvelope(env);
  if (res.ok) {
    void idbPutProjectSlot(slot);
  }
  if (!res.ok) return res;
  return { ok: true, slot };
}

export function autosaveProject(
  snapshot: EngineProjectSnapshot
): { ok: true; slot: SavedProjectSlot } | { ok: false; error: string } {
  return saveProjectSlot('Autosave', snapshot, AUTOSAVE_ID);
}

export function loadProjectSlot(slotId: string): SavedProjectSlot | null {
  const env = readEnvelope();
  return env.slots.find((s) => s.id === slotId) ?? null;
}

export function deleteProjectSlot(slotId: string): boolean {
  const env = readEnvelope();
  const next = env.slots.filter((s) => s.id !== slotId);
  if (next.length === env.slots.length) return false;
  env.slots = next;
  writeEnvelope(env);
  void idbDeleteProjectSlot(slotId);
  return true;
}

export const AUTOSAVE_SLOT_ID = AUTOSAVE_ID;

export async function hydrateProjectSlotsFromIdb(): Promise<SavedProjectSlot[]> {
  const idbSlots = await idbListProjectSlots();
  if (idbSlots.length === 0) return listProjectSlots();
  const env = readEnvelope();
  const byId = new Map<string, SavedProjectSlot>(env.slots.map((s) => [s.id, s]));
  let changed = false;
  for (const raw of idbSlots) {
    const snap = raw.snapshot as Partial<EngineProjectSnapshot> | null;
    if (!snap || (snap.version !== 1 && snap.version !== 2) || !snap.scene) continue;
    const existing = byId.get(raw.id);
    if (!existing || raw.updatedAt > existing.updatedAt) {
      byId.set(raw.id, {
        id: raw.id,
        name: raw.name,
        updatedAt: raw.updatedAt,
        isAutosave: Boolean(raw.isAutosave),
        snapshot: snap as EngineProjectSnapshot,
      });
      changed = true;
    }
  }
  if (changed) {
    env.slots = Array.from(byId.values()).slice(0, MAX_SLOTS);
    writeEnvelope(env);
  }
  return listProjectSlots();
}
