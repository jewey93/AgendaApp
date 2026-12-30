/**
 * UI LAYER — PassphraseSettings (inside the Security panel)
 * ------------------------------------------------------------------
 * Change the agenda passphrase, or get a new recovery key if the old one
 * was lost. Both ask for the current passphrase, so someone who finds an
 * unlocked device can't lock its owner out.
 * ------------------------------------------------------------------
 */
import React, { useState } from "react";
import { KeyRound, Lock } from "lucide-react";
import { WrongSecretError, createRecoveryKey } from "../data/crypto.js";
import { changePassphrase, replaceRecoveryKey } from "../data/vault.js";
import { downloadRecoveryKey } from "./recoveryKeyFile.js";
import { passphraseProblem } from "./passphraseRules.js";

export default function PassphraseSettings() {
  const [mode, setMode] = useState(null); // null | "passphrase" | "key"
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [newKey, setNewKey] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const show = (m) => { setMode(m); setCurrent(""); setNext(""); setConfirm(""); setNewKey(""); setDone(""); setError(""); };

  const submit = async (e) => {
    e.preventDefault();
    const problem = mode === "passphrase" ? passphraseProblem(next, confirm) : "";
    if (problem) return setError(problem);
    setError("");
    setBusy(true);
    try {
      if (mode === "passphrase") {
        await changePassphrase({ passphrase: current }, next);
        show(null);
        setDone("Your passphrase is changed. Your recovery key is still the same.");
      } else {
        const key = createRecoveryKey();
        await replaceRecoveryKey(current, key);
        show(null);
        setNewKey(key);
      }
    } catch (err) {
      setError(err instanceof WrongSecretError ? "Your current passphrase didn't match." : "That didn't go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <hr className="sec-divider" />
      <h4 className="sec-title">Agenda passphrase</h4>
      {newKey ? (
        <>
          <p className="sec-text">This is your new recovery key. Save it now, because it won't be shown again. The old one no longer works.</p>
          <div className="sec-key">{newKey.slice(0, 14)}<br />{newKey.slice(15)}</div>
          <div className="modal-foot" style={{ padding: 0, border: "none" }}>
            <button type="button" className="ghost-btn" onClick={() => downloadRecoveryKey(newKey)}>Download</button>
            <div className="spacer" />
            <button type="button" className="primary-btn" onClick={() => show(null)}>I've saved it</button>
          </div>
        </>
      ) : mode ? (
        <form className="sec-form" onSubmit={submit}>
          {error && <p className="sec-msg" role="alert">{error}</p>}
          <label className="field"><span>Current passphrase</span>
            <input type="password" autoComplete="off" required autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
          {mode === "passphrase" && (
            <>
              <label className="field"><span>New passphrase</span>
                <input type="password" autoComplete="off" required value={next} onChange={(e) => setNext(e.target.value)} /></label>
              <label className="field"><span>Type it again</span>
                <input type="password" autoComplete="off" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
            </>
          )}
          <div className="modal-foot" style={{ padding: 0, border: "none" }}>
            <button type="button" className="ghost-btn" onClick={() => show(null)}>Cancel</button>
            <div className="spacer" />
            <button type="submit" className="primary-btn" disabled={busy}>{busy ? "Working…" : mode === "passphrase" ? "Change passphrase" : "Get a new key"}</button>
          </div>
        </form>
      ) : (
        <>
          <p className="sec-text">{done || "Nobody can reset your passphrase for you. Your recovery key is the only other way in, so if you're not sure where yours is, get a new one now."}</p>
          <div className="modal-foot" style={{ padding: 0, border: "none", flexWrap: "wrap" }}>
            <button type="button" className="ghost-btn" onClick={() => show("passphrase")}><Lock size={14} /> Change passphrase</button>
            <button type="button" className="ghost-btn" onClick={() => show("key")}><KeyRound size={14} /> New recovery key</button>
          </div>
        </>
      )}
    </>
  );
}
