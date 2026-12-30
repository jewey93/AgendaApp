// Shared by every screen between the welcome page and the app itself.
export const authStyles = `
  .auth-screen, .auth-screen * { box-sizing: border-box; }
  .auth-screen {
    min-height: 100vh;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #0F1520;
    font-family: 'Inter', system-ui, sans-serif;
    color: #E8ECF1;
    padding: 20px;
  }
  .auth-loading { display:flex; align-items:center; gap:10px; color:#93A0B4; padding: 32px 28px; }
  .spin { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .auth-shell {
    display: flex;
    width: 100%;
    max-width: 900px;
    min-height: 540px;
    border-radius: 20px;
    overflow: hidden;
    box-shadow: 0 30px 80px rgba(0,0,0,0.4);
  }
  .auth-visual {
    flex: 1 1 44%;
    background: linear-gradient(160deg, #16203a, #0F1520 70%);
    padding: 44px 40px;
    display: flex;
    align-items: center;
    position: relative;
    overflow: hidden;
  }
  .auth-visual::before {
    content: "";
    position: absolute;
    top: -60px; right: -60px;
    width: 260px; height: 260px;
    background: radial-gradient(circle, rgba(91,141,239,0.25), transparent 70%);
  }
  .auth-visual-inner { position: relative; z-index: 1; width: 100%; }
  .auth-visual-brand { display:flex; align-items:center; gap:8px; font-weight:700; font-size:19px; color:#F5A25E; margin-bottom:10px; }
  .auth-visual-tag { color:#93A0B4; font-size:13.5px; margin-bottom:26px; max-width:280px; line-height:1.55; }
  .auth-mock-card {
    background: #161E2C;
    border: 1px solid #26314480;
    border-radius: 14px;
    padding: 16px 18px;
    box-shadow: 0 16px 36px rgba(0,0,0,0.35);
    max-width: 300px;
  }
  .auth-mock-head { display:flex; justify-content:space-between; align-items:baseline; font-weight:700; font-size:13px; margin-bottom:10px; color:#E8ECF1; }
  .auth-mock-date { color:#93A0B4; font-weight:500; font-size:11.5px; }
  .auth-mock-row { display:flex; align-items:center; gap:8px; padding:7px 0; font-size:12px; border-top:1px solid #22304480; }
  .auth-mock-row:first-of-type { border-top:none; }
  .auth-mock-dot { width:7px; height:7px; border-radius:50%; flex-shrink:0; }
  .auth-mock-check {
    width:14px; height:14px; border-radius:5px; background:#3FBF8C; color:#0F1520;
    font-size:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; font-weight:700;
  }
  .auth-mock-time { color:#93A0B4; font-family: ui-monospace, 'Courier New', monospace; font-size:11px; width:38px; flex-shrink:0; }
  .auth-mock-title { color:#E8ECF1; }
  .auth-mock-row.done .auth-mock-title { color:#93A0B4; text-decoration: line-through; }
  .auth-mock-progress { height:5px; background:#1C2536; border-radius:4px; overflow:hidden; margin-top:12px; }
  .auth-mock-progress-fill { height:100%; width:45%; background:#5B8DEF; }

  .auth-panel {
    flex: 1 1 56%;
    background: #161E2C;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 40px 32px;
  }
  .auth-panel .auth-card { box-shadow: none; border: none; }
  .auth-panel .auth-loading { padding: 0; }

  @media (max-width: 760px) {
    .auth-visual { display: none; }
    .auth-shell { box-shadow: none; border-radius: 0; min-height: auto; max-width: 400px; }
    .auth-panel { background: transparent; padding: 0; }
    .auth-panel .auth-card { box-shadow: 0 20px 60px rgba(0,0,0,0.35); border: 1px solid #26314480; }
  }

  .auth-card {
    background: #161E2C;
    border: 1px solid #26314480;
    border-radius: 16px;
    padding: 32px 28px;
    width: 100%;
    max-width: 360px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.35);
  }
  .auth-brand { display:flex; align-items:center; gap:8px; font-weight:700; font-size:18px; color:#F5A25E; margin-bottom:4px; }
  .auth-sub { color:#93A0B4; font-size:13px; margin-bottom:18px; line-height:1.5; }
  .auth-msg { font-size:12.5px; padding:8px 10px; border-radius:8px; margin-bottom:12px; }
  .auth-msg.error { background: rgba(239,111,102,0.15); color:#EF6F66; }
  .auth-msg.notice { background: rgba(63,191,140,0.15); color:#3FBF8C; }
  .auth-card form { display:flex; flex-direction:column; gap:14px; }
  .auth-card label { display:flex; flex-direction:column; gap:5px; font-size:12px; font-weight:600; color:#93A0B4; }
  .auth-card input {
    border:1px solid #2A3547; border-radius:8px; padding:9px 11px;
    background:#1C2536; color:#E8ECF1; font-size:13.5px; outline:none;
  }
  .auth-card input:focus { border-color:#5B8DEF; }
  .auth-card button[type="submit"] {
    display:flex; align-items:center; justify-content:center; gap:7px;
    background:#5B8DEF; color:#fff; border:none; padding:10px 14px;
    border-radius:9px; font-weight:600; font-size:13.5px; cursor:pointer; margin-top:4px;
  }
  .auth-card button[type="submit"]:disabled { opacity:0.6; cursor:default; }
  .auth-switch {
    display:block; width:100%; text-align:center; background:none; border:none;
    color:#93A0B4; font-size:12.5px; margin-top:12px; cursor:pointer; text-decoration:underline;
  }

  /* Passphrase and recovery key screens (EncryptionGate) */
  .auth-solo .auth-card { max-width: 420px; }
  .auth-card p + p { margin-top: -8px; }
  .auth-note { background:#1C2536; color:#C3CDDC; border-radius:8px; padding:10px 12px; font-size:12.5px; line-height:1.55; margin-bottom:16px; }
  .auth-note.warn { background:rgba(240,183,94,0.12); color:#F0B75E; }
  .auth-note strong { display:block; font-size:13.5px; margin-bottom:3px; }
  .auth-pass { position:relative; display:block; }
  .auth-card .auth-pass input { width:100%; padding-right:40px; }
  .auth-pass button { position:absolute; right:2px; top:0; bottom:0; width:36px; display:flex; align-items:center; justify-content:center; background:none; border:none; color:#93A0B4; cursor:pointer; }
  .auth-card label.auth-check { flex-direction:row; align-items:flex-start; gap:9px; font-weight:400; font-size:12.5px; line-height:1.5; cursor:pointer; }
  .auth-check input { width:16px; height:16px; margin-top:1px; flex-shrink:0; accent-color:#5B8DEF; }
  .auth-key { background:#0F1520; border:1px solid #2A3547; border-radius:10px; padding:16px 12px; text-align:center; font-family:'IBM Plex Mono', ui-monospace, monospace; font-size:17px; line-height:1.8; letter-spacing:0.04em; color:#E8ECF1; user-select:all; }
  .auth-key-actions { display:flex; gap:8px; margin:10px 0 18px; }
  .auth-key-actions button { flex:1; display:flex; align-items:center; justify-content:center; gap:6px; min-height:38px; background:#1C2536; color:#E8ECF1; border:1px solid #2A3547; border-radius:8px; font-size:12.5px; font-weight:600; cursor:pointer; }
  .auth-danger { width:100%; min-height:40px; background:#C9473D; color:#fff; border:none; border-radius:9px; font-weight:600; font-size:13.5px; cursor:pointer; }
  .auth-danger:disabled { opacity:0.6; cursor:default; }
  .auth-hidden { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
  .auth-screen :focus-visible { outline:2px solid #F5A25E; outline-offset:2px; }
`;
