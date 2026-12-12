/**
 * Local media storage for custom theme backgrounds (images & videos).
 * Uses IndexedDB to store raw Blobs without hitting localStorage's ~5MB quota
 * or incurring base64 size overhead, with an in-memory fallback for environments
 * without IndexedDB (e.g. unit tests / restricted contexts).
 */

export const THEME_MEDIA_DB_NAME = 'weekflow-theme-media';
export const THEME_MEDIA_STORE_NAME = 'media';
export const THEME_MEDIA_IDB_PREFIX = 'idb:';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB

export const SUPPORTED_IMAGE_MIMES = new Set([
  'image/avif',
  'image/webp',
  'image/svg+xml',
  'image/png',
  'image/jpeg',
  'image/gif',
]);

export const SUPPORTED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
]);

export const THEME_MEDIA_ACCEPT =
  'video/mp4,video/webm,image/avif,image/webp,image/svg+xml,image/png,image/jpeg,image/gif';

export interface ThemeMediaValidationResult {
  ok: boolean;
  kind?: 'image' | 'video';
  mimeType?: string;
  isAnimated?: boolean;
  warning?: string;
  error?: string;
}

/**
 * Inspects file MIME type, size, and format to enforce performance guardrails.
 * Encourages MP4/WebM (<video>) or AVIF/WebP/SVG over heavy legacy GIFs.
 */
export function validateThemeMediaFile(file: Pick<File, 'name' | 'type' | 'size'>): ThemeMediaValidationResult {
  const mime = (file.type || inferMimeFromName(file.name)).toLowerCase();

  if (SUPPORTED_VIDEO_MIMES.has(mime)) {
    if (file.size > MAX_VIDEO_BYTES) {
      return {
        ok: false,
        error: `Video nền vượt quá giới hạn ${formatBytes(MAX_VIDEO_BYTES)} (hiện tại ${formatBytes(file.size)}). Hãy nén nhẹ hơn để trang tải nhanh.`,
      };
    }
    return {
      ok: true,
      kind: 'video',
      mimeType: mime,
      isAnimated: true,
    };
  }

  if (SUPPORTED_IMAGE_MIMES.has(mime)) {
    if (file.size > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        error: `Ảnh nền vượt quá giới hạn ${formatBytes(MAX_IMAGE_BYTES)} (hiện tại ${formatBytes(file.size)}). Nên dùng WebP hoặc AVIF để giảm dung lượng.`,
      };
    }
    const isGif = mime === 'image/gif';
    const warning = isGif
      ? 'File GIF thường nặng hơn 80–90% và giới hạn 256 màu. Khuyên dùng MP4/WebM hoặc Animated WebP để tải nhanh và mượt 60fps.'
      : file.size > 3 * 1024 * 1024
        ? 'Ảnh khá nặng (>3MB). Chuyển sang WebP hoặc AVIF sẽ giúp trang mở nhanh hơn.'
        : undefined;

    return {
      ok: true,
      kind: 'image',
      mimeType: mime,
      isAnimated: isGif,
      warning,
    };
  }

  return {
    ok: false,
    error: 'Định dạng chưa hỗ trợ. Hãy chọn MP4, WebM (ảnh động mượt), AVIF, WebP, SVG, PNG, JPG hoặc GIF.',
  };
}

export function inferMimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'avif':
      return 'image/avif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    default:
      return '';
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Detects whether a WebP file contains an ANIM chunk (Animated WebP) or an SVG has animation tags.
 */
export async function detectAnimatedImage(file: File, mimeType: string): Promise<boolean> {
  if (mimeType === 'image/gif') return true;
  if (mimeType === 'image/webp') {
    try {
      const slice = await file.slice(0, 64).arrayBuffer();
      const text = new TextDecoder('ascii').decode(slice);
      return text.includes('ANIM') || text.includes('ANMF');
    } catch {
      return false;
    }
  }
  if (mimeType === 'image/svg+xml') {
    try {
      const text = await file.text();
      return /<animate|@keyframes|animation\s*:/i.test(text);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Extracts a lightweight static first-frame data URL (<= 640px wide) from a video or animated image.
 * Used as a static fallback when `prefers-reduced-motion: reduce` is active or when the user pauses animations.
 */
export async function extractMediaPoster(
  file: File,
  kind: 'image' | 'video',
): Promise<string | undefined> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return undefined;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    if (kind === 'video') {
      return await new Promise<string | undefined>((resolve) => {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.src = objectUrl;

        const timer = window.setTimeout(() => resolve(undefined), 3000);
        const finish = (url?: string) => {
          window.clearTimeout(timer);
          video.src = '';
          resolve(url);
        };

        video.onloadeddata = () => {
          try {
            const w = video.videoWidth || 640;
            const h = video.videoHeight || 360;
            const scale = Math.min(1, 640 / Math.max(w, 1));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * scale));
            canvas.height = Math.max(1, Math.round(h * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) return finish(undefined);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            finish(canvas.toDataURL('image/jpeg', 0.72));
          } catch {
            finish(undefined);
          }
        };
        video.onerror = () => finish(undefined);
      });
    }

    // For animated raster images (GIF / animated WebP), drawing once to canvas freezes frame 0
    return await new Promise<string | undefined>((resolve) => {
      const img = new Image();
      const timer = window.setTimeout(() => resolve(undefined), 3000);
      const finish = (url?: string) => {
        window.clearTimeout(timer);
        resolve(url);
      };
      img.onload = () => {
        try {
          const w = img.naturalWidth || 640;
          const h = img.naturalHeight || 360;
          const scale = Math.min(1, 640 / Math.max(w, 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return finish(undefined);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          finish(canvas.toDataURL('image/jpeg', 0.72));
        } catch {
          finish(undefined);
        }
      };
      img.onerror = () => finish(undefined);
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// --- IndexedDB + Memory Fallback ---

const memoryBlobStore = new Map<string, Blob>();
const objectUrlCache = new Map<string, string>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(THEME_MEDIA_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(THEME_MEDIA_STORE_NAME)) {
        db.createObjectStore(THEME_MEDIA_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Không thể mở bộ nhớ media trình duyệt.'));
  });
}

export function isIndexedDbSource(source?: string): boolean {
  return Boolean(source && source.startsWith(THEME_MEDIA_IDB_PREFIX));
}

export function extractMediaIdFromSource(source: string): string {
  return source.startsWith(THEME_MEDIA_IDB_PREFIX)
    ? source.slice(THEME_MEDIA_IDB_PREFIX.length)
    : source;
}

export async function saveThemeMediaBlob(mediaId: string, blob: Blob): Promise<string> {
  memoryBlobStore.set(mediaId, blob);

  // Invalidate any cached object URL for this id
  const prevUrl = objectUrlCache.get(mediaId);
  if (prevUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
    URL.revokeObjectURL(prevUrl);
    objectUrlCache.delete(mediaId);
  }

  if (hasIndexedDb()) {
    try {
      const db = await openMediaDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(THEME_MEDIA_STORE_NAME, 'readwrite');
        tx.objectStore(THEME_MEDIA_STORE_NAME).put(blob, mediaId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Lỗi lưu media vào IndexedDB'));
      });
      db.close();
    } catch {
      // Keep memory fallback intact if IndexedDB quota or private mode fails
    }
  }

  return `${THEME_MEDIA_IDB_PREFIX}${mediaId}`;
}

export async function getThemeMediaBlob(source: string): Promise<Blob | null> {
  const mediaId = extractMediaIdFromSource(source);
  const mem = memoryBlobStore.get(mediaId);
  if (mem) return mem;

  if (!hasIndexedDb()) return null;

  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(THEME_MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(THEME_MEDIA_STORE_NAME).get(mediaId);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (blob) {
      memoryBlobStore.set(mediaId, blob);
    }
    return blob;
  } catch {
    return null;
  }
}

export async function resolveThemeMediaUrl(source: string): Promise<string | null> {
  if (!source) return null;
  if (!isIndexedDbSource(source)) return source;

  const mediaId = extractMediaIdFromSource(source);
  const cached = objectUrlCache.get(mediaId);
  if (cached) return cached;

  const blob = await getThemeMediaBlob(source);
  if (!blob) return null;

  if (typeof URL !== 'undefined' && URL.createObjectURL) {
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(mediaId, url);
    return url;
  }
  return null;
}

export async function deleteThemeMediaBlob(source?: string): Promise<void> {
  if (!source || !isIndexedDbSource(source)) return;
  const mediaId = extractMediaIdFromSource(source);
  memoryBlobStore.delete(mediaId);
  const cached = objectUrlCache.get(mediaId);
  if (cached && typeof URL !== 'undefined' && URL.revokeObjectURL) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(mediaId);
  }

  if (!hasIndexedDb()) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(THEME_MEDIA_STORE_NAME, 'readwrite');
      tx.objectStore(THEME_MEDIA_STORE_NAME).delete(mediaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
