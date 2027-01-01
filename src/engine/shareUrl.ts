/**
 * Shareable URL Hash Encoder/Decoder (AlpenCore Engine).
 * Encodes EngineProjectSnapshot JSON into a compact URL-safe base64 hash
 * (with optional CompressionStream deflate-raw support) and validates
 * decoded snapshots before importing them.
 */
import type { EngineProjectSnapshot } from './engineRuntime';

const HASH_PREFIX = 'alpencore=';
const ZIP_HASH_PREFIX = 'alpencorez=';
const MAX_ENCODED_CHARS = 48_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBase64Url(str: string): string {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

function base64UrlToUtf8(b64: string): string {
  return new TextDecoder().decode(base64UrlToBytes(b64));
}

export function validateProjectSnapshot(raw: unknown): EngineProjectSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<EngineProjectSnapshot>;
  if (obj.version !== 1 && obj.version !== 2) return null;
  if (!obj.scene || typeof obj.scene !== 'object') return null;
  const entities = (obj.scene as { entities?: unknown }).entities;
  if (!Array.isArray(entities) || entities.length > 500) return null;
  if (typeof obj.seed === 'number' && !Number.isFinite(obj.seed)) return null;
  if (typeof obj.gravity === 'number' && (!Number.isFinite(obj.gravity) || Math.abs(obj.gravity) > 100)) {
    return null;
  }
  if (obj.joints && (!Array.isArray(obj.joints) || obj.joints.length > 250)) return null;
  if (obj.triggers && (!Array.isArray(obj.triggers) || obj.triggers.length > 100)) return null;
  if (obj.rules && (!Array.isArray(obj.rules) || obj.rules.length > 200)) return null;
  return obj as EngineProjectSnapshot;
}

export function encodeProjectToHash(
  snapshot: EngineProjectSnapshot
): { ok: true; hash: string; bytes: number } | { ok: false; error: string } {
  try {
    const json = JSON.stringify(snapshot);
    const encoded = utf8ToBase64Url(json);
    if (encoded.length > MAX_ENCODED_CHARS) {
      return {
        ok: false,
        error: `Scene is too large for URL sharing (${encoded.length} chars). Export JSON or HTML instead.`,
      };
    }
    return {
      ok: true,
      hash: `#${HASH_PREFIX}${encoded}`,
      bytes: encoded.length,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to encode project snapshot.',
    };
  }
}

export async function encodeProjectToHashAsync(
  snapshot: EngineProjectSnapshot
): Promise<{ ok: true; hash: string; bytes: number } | { ok: false; error: string }> {
  if (typeof CompressionStream === 'undefined') {
    return encodeProjectToHash(snapshot);
  }
  try {
    const json = JSON.stringify(snapshot);
    const inputStream = new Blob([new TextEncoder().encode(json)]).stream();
    const compressedStream = inputStream.pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await new Response(compressedStream).arrayBuffer();
    const encoded = bytesToBase64Url(new Uint8Array(buf));
    if (encoded.length > MAX_ENCODED_CHARS) {
      return {
        ok: false,
        error: `Compressed scene exceeds URL limit (${encoded.length} chars). Export JSON or HTML instead.`,
      };
    }
    return {
      ok: true,
      hash: `#${ZIP_HASH_PREFIX}${encoded}`,
      bytes: encoded.length,
    };
  } catch {
    return encodeProjectToHash(snapshot);
  }
}

function stripPlayHashPrefix(hash: string): string {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (cleaned.startsWith('play=1&')) return cleaned.slice('play=1&'.length);
  if (cleaned.startsWith('play=true&')) return cleaned.slice('play=true&'.length);
  return cleaned;
}

export function isPlayModeRequested(search?: string, hash?: string): boolean {
  const s = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const h = hash ?? (typeof window !== 'undefined' ? window.location.hash : '');
  if (/[?&]play=(1|true)\b/i.test(s)) return true;
  if (/^#?(play=(1|true))(?:&|$)/i.test(h)) return true;
  return false;
}

export function decodeProjectFromHash(hash: string): EngineProjectSnapshot | null {
  const cleaned = stripPlayHashPrefix(hash);
  if (!cleaned.startsWith(HASH_PREFIX)) return null;
  const encoded = cleaned.slice(HASH_PREFIX.length);
  if (!encoded || encoded.length > MAX_ENCODED_CHARS) return null;
  try {
    const raw = JSON.parse(base64UrlToUtf8(encoded)) as unknown;
    return validateProjectSnapshot(raw);
  } catch {
    return null;
  }
}

export async function decodeProjectFromHashAsync(hash: string): Promise<EngineProjectSnapshot | null> {
  const cleaned = stripPlayHashPrefix(hash);
  if (cleaned.startsWith(HASH_PREFIX)) {
    return decodeProjectFromHash(cleaned);
  }
  if (!cleaned.startsWith(ZIP_HASH_PREFIX) || typeof DecompressionStream === 'undefined') {
    return null;
  }
  const encoded = cleaned.slice(ZIP_HASH_PREFIX.length);
  if (!encoded || encoded.length > MAX_ENCODED_CHARS) return null;
  try {
    const rawBytes = base64UrlToBytes(encoded);
    const copy = new Uint8Array(rawBytes.length);
    copy.set(rawBytes);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const text = await new Response(stream).text();
    return validateProjectSnapshot(JSON.parse(text));
  } catch {
    return null;
  }
}

export function buildShareableUrl(
  snapshot: EngineProjectSnapshot,
  baseUrl?: string
): { ok: true; url: string; bytes: number } | { ok: false; error: string } {
  const enc = encodeProjectToHash(snapshot);
  if (!enc.ok) return enc;
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : 'https://alpencore.local/');
  const withoutHash = origin.split('#')[0];
  return { ok: true, url: `${withoutHash}${enc.hash}`, bytes: enc.bytes };
}

export async function buildPlayableShareUrl(
  snapshot: EngineProjectSnapshot,
  baseUrl?: string
): Promise<{ ok: true; url: string; bytes: number } | { ok: false; error: string }> {
  const compressed = await encodeProjectToHashAsync(snapshot);
  const enc = compressed.ok ? compressed : encodeProjectToHash(snapshot);
  if (!enc.ok) return enc;
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://alpencore.local/');
  const withoutHash = origin.split('#')[0].split('?')[0];
  return { ok: true, url: `${withoutHash}?play=1${enc.hash}`, bytes: enc.bytes };
}
