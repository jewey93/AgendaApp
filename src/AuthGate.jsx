import React, { useEffect, useState } from "react";
import { supabase } from "./data/supabaseClient";
import EncryptionGate from "./EncryptionGate.jsx";
import WelcomeScreen from "./ui/WelcomeScreen.jsx";
import { authStyles } from "./ui/authStyles.js";
import { LogIn, UserPlus, Loader2, Sparkles, KeyRound, ArrowLeft, ShieldCheck } from "lucide-react";

export default function AuthGate() {
  const [session, setSession] = useState(undefined); // undefined = loading, null = logged out
  const [mode, setMode] = useState("welcome"); // welcome | login | signup | forgot | reset
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Two-factor gate: 'unknown' while we check the account's assurance
  // level, 'required' when a verified 2FA factor exists and this session is
  // still at aal1 (needs a code), 'passed' once it's satisfied (or none set
  // up). See Supabase MFA: getAuthenticatorAssuranceLevel.
  const [mfaStatus, setMfaStatus] = useState("unknown");
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      setSession(sess);
      if (!sess) setMfaStatus("unknown");
      // Clicking the "reset password" link in the email brings the person
      // back with a temporary recovery session and this event fires — that's
      // the signal to show the "choose a new password" form instead of the
      // normal dashboard, even though `sess` is technically truthy here.
      if (event === "PASSWORD_RECOVERY") setMode("reset");
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Welcome screen <-> login/sign-up. Each step from the welcome screen adds
  // a browser history entry, so the phone's or browser's Back button returns
  // to the welcome screen instead of leaving the site.
  useEffect(() => {
    const onBack = (e) => {
      const next = e.state?.authMode || "welcome";
      setMode((m) => (m === "reset" ? m : next));
      setError(""); setNotice("");
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  const openForm = (next) => {
    window.history.pushState({ authMode: next }, "");
    clearMessages();
    setMode(next);
    window.scrollTo(0, 0);
  };

  // Whenever we have a (non-recovery) session, work out whether 2FA still
  // needs to be satisfied for this session before the app is shown.
  useEffect(() => {
    if (!session || mode === "reset") return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (cancelled) return;
        if (error) { setMfaStatus("passed"); return; } // fail open to password-only rather than lock out
        const needs = data?.nextLevel === "aal2" && data?.currentLevel !== "aal2";
        setMfaStatus(needs ? "required" : "passed");
      } catch { if (!cancelled) setMfaStatus("passed"); }
    })();
    return () => { cancelled = true; };
  }, [session, mode]);

  const submitMfa = async (e) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const { data: factorsData, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const factor = (factorsData?.totp || []).find((f) => f.status === "verified") || factorsData?.totp?.[0];
      if (!factor) { setMfaStatus("passed"); return; }
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: mfaCode.trim() });
      if (error) throw error;
      setMfaCode("");
      setMfaStatus("passed");
    } catch (err) {
      setError(err.message || "That code didn't match. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const clearMessages = () => { setError(""); setNotice(""); };

  const submit = async (e) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setNotice("Account created. Check your email to confirm, then log in.");
        setMode("login");
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const submitForgotPassword = async (e) => {
    e.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (error) throw error;
      setNotice("If an account exists for that email, a reset link is on its way. It'll bring you back here to choose a new password.");
    } catch (err) {
      setError(err.message || "Something went wrong sending the reset email.");
    } finally {
      setBusy(false);
    }
  };

  const submitNewPassword = async (e) => {
    e.preventDefault();
    clearMessages();
    if (newPassword.length < 6) return setError("Use at least 6 characters.");
    if (newPassword !== confirmNewPassword) return setError("Passwords don't match.");
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNotice("Password updated. You're logged in.");
      setMode("login");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (err) {
      setError(err.message || "Something went wrong updating your password.");
    } finally {
      setBusy(false);
    }
  };

  if (session === undefined) {
    // Plain on purpose: this shows for a moment before we know whether to
    // open the app or the welcome screen, so it shouldn't look like either.
    return (
      <div className="auth-screen">
        <style>{authStyles}</style>
        <div className="auth-loading"><Loader2 size={22} className="spin" /> Loading…</div>
      </div>
    );
  }

  // The password-recovery link logs the person into a temporary session —
  // intercept that here regardless of the normal `!session` branch below.
  if (session && mode === "reset") {
    return (
      <AuthShell>
        <div className="auth-card">
          <div className="auth-brand"><KeyRound size={18} /> Choose a new password</div>
          <p className="auth-sub">Choose a new password for your account.</p>
          {error && <div className="auth-msg error">{error}</div>}
          {notice && <div className="auth-msg notice">{notice}</div>}
          <form onSubmit={submitNewPassword}>
            <label>
              <span>New password</span>
              <input type="password" autoComplete="new-password" required minLength={6} autoFocus value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 6 characters" />
            </label>
            <label>
              <span>Confirm new password</span>
              <input type="password" autoComplete="new-password" required minLength={6} value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)} />
            </label>
            <button type="submit" disabled={busy}>
              <KeyRound size={16} /> {busy ? "Updating…" : "Update password"}
            </button>
          </form>
        </div>
      </AuthShell>
    );
  }

  if (!session) {
    if (mode === "welcome") {
      return <WelcomeScreen onSignUp={() => openForm("signup")} onLogIn={() => openForm("login")} />;
    }

    if (mode === "forgot") {
      return (
        <AuthShell>
          <div className="auth-card">
            <div className="auth-brand"><KeyRound size={18} /> Reset your password</div>
            <p className="auth-sub">Enter your account email and we'll send a link to reset your login password.</p>
            {error && <div className="auth-msg error">{error}</div>}
            {notice && <div className="auth-msg notice">{notice}</div>}
            <form onSubmit={submitForgotPassword}>
              <label>
                <span>Email</span>
                <input type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </label>
              <button type="submit" disabled={busy}>
                <KeyRound size={16} /> {busy ? "Sending…" : "Send reset link"}
              </button>
            </form>
            <button className="auth-switch" onClick={() => { setMode("login"); clearMessages(); }}>
              <ArrowLeft size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} /> Back to log in
            </button>
          </div>
        </AuthShell>
      );
    }

    return (
      <AuthShell>
        <div className="auth-card">
          <div className="auth-brand"><Sparkles size={18} /> Daily Agenda</div>
          <p className="auth-sub">{mode === "login" ? "Log in to your dashboard" : "Create your account"}</p>

          {error && <div className="auth-msg error">{error}</div>}
          {notice && <div className="auth-msg notice">{notice}</div>}

          <form onSubmit={submit}>
            <label>
              <span>Email</span>
              <input type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            <label>
              <span>Password</span>
              <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
            </label>
            <button type="submit" disabled={busy}>
              {mode === "login" ? <LogIn size={16} /> : <UserPlus size={16} />}
              {busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}
            </button>
          </form>

          {mode === "login" && (
            <button className="auth-switch" onClick={() => { setMode("forgot"); clearMessages(); }}>
              Forgot password?
            </button>
          )}
          <button
            className="auth-switch"
            onClick={() => { setMode(mode === "login" ? "signup" : "login"); clearMessages(); }}
          >
            {mode === "login" ? "Need an account? Sign up" : "Already have an account? Log in"}
          </button>
          <button className="auth-switch" onClick={() => { setMode("welcome"); clearMessages(); window.scrollTo(0, 0); }}>
            <ArrowLeft size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} /> Back to welcome page
          </button>
        </div>
      </AuthShell>
    );
  }

  // Signed in with password, but a verified 2FA factor exists and this
  // session hasn't cleared it yet — ask for the authenticator code before
  // handing off to the app.
  if (session && mfaStatus === "required") {
    return (
      <AuthShell>
        <div className="auth-card">
          <div className="auth-brand"><ShieldCheck size={18} /> Two-factor verification</div>
          <p className="auth-sub">Enter the 6-digit code from your authenticator app to finish signing in.</p>
          {error && <div className="auth-msg error">{error}</div>}
          <form onSubmit={submitMfa}>
            <label>
              <span>Authentication code</span>
              <input
                type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6}
                autoFocus required value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
              />
            </label>
            <button type="submit" disabled={busy || mfaCode.length < 6}>
              <ShieldCheck size={16} /> {busy ? "Verifying…" : "Verify"}
            </button>
          </form>
          <button className="auth-switch" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </AuthShell>
    );
  }

  if (mfaStatus === "unknown") {
    return (
      <AuthShell>
        <div className="auth-loading"><Loader2 size={22} className="spin" /> Checking…</div>
      </AuthShell>
    );
  }

  // Signed in. The agenda itself is locked with a passphrase that never
  // reaches the server, so there's one more step before the app opens.
  return (
    <EncryptionGate
      key={session.user.id}
      session={session}
      loginPassword={password}
      onLogout={() => { setPassword(""); return supabase.auth.signOut(); }}
    />
  );
}

/**
 * Wraps every auth screen (loading / login / signup / forgot / reset) in
 * the same split layout: a brand panel with a small hand-drawn mock of
 * the app's own Today view on one side, the real form on the other. The
 * plain single-card version this replaced just said "Daily Agenda" in
 * text — nothing about it looked like a scheduling app. On narrow
 * screens the visual panel is dropped and only the form shows, so
 * mobile logins stay just as quick as before.
 */
function AuthShell({ children }) {
  return (
    <div className="auth-screen">
      <style>{authStyles}</style>
      <div className="auth-shell">
        <AuthVisual />
        <div className="auth-panel">{children}</div>
      </div>
    </div>
  );
}

function AuthVisual() {
  return (
    <div className="auth-visual">
      <div className="auth-visual-inner">
        <div className="auth-visual-brand"><Sparkles size={20} /> Daily Agenda</div>
        <p className="auth-visual-tag">Plan your day, one task at a time — capture, schedule, and check things off without losing the big picture.</p>
        <div className="auth-mock-card">
          <div className="auth-mock-head"><span>Today</span><span className="auth-mock-date">Sat, Jul 25</span></div>
          <div className="auth-mock-row">
            <span className="auth-mock-dot" style={{ background: "#F5A25E" }} />
            <span className="auth-mock-time">07:00</span>
            <span className="auth-mock-title">30 min run</span>
          </div>
          <div className="auth-mock-row done">
            <span className="auth-mock-check">✓</span>
            <span className="auth-mock-time">09:30</span>
            <span className="auth-mock-title">Reply to emails</span>
          </div>
          <div className="auth-mock-row">
            <span className="auth-mock-dot" style={{ background: "#5B8DEF" }} />
            <span className="auth-mock-time">11:00</span>
            <span className="auth-mock-title">Ship weekly report</span>
          </div>
          <div className="auth-mock-row">
            <span className="auth-mock-dot" style={{ background: "#6FCF97" }} />
            <span className="auth-mock-time">18:00</span>
            <span className="auth-mock-title">Grocery run</span>
          </div>
          <div className="auth-mock-progress"><div className="auth-mock-progress-fill" /></div>
        </div>
      </div>
    </div>
  );
}
