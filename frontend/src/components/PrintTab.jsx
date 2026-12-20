import { useMemo, useState } from "react";
import { DIET_META, seatCost } from "../utils.js";
import { Check, Download, Printer, Search, Utensils } from "../Icons.jsx";

export default function PrintTab({
  ev,
  plan,
  byT,
  onExportCsv,
  onToggleCheckIn,
  busy,
}) {
  const [sub, setSub] = useState("catering");
  const [gateQ, setGateQ] = useState("");
  const [gateFilter, setGateFilter] = useState("all");

  const asg = plan?.assignments || {};
  const tables = useMemo(
    () =>
      [...(ev.tables || [])].sort((a, b) => {
        const na = parseInt((a.id.match(/\d+/) || [0])[0], 10);
        const nb = parseInt((b.id.match(/\d+/) || [0])[0], 10);
        return na - nb;
      }),
    [ev]
  );

  const cateringTotals = useMemo(() => {
    const t = { veg: 0, jain: 0, nonveg: 0, vegan: 0, kids: 0, elders: 0, wc: 0 };
    for (const g of ev.guests || []) {
      const dk = g.diet || "veg";
      t[dk] = (t[dk] || 0) + 1;
      if (g.age_group === "child") t.kids++;
      if (g.age_group === "elder") t.elders++;
      if (g.wheelchair) t.wc++;
    }
    return t;
  }, [ev]);

  const arrivedCount = useMemo(
    () => (ev.guests || []).filter((g) => g.checked_in).length,
    [ev]
  );

  const gateGuests = useMemo(() => {
    const q = gateQ.trim().toLowerCase();
    return (ev.guests || [])
      .filter((g) => {
        if (gateFilter === "pending" && g.checked_in) return false;
        if (gateFilter === "arrived" && !g.checked_in) return false;
        if (q && !`${g.name} ${g.party_name || ""} ${asg[g.id] || ""}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 90);
  }, [ev, gateQ, gateFilter, asg]);

  const escortGroups = useMemo(() => {
    const map = {};
    for (const g of [...(ev.guests || [])].sort((a, b) => a.name.localeCompare(b.name))) {
      const ch = (g.name[0] || "#").toUpperCase();
      (map[ch] ||= []).push(g);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [ev]);

  const tMap = useMemo(() => Object.fromEntries(tables.map((t) => [t.id, t])), [tables]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card no-print" style={{ padding: "12px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div className="filter-bar" style={{ marginBottom: 0 }}>
            {[
              ["catering", "Catering Manifest"],
              ["checkin", `Gate Check-In (${arrivedCount}/${ev.guests.length})`],
              ["escort", "Print Escort Board (A–Z)"],
              ["tents", "Print Table Cards"],
            ].map(([k, lbl]) => (
              <button key={k} className={"filter-chip" + (sub === k ? " active" : "")} onClick={() => setSub(k)}>
                {lbl}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="sm" onClick={() => onExportCsv("catering")} disabled={!!busy || !plan}>
              <Download size={13} /> Catering CSV
            </button>
            <button className="sm" onClick={() => onExportCsv("full")} disabled={!!busy || !plan}>
              <Download size={13} /> Full Manifest CSV
            </button>
            {(sub === "escort" || sub === "tents") && (
              <button className="primary sm" onClick={() => window.print()}>
                <Printer size={13} /> Print
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Catering Manifest */}
      {sub === "catering" && (
        <div className="card">
          <div className="card-head">
            <h2><Utensils size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />Winter Catering &amp; Dietary Manifest</h2>
            <span className="tiny">Table-by-table counts for kitchen &amp; service captains</span>
          </div>
          <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", marginBottom: 14 }}>
            <div className="kpi good"><span className="val">{cateringTotals.veg}</span><span className="lbl">Vegetarian</span></div>
            <div className="kpi gold"><span className="val">{cateringTotals.jain}</span><span className="lbl">Jain (No Onion/Garlic)</span></div>
            <div className="kpi bad"><span className="val">{cateringTotals.nonveg}</span><span className="lbl">Non-Veg</span></div>
            <div className="kpi"><span className="val">{cateringTotals.vegan}</span><span className="lbl">Vegan</span></div>
            <div className="kpi"><span className="val">{cateringTotals.kids}</span><span className="lbl">Kids Meals</span></div>
            <div className="kpi"><span className="val">{cateringTotals.elders}</span><span className="lbl">Senior Guests</span></div>
            <div className="kpi"><span className="val">{cateringTotals.wc}</span><span className="lbl">Wheelchair Bays</span></div>
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Zone</th>
                  <th>Warmth</th>
                  <th>Load</th>
                  <th>Veg</th>
                  <th>Jain</th>
                  <th>Non-Veg</th>
                  <th>Vegan</th>
                  <th>Kids</th>
                  <th>Elders</th>
                  <th>WC</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {tables.map((t) => {
                  const ms = byT[t.id] || [];
                  const d = { veg: 0, jain: 0, nonveg: 0, vegan: 0 };
                  let kids = 0, elders = 0, wc = 0, load = 0;
                  for (const g of ms) {
                    load += seatCost(g);
                    d[g.diet || "veg"] = (d[g.diet || "veg"] || 0) + 1;
                    if (g.age_group === "child") kids++;
                    if (g.age_group === "elder") elders++;
                    if (g.wheelchair) wc++;
                  }
                  const pureJain = d.jain > 0 && d.nonveg === 0;
                  return (
                    <tr key={t.id}>
                      <td className="mono" style={{ fontWeight: 700 }}>{t.id}</td>
                      <td className="muted">{t.zone}</td>
                      <td className="mono">{t.warmth}</td>
                      <td className="mono">{load}/{t.capacity}</td>
                      <td className="mono">{d.veg}</td>
                      <td className="mono" style={{ fontWeight: d.jain ? 700 : 400, color: d.jain ? "#8c5c0a" : undefined }}>{d.jain}</td>
                      <td className="mono">{d.nonveg}</td>
                      <td className="mono">{d.vegan}</td>
                      <td className="mono">{kids}</td>
                      <td className="mono">{elders}</td>
                      <td className="mono">{wc}</td>
                      <td>
                        {pureJain && <span className="pill jain">Pure Veg/Jain</span>}
                        {d.jain > 0 && d.nonveg > 0 && <span className="pill nonveg">Mixed Jain+NV</span>}
                        {t.accessible && <span className="pill wc" style={{ marginLeft: 4 }}>Step-free</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Gate Check-In Desk */}
      {sub === "checkin" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Gate Welcome &amp; Check-In Desk</h2>
              <div className="tiny">Tap guests as they arrive to track live attendance and guide them to the right table.</div>
            </div>
            <div style={{ minWidth: 180 }}>
              <div className="mono" style={{ fontWeight: 700, textAlign: "right" }}>
                {arrivedCount} / {ev.guests.length} arrived ({ev.guests.length ? Math.round((arrivedCount / ev.guests.length) * 100) : 0}%)
              </div>
              <div className="meter-bar" style={{ height: 7 }}>
                <div style={{ width: `${ev.guests.length ? (arrivedCount / ev.guests.length) * 100 : 0}%`, background: "var(--good)" }} />
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
            <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 380 }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--ink-mute)" }} />
              <input style={{ paddingLeft: 32 }} placeholder="Guest name or family..." value={gateQ} onChange={(e) => setGateQ(e.target.value)} />
            </div>
            {[["all", "All"], ["pending", "Waiting"], ["arrived", "Arrived"]].map(([k, lbl]) => (
              <button key={k} className={"filter-chip" + (gateFilter === k ? " active" : "")} onClick={() => setGateFilter(k)}>
                {lbl}
              </button>
            ))}
          </div>

          <div className="checkin-grid">
            {gateGuests.map((g) => {
              const tid = asg[g.id];
              const tb = tid ? tMap[tid] : null;
              return (
                <div key={g.id} className={"checkin-card" + (g.checked_in ? " arrived" : "")}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{g.name}</div>
                    <div className="tiny">
                      {tb ? (
                        <><b>{tb.id}</b> · {tb.zone} · {tb.warmth}°{tb.accessible ? " · Step-free" : ""}</>
                      ) : (
                        "Unseated"
                      )}
                    </div>
                  </div>
                  <button
                    className={"xs " + (g.checked_in ? "primary" : "")}
                    onClick={() => onToggleCheckIn(g.id, !g.checked_in)}
                  >
                    <Check size={12} /> {g.checked_in ? "In" : "Check In"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Printable Escort Board */}
      {sub === "escort" && (
        <div className="card">
          <div style={{ textAlign: "center", marginBottom: 18 }}>
            <h2 style={{ fontSize: 28 }}>{ev.name}</h2>
            <div className="muted">{ev.date || "Winter Wedding"} · Find Your Table</div>
          </div>
          <div className="escort-grid">
            {escortGroups.map(([letter, list]) => (
              <div key={letter} className="escort-letter">
                <h4>{letter}</h4>
                {list.map((g) => (
                  <div key={g.id} className="escort-item">
                    <span>{g.name}</span>
                    <b className="mono">{asg[g.id] || "—"}</b>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Printable Table Tent Cards */}
      {sub === "tents" && (
        <div className="card">
          <div className="tent-grid">
            {tables.filter((t) => (byT[t.id] || []).length > 0).map((t) => {
              const ms = byT[t.id] || [];
              return (
                <div key={t.id} className="tent-card">
                  <h3>Table {t.id}</h3>
                  <div className="tiny">
                    {t.zone} · Warmth {t.warmth}/10{t.accessible ? " · Step-free" : ""}
                  </div>
                  <ul>
                    {ms.map((g) => (
                      <li key={g.id}>
                        <span>{g.name}</span>
                        <span className="tiny">
                          {DIET_META[g.diet || "veg"]?.short}
                          {g.wheelchair ? " · WC" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
