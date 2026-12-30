/**
 * DATA LAYER — Vault (the lock on an account's agenda)
 * ------------------------------------------------------------------
 * Creates, opens and changes the lock described in crypto.js.
 *
 * Rows in app_storage:
 *   agenda:vault        the two locked copies of the data key (not secret)
 *   agenda:sealed:<id>  the encrypted agenda (see taskRepository.js)
 *   agenda:v1           the old, readable agenda. Removed once its
 *                       encrypted replacement has been read back and checked.
 *   agenda:salt         left over from the pre-Nov 2026 encryption
 *   agenda:old-lock     an old locked agenda nobody could open, kept as is
 * ------------------------------------------------------------------
 */
import { storage } from "./storage.js";
import {
  cleanPassphrase, cleanRecoveryKey, createRawDataKey, decryptLegacy, importDataKey, lockSlot, openSlot,
} from "./crypto.js";
import { seal, sealedKey, unseal } from "./taskRepository.js";

const VAULT = "agenda:vault";
const PLAIN = "agenda:v1";
const OLD_SALT = "agenda:salt";
const OLD_LOCK = "agenda:old-lock";

/** Thrown when another device set up the lock first. */
export class VaultExistsError extends Error {}

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

async function readPlain() {
  const row = await storage.get(PLAIN);
  if (!row) return { row: null, agenda: null, oldLock: null };
  const value = parse(row.value);
  if (value && typeof value.iv === "string" && typeof value.data === "string") return { row, agenda: null, oldLock: value };
  if (!value || typeof value !== "object") return { row, agenda: null, oldLock: null, unreadable: true };
  const { __writer, ...agenda } = value;
  return { row, agenda, oldLock: null };
}

/** What does this account need: "open" its lock, open an "oldLock", or "create" one? */
export async function inspectVault() {
  const row = await storage.get(VAULT);
  if (row) return { state: "open", record: JSON.parse(row.value) };
  const plain = await readPlain();
  if (plain.oldLock) {
    const salt = await storage.get(OLD_SALT);
    return { state: "oldLock", box: plain.oldLock, salt: salt?.value || null };
  }
  return { state: "create", hasAgenda: !!plain.agenda?.tasks?.length };
}

export async function openOldLock(passphrase, { salt, box }) {
  return JSON.parse(await decryptLegacy(passphrase, salt, box));
}

/**
 * Creates the lock and moves the agenda behind it. The readable copy is
 * deleted only after the encrypted one has been read back from the server
 * and opened with BOTH the passphrase and the recovery key.
 */
export async function createVault({ passphrase, recoveryKey, oldAgenda = null }) {
  const before = await readPlain(); // read now, not earlier: it may have changed during setup
  const agenda = oldAgenda || before.agenda;

  const raw = createRawDataKey();
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  const vault = { id, key: await importDataKey(raw) };
  const record = {
    v: 1, id,
    passphrase: await lockSlot(raw, cleanPassphrase(passphrase)),
    recovery: await lockSlot(raw, cleanRecoveryKey(recoveryKey)),
  };

  await storage.insert(sealedKey(id), await seal(vault, agenda));
  if (!(await storage.insert(VAULT, JSON.stringify(record)))) {
    await storage.delete(sealedKey(id));
    throw new VaultExistsError();
  }

  const saved = JSON.parse((await storage.get(VAULT)).value);
  const sealed = (await storage.get(sealedKey(id))).value;
  for (const opened of [await openWithPassphrase(saved, passphrase), await openWithRecoveryKey(saved, recoveryKey)]) {
    if (JSON.stringify(await unseal(opened, sealed)) !== JSON.stringify(agenda)) throw new Error("The encrypted copy didn't match.");
  }

  // An old locked agenda that wasn't opened is set aside, never destroyed.
  if ((before.oldLock && !oldAgenda) || before.unreadable) {
    const salt = await storage.get(OLD_SALT);
    await storage.set(OLD_LOCK, JSON.stringify({ salt: salt?.value || null, value: before.row.value }));
  }
  if (before.row) await storage.deleteIfUnchanged(PLAIN, before.row.updated_at);
  await storage.delete(OLD_SALT);
  return vault;
}

const toVault = async (record, raw) => ({ id: record.id, key: await importDataKey(raw) });
export const openWithPassphrase = async (record, passphrase) =>
  toVault(record, await openSlot(record.passphrase, cleanPassphrase(passphrase)));
export const openWithRecoveryKey = async (record, recoveryKey) =>
  toVault(record, await openSlot(record.recovery, cleanRecoveryKey(recoveryKey)));

/**
 * A tab still running the app from before encryption can write a readable
 * copy again. Bring anything new in it behind the lock, then remove it.
 * Items are only ever added, so nothing already encrypted is lost.
 */
export async function absorbReadableCopy(vault) {
  const { row, agenda } = await readPlain();
  if (!row || !agenda) return;
  const sealedRow = await storage.get(sealedKey(vault.id));
  if (!sealedRow) return;
  const current = (await unseal(vault, sealedRow.value)) || {};
  const merged = { ...agenda, ...current };
  let added = 0;
  for (const list of ["tasks", "goals", "journalEntries", "events"]) {
    const known = new Set((current[list] || []).map((x) => x.id));
    const extra = (agenda[list] || []).filter((x) => !known.has(x.id));
    merged[list] = [...(current[list] || []), ...extra];
    added += extra.length;
  }
  for (const key of Object.keys(agenda.dayNotes || {})) if (!current.dayNotes?.[key]) added += 1;
  merged.dayNotes = { ...agenda.dayNotes, ...current.dayNotes };
  if (added && !(await storage.update(sealedKey(vault.id), await seal(vault, merged)))) return;
  await storage.deleteIfUnchanged(PLAIN, row.updated_at);
}

async function currentRecord() {
  const row = await storage.get(VAULT);
  if (!row) throw new Error("This account has no lock.");
  return JSON.parse(row.value);
}
async function saveRecord(record) {
  if (!(await storage.update(VAULT, JSON.stringify(record)))) throw new Error("The lock was removed on another device.");
}

/** Set a new passphrase, proving who you are with the current one or the recovery key. */
export async function changePassphrase({ passphrase, recoveryKey }, newPassphrase) {
  const record = await currentRecord();
  const raw = recoveryKey
    ? await openSlot(record.recovery, cleanRecoveryKey(recoveryKey))
    : await openSlot(record.passphrase, cleanPassphrase(passphrase));
  const next = { ...record, passphrase: await lockSlot(raw, cleanPassphrase(newPassphrase)) };
  await saveRecord(next);
  return toVault(next, raw);
}

/** Replace the recovery key. The old one stops working. */
export async function replaceRecoveryKey(passphrase, newRecoveryKey) {
  const record = await currentRecord();
  const raw = await openSlot(record.passphrase, cleanPassphrase(passphrase));
  await saveRecord({ ...record, recovery: await lockSlot(raw, cleanRecoveryKey(newRecoveryKey)) });
}

/** Permanently deletes the locked agenda and its lock. */
export async function eraseVault(record) {
  await storage.delete(VAULT);
  await storage.delete(sealedKey(record.id));
}
