/**
 * EncryptionGate
 * ------------------------------------------------------------------
 * Sits between login (AuthGate) and the app. Its job is to end up with an
 * open vault (see src/data/vault.js) before anything is loaded:
 *
 *   - First time:     choose a passphrase, save a recovery key, and move
 *                     any existing agenda behind the lock.
 *   - After that:     enter the passphrase (or nothing, if this device is
 *                     still unlocked).
 *   - Forgot it:      use the recovery key and choose a new passphrase.
 *   - Lost both:      the agenda can't be opened by anyone. The only thing
 *                     left is to erase it and start again.
 *
 * The recovery key must be typed back in part, and the box ticked, before
 * the lock is created.
 * Skipping past it is how people end up locked out.
 * ------------------------------------------------------------------
 */
import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, Download, Eye, EyeOff, KeyRound, Loader2, Lock } from "lucide-react";
import App from "./App.jsx";
import { authStyles } from "./ui/authStyles.js";
import { downloadRecoveryKey } from "./ui/recoveryKeyFile.js";
import { WrongSecretError, cleanRecoveryKey, createRecoveryKey } from "./data/crypto.js";
import { passphraseProblem } from "./ui/passphraseRules.js";
import {
  VaultExistsError, absorbReadableCopy, changePassphrase, createVault, eraseVault,
  inspectVault, openOldLock, openWithPassphrase,
} from "./data/vault.js";
import { forgetKey, recallKey, rememberKey } from "./data/deviceKey.js";

const OFFLINE = "We couldn't reach your account. Check your connection and try again.";

export default function EncryptionGate({ session, loginPassword, onLogout }) {
  const userId = session.user.id;
  const email = session.user.email;
  // checking | unreachable | create | saveKey | unlock | recover | erase | oldLock | ready
  const [step, setStep] = useState("checking");
  const [account, setAccount] = useState(null); // what inspectVault() found
  const [vault, setVault] = useState(null);
  const [oldAgenda, setOldAgenda] = useState(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [typedKey, setTypedKey] = useState("");
  const [stay, setStay] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const go = (next) => { setStep(next); setError(""); setPassphrase(""); setConfirm(""); setTypedKey(""); setUnderstood(false); };

  const enter = useCallback(async (opened) => {
    // A leftover readable copy is tidied up on the way in. If that fails,
    // it's tried again next time and shouldn't stop anyone getting in.
    try { await absorbReadableCopy(opened); } catch (e) { console.error("Couldn't tidy up the old copy:", e); }
    setPassphrase(""); setConfirm(""); setRecoveryKey(""); setTypedKey(""); setOldAgenda(null);
    setVault(opened);
    setStep("ready");
  }, []);

  const check = useCallback(async () => {
    setStep("checking");
    setError("");
    try {
      const found = await inspectVault();
      setAccount(found);
      if (found.state === "open") {
        const remembered = await recallKey(userId, found.record.id);
        if (remembered) return await enter(remembered);
        setStep("unlock");
      } else {
        setStep(found.state === "oldLock" && found.salt ? "oldLock" : "create");
      }
    } catch (e) {
      console.error("Couldn't check the account's lock:", e);
      setStep("unreachable");
    }
  }, [userId, enter]);

  useEffect(() => { check(); }, [check]);

  // Runs a step with the button disabled, and turns failures into words.
  const attempt = (wrongMessage, action) => async (e) => {
    e?.preventDefault();
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (err) {
      if (!(err instanceof WrongSecretError)) console.error(err);
      setError(err instanceof WrongSecretError ? wrongMessage : OFFLINE);
    } finally {
      setBusy(false);
    }
  };

  const choosePassphrase = (e) => {
    e.preventDefault();
    const problem = passphraseProblem(passphrase, confirm, loginPassword);
    if (problem) return setError(problem);
    setError("");
    setRecoveryKey(createRecoveryKey());
    setTypedKey("");
    setUnderstood(false);
    setStep("saveKey");
  };

  const finishSetup = async (e) => {
    e.preventDefault();
    if (cleanRecoveryKey(typedKey) !== recoveryKey.slice(-4)) {
      return setError("Those aren't the last 4 characters of your recovery key. Check the copy you saved.");
    }
    if (!understood) return setError("Please tick the box to confirm you've saved your recovery key.");
    await attempt("", async () => {
      try {
        const opened = await createVault({ passphrase, recoveryKey, oldAgenda });
        await rememberKey(userId, opened, stay);
        await enter(opened);
      } catch (err) {
        if (!(err instanceof VaultExistsError)) {
          // The lock may already exist even though the last check failed
          // (a dropped connection, say). If so, the passphrase just chosen opens it.
          const found = await inspectVault();
          if (found.state !== "open") throw err;
          setAccount(found);
          go("unlock");
          return setError("Your lock was created, but the connection dropped. Enter your passphrase to continue.");
        }
        go("checking");
        await check();
        setError("Your agenda was already locked from another device. Use the passphrase you chose there.");
      }
    })();
  };

  const unlock = attempt("That passphrase didn't work. Check for typos, or use your recovery key below.", async () => {
    const opened = await openWithPassphrase(account.record, passphrase);
    await rememberKey(userId, opened, stay);
    await enter(opened);
  });

  const recover = (e) => {
    e.preventDefault();
    const problem = passphraseProblem(passphrase, confirm, loginPassword);
    if (problem) return setError(problem);
    attempt("That recovery key didn't work. It has 24 letters and numbers.", async () => {
      const opened = await changePassphrase({ recoveryKey: typedKey }, passphrase);
      await rememberKey(userId, opened, stay);
      await enter(opened);
    })();
  };

  const openOld = attempt("That passphrase didn't work. This is the one you used before November 2026.", async () => {
    setOldAgenda(await openOldLock(passphrase, account));
    go("create");
  });

  const erase = attempt("", async () => {
    await eraseVault(account.record);
    await forgetKey(userId);
    await check();
  });

  const logOut = async () => { await forgetKey(userId); onLogout(); };

  if (step === "ready") return <App session={session} onLogout={logOut} vault={vault} />;

  const hasAgenda = account?.hasAgenda || oldAgenda;
  const stayUnlocked = (
    <label className="auth-check">
      <input type="checkbox" checked={stay} onChange={(e) => setStay(e.target.checked)} />
      <span>Stay unlocked on this device until I log out. Only choose this on a device that's yours.</span>
    </label>
  );
  // Gives password managers a separate name to save this under, so it never
  // replaces the saved login password.
  const managerHint = (
    <input className="auth-hidden" type="text" autoComplete="username" tabIndex={-1} aria-hidden="true" readOnly value={`${email} (agenda passphrase)`} />
  );
  const message = error && <div className="auth-msg error" role="alert">{error}</div>;

  return (
    <div className="auth-screen auth-solo">
      <style>{authStyles}</style>

      {step === "checking" && <div className="auth-loading"><Loader2 size={22} className="spin" /> Opening your account…</div>}

      {step === "unreachable" && (
        <div className="auth-card">
          <div className="auth-brand">Can't connect right now</div>
          <p className="auth-sub">{OFFLINE} Nothing in your agenda has changed.</p>
          <form onSubmit={(e) => { e.preventDefault(); check(); }}><button type="submit">Try again</button></form>
          <button className="auth-switch" onClick={logOut}>Log out</button>
        </div>
      )}

      {step === "create" && (
        <div className="auth-card">
          <div className="auth-brand"><Lock size={18} /> Lock your agenda</div>
          <p className="auth-sub">
            Choose a passphrase that only you know. Your agenda is encrypted with it on this device, so nobody else can read it, including the people who run Daily Agenda.
            {hasAgenda ? " Everything already in your agenda stays, and gets locked too." : ""}
          </p>
          <div className="auth-note warn">
            <strong>Nobody can reset this passphrase for you.</strong>
            It isn't like your login password, which can be reset by email. If you forget it, only the recovery key on the next screen will open your agenda. Lose both, and everything in it is gone for good.
          </div>
          {message}
          <form onSubmit={choosePassphrase}>
            {managerHint}
            <Secret label="Passphrase" autoComplete="new-password" value={passphrase} onChange={setPassphrase} placeholder="A few words only you would think of" autoFocus />
            <Secret label="Type it again" autoComplete="new-password" value={confirm} onChange={setConfirm} />
            {stayUnlocked}
            <button type="submit">Continue</button>
          </form>
          <button className="auth-switch" onClick={logOut}>Log out</button>
        </div>
      )}

      {step === "saveKey" && (
        <div className="auth-card">
          <div className="auth-brand"><KeyRound size={18} /> Save your recovery key</div>
          <p className="auth-sub">This is the only other way into your agenda if you forget your passphrase. Save it now, somewhere other than this device, such as a password manager or a piece of paper.</p>
          <RecoveryKey value={recoveryKey} email={email} />
          <div className="auth-note warn">
            <strong>We don't have a copy, and you won't see this key again.</strong>
            If you lose both your passphrase and this key, nobody can open your agenda, including us.
          </div>
          {message}
          <form onSubmit={finishSetup}>
            <label>
              <span>Type the last 4 characters of your saved key</span>
              <input type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={6} required value={typedKey} onChange={(e) => setTypedKey(e.target.value)} />
            </label>
            <label className="auth-check">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              <span>I've saved my recovery key. I understand that if I lose it and my passphrase, my tasks, goals and journal can't be recovered.</span>
            </label>
            <button type="submit" disabled={busy}><Lock size={16} /> {busy ? "Locking your agenda…" : "Lock my agenda"}</button>
          </form>
          <button className="auth-switch" disabled={busy} onClick={() => go("create")}><ArrowLeft size={12} /> Choose a different passphrase</button>
        </div>
      )}

      {step === "unlock" && (
        <div className="auth-card">
          <div className="auth-brand"><Lock size={18} /> Unlock your agenda</div>
          <p className="auth-sub">Enter your passphrase. This is the one you chose for your agenda, not your login password.</p>
          {message}
          <form onSubmit={unlock}>
            {managerHint}
            <Secret label="Passphrase" autoComplete="current-password" value={passphrase} onChange={setPassphrase} autoFocus />
            {stayUnlocked}
            <button type="submit" disabled={busy}><Lock size={16} /> {busy ? "Unlocking…" : "Unlock"}</button>
          </form>
          <button className="auth-switch" onClick={() => go("recover")}>Forgot your passphrase?</button>
          <button className="auth-switch" onClick={logOut}>Log out</button>
        </div>
      )}

      {step === "recover" && (
        <div className="auth-card">
          <div className="auth-brand"><KeyRound size={18} /> Use your recovery key</div>
          <p className="auth-sub">Enter the key you saved when you locked your agenda, then choose a new passphrase. Your recovery key stays the same.</p>
          {message}
          <form onSubmit={recover}>
            {managerHint}
            <label>
              <span>Recovery key</span>
              <input type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} required autoFocus placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value={typedKey} onChange={(e) => setTypedKey(e.target.value)} />
            </label>
            <Secret label="New passphrase" autoComplete="new-password" value={passphrase} onChange={setPassphrase} />
            <Secret label="Type it again" autoComplete="new-password" value={confirm} onChange={setConfirm} />
            {stayUnlocked}
            <button type="submit" disabled={busy}>{busy ? "Opening…" : "Open my agenda"}</button>
          </form>
          <button className="auth-switch" onClick={() => go("unlock")}><ArrowLeft size={12} /> Back</button>
          <button className="auth-switch" onClick={() => go("erase")}>I don't have my recovery key either</button>
        </div>
      )}

      {step === "erase" && (
        <div className="auth-card">
          <div className="auth-brand">Start over with an empty agenda</div>
          <p className="auth-sub">Without your passphrase or recovery key, nobody can open your agenda, and we can't reset it for you.</p>
          <div className="auth-note warn">Starting over permanently deletes your tasks, goals and journal. If you might still find your recovery key, log out and come back later. Your locked agenda will wait.</div>
          {message}
          <form onSubmit={erase}>
            <label>
              <span>Type ERASE to confirm</span>
              <input type="text" autoComplete="off" spellCheck={false} value={typedKey} onChange={(e) => setTypedKey(e.target.value)} />
            </label>
            <button type="submit" className="auth-danger" style={{ background: "#C9473D" }} disabled={busy || typedKey.trim().toUpperCase() !== "ERASE"}>{busy ? "Erasing…" : "Erase my agenda"}</button>
          </form>
          <button className="auth-switch" onClick={() => go("unlock")}><ArrowLeft size={12} /> Back</button>
          <button className="auth-switch" onClick={logOut}>Log out</button>
        </div>
      )}

      {step === "oldLock" && (
        <div className="auth-card">
          <div className="auth-brand"><Lock size={18} /> We found your earlier agenda</div>
          <p className="auth-sub">It was locked with the passphrase you used before November 2026. Enter that passphrase to bring everything back.</p>
          {message}
          <form onSubmit={openOld}>
            <Secret label="Old passphrase" autoComplete="current-password" value={passphrase} onChange={setPassphrase} autoFocus />
            <button type="submit" disabled={busy}>{busy ? "Opening…" : "Open my earlier agenda"}</button>
          </form>
          <button className="auth-switch" onClick={() => go("create")}>I don't remember it. Start with an empty agenda.</button>
          <button className="auth-switch" onClick={logOut}>Log out</button>
        </div>
      )}
    </div>
  );
}

function Secret({ label, value, onChange, ...input }) {
  const [shown, setShown] = useState(false);
  return (
    <label>
      <span>{label}</span>
      <span className="auth-pass">
        <input type={shown ? "text" : "password"} required value={value} onChange={(e) => onChange(e.target.value)} {...input} />
        <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide what I typed" : "Show what I typed"}>
          {shown ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  );
}

function RecoveryKey({ value, email }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); } catch { /* the key can still be selected by hand */ }
  };
  return (
    <>
      <div className="auth-key">{value.slice(0, 14)}<br />{value.slice(15)}</div>
      <div className="auth-key-actions">
        <button type="button" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}</button>
        <button type="button" onClick={() => downloadRecoveryKey(value, email)}><Download size={14} /> Download</button>
      </div>
    </>
  );
}
