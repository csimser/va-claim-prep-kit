const STORAGE_KEY = "va-claim-prep-api-key";

let memoryKey = "";

export function getApiKey(): string {
  return memoryKey;
}

export function setApiKey(key: string, persist: boolean): void {
  memoryKey = key.trim();
  if (persist && memoryKey) {
    localStorage.setItem(STORAGE_KEY, memoryKey);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

export function loadPersistedKey(): string {
  return localStorage.getItem(STORAGE_KEY) ?? "";
}

export function clearApiKey(): void {
  memoryKey = "";
  localStorage.removeItem(STORAGE_KEY);
}

export function keyIsPersisted(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== null;
}
