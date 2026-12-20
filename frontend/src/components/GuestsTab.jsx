import { useMemo, useState } from "react";
import { DIET_META, downloadText, SAMPLE_CSV, SIDE_META } from "../utils.js";
import {
  Close,
  Download,
  Lock,
  Plus,
  Search,
  Trash,
  Upload,
} from "../Icons.jsx";

export default function GuestsTab({
  ev,
  plan,
  byId,
  onJumpToTable,
  onAddGuest,
  onDeleteGuest,
  onPinGuest,
  onImportCsv,
  onUpdateRules,
  busy,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);

  const [newG, setNewG] = useState({
    name: "",
    party_name: "",
    age_group: "adult",
    side: "mutual",
    diet: "veg",
    wheelchair: false,
    vip: 0,
    note: "",
    repair: true,
  });
  const [csvText, setCsvText] = useState("");
  const [csvReplace, setCsvReplace] = useState(false);
  const [csvSolve, setCsvSolve] = useState(true);

  const [sepForm, setSepForm] = useState({ a: "", b: "", reason: "" });
  const [togForm, setTogForm] = useState({ a: "", b: "", reason: "" });

  const movedSet = useMemo(() => new Set(plan?.moved || []), [plan]);
  const asg = plan?.assignments || {};
  const byName = useMemo(
    () => Object.fromEntries((ev.guests || []).map((g) => [g.name, g])),
    [ev]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ev.guests || []).filter((g) => {
      if (filter === "elder" && g.age_group !== "elder") return false;
      if (filter === "wc" && !g.wheelchair) return false;
      if (filter === "child" && g.age_group !== "child") return false;
      if (filter === "vip" && !(g.vip > 0)) return false;
      if (filter === "jain" && g.diet !== "jain") return false;
      if (filter === "nonveg" && g.diet !== "nonveg") return false;
      if (filter === "bride" && g.side !== "bride") return false;
      if (filter === "groom" && g.side !== "groom") return false;
      if (filter === "pinned" && !g.pinned_table) return false;
      if (filter === "late" && !g.is_late_rsvp) return false;
      if (filter === "moved" && !movedSet.has(g.id)) return false;
      if (q) {
        const hay = `${g.name} ${g.party_name || ""} ${asg[g.id] || ""} ${g.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ev, query, filter, movedSet, asg]);

  const visible = showAll ? filtered : filtered.slice(0, 100);

  const submitAdd = () => {
    if (!newG.name.trim()) return;
    onAddGuest(newG);
    setAddOpen(false);
    setNewG({ ...newG, name: "", note: "" });
  };

  const submitCsv = () => {
    if (!csvText.trim()) return;
    onImportCsv({ csv: csvText, replace: csvReplace, solve: csvSolve });
    setCsvOpen(false);
    setCsvText("");
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ""));
    reader.readAsText(file);
  };

  const addRule = (kind) => {
    const f = kind === "separate" ? sepForm : togForm;
    const a = byName[f.a];
    const b = byName[f.b];
    if (!a || !b || a.id === b.id) return;
    const entry = f.reason.trim() ? [a.id, b.id, f.reason.trim()] : [a.id, b.id];
    const next = [...(ev[kind] || []), entry];
    onUpdateRules(kind, next);
    if (kind === "separate") setSepForm({ a: "", b: "", reason: "" });
    else setTogForm({ a: "", b: "", reason: "" });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Rules Row: Keep Apart + Keep Together */}
      <div className="split-2">
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Keep Apart ({(ev.separate || []).length})</h2>
              <div className="tiny">Hard rule — these guests will never share a table.</div>
            </div>
          </div>
          <div className="guest-list" style={{ maxHeight: 200, marginBottom: 10 }}>
            {(ev.separate || []).length === 0 && (
              <div className="tiny" style={{ padding: "8px 0" }}>No separation rules yet.</div>
            )}
            {(ev.separate || []).map(([a, b, reason], i) => {
              const clash = asg[a] && asg[a] === asg[b];
              return (
                <div key={i} className={"guest-row" + (clash ? " moved" : "")} style={{ cursor: "default" }}>
                  <div>
                    <div className="guest-name" style={{ fontSize: 13 }}>
                      {byId[a]?.name || a} × {byId[b]?.name || b}
                    </div>
                    <div className="guest-sub">
                      {clash ? (
                        <span className="pill nonveg">Sharing {asg[a]}!</span>
                      ) : (
                        <span className="pill veg">{asg[a] || "?"} / {asg[b] || "?"}</span>
                      )}
                      {reason && <span>{reason}</span>}
                    </div>
                  </div>
                  <button
                    className="xs ghost icon-only"
                    title="Remove rule & repair"
                    onClick={() => onUpdateRules("separate", ev.separate.filter((_, j) => j !== i))}
                    disabled={!!busy}
                  >
                    <Trash size={13} color="#9e2a3b" />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="form-grid">
            <input list="all-guests-dl" placeholder="First guest" value={sepForm.a} onChange={(e) => setSepForm({ ...sepForm, a: e.target.value })} />
            <input list="all-guests-dl" placeholder="Second guest" value={sepForm.b} onChange={(e) => setSepForm({ ...sepForm, b: e.target.value })} />
            <input className="span-2" placeholder="Optional reason (e.g. family feud)" value={sepForm.reason} onChange={(e) => setSepForm({ ...sepForm, reason: e.target.value })} />
          </div>
          <button className="primary sm" style={{ width: "100%", marginTop: 8 }} onClick={() => addRule("separate")} disabled={!!busy || !sepForm.a || !sepForm.b}>
            Add Keep-Apart Rule &amp; Repair
          </button>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>Keep Together ({(ev.together || []).length})</h2>
              <div className="tiny">Soft preference — friends &amp; cousins seated together.</div>
            </div>
          </div>
          <div className="guest-list" style={{ maxHeight: 200, marginBottom: 10 }}>
            {(ev.together || []).length === 0 && (
              <div className="tiny" style={{ padding: "8px 0" }}>No friend-pair rules yet.</div>
            )}
            {(ev.together || []).map(([a, b, reason], i) => {
              const same = asg[a] && asg[a] === asg[b];
              return (
                <div key={i} className="guest-row" style={{ cursor: "default" }}>
                  <div>
                    <div className="guest-name" style={{ fontSize: 13 }}>
                      {byId[a]?.name || a} + {byId[b]?.name || b}
                    </div>
                    <div className="guest-sub">
                      {same ? (
                        <span className="pill veg">Together at {asg[a]}</span>
                      ) : (
                        <span className="pill jain">{asg[a] || "?"} &amp; {asg[b] || "?"}</span>
                      )}
                      {reason && <span>{reason}</span>}
                    </div>
                  </div>
                  <button
                    className="xs ghost icon-only"
                    title="Remove rule & repair"
                    onClick={() => onUpdateRules("together", ev.together.filter((_, j) => j !== i))}
                    disabled={!!busy}
                  >
                    <Trash size={13} color="#9e2a3b" />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="form-grid">
            <input list="all-guests-dl" placeholder="First guest" value={togForm.a} onChange={(e) => setTogForm({ ...togForm, a: e.target.value })} />
            <input list="all-guests-dl" placeholder="Second guest" value={togForm.b} onChange={(e) => setTogForm({ ...togForm, b: e.target.value })} />
            <input className="span-2" placeholder="Optional reason (e.g. college friends)" value={togForm.reason} onChange={(e) => setTogForm({ ...togForm, reason: e.target.value })} />
          </div>
          <button className="sm" style={{ width: "100%", marginTop: 8 }} onClick={() => addRule("together")} disabled={!!busy || !togForm.a || !togForm.b}>
            Add Keep-Together Rule &amp; Repair
          </button>
        </div>
      </div>

      {/* Guest Directory */}
      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap" }}>
          <div>
            <h2>Guest Directory ({filtered.length} of {ev.guests.length})</h2>
            <div className="tiny">Filter, add individuals, import your own CSV guest list, or pin guests to tables.</div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="sm" onClick={() => setCsvOpen(true)}><Upload size={13} /> Import CSV</button>
            <button className="primary sm" onClick={() => setAddOpen(true)}><Plus size={13} /> Add Guest</button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          <div style={{ position: "relative", minWidth: 240, flex: "1 1 240px", maxWidth: 360 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--ink-mute)" }} />
            <input
              style={{ paddingLeft: 32 }}
              placeholder="Search name, family, table, note..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="filter-bar" style={{ marginBottom: 0 }}>
            {[
              ["all", "All"],
              ["elder", "Elders"],
              ["wc", "Wheelchair"],
              ["child", "Children"],
              ["vip", "VIP"],
              ["jain", "Jain"],
              ["nonveg", "Non-Veg"],
              ["bride", "Bride"],
              ["groom", "Groom"],
              ["pinned", "Pinned"],
              ["late", "Late RSVP"],
              ["moved", "Moved"],
            ].map(([k, lbl]) => (
              <button
                key={k}
                className={"filter-chip" + (filter === k ? " active" : "")}
                onClick={() => setFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Guest</th>
                <th>Family</th>
                <th>Side</th>
                <th>Group</th>
                <th>Diet</th>
                <th>Table</th>
                <th style={{ width: 90 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((g) => {
                const tid = asg[g.id];
                return (
                  <tr key={g.id}>
                    <td>
                      <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                        {g.name}
                        {g.vip > 0 && <span className="pill vip">{g.vip >= 2 ? "VVIP" : "VIP"}</span>}
                        {g.is_late_rsvp && <span className="pill late">Late</span>}
                        {movedSet.has(g.id) && <span className="pill moved">Moved</span>}
                      </div>
                      {g.note && <div className="tiny">{g.note}</div>}
                    </td>
                    <td className="muted">{g.party_name}</td>
                    <td><span className={`pill ${g.side || "mutual"}`}>{SIDE_META[g.side || "mutual"]?.label}</span></td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        <span className={`pill ${g.age_group}`}>{g.age_group}</span>
                        {g.wheelchair && <span className="pill wc">WC</span>}
                      </div>
                    </td>
                    <td><span className={`pill ${g.diet || "veg"}`}>{DIET_META[g.diet || "veg"]?.label}</span></td>
                    <td>
                      {tid ? (
                        <button className="xs" onClick={() => onJumpToTable(tid)}>
                          {tid} {g.pinned_table === tid && <Lock size={10} />}
                        </button>
                      ) : (
                        <span className="tiny">Unseated</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        {tid && (
                          <button
                            className="xs ghost icon-only"
                            title={g.pinned_table === tid ? "Unpin" : "Pin to current table"}
                            onClick={() => onPinGuest(g.id, g.pinned_table === tid ? null : tid)}
                          >
                            <Lock size={13} color={g.pinned_table === tid ? "#6b1d2a" : "#8a7e73"} />
                          </button>
                        )}
                        <button className="xs ghost icon-only" title="Delete guest" onClick={() => onDeleteGuest(g.id)}>
                          <Trash size={13} color="#9e2a3b" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length > 100 && (
          <div style={{ textAlign: "center", marginTop: 10 }}>
            <button className="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show first 100" : `Show all ${filtered.length} guests`}
            </button>
          </div>
        )}
      </div>

      {/* Add Guest Modal */}
      {addOpen && (
        <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Add Guest</h2>
              <button className="xs ghost icon-only" onClick={() => setAddOpen(false)}><Close size={18} /></button>
            </div>
            <div className="form-grid">
              <label className="field">Full name<input value={newG.name} onChange={(e) => setNewG({ ...newG, name: e.target.value })} placeholder="e.g. Rohan Joshi" /></label>
              <label className="field">Family / Party<input value={newG.party_name} onChange={(e) => setNewG({ ...newG, party_name: e.target.value })} placeholder="e.g. Joshi Family" /></label>
              <label className="field">Age group
                <select value={newG.age_group} onChange={(e) => setNewG({ ...newG, age_group: e.target.value })}>
                  <option value="adult">Adult</option>
                  <option value="elder">Elder (draught-free)</option>
                  <option value="child">Child</option>
                </select>
              </label>
              <label className="field">Side
                <select value={newG.side} onChange={(e) => setNewG({ ...newG, side: e.target.value })}>
                  <option value="mutual">Mutual</option>
                  <option value="bride">Bride's Side</option>
                  <option value="groom">Groom's Side</option>
                </select>
              </label>
              <label className="field">Dietary
                <select value={newG.diet} onChange={(e) => setNewG({ ...newG, diet: e.target.value })}>
                  <option value="veg">Veg</option>
                  <option value="jain">Jain</option>
                  <option value="nonveg">Non-Veg</option>
                  <option value="vegan">Vegan</option>
                </select>
              </label>
              <label className="field">VIP Priority
                <select value={newG.vip} onChange={(e) => setNewG({ ...newG, vip: Number(e.target.value) })}>
                  <option value="0">Standard</option>
                  <option value="1">VIP (closer to stage/heat)</option>
                  <option value="2">VVIP (immediate family)</option>
                </select>
              </label>
              <label className="field span-2">Note<input value={newG.note} onChange={(e) => setNewG({ ...newG, note: e.target.value })} placeholder="Optional seating note" /></label>
              <label className="check-row span-2">
                <input type="checkbox" checked={newG.wheelchair} onChange={(e) => setNewG({ ...newG, wheelchair: e.target.checked })} />
                Wheelchair user (step-free table, 2 seat-equivalents)
              </label>
              <label className="check-row span-2">
                <input type="checkbox" checked={newG.repair} onChange={(e) => setNewG({ ...newG, repair: e.target.checked })} />
                Run Step Functions repair immediately to seat them
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button onClick={() => setAddOpen(false)}>Cancel</button>
              <button className="primary" onClick={submitAdd} disabled={!newG.name.trim() || !!busy}>Add Guest</button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {csvOpen && (
        <div className="modal-backdrop" onClick={() => setCsvOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Bulk CSV Import</h2>
              <button className="xs ghost icon-only" onClick={() => setCsvOpen(false)}><Close size={18} /></button>
            </div>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              Upload or paste a CSV with columns: <code className="mono">name, family, age_group, wheelchair, side, diet, vip, keep_apart, keep_together, note</code>.
            </p>
            <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <button className="sm" onClick={() => downloadText("shaadi-sample-guests.csv", SAMPLE_CSV)}>
                <Download size={13} /> Download Sample CSV
              </button>
              <label className="btn sm" style={{ cursor: "pointer" }}>
                <Upload size={13} /> Choose CSV File
                <input type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={handleFile} />
              </label>
              <button className="sm ghost" onClick={() => setCsvText(SAMPLE_CSV)}>Paste Sample Rows</button>
            </div>
            <textarea
              placeholder="Paste CSV rows here..."
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
              <label className="check-row">
                <input type="checkbox" checked={csvReplace} onChange={(e) => setCsvReplace(e.target.checked)} />
                Replace existing guest list with this CSV
              </label>
              <label className="check-row">
                <input type="checkbox" checked={csvSolve} onChange={(e) => setCsvSolve(e.target.checked)} />
                Solve seating plan automatically after import
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button onClick={() => setCsvOpen(false)}>Cancel</button>
              <button className="primary" onClick={submitCsv} disabled={!csvText.trim() || !!busy}>
                <Upload size={13} /> Import Guests
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
