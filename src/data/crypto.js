/**
 * DATA LAYER — Encryption
 * ------------------------------------------------------------------
 * The one file allowed to know the browser's Web Crypto API exists.
 *
 * How the lock works:
 *   1. Each account gets one random 256-bit DATA KEY. It encrypts the
 *      agenda with AES-256-GCM, which fails loudly on a wrong key
 *      instead of returning garbage.
 *   2. The data key is itself locked twice, in two "slots": once with the
 *      person's passphrase and once with their recovery key. Either one
 *      opens it. PBKDF2 makes guessing slow.
 *   3. Only the two locked slots and the encrypted agenda ever leave the
 *      browser. The passphrase, recovery key and data key never do.
 *
 * Because the slots only hold a locked copy of the data key, changing a
 * passphrase never touches the agenda itself.
 * ------------------------------------------------------------------
 */

const PBKDF2_ITERATIONS = 600_000;
const LEGACY_ITERATIONS = 200_000; // accounts locked before Nov 2026

/** Thrown when a passphrase or recovery key doesn't open the lock. */
export class WrongSecretError extends Error {
  constructor() { super("That didn't open your agenda."); this.name = "WrongSecretError"; }
}

// Convert in small chunks: spreading a large array into
// String.fromCharCode(...bytes) crashes past roughly 100 KB, which once
// made every save of a big agenda fail.
const CHUNK = 0x8000;
function toBase64(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}
function fromBase64(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

// ---- text <-> ciphertext -------------------------------------------------
async function encryptBytes(key, bytes) {
  const iv = randomBytes(12); // must be fresh for every encryption
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return { iv: toBase64(iv), data: toBase64(data) };
}
async function decryptBytes(key, { iv, data }) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, key, fromBase64(data)));
}
export const encryptText = (key, text) => encryptBytes(key, new TextEncoder().encode(text));
export const decryptText = async (key, box) => new TextDecoder().decode(await decryptBytes(key, box));

// ---- secrets -------------------------------------------------------------
/** Phones like to add a trailing space or a different accent encoding; neither should lock anyone out. */
export const cleanPassphrase = (s) => s.normalize("NFKC").trim();

// No I, L, O or U, so a handwritten key can't be misread.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 24 random characters (120 bits), shown as six groups of four. */
export function createRecoveryKey() {
  const chars = Array.from(randomBytes(24), (b) => ALPHABET[b % 32]).join("");
  return chars.match(/.{4}/g).join("-");
}
export function cleanRecoveryKey(s) {
  return s.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
}

async function stretch(secret, saltB64, iterations) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromBase64(saltB64), iterations, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

// ---- data key and its two locked slots -----------------------------------
export const createRawDataKey = () => randomBytes(32);

/** Usable for encrypting, but the raw key can't be read back out of the browser. */
export const importDataKey = (raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

export async function lockSlot(rawDataKey, secret) {
  const salt = toBase64(randomBytes(16));
  const key = await stretch(secret, salt, PBKDF2_ITERATIONS);
  return { salt, iterations: PBKDF2_ITERATIONS, ...(await encryptBytes(key, rawDataKey)) };
}
export async function openSlot(slot, secret) {
  const key = await stretch(secret, slot.salt, slot.iterations);
  try {
    return await decryptBytes(key, slot);
  } catch {
    throw new WrongSecretError();
  }
}

// ---- agendas locked before Nov 2026 --------------------------------------
// Those used the passphrase directly as the key, with no recovery key.
export async function decryptLegacy(passphrase, saltB64, box) {
  for (const attempt of new Set([passphrase, cleanPassphrase(passphrase)])) {
    try {
      return await decryptText(await stretch(attempt, saltB64, LEGACY_ITERATIONS), box);
    } catch { /* try the next form */ }
  }
  throw new WrongSecretError();
}
