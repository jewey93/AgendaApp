/**
 * DATA LAYER — Agenda repository
 * ------------------------------------------------------------------
 * The only file that knows how the agenda is stored: as one encrypted
 * blob in Supabase, plus an encrypted "pending" copy on this device.
 * Everything above this layer deals in plain objects and never sees
 * Supabase, ciphertext, or localStorage.
 *
 * It hands the sync engine (src/state/syncEngine.js) two collaborators:
 *
 *   remote  — load() / save(): the server copy. save() is VERSION-CHECKED:
 *             it only succeeds if the row hasn't changed since we read it,
 *             otherwise it reports a conflict so the engine can merge.
 *   pending — read() / write() / clear(): a copy of any not-yet-uploaded
 *             changes, kept in this browser's localStorage, encrypted with
 *             the same key as everything else. This is what rescues a
 *             check-off if the tab is refreshed or closed before the
 *             upload finishes.
 *
 * The encryption key is passed in; this file never creates or stores it
 * (that's EncryptionGate's job). The salt is stored unencrypted on
 * purpose — see crypto.js.
 * ------------------------------------------------------------------
 */
import { storage } from "./storage.js";
import { encryptJSON, decryptJSON } from "./crypto.js";

const STORAGE_KEY = "agenda:v1";
const SALT_KEY = "agenda:salt";

export async function loadSalt() {
  const res = await storage.get(SALT_KEY, false);
  return res ? res.value : null;
}

export async function saveSalt(saltBase64) {
  await storage.set(SALT_KEY, saltBase64, false);
}

/**
 * Used by EncryptionGate to verify a passphrase. Throws if the key is
 * wrong (AES-GCM authentication fails); resolves to null if there's no
 * saved data yet.
 */
export async function loadAgendaData(encryptionKey) {
  const row = await storage.getWithMeta(STORAGE_KEY);
  if (!row) return null;
  return decryptJSON(encryptionKey, row.value);
}

export function createRemoteRepo(encryptionKey) {
  return {
    async load() {
      const row = await storage.getWithMeta(STORAGE_KEY);
      if (!row) return null;
      return { data: await decryptJSON(encryptionKey, row.value), version: row.updated_at };
    },

    async save(data, expectedVersion, { force = false } = {}) {
      const packed = await encryptJSON(encryptionKey, data);
      let row;
      if (force) row = await storage.upsertWithMeta(STORAGE_KEY, packed);
      else if (expectedVersion == null) row = await storage.insertOnce(STORAGE_KEY, packed);
      else row = await storage.updateIfVersion(STORAGE_KEY, packed, expectedVersion);
      return row ? { ok: true, version: row.updated_at } : { ok: false, conflict: true };
    },
  };
}

// The on-device "pending" copy lives in its own file so it can be tested
// without Supabase. Re-exported here so callers keep one import.
export { createPendingStore } from "./pendingStore.js";
