/**
 * DATA LAYER — Encryption
 * ------------------------------------------------------------------
 * Same pattern as supabaseClient.js and notifier.js: this is the one
 * file allowed to know the browser's Web Crypto API exists. Everything
 * above it calls createEncryptionKey()/encryptJSON()/decryptJSON() and
 * doesn't need to know AES-GCM, PBKDF2, or IVs exist.
 *
 * How it works, briefly:
 *   1. A passphrase (chosen by the user, never sent to any server) is
 *      stretched into a 256-bit key via PBKDF2 — a slow, deliberately
 *      expensive function that makes brute-forcing the passphrase hard
 *      even if someone got hold of the encrypted data.
 *   2. That key encrypts/decrypts the whole agenda data blob with
 *      AES-256-GCM, an authenticated cipher — meaning decryption
 *      doesn't just silently produce garbage on a wrong key, it fails
 *      loudly, which is what lets the UI show "incorrect passphrase"
 *      instead of a corrupted app.
 *   3. The "salt" used in step 1 is not secret (salts never are) — its
 *      only job is making sure two people who happen to pick the same
 *      passphrase don't end up with the same key. It's stored alongside
 *      the encrypted data.
 *
 * IMPORTANT: there is no "forgot passphrase" recovery here. That's not
 * an oversight — a recoverable passphrase would mean someone else
 * (us, Supabase, anyone with database access) could get in too, which
 * defeats the entire point. This must be communicated clearly in the
 * UI (see EncryptionGate.jsx).
 * ------------------------------------------------------------------
 */

const PBKDF2_ITERATIONS = 200_000;

// IMPORTANT: never spread a big typed array into String.fromCharCode(...bytes).
// Spreading pushes every byte onto the call stack as an argument, and past
// roughly 100-200 KB the browser throws "Maximum call stack size exceeded".
// That bug made saving fail for any agenda larger than ~300 entries, so
// check-offs were never stored. We convert in small chunks instead.
const CHUNK = 0x8000; // 32,768 bytes per call: safely under every engine's argument limit

function toBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < arr.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, arr.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
function fromBase64(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function generateSalt() {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function createEncryptionKey(passphrase, saltBase64) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromBase64(saltBase64), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false, // not extractable — the raw key can never be pulled back out of the browser's crypto engine
    ["encrypt", "decrypt"]
  );
}

export async function encryptJSON(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // fresh IV every encryption, required for AES-GCM safety
  const plaintext = new TextEncoder().encode(JSON.stringify(obj));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return JSON.stringify({ iv: toBase64(iv), data: toBase64(ciphertext) });
}

export async function decryptJSON(key, packedString) {
  const { iv, data } = JSON.parse(packedString);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, key, fromBase64(data));
  return JSON.parse(new TextDecoder().decode(plaintext));
}
