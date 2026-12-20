import { useMemo, useRef, useState } from "react";
import {
  dietDominantColor,
  occupancyColor,
  seatCost,
  sideDominantColor,
  warmthColor,
} from "../utils.js";
import { Alert, Flame, Layers, Move, Snow, Volume, Wheelchair } from "../Icons.jsx";

const SC = 102;
const R = 35;

export default function FloorPlan({
  ev,
  plan,
  byT,
  selectedTable,
  onSelectTable,
  highlightGuestId,
  movingGuest,
  onCancelMove,
  onMoveHere,
  editMode,
  onToggleEditMode,
  onVenueItemDrag,
  onTableDrag,
  layoutDirty,
  onSaveLayout,
  onDiscardLayout,
  busy,
}) {
  const [overlay, setOverlay] = useState("warmth");
  const [layers, setLayers] = useState({
    heaters: true,
    draught: true,
    noise: false,
    aisles: true,
    moves: true,
  });
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState(null);
  const svgRef = useRef(null);

  const bounds = useMemo(() => {
    const v = ev?.venue || {};
    const cols = v.cols || 7;
    const rows = v.rows || 6;
    const padX = 115;
    const padTop = 122;
    const padBot = 95;
    return {
      ox: padX,
      oy: padTop,
      w: padX * 2 + Math.max(1, cols - 1) * SC,
      h: padTop + padBot + Math.max(1, rows - 1) * SC,
    };
  }, [ev]);

  const px = (x) => bounds.ox + Number(x || 0) * SC;
  const py = (y) => bounds.oy + Number(y || 0) * SC;

  const issueTables = useMemo(
    () => new Set(plan?.stats?.issueTables || []),
    [plan]
  );
  const movedSet = useMemo(() => new Set(plan?.moved || []), [plan]);

  // Unique table->table move arcs from last repair
  const moveArcs = useMemo(() => {
    const diff = plan?.moveDiff || {};
    const counts = {};
    for (const [gid, pair] of Object.entries(diff)) {
      if (!Array.isArray(pair) || pair.length < 2 || pair[0] === pair[1]) continue;
      const key = `${pair[0]}->${pair[1]}`;
      counts[key] = (counts[key] || 0) + 1;
    }
    const tMap = Object.fromEntries((ev?.tables || []).map((t) => [t.id, t]));
    return Object.entries(counts)
      .slice(0, 28)
      .map(([k, count]) => {
        const [from, to] = k.split("->");
        if (!tMap[from] || !tMap[to]) return null;
        return { key: k, from: tMap[from], to: tMap[to], count };
      })
      .filter(Boolean);
  }, [plan, ev]);

  const clientToGrid = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = pt.matrixTransform(ctm.inverse());
    return {
      x: Math.round(((p.x - bounds.ox) / SC) * 10) / 10,
      y: Math.round(((p.y - bounds.oy) / SC) * 10) / 10,
    };
  };

  const startDrag = (e, kind, id) => {
    if (!editMode) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ kind, id });
  };

  const onPointerMove = (e) => {
    if (!drag) return;
    const { x, y } = clientToGrid(e.clientX, e.clientY);
    const cols = ev.venue?.cols || 7;
    const rows = ev.venue?.rows || 6;
    const cx = Math.max(-0.9, Math.min(cols - 0.1, x));
    const cy = Math.max(-0.5, Math.min(rows + 0.1, y));
    if (drag.kind === "table") onTableDrag?.(drag.id, cx, cy);
    else onVenueItemDrag?.(drag.kind, drag.id, cx, cy);
  };

  const endDrag = () => setDrag(null);

  const toggleLayer = (k) => setLayers((prev) => ({ ...prev, [k]: !prev[k] }));

  const tableFill = (t, members, load) => {
    if (overlay === "occupancy") return occupancyColor(load, t.capacity);
    if (overlay === "diet") return dietDominantColor(members);
    if (overlay === "side") return sideDominantColor(members);
    if (overlay === "alerts") {
      if (issueTables.has(t.id)) return "#a82436";
      if (t.draught) return "#365573";
      return "#334756";
    }
    return warmthColor(t.warmth);
  };

  const stage = ev.venue?.stage;
  const dj = ev.venue?.dj;
  const buffet = ev.venue?.buffet;

  return (
    <div className="hall-shell">
      <div className="hall-toolbar">
        <div className="seg-group" role="tablist" aria-label="Floor plan overlay">
          {[
            ["warmth", "Warmth"],
            ["occupancy", "Seats"],
            ["diet", "Dietary"],
            ["side", "Side"],
            ["alerts", "Alerts"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              className={"seg-btn" + (overlay === k ? " active" : "")}
              onClick={() => setOverlay(k)}
              role="tab"
              aria-selected={overlay === k}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="hall-layer-btns">
          <button className={"layer-chip" + (layers.heaters ? " on" : "")} onClick={() => toggleLayer("heaters")}>
            <Flame size={12} /> Heaters
          </button>
          <button className={"layer-chip" + (layers.draught ? " on" : "")} onClick={() => toggleLayer("draught")}>
            <Snow size={12} /> Draught
          </button>
          <button className={"layer-chip" + (layers.noise ? " on" : "")} onClick={() => toggleLayer("noise")}>
            <Volume size={12} /> DJ Zone
          </button>
          <button className={"layer-chip" + (layers.aisles ? " on" : "")} onClick={() => toggleLayer("aisles")}>
            <Wheelchair size={12} /> Aisles
          </button>
          {moveArcs.length > 0 && (
            <button className={"layer-chip" + (layers.moves ? " on" : "")} onClick={() => toggleLayer("moves")}>
              <Layers size={12} /> Moves ({moveArcs.length})
            </button>
          )}
          <button
            className={"layer-chip" + (editMode ? " on" : "")}
            onClick={onToggleEditMode}
            title="Drag tables, heaters, doors, DJ booth, or buffet"
          >
            <Move size={12} /> {editMode ? "Editing Hall" : "Edit Hall"}
          </button>
        </div>
      </div>

      {editMode && (
        <div className="moving-banner" style={{ background: "#243444", color: "#fce8be", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <span>
            <Move size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            Drag heaters, doors, tables, DJ booth, or buffet. Warmth & draught update live!
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            {layoutDirty && (
              <>
                <button className="xs" onClick={onDiscardLayout} disabled={!!busy}>Discard</button>
                <button className="xs gold" onClick={onSaveLayout} disabled={!!busy}>Save &amp; Repair</button>
              </>
            )}
            <button className="xs" onClick={onToggleEditMode}>Done</button>
          </div>
        </div>
      )}

      {movingGuest && (
        <div className="moving-banner">
          <span>
            Moving <b>{movingGuest.name}</b> — click any table on the floor plan to place them
            {movingGuest.wheelchair ? " (pick a step-free table)" : ""}.
          </span>
          <button className="xs" onClick={onCancelMove}>Cancel</button>
        </div>
      )}

      <div className="hall-canvas-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${bounds.w} ${bounds.h}`}
          className="hall-svg"
          style={{ width: zoom === 1 ? "100%" : `${zoom * 100}%`, maxWidth: "none" }}
          role="img"
          aria-label="Interactive wedding courtyard floor plan"
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
        >
          <defs>
            <pattern id="lawnGrid" width="34" height="34" patternUnits="userSpaceOnUse">
              <path d="M 34 0 L 0 0 0 34" fill="none" stroke="rgba(255,248,230,0.045)" strokeWidth="1" />
            </pattern>
            <pattern id="draughtHatch" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#8fd3ff" strokeWidth="1.4" strokeOpacity="0.28" />
            </pattern>
            <radialGradient id="heaterGlow">
              <stop offset="0%" stopColor="#ffaa3d" stopOpacity="0.52" />
              <stop offset="48%" stopColor="#f2842e" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#f2842e" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="heaterOffGlow">
              <stop offset="0%" stopColor="#6c7b8c" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#6c7b8c" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="djGlow">
              <stop offset="0%" stopColor="#d99eff" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#d99eff" stopOpacity="0" />
            </radialGradient>
            <marker id="moveArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 z" fill="#f3c158" />
            </marker>
          </defs>

          {/* Courtyard background */}
          <rect x="0" y="0" width={bounds.w} height={bounds.h} fill="#1d2935" />
          <rect x="16" y="16" width={bounds.w - 32} height={bounds.h - 32} rx="12" fill="url(#lawnGrid)" stroke="rgba(229,169,59,0.22)" strokeWidth="1.5" />

          {/* Step-free carpet aisles */}
          {layers.aisles && (ev.venue?.aisles || []).map((ax, i) => (
            <g key={`aisle-${i}`}>
              <rect
                x={px(ax) - 48}
                y={py(-0.35)}
                width="96"
                height={bounds.h - bounds.oy - 45}
                rx="10"
                fill="rgba(166, 58, 80, 0.14)"
                stroke="rgba(229, 169, 59, 0.16)"
                strokeDasharray="6 6"
              />
            </g>
          ))}

          {/* Heater radiant halos */}
          {layers.heaters && (ev.venue?.heaters || []).map((h) => (
            <circle
              key={`hg-${h.id}`}
              cx={px(h.x)}
              cy={py(h.y)}
              r={(h.radius || 2.4) * SC * 0.62}
              fill={h.active === false ? "url(#heaterOffGlow)" : "url(#heaterGlow)"}
              style={{ pointerEvents: "none" }}
            />
          ))}

          {/* Door draught cones */}
          {layers.draught && (ev.venue?.doors || []).map((d) => {
            const rad = (d.radius || 2.2) * (d.propped ? 1.45 : 1.0) * SC;
            return (
              <circle
                key={`dg-${d.id}`}
                cx={px(d.x)}
                cy={py(d.y)}
                r={rad}
                fill="url(#draughtHatch)"
                stroke={d.propped ? "#8cd3ff" : "rgba(140,211,255,0.38)"}
                strokeWidth={d.propped ? 2 : 1.2}
                strokeDasharray={d.propped ? "6 4" : "4 6"}
                style={{ pointerEvents: "none" }}
              />
            );
          })}

          {/* DJ acoustic zone */}
          {layers.noise && dj && (
            <g style={{ pointerEvents: "none" }}>
              <circle cx={px(dj.x)} cy={py(dj.y)} r={(dj.radius || 2.4) * SC * 0.9} fill="url(#djGlow)" stroke="rgba(217,158,255,0.3)" strokeDasharray="5 5" />
              <circle cx={px(dj.x)} cy={py(dj.y)} r={(dj.radius || 2.4) * SC * 0.52} fill="none" stroke="rgba(217,158,255,0.22)" />
            </g>
          )}

          {/* Mandap & Stage */}
          {stage && (
            <g>
              <rect
                x={px(stage.x) - (stage.w * SC) / 2}
                y={py(stage.y) - (stage.h * SC) / 2}
                width={stage.w * SC}
                height={stage.h * SC + 6}
                rx="10"
                fill="#4a1d28"
                stroke="#e5a93b"
                strokeWidth="2"
              />
              <rect
                x={px(stage.x) - (stage.w * SC) / 2 + 8}
                y={py(stage.y) - (stage.h * SC) / 2 + 6}
                width={stage.w * SC - 16}
                height={stage.h * SC - 6}
                rx="6"
                fill="none"
                stroke="rgba(229,169,59,0.45)"
                strokeDasharray="4 4"
              />
              <text x={px(stage.x)} y={py(stage.y) + 7} textAnchor="middle" fill="#fce8be" fontFamily="Fraunces, serif" fontWeight="600" fontSize="15">
                {stage.label || "Mandap & Stage"}
              </text>
            </g>
          )}

          {/* Move-diff curved arrows from last repair */}
          {layers.moves && moveArcs.map((arc) => {
            const x1 = px(arc.from.x), y1 = py(arc.from.y);
            const x2 = px(arc.to.x), y2 = py(arc.to.y);
            const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
            const dx = x2 - x1, dy = y2 - y1;
            const dist = Math.hypot(dx, dy) || 1;
            const curve = Math.min(48, dist * 0.22);
            const cx = mx - (dy / dist) * curve;
            const cy = my + (dx / dist) * curve;
            return (
              <path
                key={arc.key}
                d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                fill="none"
                stroke="#f3c158"
                strokeWidth={Math.min(3.4, 1.4 + arc.count * 0.5)}
                strokeOpacity="0.82"
                markerEnd="url(#moveArrow)"
                className="move-arc"
                style={{ pointerEvents: "none" }}
              >
                <title>{`${arc.count} guest(s) moved ${arc.from.id} → ${arc.to.id}`}</title>
              </path>
            );
          })}

          {/* Tables */}
          {(ev.tables || []).map((t) => {
            const members = byT[t.id] || [];
            const load = members.reduce((s, g) => s + seatCost(g), 0);
            const ratio = Math.min(1, t.capacity ? load / t.capacity : 0);
            const circ = 2 * Math.PI * (R + 6);
            const isSel = selectedTable === t.id;
            const hasMoved = members.some((g) => movedSet.has(g.id));
            const hasIssue = issueTables.has(t.id);
            const hasHighlight = highlightGuestId && members.some((g) => g.id === highlightGuestId);
            const hasPin = members.some((g) => g.pinned_table === t.id);
            const hasElder = members.some((g) => g.age_group === "elder");
            const hasWc = members.some((g) => g.wheelchair);
            const fill = tableFill(t, members, load);

            return (
              <g
                key={t.id}
                className={
                  "tbl-node" +
                  (isSel ? " selected" : "") +
                  (hasMoved ? " moved" : "") +
                  (drag?.id === t.id ? " dragging" : "")
                }
                transform={`translate(${px(t.x)}, ${py(t.y)})`}
                onClick={() => {
                  if (movingGuest) onMoveHere?.(t.id);
                  else onSelectTable(t.id);
                }}
                onPointerDown={(e) => startDrag(e, "table", t.id)}
                tabIndex={0}
                role="button"
                aria-label={`Table ${t.id}, ${load} of ${t.capacity} seats, warmth ${t.warmth}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (movingGuest) onMoveHere?.(t.id);
                    else onSelectTable(t.id);
                  }
                }}
              >
                {/* Decorative seat dots around circumference */}
                {Array.from({ length: Math.min(12, t.capacity) }).map((_, si) => {
                  const ang = (si / Math.min(12, t.capacity)) * Math.PI * 2 - Math.PI / 2;
                  const occupied = si < load;
                  return (
                    <circle
                      key={si}
                      cx={Math.cos(ang) * (R + 11)}
                      cy={Math.sin(ang) * (R + 11)}
                      r="2.4"
                      fill={occupied ? "rgba(252,232,190,0.68)" : "rgba(255,255,255,0.14)"}
                    />
                  );
                })}

                {/* Highlight / Pulse Ring */}
                {(hasHighlight || hasIssue || hasMoved) && (
                  <circle
                    r={R + 7}
                    fill="none"
                    stroke={hasIssue ? "#ff5c72" : hasHighlight ? "#fff" : "#f3c158"}
                    strokeWidth={hasHighlight ? 3.5 : 2.5}
                    className="tbl-ring-pulse"
                  />
                )}

                {/* Main table surface */}
                <circle
                  r={R}
                  fill={fill}
                  stroke={hasIssue ? "#ff6b7f" : isSel ? "#e5a93b" : "rgba(255,248,230,0.22)"}
                  strokeWidth={isSel ? 3.5 : hasIssue ? 2.5 : 1.3}
                  className="tbl-body"
                />

                {/* Occupancy arc */}
                <circle
                  r={R + 5}
                  fill="none"
                  stroke={load > t.capacity ? "#ff5c72" : "rgba(252,232,190,0.82)"}
                  strokeWidth="3"
                  strokeDasharray={`${ratio * circ} 999`}
                  strokeLinecap="round"
                  transform="rotate(-90)"
                />

                {/* Table ID & Load */}
                <text y="-4" textAnchor="middle" fill="#fffaf0" fontFamily="Fraunces, serif" fontWeight="700" fontSize="14.5">
                  {t.id}
                </text>
                <text y="12" textAnchor="middle" fill="rgba(255,250,240,0.9)" fontFamily="JetBrains Mono, monospace" fontSize="10.5">
                  {load}/{t.capacity}
                </text>

                {/* Micro status dots (top right: pin/elder, bottom: draught/accessible) */}
                <g transform={`translate(${R - 4}, ${-R + 4})`}>
                  {hasPin && (
                    <circle r="7" fill="#6b1d2a" stroke="#fce8be" strokeWidth="1.2" />
                  )}
                  {hasPin && (
                    <text y="3.5" textAnchor="middle" fill="#fce8be" fontSize="8" fontWeight="700">P</text>
                  )}
                </g>

                {/* Compact bottom badge row */}
                <g transform={`translate(0, ${R + 18})`}>
                  <text textAnchor="middle" fill="#d7e1ea" fontSize="10" fontFamily="JetBrains Mono, monospace">
                    {[
                      overlay === "warmth" ? `${t.warmth}°` : null,
                      t.draught ? "❄" : null,
                      t.accessible ? "♿" : null,
                      hasElder ? "E" : null,
                      hasWc ? "W" : null,
                    ].filter(Boolean).join(" ")}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Heater icons (draggable in Edit Mode) */}
          {(ev.venue?.heaters || []).map((h) => (
            <g
              key={h.id}
              transform={`translate(${px(h.x)}, ${py(h.y)})`}
              style={{ cursor: editMode ? "grab" : "default" }}
              onPointerDown={(e) => startDrag(e, "heater", h.id)}
            >
              <circle
                r="15"
                fill={h.active === false ? "#3e4a56" : "#b85a18"}
                stroke={h.active === false ? "#7b8a99" : "#ffd27d"}
                strokeWidth="2"
              />
              <text y="4" textAnchor="middle" fill={h.active === false ? "#b7c3cf" : "#fff7e2"} fontSize="12" fontWeight="700">
                {h.active === false ? "✕" : "H"}
              </text>
              <title>{`${h.label} (${h.active === false ? "OFFLINE" : "Active"})`}</title>
            </g>
          ))}

          {/* Doors (draggable in Edit Mode) */}
          {(ev.venue?.doors || []).map((d) => (
            <g
              key={d.id}
              transform={`translate(${px(d.x)}, ${py(d.y)})`}
              style={{ cursor: editMode ? "grab" : "default" }}
              onPointerDown={(e) => startDrag(e, "door", d.id)}
            >
              <rect
                x="-34"
                y="-12"
                width="68"
                height="24"
                rx="5"
                fill={d.propped ? "#1c4a6b" : "#273748"}
                stroke={d.propped ? "#8fd3ff" : "#6b88a4"}
                strokeWidth={d.propped ? 2 : 1.3}
              />
              <text y="4" textAnchor="middle" fill={d.propped ? "#d8f2ff" : "#c5d6e6"} fontSize="10.5" fontFamily="Instrument Sans, sans-serif" fontWeight="600">
                {d.propped ? "OPEN ❄" : "Door ❄"}
              </text>
              <title>{`${d.label}${d.propped ? " (PROPPED OPEN)" : ""}`}</title>
            </g>
          ))}

          {/* DJ Booth */}
          {dj && (
            <g
              transform={`translate(${px(dj.x)}, ${py(dj.y)})`}
              style={{ cursor: editMode ? "grab" : "default" }}
              onPointerDown={(e) => startDrag(e, "dj", "dj")}
            >
              <rect x="-54" y="-14" width="108" height="28" rx="6" fill="#3a2c4f" stroke="#c3a0e8" strokeWidth="1.4" />
              <text y="4" textAnchor="middle" fill="#efe2fc" fontSize="11" fontWeight="600">
                {dj.label || "DJ Booth"}
              </text>
            </g>
          )}

          {/* Buffet counter */}
          {buffet && (
            <g
              transform={`translate(${px(buffet.x)}, ${py(buffet.y)})`}
              style={{ cursor: editMode ? "grab" : "default" }}
              onPointerDown={(e) => startDrag(e, "buffet", "buffet")}
            >
              <rect x="-15" y="-56" width="30" height="112" rx="6" fill="#4f3722" stroke="#e5a93b" strokeWidth="1.4" />
              <text
                textAnchor="middle"
                fill="#fce8be"
                fontSize="10.5"
                fontWeight="600"
                transform="rotate(-90)"
                y="4"
              >
                {buffet.label || "Buffet"}
              </text>
            </g>
          )}
        </svg>
      </div>

      <div className="hall-footer">
        <div className="legend-items">
          {overlay === "warmth" && (
            <>
              <span className="legend-dot">Cold <span className="warmth-bar" /> Warm</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#8fd3ff" }} /> Draught</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#b85a18" }} /> Heater (H)</span>
            </>
          )}
          {overlay === "occupancy" && (
            <>
              <span className="legend-dot"><span className="swatch" style={{ background: "#2f6f4e" }} /> Full (90–100%)</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#c88a1e" }} /> Partial</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#b3261e" }} /> Over capacity</span>
            </>
          )}
          {overlay === "diet" && (
            <>
              <span className="legend-dot"><span className="swatch" style={{ background: "#2d7a4f" }} /> Veg</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#c88a1e" }} /> Jain-Friendly</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#9e2a3b" }} /> Non-Veg</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#8d493a" }} /> Jain + Non-Veg</span>
            </>
          )}
          {overlay === "side" && (
            <>
              <span className="legend-dot"><span className="swatch" style={{ background: "#a63a50" }} /> Bride</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#2f5f8f" }} /> Groom</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#7b5e7b" }} /> Mixed</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#7a6d5d" }} /> Mutual</span>
            </>
          )}
          {overlay === "alerts" && (
            <>
              <span className="legend-dot"><span className="swatch" style={{ background: "#a82436" }} /> Rule broken</span>
              <span className="legend-dot"><span className="swatch" style={{ background: "#365573" }} /> Cold draught</span>
              <span className="legend-dot"><Alert size={11} /> E = Elder · W = Wheelchair · P = Pinned</span>
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button className="xs" style={{ background: "rgba(255,255,255,0.08)", color: "#e9e2d4", borderColor: "rgba(255,255,255,0.16)" }} onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}>−</button>
          <span className="mono" style={{ minWidth: 42, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
          <button className="xs" style={{ background: "rgba(255,255,255,0.08)", color: "#e9e2d4", borderColor: "rgba(255,255,255,0.16)" }} onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}>+</button>
          {zoom !== 1 && (
            <button className="xs" style={{ background: "rgba(255,255,255,0.08)", color: "#e9e2d4", borderColor: "rgba(255,255,255,0.16)" }} onClick={() => setZoom(1)}>Fit</button>
          )}
        </div>
      </div>
    </div>
  );
}
