import { useEffect, useState } from "react";
import { Close, Plus, Trash } from "../Icons.jsx";
import { fmtTime } from "../utils.js";

const DEFAULT_PRESETS = [
  { id: "courtyard", label: "Grand Courtyard", subtitle: "42 tables · 420 seats · Outdoor heaters" },
  { id: "palace", label: "Heritage Palace Hall", subtitle: "36 tables · 432 seats · Side fireplaces" },
  { id: "marquee", label: "Garden Marquee", subtitle: "50 tables · 400 seats · Lawn heaters" },
  { id: "haveli", label: "Intimate Haveli", subtitle: "20 tables · 200 seats · Boutique winter" },
];

export default function EventModal({
  open,
  onClose,
  events,
  currentId,
  presets,
  onSelectEvent,
  onDeleteEvent,
  onCreateEvent,
  busy,
}) {
  const [mode, setMode] = useState(events.length ? "switch" : "create");
  useEffect(() => {
    if (open) setMode(events.length ? "switch" : "create");
  }, [open, events.length]);
  const [form, setForm] = useState({
    name: "",
    preset: "courtyard",
    guestCount: 400,
    elderPct: 14,
    wheelchairCount: 5,
    feudCount: 4,
    dietMode: "mixed",
    seed: Math.floor(Math.random() * 900) + 10,
    blank: false,
    date: "2026-12-20",
  });

  if (!open) return null;
  const presetList = presets?.length ? presets : DEFAULT_PRESETS;

  const submit = () => {
    onCreateEvent({ ...form, seed: Number(form.seed) || 7, guestCount: Number(form.guestCount) || 400 });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Manage weddings">
        <div className="modal-head">
          <h2>Weddings &amp; Venues</h2>
          <button className="xs ghost icon-only" onClick={onClose}><Close size={18} /></button>
        </div>

        <div className="filter-bar">
          <button className={"filter-chip" + (mode === "switch" ? " active" : "")} onClick={() => setMode("switch")}>
            Saved Weddings ({events.length})
          </button>
          <button className={"filter-chip" + (mode === "create" ? " active" : "")} onClick={() => setMode("create")}>
            <Plus size={12} style={{ verticalAlign: "-1px" }} /> New Wedding
          </button>
        </div>

        {mode === "switch" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {events.length === 0 && (
              <div className="muted" style={{ padding: "20px 0", textAlign: "center" }}>
                No saved weddings in DynamoDB yet. Create one to get started!
              </div>
            )}
            {events.map((e) => (
              <div key={e.id} className={"version-row" + (e.id === currentId ? " active" : "")}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5 }}>{e.name}</div>
                  <div className="tiny">
                    {e.guestCount} guests · {e.tableCount} tables · {e.preset} ·{" "}
                    {e.lastVersion > 0 ? `v${e.lastVersion}` : "unsolved"}
                    {e.hardViolations === 0 ? " · feasible" : e.hardViolations > 0 ? ` · ${e.hardViolations} conflict` : ""}
                    {" · "}
                    {fmtTime(e.updated)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className={"xs " + (e.id === currentId ? "" : "primary")}
                    onClick={() => { onSelectEvent(e.id); onClose(); }}
                    disabled={!!busy}
                  >
                    {e.id === currentId ? "Open" : "Load"}
                  </button>
                  <button
                    className="xs danger icon-only"
                    title="Delete wedding"
                    onClick={() => {
                      if (window.confirm(`Delete "${e.name}" permanently from DynamoDB?`)) {
                        onDeleteEvent(e.id);
                      }
                    }}
                    disabled={!!busy}
                  >
                    <Trash size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="form-grid">
              <label className="field span-2">
                Wedding Title
                <input
                  placeholder="e.g. Kapoor × Mehta Winter Reception"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label className="field">
                Date
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="field">
                Dietary Profile
                <select value={form.dietMode} onChange={(e) => setForm({ ...form, dietMode: e.target.value })}>
                  <option value="mixed">Mixed (Veg, Jain, Non-Veg)</option>
                  <option value="veg">Pure Veg + Jain</option>
                  <option value="jain_heavy">Jain-Focused</option>
                </select>
              </label>
            </div>

            <div className="tiny" style={{ fontWeight: 600, marginTop: 14 }}>Choose Venue Layout</div>
            <div className="preset-grid">
              {presetList.map((p) => (
                <button
                  key={p.id}
                  className={"preset-card" + (form.preset === p.id ? " selected" : "")}
                  onClick={() => setForm({
                    ...form,
                    preset: p.id,
                    guestCount: p.id === "haveli" ? 180 : Math.min(form.guestCount, 400),
                  })}
                >
                  <b>{p.label}</b>
                  <span>{p.subtitle}</span>
                </button>
              ))}
            </div>

            <label className="check-row" style={{ marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={form.blank}
                onChange={(e) => setForm({ ...form, blank: e.target.checked })}
              />
              Start with a blank guest list (so I can import my own CSV)
            </label>

            {!form.blank && (
              <div className="form-grid-3">
                <label className="field">
                  Guest Count
                  <input type="number" min="20" max="450" value={form.guestCount} onChange={(e) => setForm({ ...form, guestCount: e.target.value })} />
                </label>
                <label className="field">
                  Elders (%)
                  <input type="number" min="2" max="30" value={form.elderPct} onChange={(e) => setForm({ ...form, elderPct: e.target.value })} />
                </label>
                <label className="field">
                  Wheelchairs
                  <input type="number" min="0" max="12" value={form.wheelchairCount} onChange={(e) => setForm({ ...form, wheelchairCount: e.target.value })} />
                </label>
                <label className="field">
                  Uncle Feuds
                  <input type="number" min="1" max="10" value={form.feudCount} onChange={(e) => setForm({ ...form, feudCount: e.target.value })} />
                </label>
                <label className="field">
                  Random Seed
                  <input type="number" min="1" max="99999" value={form.seed} onChange={(e) => setForm({ ...form, seed: e.target.value })} />
                </label>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <button onClick={onClose}>Cancel</button>
              <button className="primary" onClick={submit} disabled={!!busy}>
                <Plus size={14} /> {form.blank ? "Create Blank Venue" : "Create & Load Wedding"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
