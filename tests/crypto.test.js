// REAL encryption (Web Crypto), not fakes. The earlier suites used a fake
// server that skipped encryption, so a size-limit bug in crypto.js went
// unnoticed: agendas past ~100-200 KB could never be saved, and check-offs
// vanished on refresh. These tests pin that down.
import test from "node:test";
import assert from "node:assert/strict";
import { generateSalt, createEncryptionKey, encryptJSON, decryptJSON } from "../src/data/crypto.js";
import { createPendingStore } from "../src/data/pendingStore.js";
import { createStore } from "../src/state/agendaStore.js";
import { createSyncEngine } from "../src/state/syncEngine.js";
import { normalizeAgenda } from "../src/domain/agendaModel.js";
import { createTask } from "../src/domain/taskModel.js";
import { sleep } from "./helpers.js";

const getKey = (pass = "correct horse battery") => createEncryptionKey(pass, generateSalt());
const bigAgenda = (n) =>
  normalizeAgenda({
    tasks: Array.from({ length: n }, (_, i) =>
      createTask({ id: `h${i % 6}~2026-01-${i}`, title: `Habit ${i} — café ☕ 日本語`, notes: "x".repeat(200), date: "2026-10-04" })
    ),
  });

test("encrypt/decrypt round-trips at every size, including multi-megabyte", async () => {
  const key = await getKey();
  for (const n of [0, 1, 50, 300, 600, 2000, 6000]) {
    const data = bigAgenda(n);
    const out = await decryptJSON(key, await encryptJSON(key, data));
    assert.deepEqual(out, data, `${n} tasks`);
  }
});

test("unicode and emoji survive encryption", async () => {
  const key = await getKey();
  const data = { s: "naïve café ☕ 日本語 😀", n: [1, 2, 3] };
  assert.deepEqual(await decryptJSON(key, await encryptJSON(key, data)), data);
});

test("a wrong passphrase still fails to decrypt (security unchanged)", async () => {
  const salt = generateSalt();
  const k1 = await createEncryptionKey("one", salt);
  const k2 = await createEncryptionKey("two", salt);
  const packed = await encryptJSON(k1, { secret: "journal" });
  await assert.rejects(() => decryptJSON(k2, packed));
});

test("the on-device pending copy stores and restores a LARGE agenda", async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => void mem.set(k, v),
    removeItem: (k) => void mem.delete(k),
  };
  const key = await getKey();
  const errors = [];
  const store = createPendingStore(key, "user-1", { onError: (w, e) => errors.push(w) });
  const payload = { data: bigAgenda(1500), base: null, version: "v1" };
  await store.write(payload);
  assert.deepEqual(errors, [], "write must not fail");
  assert.deepEqual(await store.read(), payload);
  delete globalThis.localStorage;
});

test("a failing backup is reported, never silent", async () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error("QuotaExceededError"); },
    removeItem: () => {},
  };
  const key = await getKey();
  const errors = [];
  const origError = console.error;
  console.error = () => {};
  try {
    await createPendingStore(key, "u", { onError: (w) => errors.push(w) }).write({ a: 1 });
  } finally {
    console.error = origError;
    delete globalThis.localStorage;
  }
  assert.deepEqual(errors, ["write"]);
});

test("end to end with REAL encryption: a check-off on a 1,500-entry agenda survives a refresh", async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => void mem.set(k, v),
    removeItem: (k) => void mem.delete(k),
  };
  const key = await getKey();

  // A "server" that stores only what the real repo would: the encrypted string.
  let row = null, counter = 0;
  const remote = {
    async load() {
      return row ? { data: await decryptJSON(key, row.value), version: String(row.version) } : null;
    },
    async save(data, expected, { force } = {}) {
      const value = await encryptJSON(key, data); // <- threw RangeError before the fix
      const ok = force || (row ? String(row.version) === expected : expected == null);
      if (!ok) return { ok: false, conflict: true };
      row = { value, version: ++counter };
      return { ok: true, version: String(row.version) };
    },
  };
  const seed = bigAgenda(1500);
  row = { value: await encryptJSON(key, seed), version: ++counter };

  const open = () => {
    const store = createStore(normalizeAgenda({}));
    const pending = createPendingStore(key, "u1");
    const engine = createSyncEngine({ store, remote, pending, onStatus: () => {}, debounceMs: 5 });
    return { store, engine };
  };

  const a = open();
  await a.engine.start();
  const target = a.store.getState().tasks[7].id;
  a.store.update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === target ? { ...t, completed: true, updatedAt: Date.now() } : t)) }));
  await a.engine.flush();
  a.engine.dispose();

  // "Refresh": a brand-new store + engine, reading only from the server.
  const b = open();
  await b.engine.start();
  assert.equal(b.store.getState().tasks.find((t) => t.id === target).completed, true);
  b.engine.dispose();
  delete globalThis.localStorage;
});
