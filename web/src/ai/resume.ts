export type AnalysisState = {
  claimAnalysis: string;
  nextBatch: number;
  batches: Array<{ fileName: string; text: string }>;
  context: string;
  ratedContext?: string;
};

const DB_NAME = "va-claim-prep";
const STORE = "analysis";
const KEY = "current";
let memoryState: AnalysisState | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveAnalysisState(state: AnalysisState): Promise<void> {
  memoryState = state;
  if (!hasIndexedDb()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(state, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadAnalysisState(): Promise<AnalysisState | null> {
  if (!hasIndexedDb()) return memoryState;
  const db = await openDb();
  const value = await new Promise<AnalysisState | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(KEY);
    request.onsuccess = () => resolve((request.result as AnalysisState) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}
