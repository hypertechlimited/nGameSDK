/**
 * Physical & Acoustic Material Library (AlpenCore SDK).
 * Couples rigid-body physics properties (restitution, friction, density, drag)
 * with procedural Web Audio foley profiles so every game entity inherits
 * realistic physical response and differentiated sound by default.
 */

export type PhysicalMaterialId = 'rubber' | 'metal' | 'wood' | 'stone' | 'snow' | 'energy';

export interface AudioFoleyProfile {
  /** Fundamental resonant frequency (Hz) on impact. */
  baseFreqHz: number;
  /** Second harmonic multiplier for tonal character (e.g. 2.4 = metallic clink). */
  harmonicRatio: number;
  /** Waveform driving the tonal body of the impact. */
  waveform: 'sine' | 'triangle' | 'sawtooth' | 'square';
  /** Mix of filtered noise burst (0 = pure tone, 1 = pure noise/crunch). */
  noiseMix: number;
  /** Bandpass filter center frequency for noise component (Hz). */
  noiseFreqHz: number;
  /** Bandpass Q factor (higher = ringier resonance). */
  noiseQ: number;
  /** Envelope decay duration (seconds). */
  decaySec: number;
}

export interface PhysicalMaterial {
  id: PhysicalMaterialId;
  label: string;
  restitution: number; // 0..1 bounciness
  friction: number; // 0..1 tangential velocity damping on contact
  density: number; // relative mass per unit area/volume
  linearDrag: number; // per-tick damping multiplier denominator (s^-1)
  color: string; // default visual swatch
  audio: AudioFoleyProfile;
}

export const PHYSICAL_MATERIALS: Record<PhysicalMaterialId, PhysicalMaterial> = {
  rubber: {
    id: 'rubber',
    label: 'Rubber',
    restitution: 0.88,
    friction: 0.32,
    density: 0.95,
    linearDrag: 0.14,
    color: '#e88d2a',
    audio: {
      baseFreqHz: 155,
      harmonicRatio: 1.5,
      waveform: 'sine',
      noiseMix: 0.18,
      noiseFreqHz: 620,
      noiseQ: 1.1,
      decaySec: 0.16,
    },
  },
  metal: {
    id: 'metal',
    label: 'Steel',
    restitution: 0.62,
    friction: 0.18,
    density: 2.35,
    linearDrag: 0.08,
    color: '#5ec4f2',
    audio: {
      baseFreqHz: 520,
      harmonicRatio: 2.76,
      waveform: 'triangle',
      noiseMix: 0.25,
      noiseFreqHz: 2400,
      noiseQ: 4.5,
      decaySec: 0.28,
    },
  },
  wood: {
    id: 'wood',
    label: 'Timber',
    restitution: 0.54,
    friction: 0.42,
    density: 0.72,
    linearDrag: 0.2,
    color: '#d99b52',
    audio: {
      baseFreqHz: 260,
      harmonicRatio: 1.92,
      waveform: 'triangle',
      noiseMix: 0.38,
      noiseFreqHz: 920,
      noiseQ: 2.8,
      decaySec: 0.11,
    },
  },
  stone: {
    id: 'stone',
    label: 'Granite',
    restitution: 0.38,
    friction: 0.56,
    density: 2.6,
    linearDrag: 0.16,
    color: '#9eb6cb',
    audio: {
      baseFreqHz: 112,
      harmonicRatio: 2.15,
      waveform: 'sine',
      noiseMix: 0.62,
      noiseFreqHz: 780,
      noiseQ: 1.6,
      decaySec: 0.14,
    },
  },
  snow: {
    id: 'snow',
    label: 'Packed Snow',
    restitution: 0.18,
    friction: 0.74,
    density: 0.48,
    linearDrag: 0.42,
    color: '#dcebf7',
    audio: {
      baseFreqHz: 95,
      harmonicRatio: 1.2,
      waveform: 'sine',
      noiseMix: 0.92,
      noiseFreqHz: 1350,
      noiseQ: 0.9,
      decaySec: 0.18,
    },
  },
  energy: {
    id: 'energy',
    label: 'Pulse Core',
    restitution: 0.96,
    friction: 0.08,
    density: 0.8,
    linearDrag: 0.04,
    color: '#5dd39e',
    audio: {
      baseFreqHz: 660,
      harmonicRatio: 1.5,
      waveform: 'sine',
      noiseMix: 0.08,
      noiseFreqHz: 3100,
      noiseQ: 3.0,
      decaySec: 0.24,
    },
  },
};

export const PHYSICAL_MATERIAL_LIST: PhysicalMaterial[] = [
  PHYSICAL_MATERIALS.rubber,
  PHYSICAL_MATERIALS.metal,
  PHYSICAL_MATERIALS.wood,
  PHYSICAL_MATERIALS.stone,
  PHYSICAL_MATERIALS.snow,
  PHYSICAL_MATERIALS.energy,
];

export function isPhysicalMaterialId(value: unknown): value is PhysicalMaterialId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PHYSICAL_MATERIALS, value);
}

export function getMaterial(id?: PhysicalMaterialId | string): PhysicalMaterial {
  if (id && isPhysicalMaterialId(id)) {
    return PHYSICAL_MATERIALS[id];
  }
  return PHYSICAL_MATERIALS.rubber;
}

/**
 * Computes physically combined restitution and friction for two colliding materials.
 * Uses geometric mean for friction and minimum bounce so heavy stone absorbs rubber cleanly.
 */
export function combineMaterials(
  a: PhysicalMaterial,
  b: PhysicalMaterial
): { restitution: number; friction: number } {
  return {
    restitution: Math.max(0, Math.min(0.98, Math.min(a.restitution, b.restitution) * 0.65 + (a.restitution + b.restitution) * 0.175)),
    friction: Math.max(0, Math.min(1, Math.sqrt(a.friction * b.friction))),
  };
}

/** Computes realistic inverse mass from circle radius and material density. */
export function computeInvMass(radius: number, density: number, staticBody = false): number {
  if (staticBody) return 0;
  const safeR = Math.max(0.5, Number.isFinite(radius) ? radius : 1);
  const safeD = Math.max(0.1, Number.isFinite(density) ? density : 1);
  const mass = (safeR * safeR * safeD) / 140;
  return 1 / Math.max(0.25, mass);
}
