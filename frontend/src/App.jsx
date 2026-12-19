import { useEffect, useMemo, useState } from "react";
import { api, apiBase, setApiBase } from "./api.js";

const heat = (w) => `hsl(${210 - 185 * (w / 10)} ${45 + w * 3}% ${38 + w * 1.6}%)`;
const SC = 104, OX = 70, OY = 96, R = 36;
const px = (x) => OX + x * SC, py = (y) => OY + y * SC;
const seats = (g) => (g.wheelchair ? 2 : 1);

export default function App() {
  const [id, setId] = useState(localStorage.getItem("shaadi_event") || "");
  const [ev, setEv] = useState(null), [plan, setPlan] = useState(null), [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(""), [msg, setMsg] = useState(null), [moved, setMoved] = useState(new Set());
  const [url, setUrl] = useState(apiBase());
  const [fam, setFam] = useState({ surname: "", adults: 2, children: 0, elders: 0, wheelchair: false });
  const [pair, setPair] = useState({ a: "", b: "" }), [find, setFind] = useState("");

  const run = async (label, fn) => {
    setBusy(label); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ err: true, text: e.message }); } finally { setBusy(""); }
  };
  const apply = (r) => { if (r.event) setEv(r.event); if (r.plan) setPlan(r.plan); };
  useEffect(() => { if (id && apiBase()) run("Loading", async () => apply(await api.get(id))); }, []);

  const byId = useMemo(() => Object.fromEntries((ev?.guests || []).map((g) => [g.id, g])), [ev]);
  const byName = useMemo(() => Object.fromEntries((ev?.guests || []).map((g) => [g.name, g])), [ev]);
  const byT = useMemo(() => {
    const m = {};
    for (const [gid, t] of Object.entries(plan?.assignments || {})) if (t && byId[gid]) (m[t] ||= []).push(byId[gid]);
    return m;
  }, [plan, byId]);

  const create = () => run("Building the hall", async () => {
    const r = await api.create(); localStorage.setItem("shaadi_event", r.event.id);
    setId(r.event.id); setEv(r.event); setPlan(null); setMoved(new Set()); setSel(null);
  });
  const solve = (mode) => run(mode === "repair" ? "Repairing with minimal moves" : "Solving 400 seats", async () => {
    const r = await api.solve(id, mode); apply(r); setMoved(new Set(r.plan.moved));
    setMsg({ text: `Plan v${r.plan.version} ready. ${r.plan.stats.hardViolations === 0 ? "Every rule is met." : "Some rules are still broken."} ${r.plan.moved.length} guests moved.` });
  });
  const rsvp = () => run("Seating the new family", async () => {
    const r = await api.rsvp(id, fam); apply(r); setMoved(new Set(r.plan.moved));
    const t = r.plan.assignments[r.added[0]]; setSel(t);
    setMsg({ text: `${fam.surname || "The family"} seated at ${t}. ${r.plan.moved.length} existing guests moved.` });
  });
  const setSeparate = (list) => run("Updating rules", async () => {
    const r = await api.update(id, { separate: list }); setEv(r.event);
    const s = await api.solve(id, "repair"); apply(s); setMoved(new Set(s.plan.moved));
  });
  const addPair = () => {
    const a = byName[pair.a], b = byName[pair.b];
    if (!a || !b || a.id === b.id) return setMsg({ err: true, text: "Pick two different guests from the list." });
    setPair({ a: "", b: "" }); setSeparate([...ev.separate, [a.id, b.id]]);
  };
  const exportCsv = () => run("Exporting", async () => { window.location.href = (await api.exportCsv(id)).url; });
  const locate = (name) => { setFind(name); const g = byName[name]; const t = g && plan?.assignments[g.id]; if (t) setSel(t); };

  if (!apiBase()) return (
    <div className="gate"><h1>Shaadi Seating Solver</h1>
      <p>Paste the SolverApiUrl printed by deploy.sh.</p>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.execute-api.region.amazonaws.com" />
      <button className="primary" onClick={() => { setApiBase(url); location.reload(); }}>Connect</button></div>
  );

  const st = plan?.stats, members = sel ? byT[sel] || [] : [];
  return (
    <>
      <header>
        <div><h1>Shaadi Seating Solver</h1><p>{ev ? `${ev.name} · ${ev.guests.length} guests · ${ev.tables.length} tables` : "Seat every guest, keep the peace, keep grandparents warm."}</p></div>
        <div className="actions">
          {!ev && <button className="primary" onClick={create} disabled={!!busy}>Load the 400-guest wedding</button>}
          {ev && <>
            <button className="primary" onClick={() => solve("full")} disabled={!!busy}>Solve from scratch</button>
            <button onClick={() => solve("repair")} disabled={!!busy || !plan}>Repair, move few</button>
            <button onClick={exportCsv} disabled={!!busy || !plan}>Download CSV</button></>}
        </div>
      </header>
      {(busy || msg) && <div className={"banner" + (msg?.err ? " err" : "")} role="status">{busy ? busy + "…" : msg.text}</div>}
      <main>
        <section className="hall">
          {!ev ? <p className="empty">Load the demo wedding to see the hall. Warm tables glow near the heaters; doors let the draught in.</p> : (
            <svg viewBox="0 0 764 760" role="img" aria-label="Floor plan">
              <defs><radialGradient id="glow"><stop offset="0" stopColor="#ffb347" stopOpacity=".55" /><stop offset="1" stopColor="#ffb347" stopOpacity="0" /></radialGradient></defs>
              <rect x="150" y="14" width="464" height="34" rx="4" className="stage" /><text x="382" y="37" className="lbl" textAnchor="middle">Stage</text>
              {ev.venue.heaters.map(([x, y], i) => <circle key={i} cx={px(x)} cy={py(y)} r="95" fill="url(#glow)" />)}
              {ev.venue.doors.map(([x, y], i) => <g key={i}><rect x={px(x) - 28} y={py(y) - 10} width="56" height="20" rx="3" className="door" /><text x={px(x)} y={py(y) + 4} className="lbl" textAnchor="middle">Door ❄</text></g>)}
              {ev.tables.map((t) => {
                const m = byT[t.id] || [], load = m.reduce((s, g) => s + seats(g), 0);
                const hasMoved = m.some((g) => moved.has(g.id));
                return (
                  <g key={t.id} className={"tbl" + (sel === t.id ? " sel" : "") + (hasMoved ? " moved" : "")} onClick={() => setSel(t.id)} tabIndex="0" onKeyDown={(e) => e.key === "Enter" && setSel(t.id)}>
                    <circle cx={px(t.x)} cy={py(t.y)} r={R} fill={heat(t.warmth)} />
                    <circle cx={px(t.x)} cy={py(t.y)} r={R + 5} fill="none" strokeDasharray={`${(load / t.capacity) * 2 * Math.PI * (R + 5)} 999`} className="fill" transform={`rotate(-90 ${px(t.x)} ${py(t.y)})`} />
                    <text x={px(t.x)} y={py(t.y) - 3} textAnchor="middle" className="tid">{t.id}</text>
                    <text x={px(t.x)} y={py(t.y) + 12} textAnchor="middle" className="tload">{load}/{t.capacity}</text>
                    <text x={px(t.x)} y={py(t.y) + R + 17} textAnchor="middle" className="ico">{t.draught ? "❄" : ""}{t.accessible ? "♿" : ""}{m.some((g) => g.age_group === "elder") ? "🧓" : ""}</text>
                  </g>);
              })}
            </svg>)}
          {ev && <p className="legend">Color is warmth, cold blue to ember. Ring is seats filled. ❄ draught, ♿ step-free, 🧓 elders seated. Pulsing tables were changed by the last repair.</p>}
        </section>

        <aside>
          {st && <div className="panel stats">
            <div className={"chip " + (st.hardViolations ? "bad" : "good")}><b>{st.hardViolations}</b> broken rules</div>
            <div className="chip"><b>{st.elderAvgWarmth}</b> elder warmth /10</div>
            <div className="chip"><b>{st.avgWarmth}</b> weighted warmth</div>
            <div className="chip"><b>{st.seatsUsed}/{st.seatsTotal}</b> seats used</div>
            {st.issues.map((x, i) => <p className="issue" key={i}>{x}</p>)}
          </div>}

          {ev && <div className="panel"><h2>Find a guest</h2>
            <input list="gl" value={find} onChange={(e) => locate(e.target.value)} placeholder="Start typing a name" />
            <datalist id="gl">{ev.guests.map((g) => <option key={g.id} value={g.name} />)}</datalist></div>}

          {sel && <div className="panel"><h2>Table {sel} <small>warmth {ev.tables.find((t) => t.id === sel).warmth}</small></h2>
            <ul className="guests">{members.map((g) => <li key={g.id} className={moved.has(g.id) ? "mv" : ""}>{g.name}<span>{g.age_group === "elder" ? "🧓" : g.age_group === "child" ? "🧒" : ""}{g.wheelchair ? "♿" : ""}</span></li>)}</ul></div>}

          {ev && <div className="panel"><h2>Late RSVP</h2>
            <div className="form">
              <label>Family name<input value={fam.surname} onChange={(e) => setFam({ ...fam, surname: e.target.value })} /></label>
              {["adults", "children", "elders"].map((k) => <label key={k}>{k}<input type="number" min="0" max="10" value={fam[k]} onChange={(e) => setFam({ ...fam, [k]: +e.target.value })} /></label>)}
              <label className="chk"><input type="checkbox" checked={fam.wheelchair} onChange={(e) => setFam({ ...fam, wheelchair: e.target.checked })} />Needs wheelchair space</label>
            </div>
            <button className="primary" onClick={rsvp} disabled={!!busy || !plan}>Seat them, move few</button>
            {!plan && <p className="hint">Solve the plan first.</p>}</div>}

          {ev && <div className="panel"><h2>Keep apart</h2>
            <ul className="pairs">{ev.separate.map(([a, b], i) => <li key={i}>{byId[a]?.name} and {byId[b]?.name}<button aria-label="Remove rule" onClick={() => setSeparate(ev.separate.filter((_, j) => j !== i))}>✕</button></li>)}</ul>
            <input list="gl" placeholder="First guest" value={pair.a} onChange={(e) => setPair({ ...pair, a: e.target.value })} />
            <input list="gl" placeholder="Second guest" value={pair.b} onChange={(e) => setPair({ ...pair, b: e.target.value })} />
            <button onClick={addPair} disabled={!!busy || !plan}>Add rule and repair</button></div>}
        </aside>
      </main>
    </>
  );
}
