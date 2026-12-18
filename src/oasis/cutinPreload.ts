// Oasis 3D v6.2 Cut-in preload + decode cache.
// The v6 bug where cutin-boo showed as a dark box happened because the <img> was
// created and mounted at the exact moment the Cut-in appeared, before the WebP was
// fetched/decoded. We now preload AND await HTMLImageElement.decode() for every
// animated Cut-in ahead of gameplay, then re-use the exact decoded element.
import { CUTIN_ART_URLS } from './cards.js';

export type CutInArtKind = 'cheer' | 'boo' | 'crazy';
export const CUTIN_ART_KINDS: readonly CutInArtKind[] = ['cheer', 'boo', 'crazy'] as const;

interface Entry {
  img: HTMLImageElement | null;
  promise: Promise<HTMLImageElement | null> | null;
  decoded: boolean;
}

const entries: Record<CutInArtKind, Entry> = {
  cheer: { img: null, promise: null, decoded: false },
  boo: { img: null, promise: null, decoded: false },
  crazy: { img: null, promise: null, decoded: false },
};

function canUseDomImage(): boolean {
  return typeof window !== 'undefined' && typeof Image !== 'undefined';
}

function waitForImage(kind: CutInArtKind, img: HTMLImageElement): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const entry = entries[kind];
    const finish = (decoded: boolean): void => {
      if (settled) return;
      settled = true;
      entry.decoded = decoded && img.complete && img.naturalWidth > 0;
      resolve(img);
    };
    const afterLoad = (): void => {
      entry.decoded = false;
      if (typeof img.decode === 'function') {
        img.decode()
          .then(() => finish(true))
          .catch(() => {
            // decode() rejects on broken images; keep the element so callers can inspect naturalWidth.
            finish(false);
          });
      } else {
        finish(true);
      }
    };
    if (img.complete) {
      if (img.naturalWidth > 0) afterLoad();
      else finish(false);
      return;
    }
    img.addEventListener('load', afterLoad, { once: true });
    img.addEventListener('error', () => finish(false), { once: true });
    window.setTimeout(() => finish(img.complete && img.naturalWidth > 0), 8000);
  });
}

/** Kick off fetching + decoding for all animated Cut-in images. Safe to call repeatedly. */
export function preloadCutInArt(): Promise<void> {
  if (!canUseDomImage()) return Promise.resolve();
  const jobs = CUTIN_ART_KINDS.map((kind) => ensureCutInArt(kind));
  return Promise.all(jobs).then(() => undefined);
}

/** Ensure one Cut-in image is loaded + decoded; resolves with the cached <img> element. */
export function ensureCutInArt(kind: CutInArtKind): Promise<HTMLImageElement | null> {
  const entry = entries[kind];
  if (entry.promise) return entry.promise;
  if (!canUseDomImage()) return Promise.resolve(null);
  const img = entry.img ?? new Image();
  entry.img = img;
  if (!img.src) {
    img.decoding = 'sync';
    img.loading = 'eager';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.draggable = false;
    img.src = CUTIN_ART_URLS[kind];
  }
  entry.promise = waitForImage(kind, img).then((res) => {
    // Allow a later retry if the first load failed (e.g. transient offline dev server).
    if (!res || res.naturalWidth <= 0) {
      entry.promise = null;
      entry.decoded = false;
    }
    return res;
  });
  return entry.promise;
}

/** Cached decoded element (or null). Never re-fetches; safe to append into the Cut-in layer. */
export function getPreloadedCutInArt(kind: CutInArtKind): HTMLImageElement | null {
  const entry = entries[kind];
  if (entry.img && entry.img.complete && entry.img.naturalWidth > 0 && entry.decoded) return entry.img;
  return null;
}

/** True only after fetch + decode() succeeded. */
export function isCutInArtDecoded(kind: CutInArtKind): boolean {
  const entry = entries[kind];
  return Boolean(entry.decoded && entry.img && entry.img.complete && entry.img.naturalWidth > 0);
}

export function cutInArtStatus(): Record<CutInArtKind, { src: string; complete: boolean; naturalWidth: number; decoded: boolean }> {
  const out = {} as Record<CutInArtKind, { src: string; complete: boolean; naturalWidth: number; decoded: boolean }>;
  for (const kind of CUTIN_ART_KINDS) {
    const entry = entries[kind];
    out[kind] = {
      src: CUTIN_ART_URLS[kind],
      complete: Boolean(entry.img?.complete),
      naturalWidth: entry.img?.naturalWidth ?? 0,
      decoded: isCutInArtDecoded(kind),
    };
  }
  return out;
}
