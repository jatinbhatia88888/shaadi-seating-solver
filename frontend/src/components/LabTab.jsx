import { useEffect, useState } from "react";
import { api } from "../api.js";
import { fmtTime } from "../utils.js";
import PipelineCard from "./PipelineCard.jsx";
import {
  Flame,
  History,
  Play,
  RotateCcw,
  Sliders,
  Snow,
  Split,
  Users,
  Zap,
} from "../Icons.jsx";

export default function LabTab({
  ev,
  plan,
  versions,
  byId,
  onRunScenario,
  onSaveWeights,
  onRollback,
  busy,
}) {
  const [weights, setWeights] = useState(
    ev.weights || {
      warmth: 1.0,
      family: 1.0,
      friends: 1.0,
      noise: 1.0,
      stage: 0.8,
      side: 0.5,
      diet: 0.5,
      movePenalty: 55,
    }
  );
  useEffect(() => {
    if (ev?.weights) setWeights(ev.weights);
  }, [ev?.id]);
  const [strategy, setStrategy] = useState("");
  const [cmpA, setCmpA] = useState("");
  const [cmpB, setCmpB] = useState("");
  const [diff, setDiff] = useState(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const compareVersions = async () => {
    if (!cmpA || !cmpB || cmpA === cmpB) return;
    setLoadingDiff(true);
    try {
      const [ra, rb] = await Promise.all([
        api.getVersion(ev.id, cmpA),
        api.getVersion(ev.id, cmpB),
      ]);
      const pa = ra.plan;
      const pb = rb.plan;
      const moved = [];
      for (const gid of Object.keys({ ...(pa.assignments || {}), ...(pb.assignments || {}) })) {
        const ta = pa.assignments?.[gid];
        const tb = pb.assignments?.[gid];
        if (ta !== tb) moved.push({ gid, name: byId[gid]?.name || gid, from: ta || "—", to: tb || "—" });
      }
      setDiff({
        a: pa,
        b: pb,
        moved,
        warmthDelta: +((pb.stats.elderAvgWarmth || 0) - (pa.stats.elderAvgWarmth || 0)).toFixed(2),
        violDelta: (pb.stats.hardViolations || 0) - (pa.stats.hardViolations || 0),
        friendsDelta: (pb.stats.friendsApart || 0) - (pa.stats.friendsApart || 0),
      });
    } finally {
      setLoadingDiff(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Live Step Functions Execution Visualizer */}
      <PipelineCard plan={plan} />

      {/* Stress-Test Scenarios */}
      <div className="card">
        <div className="card-head">
          <div>
            <h2>Live Stress-Test Scenarios</h2>
            <div className="tiny">Mutate real wedding conditions in DynamoDB &amp; trigger Step Functions minimal-move repair.</div>
          </div>
          <button
            className="sm"
            onClick={() => onRunScenario("reset_venue")}
            disabled={!!busy || !plan}
          >
            <RotateCcw size={13} /> Restore Venue
          </button>
        </div>

        <div className="scenario-grid">
          <div className="scenario-card">
            <div>
              <h3><Users size={16} color="#5b2e8c" /> Sudden RSVP Surge</h3>
              <p>Adds 3 late-arriving families (+11 guests, 2 elders, 1 wheelchair) and repairs with minimal disruption.</p>
            </div>
            <button className="primary sm" onClick={() => onRunScenario("rsvp_surge")} disabled={!!busy || !plan}>
              <Zap size={13} /> Run RSVP Surge
            </button>
          </div>

          <div className="scenario-card">
            <div>
              <h3><Flame size={16} color="#b85a18" /> Heater Outage</h3>
              <p>Shuts down an active courtyard heater so warmth drops across the hall, then gently re-seats elders.</p>
            </div>
            <button className="gold sm" onClick={() => onRunScenario("heater_outage")} disabled={!!busy || !plan}>
              <Zap size={13} /> Kill a Heater
            </button>
          </div>

          <div className="scenario-card">
            <div>
              <h3><Snow size={16} color="#1c6ea4" /> Door Propped Open</h3>
              <p>Expands the cold draught cone by 45% from a gate door and moves grandparents out of the chill.</p>
            </div>
            <button className="sm" onClick={() => onRunScenario("door_open")} disabled={!!busy || !plan}>
              <Zap size={13} /> Prop Door Open
            </button>
          </div>

          <div className="scenario-card">
            <div>
              <h3><Split size={16} color="#9e2a3b" /> Surprise Uncle Feud</h3>
              <p>Picks two relatives currently sharing a table, adds a hard keep-apart rule, and repairs minimally.</p>
            </div>
            <button className="danger sm" onClick={() => onRunScenario("surprise_feud")} disabled={!!busy || !plan}>
              <Zap size={13} /> Trigger Feud
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Split: Weight Tuning + Version History */}
      <div className="split-lab">
        <div className="card">
          <div className="card-head">
            <div>
              <h2><History size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />Version History ({versions.length})</h2>
              <div className="tiny">Every solve, repair, manual edit, and scenario is snapshot-versioned in DynamoDB.</div>
            </div>
          </div>

          {versions.length >= 2 && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "10px", background: "var(--ivory)", borderRadius: 8, marginBottom: 12, border: "1px solid var(--rule)" }}>
              <select style={{ width: 92 }} value={cmpA} onChange={(e) => setCmpA(e.target.value)}>
                <option value="">vA</option>
                {versions.map((v) => <option key={v.version} value={v.version}>v{v.version}</option>)}
              </select>
              <span className="tiny">vs</span>
              <select style={{ width: 92 }} value={cmpB} onChange={(e) => setCmpB(e.target.value)}>
                <option value="">vB</option>
                {versions.map((v) => <option key={v.version} value={v.version}>v{v.version}</option>)}
              </select>
              <button className="sm" onClick={compareVersions} disabled={loadingDiff || !cmpA || !cmpB || cmpA === cmpB}>
                Compare
              </button>
            </div>
          )}

          {diff && (
            <div className="insight info" style={{ marginBottom: 12, padding: 12 }}>
              <b>v{diff.a.version} → v{diff.b.version}: {diff.moved.length} guest(s) changed table</b>
              <div className="tiny" style={{ marginTop: 4 }}>
                Elder warmth Δ: <b>{diff.warmthDelta >= 0 ? "+" : ""}{diff.warmthDelta}</b> ·
                Broken rules Δ: <b>{diff.violDelta >= 0 ? "+" : ""}{diff.violDelta}</b> ·
                Friends apart Δ: <b>{diff.friendsDelta >= 0 ? "+" : ""}{diff.friendsDelta}</b>
              </div>
              {diff.moved.length > 0 && (
                <div style={{ maxHeight: 120, overflowY: "auto", marginTop: 6, fontSize: 12 }}>
                  {diff.moved.slice(0, 30).map((m) => (
                    <div key={m.gid} className="mono">{m.name}: {m.from} → {m.to}</div>
                  ))}
                  {diff.moved.length > 30 && <div className="tiny">…and {diff.moved.length - 30} more</div>}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 360, overflowY: "auto" }}>
            {versions.length === 0 && (
              <div className="tiny" style={{ padding: "16px 0", textAlign: "center" }}>No versions saved yet.</div>
            )}
            {versions.map((v) => (
              <div key={v.version} className={"version-row" + (plan?.version === v.version ? " active" : "")}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="mono">v{v.version}</span>
                    <span>{v.trigger || v.mode}</span>
                    <span className={"pill " + (v.hardViolations === 0 ? "veg" : "nonveg")}>
                      {v.hardViolations === 0 ? "0 broken" : `${v.hardViolations} broken`}
                    </span>
                  </div>
                  <div className="tiny">
                    Elder {v.elderAvgWarmth}/10 · {v.moved} moved · {v.attempts || 1} attempt(s) · {fmtTime(v.createdAt)}
                  </div>
                </div>
                {plan?.version !== v.version && (
                  <button className="xs" onClick={() => onRollback(v.version)} disabled={!!busy}>
                    <RotateCcw size={11} /> Restore
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Solver Weights Tuner */}
        <div className="card">
          <div className="card-head">
            <div>
              <h2><Sliders size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />Solver Objective Weights</h2>
              <div className="tiny">Tune how Simulated Annealing trades warmth, comfort, and repair stability.</div>
            </div>
          </div>

          {[
            ["warmth", "Winter warmth", 0, 3, 0.1],
            ["family", "Keep families whole", 0, 3, 0.1],
            ["friends", "Friends together", 0, 3, 0.1],
            ["noise", "Quiet from DJ", 0, 3, 0.1],
            ["stage", "Stage sightline", 0, 3, 0.1],
            ["side", "Side harmony", 0, 2, 0.1],
            ["diet", "Jain / Veg purity", 0, 2.5, 0.1],
            ["movePenalty", "Repair stability", 10, 140, 5],
          ].map(([k, lbl, min, max, step]) => (
            <div key={k} className="slider-row">
              <span>{lbl}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={weights[k] ?? 1}
                onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })}
              />
              <span className="mono" style={{ textAlign: "right", fontSize: 12 }}>{weights[k]}</span>
            </div>
          ))}

          <label className="field" style={{ marginTop: 12 }}>
            Initial Step Functions Strategy
            <select value={strategy} onChange={(e) => setStrategy(e.target.value)}>
              <option value="">Auto (recommended by AnalyzeEvent)</option>
              <option value="balanced">Balanced SA</option>
              <option value="feasibility-first">Feasibility First + LNS</option>
              <option value="conflict-heavy">Conflict-Aware Restart</option>
            </select>
          </label>

          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button
              className="primary"
              style={{ flex: 1 }}
              onClick={() => onSaveWeights(weights, "full", strategy)}
              disabled={!!busy}
            >
              <Play size={13} /> Save &amp; Full Re-Solve
            </button>
            <button
              onClick={() => onSaveWeights(weights, "repair", strategy)}
              disabled={!!busy || !plan}
            >
              Repair Only
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
