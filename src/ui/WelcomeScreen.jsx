/**
 * UI LAYER — WelcomeScreen
 * ------------------------------------------------------------------
 * What people see before they log in: what Daily Agenda is, a notebook
 * they can try, and how a day in the app goes. AuthGate decides WHEN to
 * show it; this file only draws it and reports which button was pressed.
 *
 * The notebook uses the app's real capture parser
 * (src/domain/captureParser.js), so what a visitor sees here is exactly
 * what they'll get after signing up. Whatever they type also feeds the
 * 9:00 checklist, the 1:00 focus timer and the 6:00 week. None of it is
 * saved or sent anywhere.
 *
 * Every claim on this page should stay true of the app. If a feature is
 * removed or security changes, update the copy here too.
 * ------------------------------------------------------------------
 */
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseCaptureText } from "../domain/captureParser.js";
import { CATEGORIES } from "../domain/taskModel.js";

// Fill these in when they're ready. A footer link only appears once it has
// a value, so nothing on the live page ever points nowhere.
const SUPPORT_EMAIL = "";
const PRIVACY_URL = "";
const TERMS_URL = "";

const SAMPLE_DAY = [
  "9am team standup @work ~15m",
  "finish deck for client !high @work",
  "12:30pm lunch with Sam @personal",
  "6pm grocery run @personal",
  "7pm run by the river @fitness ~30m",
  "call the dentist",
].join("\n");

const CATEGORY_COLORS = {
  work: "#86A8F2",
  personal: "#EE9B4F",
  fitness: "#4CC59A",
  goals: "#E3B84D",
  haveToDo: "#EC7C6C",
};

const MILESTONES = [
  { label: "Run 3K without stopping", done: true },
  { label: "Run 5K", done: true },
  { label: "Run 8K", done: false },
  { label: "Sign up for a race", done: false },
];

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function formatTime(dueTime) {
  if (!dueTime) return "Any time";
  const [h, m] = dueTime.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

function sortDay(text) {
  const seen = {};
  return parseCaptureText(text)
    .slice(0, 12)
    .map((draft) => {
      const title = capitalize(draft.title);
      seen[title] = (seen[title] || 0) + 1;
      const category = draft.category || "personal"; // same default the app uses
      return {
        id: `${title}#${seen[title]}`,
        title,
        dueTime: draft.dueTime,
        time: formatTime(draft.dueTime),
        high: draft.priority === "high",
        details: [draft.duration && `${draft.duration} min`, ...draft.tags.map((t) => `#${t}`)].filter(Boolean).join("  "),
        category: CATEGORIES[category].label,
        color: CATEGORY_COLORS[category],
      };
    })
    .sort((a, b) => (a.dueTime || "99:99").localeCompare(b.dueTime || "99:99"));
}

export default function WelcomeScreen({ onSignUp, onLogIn }) {
  const [text, setText] = useState(SAMPLE_DAY);
  const [done, setDone] = useState({ "Team standup#1": true });
  const pageRef = useRef(null);

  const items = useMemo(() => sortDay(text), [text]);
  const top = items.find((i) => i.high) || items[0];
  const unfinished = items.filter((i) => i !== top && !done[i.id]);
  const moved = unfinished[unfinished.length - 1];

  // Let the notebook grow with its text, so it never scrolls inside the page.
  useLayoutEffect(() => {
    const fit = () => {
      const el = pageRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    document.fonts?.ready.then(fit);
    return () => window.removeEventListener("resize", fit);
  }, [text]);

  const tryIt = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pageRef.current?.focus({ preventScroll: true });
    document.getElementById("welcome-try")?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  };

  const footerLinks = [
    PRIVACY_URL && { href: PRIVACY_URL, label: "Privacy policy" },
    TERMS_URL && { href: TERMS_URL, label: "Terms" },
    SUPPORT_EMAIL && { href: `mailto:${SUPPORT_EMAIL}`, label: SUPPORT_EMAIL },
  ].filter(Boolean);

  return (
    <div className="wl">
      <style>{styles}</style>

      <header className="wl-top wl-inset">
        <div className="wl-brand"><span className="wl-mark" aria-hidden="true" />Daily Agenda</div>
        <button type="button" className="wl-btn wl-btn-quiet" onClick={onLogIn}>Log in</button>
      </header>

      <main>
        <section className="wl-hero wl-inset">
          <h1>Your day, written the way you'd write it.</h1>
          <p>Daily Agenda is a private planner you type into like a notebook. It sorts your list, then keeps your week, goals and journal alongside it.</p>
          <div className="wl-actions">
            <button type="button" className="wl-btn wl-btn-main" onClick={onSignUp}>Create an account</button>
            <button type="button" className="wl-link" onClick={tryIt}>Try it first</button>
          </div>
        </section>

        <section id="welcome-try" className="wl-hour wl-try">
          <Time at="7:30" half="am" />
          <div className="wl-try-main">
            <div className="wl-try-intro">
              <h2>Empty your head onto the page</h2>
              <p id="welcome-hint">Type your own day over this one, one thing per line. The rest of the page will follow what you write.</p>
            </div>
            <div className="wl-notebook">
              <textarea
                ref={pageRef}
                className="wl-page"
                aria-label="Your day, one thing per line"
                aria-describedby="welcome-hint"
                spellCheck={false}
                maxLength={1500}
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <div className="wl-sorted">
                <h3>Sorted for you</h3>
                <ul>
                  {items.map((i) => (
                    <li key={i.id}>
                      <span className="wl-when">{i.time}</span>
                      <span className="wl-what">
                        <span className="wl-title">{i.title}</span>
                        <span className="wl-meta">
                          {i.high && <span className="wl-high">High priority</span>}
                          {i.details && <span>{i.details}</span>}
                          <span className="wl-cat"><span aria-hidden="true" style={{ background: i.color }} />{i.category}</span>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {items.length === 0 && <p className="wl-empty">Write a line on the page and it will show up here.</p>}
              </div>
            </div>
            <p className="wl-shortcuts">
              Plain sentences work. Shortcuts add detail: <code>9am</code> for a time, <code>!high</code> for priority, <code>@work</code> for a category, <code>~30m</code> for how long.
            </p>
          </div>
        </section>

        <Hour at="9:00" half="am" title="See what today holds" body="Check things off as you go. Reminders tell you what is due soon and what slipped past.">
          {items.length === 0 && <p className="wl-empty">Your list for the day shows up here.</p>}
          <ul className="wl-today">
            {items.map((i) => (
              <li key={i.id}>
                <button type="button" role="checkbox" aria-checked={!!done[i.id]} onClick={() => setDone((d) => ({ ...d, [i.id]: !d[i.id] }))}>
                  <Tick on={!!done[i.id]} />
                  <span className="wl-today-title">{i.title}</span>
                  <span className="wl-today-when">{i.time}</span>
                </button>
              </li>
            ))}
          </ul>
        </Hour>

        <Hour at="1:00" half="pm" title="Give one thing a full hour" body="Start the focus timer on whatever matters most and work on just that.">
          <div className="wl-focus">
            <div className="wl-focus-task">{top ? top.title : "Your most important task"}</div>
            <div className="wl-clock">42:18</div>
            <div className="wl-bar" aria-hidden="true"><span /></div>
          </div>
        </Hour>

        <Hour at="6:00" half="pm" title="Move what didn't get done" body="Give it a new date, or drag it across the week or month when you're on a computer.">
          <div className="wl-week">
            <div className="wl-day wl-day-now">
              <div className="wl-day-name">Today</div>
              <div className="wl-chip wl-chip-blue">{top ? top.title : "Your most important task"}</div>
              <div className="wl-gap" aria-hidden="true" />
            </div>
            <div className="wl-day">
              <div className="wl-day-name">Tomorrow</div>
              <div className="wl-chip wl-chip-blue">Send invoice</div>
              <div className="wl-chip wl-chip-orange wl-lifted">{moved ? moved.title : "Plan the week"}</div>
            </div>
            <div className="wl-day">
              <div className="wl-day-name">Day after</div>
              <div className="wl-chip wl-chip-green">Long run</div>
            </div>
          </div>
        </Hour>

        <Hour at="8:00" half="pm" title="Check in on a goal" body="Break big goals into milestones. Fitness and stats have their own pages too.">
          <div className="wl-goal">
            <div className="wl-goal-name">Run a 10K this spring</div>
            <ul>
              {MILESTONES.map((m) => (
                <li key={m.label} className={m.done ? "is-done" : ""}>
                  <Tick on={m.done} /><span>{m.label}<span className="wl-sr">{m.done ? ", done" : ", not done yet"}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </Hour>

        <Hour at="9:30" half="pm" title="Write a few lines before bed" body="The journal keeps every entry, and you can search all of them.">
          <p className="wl-journal">Got the big thing done before lunch, then actually left on time. The walk home was the best part of today. Want to do that more.</p>
        </Hour>

        <section className="wl-safe wl-inset">
          <div>
            <h2>Nobody else can read your agenda. Not even us.</h2>
            <p>Everything you write is encrypted on your device before it's saved. It opens with a passphrase that only you know. Nobody can reset it for you, so you'll also get a recovery key to keep somewhere safe.</p>
          </div>
          <dl>
            <div><dt>What you see</dt><dd className="wl-plain">6pm grocery run</dd></div>
            <div><dt>What we store</dt><dd className="wl-code">q7Vx0mLr9aZkT2fEwP4sHcY8uNdJ1bGo6RiQxW3t</dd></div>
          </dl>
        </section>

        <section className="wl-start wl-inset">
          <div>
            <h2>Start your first page</h2>
            <button type="button" className="wl-btn wl-btn-main" onClick={onSignUp}>Create an account</button>
          </div>
          <ol>
            <li><strong>Sign up</strong> with your email and a password, then confirm your email.</li>
            <li><strong>Choose a passphrase</strong> to lock your agenda, and save the recovery key we give you in case you forget it.</li>
            <li><strong>Write down today.</strong> Log in on your phone, tablet or computer to pick it back up.</li>
          </ol>
        </section>
      </main>

      <footer className="wl-foot wl-inset">
        <span>Daily Agenda</span>
        {footerLinks.length > 0 && (
          <nav aria-label="Footer">{footerLinks.map((l) => <a key={l.label} href={l.href}>{l.label}</a>)}</nav>
        )}
      </footer>
      <div className="wl-margin" aria-hidden="true" />
    </div>
  );
}

function Time({ at, half }) {
  return <div className="wl-time">{at}<span> {half}</span></div>;
}

function Hour({ at, half, title, body, children }) {
  return (
    <section className="wl-hour">
      <Time at={at} half={half} />
      <div className="wl-hour-body">
        <div><h2>{title}</h2><p>{body}</p></div>
        <div>{children}</div>
      </div>
    </section>
  );
}

function Tick({ on }) {
  return (
    <svg className={"wl-tick" + (on ? " is-on" : "")} aria-hidden="true" width="22" height="22" viewBox="0 0 20 20" fill="none">
      <rect x="1" y="1" width="18" height="18" rx="5" strokeWidth="1.5" />
      {on && <path d="M5.5 10.3l3 3 6-6.6" stroke="#0A101B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap');

  .wl {
    --gut: clamp(110px, 17vw, 236px); /* where the red margin line sits */
    --in: clamp(22px, 3vw, 40px);
    --out: clamp(20px, 5vw, 72px);
    --serif: 'Newsreader', Georgia, serif;
    --mono: 'IBM Plex Mono', ui-monospace, monospace;
    --bg: #0A101B; --surface: #111A29; --surface-2: #17223A; --surface-3: #1F2C47;
    --line: #26344F; --rule: #2F3E5B;
    --text: #E8ECF4; --text-2: #B2BCCD; --blue: #86A8F2; --orange: #EE9B4F; --green: #4CC59A;
    color-scheme: dark;
    position: relative; min-height: 100vh; overflow-x: hidden;
    background: var(--bg); color: var(--text);
    font-family: 'Inter', system-ui, sans-serif; font-size: 16px; line-height: 1.55;
  }
  .wl, .wl * { box-sizing: border-box; }
  .wl ul { list-style: none; }
  .wl button { cursor: pointer; }
  .wl :focus-visible { outline: 3px solid var(--orange); outline-offset: 3px; }
  .wl h1, .wl h2 { font-family: var(--serif); font-weight: 500; text-wrap: balance; }
  .wl h2 { font-size: clamp(28px, 3.1vw, 40px); line-height: 1.12; letter-spacing: -0.018em; }
  .wl-inset { padding-left: calc(var(--gut) + var(--in)); padding-right: var(--out); }
  .wl-margin { position: absolute; top: 0; bottom: 0; left: var(--gut); width: 1px; background: rgba(236,124,108,0.5); pointer-events: none; }
  .wl-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  .wl-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding-top: 22px; padding-bottom: 22px; }
  .wl-brand { display: flex; align-items: center; gap: 10px; font-family: var(--serif); font-size: 23px; font-weight: 600; }
  .wl-mark { width: 12px; height: 12px; background: var(--orange); transform: rotate(45deg); }
  .wl .wl-btn { border-radius: 9px; font-weight: 600; }
  .wl .wl-btn-main { min-height: 50px; padding: 0 24px; border: none; background: var(--blue); color: var(--bg); font-size: 16px; }
  .wl .wl-btn-main:hover { background: #A0BBF6; }
  .wl .wl-btn-quiet { min-height: 44px; padding: 0 18px; border: 1px solid rgba(255,255,255,0.28); background: transparent; color: var(--text); font-size: 15px; }
  .wl .wl-btn-quiet:hover { border-color: rgba(255,255,255,0.5); }
  .wl .wl-link { min-height: 44px; border: none; background: none; color: var(--blue); font-size: 16px; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }

  .wl-hero { padding-top: 52px; padding-bottom: 72px; }
  .wl-hero h1 { font-size: clamp(42px, 6.6vw, 86px); line-height: 1; letter-spacing: -0.028em; max-width: 12ch; }
  .wl-hero p { margin-top: 26px; font-size: 19px; color: var(--text-2); max-width: 54ch; }
  .wl-actions { margin-top: 28px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 22px; }

  .wl-hour { display: grid; grid-template-columns: var(--gut) minmax(0, 1fr); border-top: 1px solid var(--line); }
  .wl-time { padding: 49px 16px 0 0; text-align: right; font-family: var(--serif); font-size: 30px; line-height: 1.15; color: var(--text-2); font-variant-numeric: tabular-nums; }
  .wl-time span { font-size: 0.68em; }
  .wl-hour-body { padding: 44px var(--out) 56px var(--in); display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 26px 56px; align-items: start; }
  .wl-hour-body > div { min-width: 0; }
  .wl-hour-body h2 + p { margin-top: 12px; font-size: 17px; color: var(--text-2); max-width: 44ch; }

  .wl-try { background: var(--surface); scroll-margin-top: 0; }
  .wl-try-main { min-width: 0; padding-top: 44px; }
  .wl-try-intro { padding: 0 var(--out) 26px var(--in); }
  .wl-try-intro p { margin-top: 12px; font-size: 17px; color: var(--text-2); max-width: 58ch; }
  .wl-notebook { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
  .wl .wl-page {
    display: block; width: 100%; min-height: 344px; resize: none; overflow: hidden; border: none; border-radius: 0;
    padding: 0 20px 0 var(--in); font-family: var(--serif); font-size: 22px; line-height: 43px;
    color: var(--text); caret-color: var(--orange); background-color: transparent;
    background-image: repeating-linear-gradient(transparent 0, transparent 42px, var(--rule) 42px, var(--rule) 43px);
  }
  .wl .wl-page:focus-visible { outline-offset: -3px; }
  .wl-sorted { min-width: 0; padding: 14px var(--out) 26px min(28px, var(--in)); background: var(--surface-2); }
  .wl-sorted h3 { margin-bottom: 8px; font-size: 15px; font-weight: 600; }
  .wl-sorted li { display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 12px; padding: 9px 0; border-top: 1px solid rgba(255,255,255,0.1); }
  .wl-when { font-size: 14px; line-height: 25px; color: var(--text-2); font-variant-numeric: tabular-nums; }
  .wl-what { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 14px; min-width: 0; }
  .wl-title { font-weight: 500; min-width: 0; overflow-wrap: anywhere; }
  .wl-meta { display: flex; flex-wrap: wrap; gap: 0 12px; font-size: 13.5px; line-height: 25px; color: var(--text-2); }
  .wl-high { color: #EC7C6C; font-weight: 600; }
  .wl-cat { display: inline-flex; align-items: center; gap: 6px; }
  .wl-cat > span { width: 9px; height: 9px; border-radius: 2px; }
  .wl-empty { margin: 8px 0; color: var(--text-2); }
  .wl-shortcuts { padding: 16px var(--out) 20px var(--in); font-size: 15px; line-height: 1.8; color: var(--text-2); }
  .wl-shortcuts code { font-family: var(--mono); color: var(--text); }

  .wl-tick { flex: none; }
  .wl-tick rect { fill: var(--bg); stroke: #6B7890; }
  .wl-tick.is-on rect { fill: var(--green); stroke: var(--green); }
  .wl .wl-today button { width: 100%; min-height: 52px; display: flex; align-items: center; gap: 13px; padding: 8px 0; border: none; border-bottom: 1px solid var(--line); background: none; color: var(--text); font-size: 16px; text-align: left; }
  .wl-today-title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .wl-today-when { flex: none; font-size: 14px; color: var(--text-2); }
  .wl .wl-today [aria-checked="true"] .wl-today-title { color: #98A3B6; text-decoration: line-through; }

  .wl-focus { padding: 24px 28px 28px; border-radius: 14px; background: var(--surface-3); }
  .wl-focus-task { font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
  .wl-clock { margin-top: 14px; font-family: var(--serif); font-size: 84px; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .wl-bar { margin-top: 20px; height: 6px; border-radius: 3px; background: rgba(255,255,255,0.2); }
  .wl-bar span { display: block; width: 30%; height: 6px; border-radius: 3px; background: var(--orange); }

  .wl-week { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid var(--rule); border-radius: 12px; overflow: hidden; font-size: 13.5px; line-height: 1.35; font-weight: 500; }
  .wl-day { min-height: 180px; padding: 12px 10px 18px; }
  .wl-day + .wl-day { border-left: 1px solid var(--line); }
  .wl-day-now { background: var(--surface-2); }
  .wl-day-name { padding-bottom: 10px; color: var(--text-2); }
  .wl-chip { padding: 8px 9px; border-radius: 6px; overflow-wrap: anywhere; }
  .wl-chip-blue { background: #22304B; color: var(--blue); }
  .wl-chip-green { background: #1A3038; color: #6FD3AF; }
  .wl-chip-orange { background: #352B26; color: #F0B27A; }
  .wl-lifted { margin-top: 8px; transform: rotate(-2.5deg); box-shadow: 0 12px 20px -8px rgba(0,0,0,0.8); }
  .wl-gap { margin-top: 6px; height: 36px; border: 1px dashed #6B7890; border-radius: 6px; }

  .wl-goal { padding: 22px 26px; border: 1px solid var(--rule); border-radius: 14px; background: var(--surface); }
  .wl-goal-name { font-family: var(--serif); font-size: 25px; line-height: 1.2; }
  .wl-goal ul { margin-top: 16px; display: flex; flex-direction: column; gap: 12px; }
  .wl-goal li { display: flex; align-items: center; gap: 11px; }
  .wl-goal li.is-done { color: #98A3B6; }
  .wl-journal { font-family: var(--serif); font-size: 23px; line-height: 40px; background-image: repeating-linear-gradient(transparent 0, transparent 39px, var(--rule) 39px, var(--rule) 40px); }

  .wl-safe, .wl-start { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 36px 56px; }
  .wl-safe h2, .wl-start h2 { font-size: clamp(32px, 3.8vw, 48px); line-height: 1.08; letter-spacing: -0.02em; }
  .wl-safe { align-items: center; padding-top: 76px; padding-bottom: 80px; background: var(--surface-2); }
  .wl-safe p { margin-top: 18px; font-size: 17px; color: var(--text-2); max-width: 48ch; }
  .wl-safe dl { border-radius: 14px; overflow: hidden; background: var(--bg); }
  .wl-safe dl > div { padding: 20px 24px; }
  .wl-safe dl > div + div { background: var(--surface-3); }
  .wl-safe dt { font-size: 15px; color: var(--text-2); }
  .wl-safe dd { margin-top: 6px; font-size: 25px; line-height: 1.3; }
  .wl-plain { font-family: var(--serif); }
  .wl-safe .wl-code { font-family: var(--mono); font-size: 16px; line-height: 1.6; overflow-wrap: anywhere; }
  .wl-start { padding-top: 80px; padding-bottom: 84px; }
  .wl-start .wl-btn { margin-top: 24px; }
  .wl-start ol { padding-left: 24px; font-size: 17px; display: flex; flex-direction: column; gap: 16px; }
  .wl-start li { padding-left: 8px; }
  .wl-start strong { font-weight: 600; }

  .wl-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 28px; padding-top: 24px; padding-bottom: 24px; border-top: 1px solid var(--line); font-size: 15px; color: var(--text-2); }
  .wl-foot nav { display: flex; flex-wrap: wrap; gap: 8px 24px; }
  .wl-foot a { color: var(--blue); }

  @media (max-width: 700px) {
    .wl { --gut: 22px; --in: 20px; --out: 20px; }
    .wl-hour { display: block; padding-left: var(--gut); }
    .wl-time { padding: 34px 0 0 var(--in); text-align: left; }
    .wl-hour-body { padding-top: 8px; padding-bottom: 44px; }
    .wl-try-main { padding-top: 8px; }
  }
`;
