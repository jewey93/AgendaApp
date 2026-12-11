/**
 * DATA LAYER — On-device "pending" copy
 * ------------------------------------------------------------------
 * A copy of any not-yet-uploaded changes, kept in this browser's
 * localStorage and encrypted with the same key as everything else.
 * This is what rescues a check-off if the tab is refreshed or closed
 * before the upload finishes.
 *
 * Failures here are never fatal (the server save is still attempted),
 * but they are NEVER silent either: they are logged, and reported
 * through the optional onError callback, because a silent failure here
 * is exactly how "my check-offs vanish on refresh" hides.
 * ------------------------------------------------------------------
 */
import { encryptJSON, decryptJSON } from "./crypto.js";

const PENDING_PREFIX = "agenda:pending:v2:";

export function createPendingStore(encryptionKey, userId, { onError } = {}) {
  const slot = PENDING_PREFIX + userId;
  const report = (what, err) => {
    console.error(`[agenda] on-device backup: ${what} failed`, err);
    if (onError) onError(what, err);
  };
  return {
    async read() {
      let raw;
      try {
        raw = localStorage.getItem(slot);
      } catch (err) {
        report("read", err);
        return null;
      }
      if (!raw) return null;
      try {
        return await decryptJSON(encryptionKey, raw);
      } catch {
        return null; // unreadable (e.g. written with a different key): ignore it
      }
    },
    async write(obj) {
      try {
        localStorage.setItem(slot, await encryptJSON(encryptionKey, obj));
      } catch (err) {
        report("write", err); // storage full / unavailable / encryption failed
      }
    },
    async clear() {
      try {
        localStorage.removeItem(slot);
      } catch {
        /* ignore */
      }
    },
  };
}
