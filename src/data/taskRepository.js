/**
 * DATA LAYER — Agenda repository
 * ------------------------------------------------------------------
 * Loads and saves the agenda. Everything is encrypted here, in the
 * browser, before it goes to Supabase, and decrypted here on the way
 * back. The layers above only ever see plain JavaScript objects.
 *
 * `vault` is { id, key }: which lock this account uses, and the open data
 * key. EncryptionGate gets one from src/data/vault.js.
 *
 * The encrypted agenda lives in a row named after its lock
 * ("agenda:sealed:<id>"). If someone erases their agenda and starts over
 * on one device, a second device still holding the old key can't write
 * something the new passphrase wouldn't open.
 * ------------------------------------------------------------------
 */
import { storage } from "./storage.js";
import { encryptText, decryptText } from "./crypto.js";

export const sealedKey = (vaultId) => `agenda:sealed:${vaultId}`;

// Marks which tab wrote a row, so a tab can ignore its own live updates.
const CLIENT_ID = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);

export async function seal(vault, data) {
  return JSON.stringify({ writer: CLIENT_ID, ...(await encryptText(vault.key, JSON.stringify(data))) });
}
export async function unseal(vault, value) {
  return JSON.parse(await decryptText(vault.key, JSON.parse(value)));
}

/** Resolves to the agenda, or null for a brand-new account. Throws if it can't be read. */
export async function loadAgendaData(vault) {
  const row = await storage.get(sealedKey(vault.id));
  // The row is created together with the lock, so a missing one is a
  // problem to report. Treating it as "new account" would show an empty agenda.
  if (!row) throw new Error("The encrypted agenda for this lock is missing.");
  return unseal(vault, row.value);
}

// Saves run one at a time and in order, so a slow older save can never
// land on top of a newer one.
let queue = Promise.resolve();
export function saveAgendaData(data, vault) {
  const run = queue.then(async () => {
    const saved = await storage.update(sealedKey(vault.id), await seal(vault, data));
    if (!saved) throw new Error("This agenda's lock was replaced on another device.");
  });
  queue = run.catch(() => {});
  return run;
}

/** Calls `onRemoteChange()` when another device or tab saves. Returns an unsubscribe function. */
export function subscribeAgenda(vault, onRemoteChange) {
  return storage.subscribe(sealedKey(vault.id), false, (payload) => {
    try {
      if (JSON.parse(payload.new.value).writer === CLIENT_ID) return;
    } catch { /* event arrived without its value: let the caller re-read */ }
    onRemoteChange();
  });
}
