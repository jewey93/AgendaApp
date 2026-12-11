/**
 * STATE LAYER — syncEngine
 * ------------------------------------------------------------------
 * Keeps the in-memory agenda and the server copy in step, safely.
 * It exists to make four specific failures impossible:
 *
 *  1. LOST CHECK-OFFS ON REFRESH. Every change is also written —
 *     encrypted — to this device (`pending`) a moment after it happens,
 *     and the server write starts after a short debounce. If the tab is
 *     closed or refreshed before the server write lands, the next
 *     launch finds the pending copy and finishes the job.
 *
 *  2. OUT-OF-ORDER SAVES. Only one save is ever in flight. If more
 *     changes arrive meanwhile they're queued and sent next, so an old
 *     snapshot can never land after (and overwrite) a newer one.
 *
 *  3. STALE DEVICES OVERWRITING NEW DATA. Each write says "I'm updating
 *     version N". If the server has moved on (another device saved),
 *     the write is refused; we fetch the server copy, THREE-WAY MERGE it
 *     with ours (domain/mergeModel.js), and write the merged result.
 *     `pull()` does the same merge on demand (called when you return to
 *     the tab) so a stale device catches up before it can do harm.
 *
 *  4. A FAILED LOAD WIPING REAL DATA. `start()` throws if the server
 *     can't be read, and nothing is ever written until `start()` has
 *     succeeded. (Previously a network blip on load left an empty
 *     agenda that then got saved over the real one.)
 *
 * Collaborators are injected, so this runs in plain Node for tests:
 *   store   { getState, update, replace, subscribe }
 *   remote  { load() -> {data, version}|null,
 *             save(data, expectedVersion, {force}) -> {ok, version}|{ok:false, conflict:true} }
 *   pending { read() -> {data, base, version}|null, write(obj), clear() }
 * ------------------------------------------------------------------
 */
import { mergeAgendaStates, deepEqual } from "../domain/mergeModel.js";
import { normalizeAgenda } from "../domain/agendaModel.js";

export function createSyncEngine({
  store,
  remote,
  pending,
  merge = mergeAgendaStates,
  debounceMs = 350,
  pendingDebounceMs = 0,
  onStatus = () => {},
  maxConflicts = 6,
}) {
  let base = null; // last state known to match the server
  let version = null; // server version token for `base`
  let started = false;
  let disposed = false;
  let running = null;
  let again = false;
  let force = false;
  let failures = 0;
  let syncTimer = null;
  let pendingTimer = null;
  let pendingRunning = false;
  let pendingAgain = false;
  let retryTimer = null;
  let unsubscribe = null;

  const safe = (p) => Promise.resolve(p).catch(() => {});

  // ---------------------------------------------------------------- start
  async function start() {
    const [r, p] = await Promise.all([remote.load(), safe(pending.read())]);
    if (disposed) return { firstRun: false, recovered: false };

    const remoteData = r ? normalizeAgenda(r.data) : null;
    base = remoteData;
    version = r ? r.version : null;

    let initial = remoteData;
    let recovered = false;
    if (p && p.data) {
      // Unsynced work left behind by a previous session — fold it in.
      const local = normalizeAgenda(p.data);
      const pBase = p.base ? normalizeAgenda(p.base) : null;
      initial = remoteData ? merge(pBase, local, remoteData) : local;
      recovered = !remoteData || !deepEqual(initial, remoteData);
    }
    const firstRun = !r && !(p && p.data);

    store.replace(initial || normalizeAgenda(null));
    started = true;
    unsubscribe = store.subscribe(onStoreChange);
    if (!base || !deepEqual(store.getState(), base)) onStoreChange();
    return { firstRun, recovered };
  }

  // -------------------------------------------------------------- changes
  function onStoreChange() {
    if (!started || disposed) return;
    onStatus("dirty");
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(writePending, pendingDebounceMs);
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, debounceMs);
  }

  // Writes the on-device copy. Serialized, and each pass reads the LATEST
  // state, so an older copy can never finish after (and replace) a newer one.
  async function writePending() {
    if (pendingRunning) {
      pendingAgain = true;
      return;
    }
    pendingRunning = true;
    try {
      do {
        pendingAgain = false;
        const state = store.getState();
        if (base && deepEqual(state, base)) await pending.clear();
        else await pending.write({ data: state, base, version });
      } while (pendingAgain);
    } catch {
      /* a failed local backup must never break saving to the server */
    } finally {
      pendingRunning = false;
    }
  }

  // ----------------------------------------------------------------- sync
  function sync() {
    if (!started || disposed) return Promise.resolve();
    clearTimeout(syncTimer);
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await syncOnce();
        } while (again && !disposed);
        failures = 0;
        if (!disposed) onStatus("saved");
      } catch (err) {
        failures += 1;
        console.error("[agenda] save failed (will retry)", err);
        if (!disposed) {
          onStatus("error", err);
          clearTimeout(retryTimer);
          retryTimer = setTimeout(sync, Math.min(30_000, 1500 * 2 ** Math.min(failures, 5)));
        }
      } finally {
        running = null;
      }
    })();
    return running;
  }

  async function syncOnce() {
    let conflicts = 0;
    for (;;) {
      const snapshot = store.getState();
      if (base && deepEqual(snapshot, base)) {
        await safe(pending.clear());
        return;
      }
      onStatus("saving");
      const res = await remote.save(snapshot, version, { force });
      if (res.ok) {
        base = snapshot;
        version = res.version;
        force = false;
        if (deepEqual(store.getState(), base)) await safe(pending.clear());
        else again = true; // edited while the save was in flight
        return;
      }

      // The server moved on since our version: merge, then try again.
      conflicts += 1;
      if (conflicts > maxConflicts) throw new Error("Too many conflicting writes");
      const r = await remote.load();
      if (!r) {
        version = null; // the row vanished; next attempt inserts fresh
        base = null;
        continue;
      }
      // Server says "conflict" but is still at the version we hold: the
      // version check itself isn't working here. Nobody else wrote, so a
      // plain overwrite is safe — and better than never saving.
      if (r.version === version && conflicts >= 2) force = true;
      mergeRemote(normalizeAgenda(r.data), r.version);
    }
  }

  function mergeRemote(remoteData, remoteVersion) {
    const prevBase = base;
    store.update((current) => merge(prevBase, current, remoteData));
    base = remoteData;
    version = remoteVersion;
  }

  // ----------------------------------------------------------------- pull
  /** Fetch the server copy and merge in anything another device changed. */
  async function pull() {
    if (!started || disposed) return;
    if (running) await running;
    const r = await remote.load();
    if (disposed || !r || r.version === version) return;
    mergeRemote(normalizeAgenda(r.data), r.version);
  }

  /** Start saving right now (tab hidden, page closing, back online). */
  function flush() {
    if (!started || disposed) return Promise.resolve();
    clearTimeout(pendingTimer);
    writePending();
    return sync();
  }

  function hasUnsyncedChanges() {
    return started && !(base && deepEqual(store.getState(), base));
  }

  function dispose() {
    disposed = true;
    clearTimeout(syncTimer);
    clearTimeout(pendingTimer);
    clearTimeout(retryTimer);
    if (unsubscribe) unsubscribe();
  }

  return { start, pull, flush, dispose, hasUnsyncedChanges, _debug: () => ({ base, version }) };
}
