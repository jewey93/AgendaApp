/**
 * DATA LAYER — Keeping this device unlocked
 * ------------------------------------------------------------------
 * After unlocking, the open key is kept in this browser so a refresh
 * doesn't ask for the passphrase again. It's stored as a key the browser
 * will use but never reveal, and the passphrase itself is never stored.
 *
 *   - Normally it only counts for the current tab.
 *   - With "Stay unlocked on this device" it lasts until logout.
 *
 * Everything here fails quietly (private windows can block storage). The
 * worst case is being asked for the passphrase again.
 * ------------------------------------------------------------------
 */
const TAB_FLAG = "agenda:unlocked";

// Older versions kept the passphrase itself in browser storage.
try {
  sessionStorage.removeItem("agenda:session-passphrase");
  localStorage.removeItem("agenda:remembered-passphrase");
} catch { /* storage blocked */ }

function withStore(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("daily-agenda", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("keys", mode);
      const request = action(tx.objectStore("keys"));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export async function rememberKey(userId, vault, stayUnlocked) {
  try {
    await withStore("readwrite", (s) => s.put({ ...vault, stayUnlocked }, userId));
    sessionStorage.setItem(TAB_FLAG, vault.id);
  } catch { /* ask again next time */ }
}

export async function recallKey(userId, vaultId) {
  try {
    const saved = await withStore("readonly", (s) => s.get(userId));
    if (!saved || saved.id !== vaultId) return null;
    if (!saved.stayUnlocked && sessionStorage.getItem(TAB_FLAG) !== vaultId) return null;
    return { id: saved.id, key: saved.key };
  } catch {
    return null;
  }
}

export async function forgetKey(userId) {
  try {
    sessionStorage.removeItem(TAB_FLAG);
    await withStore("readwrite", (s) => s.delete(userId));
  } catch { /* nothing stored */ }
}
