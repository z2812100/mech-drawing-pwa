import {
  AppPreferences,
  BackupPayload,
  ProblemRecord,
  ProblemWorkspaceData,
} from '../types';

const DB_NAME = 'mech-drawing-pwa-db';
const DB_VERSION = 1;

const STORE_PROBLEMS = 'problems';
const STORE_WORKSPACES = 'workspaces';
const STORE_IMAGES = 'images';

/**
 * Stored raw format in IndexedDB.
 * IMPORTANT for iPadOS Safari: storing Blob/File directly in IDBObjectStore can throw
 * "Failed to store record in an IDBObjectStore: BlobURLs are not yet supported".
 * Always store plain `Uint8Array` bytes + `mimeType` instead!
 */
interface RawStoredImageRecord {
  key: string;
  bytes?: Uint8Array;
  mimeType?: string;
  blob?: Blob; // backward-compatibility for any pre-existing records
  width: number;
  height: number;
  updatedAt: number;
}

export interface StoredImageRecord {
  key: string;
  blob: Blob;
  width: number;
  height: number;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROBLEMS)) {
        db.createObjectStore(STORE_PROBLEMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_WORKSPACES)) {
        db.createObjectStore(STORE_WORKSPACES, { keyPath: 'problemId' });
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        // A successful put can still be rolled back until the transaction commits.
        tx.oncomplete = () => resolve(req.result);
        tx.onabort = () => reject(tx.error || req.error || new Error('本地存储事务中止'));
      })
  );
}

function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer().then((buf) => new Uint8Array(buf));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

function rawToStoredImage(raw: RawStoredImageRecord): StoredImageRecord {
  if (raw.bytes) {
    const copy = new Uint8Array(raw.bytes.byteLength);
    copy.set(raw.bytes);
    return {
      key: raw.key,
      blob: new Blob([copy], { type: raw.mimeType || 'image/png' }),
      width: raw.width,
      height: raw.height,
      updatedAt: raw.updatedAt,
    };
  }
  return {
    key: raw.key,
    blob: raw.blob || new Blob([], { type: 'image/png' }),
    width: raw.width,
    height: raw.height,
    updatedAt: raw.updatedAt,
  };
}

// ---------- Problems ----------

export async function listUserProblems(): Promise<ProblemRecord[]> {
  const all = await txPromise<ProblemRecord[]>(STORE_PROBLEMS, 'readonly', (s) => s.getAll());
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveUserProblem(problem: ProblemRecord): Promise<void> {
  await txPromise(STORE_PROBLEMS, 'readwrite', (s) => s.put(problem));
}

export async function deleteUserProblem(problem: ProblemRecord): Promise<void> {
  await txPromise(STORE_PROBLEMS, 'readwrite', (s) => s.delete(problem.id));
  await txPromise(STORE_WORKSPACES, 'readwrite', (s) => s.delete(problem.id));
  const keys = [problem.baseImageKey, problem.answerImageKey, problem.originalImageKey].filter(
    (k): k is string => Boolean(k)
  );
  for (const key of keys) {
    await deleteImage(key);
  }
}

// ---------- Workspaces (Strokes & Masks) ----------

export async function getWorkspace(problemId: string): Promise<ProblemWorkspaceData | null> {
  const rec = await txPromise<ProblemWorkspaceData | undefined>(STORE_WORKSPACES, 'readonly', (s) =>
    s.get(problemId)
  );
  return rec || null;
}

export async function saveWorkspace(data: ProblemWorkspaceData): Promise<void> {
  await txPromise(STORE_WORKSPACES, 'readwrite', (s) => s.put(data));
}

export async function listAllWorkspaces(): Promise<ProblemWorkspaceData[]> {
  return txPromise<ProblemWorkspaceData[]>(STORE_WORKSPACES, 'readonly', (s) => s.getAll());
}

// ---------- Images (iPadOS-Safe Uint8Array Persistence) ----------

export async function saveImageBlob(
  key: string,
  blob: Blob,
  width: number,
  height: number
): Promise<void> {
  const bytes = await blobToUint8Array(blob);
  const record: RawStoredImageRecord = {
    key,
    bytes,
    mimeType: blob.type || 'image/png',
    width,
    height,
    updatedAt: Date.now(),
  };
  await txPromise(STORE_IMAGES, 'readwrite', (s) => s.put(record));
}

export async function getImageRecord(key: string): Promise<StoredImageRecord | null> {
  const raw = await txPromise<RawStoredImageRecord | undefined>(STORE_IMAGES, 'readonly', (s) =>
    s.get(key)
  );
  return raw ? rawToStoredImage(raw) : null;
}

export async function deleteImage(key: string): Promise<void> {
  await txPromise(STORE_IMAGES, 'readwrite', (s) => s.delete(key));
}

export async function listAllImages(): Promise<StoredImageRecord[]> {
  const all = await txPromise<RawStoredImageRecord[]>(STORE_IMAGES, 'readonly', (s) => s.getAll());
  return all.map(rawToStoredImage);
}

// ---------- Conversion & Backup Export / Import ----------

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function loadHtmlImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

export function loadHtmlImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

export async function buildBackupPayload(preferences: AppPreferences): Promise<BackupPayload> {
  const [problems, workspaces, imageRecords] = await Promise.all([
    listUserProblems(),
    listAllWorkspaces(),
    listAllImages(),
  ]);

  const images: Record<string, string> = {};
  for (const rec of imageRecords) {
    images[rec.key] = await blobToDataUrl(rec.blob);
  }

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    preferences,
    problems,
    workspaces,
    images,
  };
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<AppPreferences> {
  if (!payload || payload.version !== 1 || !Array.isArray(payload.problems) ||
      !Array.isArray(payload.workspaces ?? []) ||
      (payload.workspaces ?? []).some((ws) => !ws || typeof ws.problemId !== 'string' ||
        !Array.isArray(ws.strokes) || !Array.isArray(ws.masks) ||
        ws.strokes.some((stroke) => !stroke || !Array.isArray(stroke.points))) ||
      payload.problems.some((p) => !p || typeof p.id !== 'string' ||
        !p.answerAlignment || !(p.worldWidth > 0) || !(p.worldHeight > 0))) {
    throw new Error('备份文件格式无效或版本不兼容');
  }

  // Decode before opening the transaction: a broken image must not leave a
  // half-restored question, and image decoding can outlive an IDB transaction.
  const images: RawStoredImageRecord[] = [];
  for (const [key, dataUrl] of Object.entries(payload.images || {})) {
    const blob = await dataUrlToBlob(dataUrl);
    const img = await loadHtmlImageFromBlob(blob);
    images.push({
      key, bytes: await blobToUint8Array(blob), mimeType: blob.type,
      width: img.naturalWidth, height: img.naturalHeight, updatedAt: Date.now(),
    });
  }

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_IMAGES, STORE_PROBLEMS, STORE_WORKSPACES], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('题库恢复未完成'));
    try {
      for (const image of images) tx.objectStore(STORE_IMAGES).put(image);
      for (const problem of payload.problems) tx.objectStore(STORE_PROBLEMS).put(problem);
      for (const ws of payload.workspaces || []) tx.objectStore(STORE_WORKSPACES).put(ws);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
  return payload.preferences;
}
