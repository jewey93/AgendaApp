import { cleanPassphrase } from "../data/crypto.js";

const MIN_PASSPHRASE = 10;

/** Returns what's wrong with a new passphrase, or "" if it's fine. */
export function passphraseProblem(value, confirm, loginPassword) {
  if (cleanPassphrase(value).length < MIN_PASSPHRASE) return `Use at least ${MIN_PASSPHRASE} characters. A few words in a row works well.`;
  if (loginPassword && cleanPassphrase(value) === cleanPassphrase(loginPassword)) return "Choose something different from your login password.";
  if (cleanPassphrase(value) !== cleanPassphrase(confirm)) return "Those two don't match.";
  return "";
}
