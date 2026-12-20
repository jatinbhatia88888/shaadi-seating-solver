import { useState } from "react";
import { DIET_META, explainGuest, seatCost, SIDE_META } from "../utils.js";
import PipelineCard from "./PipelineCard.jsx";
import {
  Alert,
  ArrowRight,
  Close,
  Flame,
  Lock,
  Move,
  Plus,
  Snow,
  Trash,
  Unlock,
  Wheelchair,
} from "../Icons.jsx";

export default function Inspector({
  ev,
  plan,
  byId,
  byT,
  selectedTable,
  onSelectTable,
  selectedGuestId,
  onSelectGuest,
  onStartMoveGuest,
  onPinGuest,
  onDeleteGuest,
  onUpdateTable,
  onRsvp,
  onToggleHeater,
  onToggleDoor,
  editMode,
  busy,
}) {
  const [fam, setFam] = useState({
    surname: "",
    adults: 2,
    children: 0,
    elders: 1,
    wheelchair: false,
    side: "mutual",
    diet: "veg",
  });

  const st = plan?.stats;
  const movedSet = new Set(plan?.moved || []);
  const table = selectedTable ? (ev.tables || []).find((t) => t.id === selectedTable) : null;
  const members = selectedTable ? (byT[selectedTable] || []) : [];
  const load = members.reduce((s, g) => s + seatCost(g), 0);
  const selGuest = selectedGuestId ? byId[selectedGuestId] : null;
  const selGuestTable = selGuest ? (ev.tables || []).find((t) => t.id === plan?.assignments?.[selGuest.id]) : null;
  const selGuestMembers = selGuestTable ? (byT[selGuestTable.id] || []) : [];

  const dietCounts = { veg: 0, jain: 0, nonveg: 0, vegan: 0 };
  for (const g of members) dietCounts[g.diet || "veg"] = (dietCounts[g.diet || "veg"] || 0) + 1;

  const submitRsvp = () => {
    onRsvp(fam);
    setFam({ ...fam, surname: "" });
  };

  return (
    <aside className="inspector">
      {/* Edit Mode Venue Controls */}
      {editMode && (
        <div className="card">
          <div className="card-head">
            <h2>Venue Controls</h2>
            <span className="tiny">Live physics</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {(ev.venue?.heaters || []).map((h) => (
              <div key={h.id} className="version-row" style={{ padding: "7px 10px" }}>
                <span style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                  <Flame size={14} color={h.active === false ? "#8a7e73" : "#b85a18"} />
                  {h.label}
                </span>
                <button className={"xs " + (h.active === false ? "" : "primary")} onClick={() => onToggleHeater(h.id)}>
                  {h.active === false ? "Turn ON" : "ON"}
                </button>
              </div>
            ))}
            {(ev.venue?.doors || []).map((d) => (
              <div key={d.id} className="version-row" style={{ padding: "7px 10px" }}>
                <span style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                  <Snow size={14} color={d.propped ? "#1c6ea4" : "#8a7e73"} />
                  {d.label}
                </span>
                <button className={"xs " + (d.propped ? "gold" : "")} onClick={() => onToggleDoor(d.id)}>
                  {d.propped ? "Propped Open" : "Closed"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Table Inspector */}
      {table ? (
        <div className="card">
          <div className="card-head" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                Table {table.id}
                <span className="pill mutual">{table.zone || "Hall"}</span>
              </h2>
              <div className="tiny" style={{ marginTop: 2 }}>
                {load}/{table.capacity} seats used · {members.length} guests
                {table.draught ? " · Cold draught zone" : ""}
                {table.accessible ? " · Step-free aisle" : ""}
              </div>
            </div>
            <button className="xs ghost icon-only" onClick={() => onSelectTable(null)} aria-label="Close table inspector">
              <Close size={15} />
            </button>
          </div>

          <div className="meter-row">
            <div className="meter">
              <div className="mv">{table.warmth}/10</div>
              <div className="ml">Warmth</div>
              <div className="meter-bar">
                <div style={{ width: `${table.warmth * 10}%`, background: table.warmth >= 6.5 ? "#c88a1e" : "#427686" }} />
              </div>
            </div>
            <div className="meter">
              <div className="mv">{Math.round(10 - (table.noise || 0))}/10</div>
              <div className="ml">Quiet</div>
              <div className="meter-bar">
                <div style={{ width: `${(10 - (table.noise || 0)) * 10}%`, background: "#2d5d84" }} />
              </div>
            </div>
            <div className="meter">
              <div className="mv">{table.stage_score ?? 5}/10</div>
              <div className="ml">Stage view</div>
              <div className="meter-bar">
                <div style={{ width: `${(table.stage_score ?? 5) * 10}%`, background: "#6b1d2a" }} />
              </div>
            </div>
          </div>

          {/* Quick table property toggles */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
            <button
              className={"xs " + (table.accessible ? "primary" : "")}
              onClick={() => onUpdateTable(table.id, { accessible: !table.accessible })}
              disabled={!!busy}
            >
              <Wheelchair size={12} /> {table.accessible ? "Step-free" : "Not step-free"}
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
              <span className="muted">Cap:</span>
              <button className="xs" onClick={() => onUpdateTable(table.id, { capacity: Math.max(4, table.capacity - 1) })} disabled={!!busy}>−</button>
              <span className="mono" style={{ minWidth: 18, textAlign: "center" }}>{table.capacity}</span>
              <button className="xs" onClick={() => onUpdateTable(table.id, { capacity: Math.min(16, table.capacity + 1) })} disabled={!!busy}>+</button>
            </div>
          </div>

          {/* Dietary breakdown bar */}
          {members.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div className="diet-bar">
                {Object.entries(dietCounts).map(([k, v]) =>
                  v > 0 ? (
                    <div
                      key={k}
                      style={{ width: `${(v / members.length) * 100}%`, background: DIET_META[k].color }}
                      title={`${DIET_META[k].label}: ${v}`}
                    />
                  ) : null
                )}
              </div>
              <div className="diet-legend">
                {Object.entries(dietCounts).map(([k, v]) =>
                  v > 0 ? (
                    <span key={k}>
                      <b style={{ color: DIET_META[k].color }}>{DIET_META[k].short}</b> {v}
                    </span>
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* Guests at this table */}
          <div className="guest-list">
            {members.length === 0 && (
              <div className="tiny" style={{ padding: "12px 0", textAlign: "center" }}>No guests seated at {table.id}.</div>
            )}
            {members.map((g) => {
              const isMoved = movedSet.has(g.id);
              const isSel = selectedGuestId === g.id;
              return (
                <div
                  key={g.id}
                  className={"guest-row" + (isSel ? " active" : "") + (isMoved ? " moved" : "")}
                  onClick={() => onSelectGuest(isSel ? null : g.id)}
                >
                  <div className="guest-row-main">
                    <div className="guest-name">
                      {g.name}
                      {g.pinned_table === table.id && <Lock size={11} color="#6b1d2a" title="Pinned" />}
                    </div>
                    <div className="guest-sub">
                      <span>{g.party_name}</span>
                      <span className={`pill ${g.diet || "veg"}`}>{DIET_META[g.diet || "veg"]?.short}</span>
                      <span className={`pill ${g.side || "mutual"}`}>{SIDE_META[g.side || "mutual"]?.short}</span>
                      {g.age_group === "elder" && <span className="pill elder">Elder</span>}
                      {g.age_group === "child" && <span className="pill child">Child</span>}
                      {g.wheelchair && <span className="pill wc">WC (2)</span>}
                      {g.vip > 0 && <span className="pill vip">{g.vip >= 2 ? "VVIP" : "VIP"}</span>}
                      {g.is_late_rsvp && <span className="pill late">Late</span>}
                      {isMoved && <span className="pill moved">Moved</span>}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 3 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      className="xs ghost icon-only"
                      title={g.pinned_table === table.id ? "Unpin guest" : "Pin guest to this table"}
                      onClick={() => onPinGuest(g.id, g.pinned_table === table.id ? null : table.id)}
                    >
                      {g.pinned_table === table.id ? <Lock size={13} color="#6b1d2a" /> : <Unlock size={13} />}
                    </button>
                    <button className="xs ghost icon-only" title="Move to another table" onClick={() => onStartMoveGuest(g)}>
                      <Move size={13} />
                    </button>
                    <button className="xs ghost icon-only" title="Remove guest" onClick={() => onDeleteGuest(g.id)}>
                      <Trash size={13} color="#9e2a3b" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Plain-English "Why this seat?" explanation */}
          {selGuest && selGuestTable && selGuestTable.id === table.id && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--rule)" }}>
              <div className="tiny" style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                Why {selGuest.name} is at {table.id}
              </div>
              {selGuest.note && (
                <div className="tiny" style={{ marginBottom: 6, fontStyle: "italic" }}>“{selGuest.note}”</div>
              )}
              <div className="insight-list" style={{ marginTop: 0 }}>
                {explainGuest(selGuest, selGuestTable, selGuestMembers, ev, byId, plan?.assignments).map((r, i) => (
                  <div key={i} className={`insight ${r.tone}`} style={{ padding: "6px 9px" }}>{r.text}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Plan Readiness Summary when no table selected */
        <div className="card">
          <div className="card-head">
            <h2>{plan ? `Plan v${plan.version} Readiness` : "Ready to Seat"}</h2>
            {plan && (
              <span className={"pill " + (st.hardViolations === 0 ? "veg" : "nonveg")}>
                {st.hardViolations === 0 ? "Feasible" : `${st.hardViolations} Conflict(s)`}
              </span>
            )}
          </div>

          {!plan ? (
            <div className="muted" style={{ fontSize: 13.5 }}>
              Click <b>Solve Seating</b> to run the AWS Step Functions Express workflow across{" "}
              <b>{ev.guests.length}</b> guests and <b>{ev.tables.length}</b> tables.
            </div>
          ) : (
            <>
              <div className="kpi-grid">
                <div className={"kpi " + (st.hardViolations === 0 ? "good" : "bad")}>
                  <span className="val">{st.hardViolations}</span>
                  <span className="lbl">Broken hard rules</span>
                </div>
                <div className="kpi gold">
                  <span className="val">{st.elderAvgWarmth}</span>
                  <span className="lbl">Elder warmth /10</span>
                </div>
                <div className="kpi">
                  <span className="val">{st.seatsUsed}/{st.seatsTotal}</span>
                  <span className="lbl">Seats filled</span>
                </div>
                <div className="kpi">
                  <span className="val">{st.moved ?? (plan.moved?.length || 0)}</span>
                  <span className="lbl">Guests moved</span>
                </div>
              </div>

              {(plan.insights || []).length > 0 && (
                <div className="insight-list">
                  {plan.insights.map((ins, i) => (
                    <div key={i} className={`insight ${ins.tone}`}>
                      <b>{ins.title}</b>
                      {ins.detail}
                    </div>
                  ))}
                </div>
              )}

              {(st.issueDetails || []).length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div className="tiny" style={{ fontWeight: 700, color: "var(--bad)", marginBottom: 2 }}>
                    <Alert size={11} style={{ verticalAlign: "-1px" }} /> Click a conflict to inspect:
                  </div>
                  {st.issueDetails.slice(0, 6).map((d, i) => (
                    <button key={i} className="issue-link" onClick={() => d.table && onSelectTable(d.table)}>
                      <span>{d.text}</span>
                      {d.table && <ArrowRight size={13} />}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Compact Step Functions strip */}
      <PipelineCard plan={plan} compact />

      {/* Late RSVP Quick Card */}
      <div className="card">
        <div className="card-head" style={{ marginBottom: 10 }}>
          <h3>Late RSVP Arrival</h3>
          <span className="tiny">Minimal-move repair</span>
        </div>
        <div className="form-grid">
          <label className="field span-2">
            Family surname
            <input
              placeholder="e.g. Joshi, Malhotra, Reddy"
              value={fam.surname}
              onChange={(e) => setFam({ ...fam, surname: e.target.value })}
            />
          </label>
          <div className="form-grid-3 span-2">
            {["elders", "adults", "children"].map((k) => (
              <label key={k} className="field" style={{ textTransform: "capitalize" }}>
                {k}
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={fam[k]}
                  onChange={(e) => setFam({ ...fam, [k]: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>
            ))}
          </div>
          <label className="field">
            Side
            <select value={fam.side} onChange={(e) => setFam({ ...fam, side: e.target.value })}>
              <option value="mutual">Mutual</option>
              <option value="bride">Bride</option>
              <option value="groom">Groom</option>
            </select>
          </label>
          <label className="field">
            Dietary
            <select value={fam.diet} onChange={(e) => setFam({ ...fam, diet: e.target.value })}>
              <option value="veg">Veg</option>
              <option value="jain">Jain</option>
              <option value="nonveg">Non-Veg</option>
              <option value="vegan">Vegan</option>
            </select>
          </label>
          <label className="check-row span-2">
            <input
              type="checkbox"
              checked={fam.wheelchair}
              onChange={(e) => setFam({ ...fam, wheelchair: e.target.checked })}
            />
            Requires step-free wheelchair space (2 seats)
          </label>
        </div>
        <button
          className="primary"
          style={{ width: "100%", marginTop: 12 }}
          onClick={submitRsvp}
          disabled={!!busy || !plan}
        >
          <Plus size={14} /> Seat family with minimal moves
        </button>
        {!plan && <div className="tiny" style={{ marginTop: 6, textAlign: "center" }}>Solve the seating plan first.</div>}
      </div>
    </aside>
  );
}
