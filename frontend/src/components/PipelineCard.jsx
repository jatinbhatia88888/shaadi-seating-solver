import { ArrowRight } from "../Icons.jsx";

const STATES = [
  "AnalyzeEvent",
  "SolvePlan",
  "ValidateConstraints",
  "EscalateStrategy",
  "BuildInsights",
  "PersistPlan",
];

export function ConvergenceChart({ trace = [], height = 140 }) {
  const solves = trace.filter((t) => t.state === "SolvePlan" && (t.scoreCurve || []).length > 1);
  if (!solves.length) {
    return (
      <div className="tiny" style={{ padding: "24px 0", textAlign: "center" }}>
        Run a solve to inspect Simulated Annealing convergence.
      </div>
    );
  }
  const latest = solves[solves.length - 1];
  const pts = latest.scoreCurve;
  const maxIt = Math.max(1, pts[pts.length - 1].it || 1);
  const costs = pts.flatMap((p) => [p.cost, p.best]);
  const minC = Math.min(...costs);
  const maxC = Math.max(...costs, minC + 1);
  const W = 420;
  const H = height;
  const pad = { l: 46, r: 12, t: 12, b: 22 };
  const sx = (it) => pad.l + (it / maxIt) * (W - pad.l - pad.r);
  const sy = (c) => pad.t + (1 - (c - minC) / (maxC - minC)) * (H - pad.t - pad.b);

  const bestLine = pts.map((p, i) => `${i ? "L" : "M"} ${sx(p.it).toFixed(1)} ${sy(p.best).toFixed(1)}`).join(" ");
  const curLine = pts.map((p, i) => `${i ? "L" : "M"} ${sx(p.it).toFixed(1)} ${sy(p.cost).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Simulated annealing convergence chart">
      <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="#c8bba6" strokeWidth="1" />
      <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="#c8bba6" strokeWidth="1" />
      <text x={pad.l - 6} y={pad.t + 6} textAnchor="end" fontSize="10" fill="#8a7e73" fontFamily="JetBrains Mono, monospace">
        {Math.round(maxC)}
      </text>
      <text x={pad.l - 6} y={H - pad.b} textAnchor="end" fontSize="10" fill="#8a7e73" fontFamily="JetBrains Mono, monospace">
        {Math.round(minC)}
      </text>
      <text x={W - pad.r} y={H - 5} textAnchor="end" fontSize="10" fill="#8a7e73" fontFamily="JetBrains Mono, monospace">
        {maxIt.toLocaleString()} iterations
      </text>
      <path d={curLine} fill="none" stroke="#c88a1e" strokeWidth="1.5" strokeOpacity="0.45" />
      <path d={bestLine} fill="none" stroke="#6b1d2a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function PipelineCard({ plan, compact = false }) {
  const trace = plan?.trace || [];
  const solveEntries = trace.filter((t) => t.state === "SolvePlan");
  const retries = Math.max(0, solveEntries.length - 1);
  const totalMs = trace.reduce((s, t) => s + Number(t.elapsedMs || 0), 0);
  const lastSolve = solveEntries[solveEntries.length - 1];

  const getStateInfo = (name) => {
    if (!trace.length) return { cls: "idle", meta: "Waiting" };
    if (name === "AnalyzeEvent") {
      const e = trace.find((x) => x.state === "AnalyzeEvent");
      return e ? { cls: "done", meta: `${e.elapsedMs}ms · ${e.strategy}` } : { cls: "idle", meta: "Skipped" };
    }
    if (name === "SolvePlan") {
      return solveEntries.length
        ? { cls: retries > 0 ? "retried" : "done", meta: `${solveEntries.length} run · ${lastSolve?.iterations?.toLocaleString() || 0} it` }
        : { cls: "idle", meta: "Manual" };
    }
    if (name === "ValidateConstraints") {
      if (!solveEntries.length) return { cls: "idle", meta: "—" };
      const hv = lastSolve?.hardViolations ?? 0;
      return { cls: hv === 0 ? "done" : "retried", meta: hv === 0 ? "0 broken" : `${hv} broken` };
    }
    if (name === "EscalateStrategy") {
      return retries > 0 ? { cls: "retried", meta: `Retried ×${retries}` } : { cls: "idle", meta: "Not needed" };
    }
    if (name === "BuildInsights") {
      const e = trace.find((x) => x.state === "BuildInsights");
      return e ? { cls: "done", meta: `${e.elapsedMs}ms` } : { cls: "idle", meta: "—" };
    }
    if (name === "PersistPlan") {
      const e = trace.find((x) => x.state === "PersistPlan");
      return e ? { cls: "done", meta: `v${plan?.version || 1}` } : { cls: "idle", meta: "—" };
    }
    return { cls: "idle", meta: "—" };
  };

  if (compact) {
    return (
      <div className="card" style={{ padding: "12px 14px" }}>
        <div className="card-head" style={{ marginBottom: 6 }}>
          <h3 style={{ fontSize: 13.5 }}>Step Functions Pipeline</h3>
          <span className="tiny mono">{totalMs ? `${totalMs}ms` : plan ? plan.mode : "idle"}</span>
        </div>
        <div className="sf-strip">
          {["AnalyzeEvent", "SolvePlan", "ValidateConstraints", "BuildInsights", "PersistPlan"].map((s, i) => {
            const info = getStateInfo(s);
            return (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <div className={"sf-node " + info.cls} style={{ minWidth: 88, padding: "5px 8px" }}>
                  <span className="sf-node-name" style={{ fontSize: 10 }}>{s.replace("Constraints", "").replace("Event", "").replace("Plan", "")}</span>
                  <span className="sf-node-meta" style={{ fontSize: 9.5 }}>{info.meta}</span>
                </div>
                {i < 4 && <ArrowRight size={11} className="sf-arrow" />}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h2>AWS Step Functions Express Execution</h2>
          <div className="tiny">
            {plan ? `Plan v${plan.version} · Trigger: ${plan.trigger || plan.mode} · Total compute ${totalMs}ms` : "No workflow run yet"}
          </div>
        </div>
        {retries > 0 && <span className="pill moved">Auto-retried ×{retries}</span>}
      </div>

      <div className="sf-strip" style={{ marginBottom: 14 }}>
        {STATES.map((s, i) => {
          const info = getStateInfo(s);
          return (
            <div key={s} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div className={"sf-node " + info.cls}>
                <span className="sf-node-name">{s}</span>
                <span className="sf-node-meta">{info.meta}</span>
              </div>
              {i < STATES.length - 1 && <ArrowRight size={14} className="sf-arrow" />}
            </div>
          );
        })}
      </div>

      {solveEntries.length > 0 && (
        <div className="table-wrap" style={{ marginBottom: 12 }}>
          <table className="data">
            <thead>
              <tr>
                <th>Attempt</th>
                <th>Strategy</th>
                <th>Seed</th>
                <th>Broken</th>
                <th>Elder °</th>
                <th>Moved</th>
                <th>Iterations</th>
                <th>Cost</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {solveEntries.map((r, i) => (
                <tr key={i}>
                  <td className="mono">#{r.attempt + 1}</td>
                  <td>{r.strategyLabel || r.strategy}</td>
                  <td className="mono">{r.seed}</td>
                  <td>
                    <span className={"pill " + (r.hardViolations === 0 ? "veg" : "nonveg")}>
                      {r.hardViolations}
                    </span>
                  </td>
                  <td className="mono">{r.elderAvgWarmth}</td>
                  <td className="mono">{r.moved}</td>
                  <td className="mono">{r.iterations?.toLocaleString()}</td>
                  <td className="mono">{r.cost}</td>
                  <td className="mono">{r.elapsedMs}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div>
        <div className="tiny" style={{ marginBottom: 4, fontWeight: 600 }}>
          Simulated Annealing Energy Convergence (Maroon = Best found, Amber = Current walk)
        </div>
        <ConvergenceChart trace={trace} />
      </div>
    </div>
  );
}
