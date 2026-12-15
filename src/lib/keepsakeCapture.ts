import { stableWriteUuid } from '@/lib/writeSafety';
import type { SegmentProgress } from '@/lib/sticker/segment';

/** Which one-time notice a cut-out needs: sending the photo to the server, or downloading the model. */
export type KeepsakeConsentKind = 'server' | 'local';

/** Remembers that the person agreed to the one-time notice, one key per kind. */
const CONSENT_KEYS: Record<KeepsakeConsentKind, string> = {
  server: 'eol-keepsake-upload-ok',
  local: 'eol-keepsake-model-ok',
};

export function hasKeepsakeConsent(kind: KeepsakeConsentKind = 'local'): boolean {
  try {
    return localStorage.getItem(CONSENT_KEYS[kind]) === '1';
  } catch {
    return false;
  }
}

export function rememberKeepsakeConsent(kind: KeepsakeConsentKind = 'local') {
  try {
    localStorage.setItem(CONSENT_KEYS[kind], '1');
  } catch {
    /* private mode: ask again next time */
  }
}

/** Opt-in "auto cut-out": a single attached photo is cut out without tapping (server only). Off by default. */
const AUTO_KEY = 'eol-keepsake-auto';

export function getAutoKeepsake(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAutoKeepsake(on: boolean) {
  try {
    if (on) localStorage.setItem(AUTO_KEY, '1');
    else localStorage.removeItem(AUTO_KEY);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

function readBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Deterministic moment id for a keepsake: the same photo, kept again by the
 * same person, is the same row (a retry or a double tap never adds a second
 * one). The user id is part of the key, so two people never collide.
 */
export async function keepsakeMomentId(userId: string, source: Blob): Promise<string> {
  // Copy into a fresh Uint8Array: some runtimes (Node 20 under jsdom) reject an
  // ArrayBuffer that came from another realm.
  const bytes = new Uint8Array(await readBytes(source)).slice();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return stableWriteUuid('keepsake', userId, hex);
}

/** i18n key for the progress line of a running cut-out. */
export function keepsakeProgressKey(p: SegmentProgress | null): string {
  if (!p) return 'recap.keepReading';
  if (p.phase === 'loading-library') return 'recap.keepLibrary';
  if (p.phase === 'downloading-model') return 'recap.keepDownload';
  if (p.phase === 'uploading') return 'recap.keepUploading';
  if (p.phase === 'waking-server') return 'recap.keepWaking';
  return 'recap.keepCutting';
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** The bytes of a `data:` URL as a Blob (the draft photo is held as a data URL). No network involved. */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!m) return null;
  try {
    const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
  } catch {
    return null;
  }
}

export type KeepsakeNote = 'no-object' | 'scene' | 'failed' | 'server-down' | 'phone';

/** i18n key for the note shown when the photo stays a normal photo. */
export const KEEPSAKE_NOTE_KEYS: Record<KeepsakeNote, string> = {
  'no-object': 'recap.keepNoObject',
  scene: 'recap.keepScene',
  failed: 'recap.keepFailed',
  'server-down': 'recap.keepServerDown',
  phone: 'recap.keepPhoneNA',
};
