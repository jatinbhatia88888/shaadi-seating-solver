import { useEffect, useMemo, useRef, useState } from "react";
import { api, apiBase, setApiBase } from "./api.js";
import { recomputeVenueMetrics } from "./utils.js";
import FloorPlan from "./components/FloorPlan.jsx";
import Inspector from "./components/Inspector.jsx";
import GuestsTab from "./components/GuestsTab.jsx";
import LabTab from "./components/LabTab.jsx";
import PrintTab from "./components/PrintTab.jsx";
import EventModal from "./components/EventModal.jsx";
import {
  ChevronDown,
  Cloud,
  Download,
  Flame,
  History,
  MapPin,
  Play,
  Plus,
  Printer,
  Refresh,
  Search,
  Users,
} from "./Icons.jsx";

export default function App() {
  const [urlInput, setUrlInput] = useState(apiBase());
  const [meta, setMeta] = useState(null);
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState(localStorage.getItem("shaadi_event") || "");
  const [ev, setEv] = useState(null);
  const [savedEv, setSavedEv] = useState(null);
  const [plan, setPlan] = useState(null);
  const [versions, setVersions] = useState([]);

  const [tab, setTab] = useState("floor");
  const [selectedTable, setSelectedTable] = useState(null);
  const [selectedGuestId, setSelectedGuestId] = useState(null);
  const [movingGuest, setMovingGuest] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [quickFind, setQuickFind] = useState("");

  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);
  const searchRef = useRef(null);
  const toastTimer = useRef(null);

  const notify = (text, tone = "") => {
    clearTimeout(toastTimer.current);
    setToast({ text, tone });
    toastTimer.current = setTimeout(() => setToast(null), tone === "err" ? 5500 : 3800);
  };

  const run = async (label, fn) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      notify(e.message || "Something went wrong", "err");
    } finally {
      setBusy("");
    }
  };

  const applyResponse = (r) => {
    if (r.event) {
      setEv(r.event);
      setSavedEv(r.event);
      setLayoutDirty(false);
    }
    if (r.plan !== undefined) setPlan(r.plan);
    if (r.versions) setVersions(r.versions);
  };

  const refreshList = async () => {
    try {
      const r = await api.listEvents();
      setEvents(r.events || []);
      return r.events || [];
    } catch {
      return [];
    }
  };

  // Boot: load service metadata, events list, and last active event
  useEffect(() => {
    if (!apiBase()) return;
    run("Connecting to AWS", async () => {
      const [m, evList] = await Promise.all([
        api.meta().catch(() => null),
        refreshList(),
      ]);
      if (m) setMeta(m);
      const targetId = eventId && evList.some((x) => x.id === eventId)
        ? eventId
        : (eventId || evList[0]?.id || "");
      if (targetId) {
        try {
          const r = await api.getEvent(targetId);
          applyResponse(r);
          setEventId(r.event.id);
          localStorage.setItem("shaadi_event", r.event.id);
        } catch {
          localStorage.removeItem("shaadi_event");
          setEventId("");
        }
      }
    });
  }, []);

  // Keyboard shortcuts: / search, Esc close/cancel
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        setMovingGuest(null);
        setEventModalOpen(false);
        if (tag === "INPUT") document.activeElement.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const byId = useMemo(
    () => Object.fromEntries((ev?.guests || []).map((g) => [g.id, g])),
    [ev]
  );
  const byName = useMemo(
    () => Object.fromEntries((ev?.guests || []).map((g) => [g.name, g])),
    [ev]
  );
  const byT = useMemo(() => {
    const m = {};
    for (const [gid, tid] of Object.entries(plan?.assignments || {})) {
      if (tid && byId[gid]) (m[tid] ||= []).push(byId[gid]);
    }
    return m;
  }, [plan, byId]);

  const loadEvent = (id) =>
    run("Loading wedding", async () => {
      const r = await api.getEvent(id);
      applyResponse(r);
      setEventId(r.event.id);
      localStorage.setItem("shaadi_event", r.event.id);
      setSelectedTable(null);
      setSelectedGuestId(null);
      setMovingGuest(null);
      setEditMode(false);
    });

  const createEvent = (payload = {}) =>
    run("Creating wedding venue", async () => {
      const r = await api.createEvent(payload);
      applyResponse(r);
      setPlan(null);
      setEventId(r.event.id);
      localStorage.setItem("shaadi_event", r.event.id);
      setSelectedTable(null);
      setSelectedGuestId(null);
      setTab("floor");
      await refreshList();
      notify(`Created "${r.event.name}" (${r.event.guests.length} guests)`, "good");
    });

  const deleteEvent = (id) =>
    run("Deleting wedding", async () => {
      await api.deleteEvent(id);
      const list = await refreshList();
      if (id === eventId) {
        if (list[0]) await loadEvent(list[0].id);
        else {
          setEventId("");
          setEv(null);
          setPlan(null);
          setVersions([]);
          localStorage.removeItem("shaadi_event");
        }
      }
      notify("Wedding deleted from DynamoDB", "good");
    });

  const solve = (mode = "full", opts = {}) =>
    run(
      mode === "repair" ? "Running Step Functions minimal-move repair" : "Running Step Functions solver",
      async () => {
        const r = await api.solve(eventId, { mode, ...opts });
        applyResponse(r);
        await refreshList();
        const hv = r.plan.stats.hardViolations;
        notify(
          `Plan v${r.plan.version}: ${hv === 0 ? "all rules satisfied" : `${hv} conflict(s)`} · ${r.plan.moved?.length || 0} moved`,
          hv === 0 ? "good" : "err"
        );
      }
    );

  const handleRsvp = (fam) =>
    run("Seating late RSVP via Step Functions", async () => {
      const r = await api.rsvp(eventId, fam);
      applyResponse(r);
      await refreshList();
      const t = r.plan.assignments?.[r.added?.[0]];
      if (t) setSelectedTable(t);
      notify(
        `Seated ${fam.surname || "family"} (+${r.added.length}) at ${t || "hall"} · ${r.plan.moved.length} existing moved`,
        "good"
      );
    });

  const handleMoveHere = (toTable) => {
    if (!movingGuest) return;
    const g = movingGuest;
    setMovingGuest(null);
    run(`Moving ${g.name} → ${toTable}`, async () => {
      const r = await api.moveGuest(eventId, { guestId: g.id, toTable });
      applyResponse(r);
      setSelectedTable(toTable);
      setSelectedGuestId(g.id);
      const hv = r.plan.stats.hardViolations;
      notify(
        `Moved ${g.name} to ${toTable}${hv ? ` (${hv} rule conflict(s))` : ""}`,
        hv ? "err" : "good"
      );
    });
  };

  const handlePinGuest = (guestId, pinnedTable) =>
    run(pinnedTable ? `Pinning guest to ${pinnedTable}` : "Unpinning guest", async () => {
      const r = await api.moveGuest(eventId, {
        guestId,
        toTable: pinnedTable || plan?.assignments?.[guestId],
        pin: Boolean(pinnedTable),
      });
      applyResponse(r);
      notify(pinnedTable ? `Locked to ${pinnedTable}` : "Pin removed", "good");
    });

  const handleAddGuest = (payload) =>
    run("Adding guest", async () => {
      const r = await api.addGuest(eventId, payload);
      applyResponse(r);
      await refreshList();
      notify(`Added ${r.guest.name}`, "good");
    });

  const handleDeleteGuest = (gid) =>
    run("Removing guest", async () => {
      const r = await api.deleteGuest(eventId, gid);
      applyResponse(r);
      if (selectedGuestId === gid) setSelectedGuestId(null);
      await refreshList();
      notify("Guest removed", "good");
    });

  const handleImportCsv = (payload) =>
    run("Importing CSV guest list", async () => {
      const r = await api.importCsv(eventId, payload);
      applyResponse(r);
      await refreshList();
      notify(`Imported ${r.imported} guests`, "good");
    });

  const handleUpdateRules = (kind, list) =>
    run("Updating rules & repairing", async () => {
      await api.updateEvent(eventId, { [kind]: list });
      const s = await api.solve(eventId, { mode: plan ? "repair" : "full", trigger: `Updated ${kind} rules` });
      applyResponse(s);
      notify(`Rules updated · ${s.plan.moved?.length || 0} moved`, "good");
    });

  const handleUpdateTable = (tid, patch) =>
    run(`Updating ${tid}`, async () => {
      const nextTables = ev.tables.map((t) => (t.id === tid ? { ...t, ...patch } : t));
      const r = await api.updateEvent(eventId, { tables: nextTables });
      applyResponse(r);
      notify(`Updated ${tid}. Run Repair to apply.`, "good");
    });

  const handleVenueItemDrag = (kind, id, x, y) => {
    setEv((prev) => {
      const v = { ...prev.venue };
      if (kind === "heater") v.heaters = v.heaters.map((h) => (h.id === id ? { ...h, x, y } : h));
      else if (kind === "door") v.doors = v.doors.map((d) => (d.id === id ? { ...d, x, y } : d));
      else if (kind === "dj") v.dj = { ...v.dj, x, y };
      else if (kind === "buffet") v.buffet = { ...v.buffet, x, y };
      return { ...prev, venue: v, tables: recomputeVenueMetrics(prev.tables, v) };
    });
    setLayoutDirty(true);
  };

  const handleTableDrag = (id, x, y) => {
    setEv((prev) => {
      const raw = prev.tables.map((t) => (t.id === id ? { ...t, x, y } : t));
      return { ...prev, tables: recomputeVenueMetrics(raw, prev.venue) };
    });
    setLayoutDirty(true);
  };

  const handleToggleHeater = (id) => {
    setEv((prev) => {
      const v = { ...prev.venue, heaters: prev.venue.heaters.map((h) => (h.id === id ? { ...h, active: h.active === false } : h)) };
      return { ...prev, venue: v, tables: recomputeVenueMetrics(prev.tables, v) };
    });
    setLayoutDirty(true);
  };

  const handleToggleDoor = (id) => {
    setEv((prev) => {
      const v = { ...prev.venue, doors: prev.venue.doors.map((d) => (d.id === id ? { ...d, propped: !d.propped } : d)) };
      return { ...prev, venue: v, tables: recomputeVenueMetrics(prev.tables, v) };
    });
    setLayoutDirty(true);
  };

  const saveLayout = () =>
    run("Saving hall layout & repairing", async () => {
      await api.updateEvent(eventId, { venue: ev.venue, tables: ev.tables });
      const r = plan
        ? await api.solve(eventId, { mode: "repair", trigger: "Hall layout updated" })
        : await api.getEvent(eventId);
      applyResponse(r);
      setLayoutDirty(false);
      notify(plan ? `Layout saved & repaired (${r.plan.moved.length} moved)` : "Layout saved", "good");
    });

  const discardLayout = () => {
    setEv(savedEv);
    setLayoutDirty(false);
  };

  const handleScenario = (kind) =>
    run("Running stress-test scenario", async () => {
      const r = await api.scenario(eventId, { kind });
      applyResponse(r);
      await refreshList();
      notify(`${r.scenario} · ${r.plan.moved.length} moved`, r.plan.stats.hardViolations ? "err" : "good");
    });

  const handleSaveWeights = (weights, mode, strategy) =>
    run("Saving weights & solving", async () => {
      await api.updateEvent(eventId, { weights });
      const r = await api.solve(eventId, { mode, strategy, trigger: "Custom weight tuning" });
      applyResponse(r);
      notify(`Solved v${r.plan.version} with updated priorities`, "good");
    });

  const handleRollback = (version) =>
    run(`Restoring v${version}`, async () => {
      const r = await api.rollback(eventId, version);
      applyResponse(r);
      notify(`Restored seating snapshot from v${version}`, "good");
    });

  const handleCheckIn = async (guestId, checkedIn) => {
    setEv((prev) => prev ? {
      ...prev,
      guests: prev.guests.map((g) => (g.id === guestId ? { ...g, checked_in: checkedIn } : g)),
    } : prev);
    try {
      const r = await api.checkin(eventId, guestId, checkedIn);
      if (r.event) {
        setEv(r.event);
        setSavedEv(r.event);
      }
    } catch (e) {
      notify(e.message || "Check-in failed", "err");
      setEv((prev) => prev ? {
        ...prev,
        guests: prev.guests.map((g) => (g.id === guestId ? { ...g, checked_in: !checkedIn } : g)),
      } : prev);
    }
  };

  const handleExport = (type = "full") =>
    run("Generating CSV on S3", async () => {
      const r = await api.exportCsv(eventId, type);
      window.open(r.url, "_blank", "noopener,noreferrer");
      notify(`Exported ${r.filename} via S3 presigned URL`, "good");
    });

  const locateGuest = (name) => {
    setQuickFind(name);
    const g = byName[name];
    if (g) {
      setSelectedGuestId(g.id);
      const t = plan?.assignments?.[g.id];
      if (t) {
        setSelectedTable(t);
        setTab("floor");
      }
    }
  };

  // Unconfigured API Gate
  if (!apiBase()) {
    return (
      <div className="gate-wrap">
        <div className="gate-card">
          <div className="brand-mark"><Flame size={20} /></div>
          <h1>Shaadi Seating Solver</h1>
          <p>
            Connect this planner to your deployed AWS API Gateway endpoint printed by{" "}
            <code className="mono">./deploy.sh</code>.
          </p>
          <label className="field" style={{ marginBottom: 12 }}>
            SolverApiUrl
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://xxxxxxxx.execute-api.us-east-1.amazonaws.com"
            />
          </label>
          <button
            className="primary"
            style={{ width: "100%" }}
            onClick={() => {
              setApiBase(urlInput);
              window.location.reload();
            }}
            disabled={!urlInput.trim()}
          >
            Connect to AWS Backend
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <header className="app-header">
        <div className="header-top">
          <div className="brand">
            <div className="brand-mark"><Flame size={19} /></div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">Shaadi Seating Solver</div>
              <button className="event-switcher" onClick={() => setEventModalOpen(true)}>
                <span>{ev ? `${ev.name} · ${ev.guests.length} guests · ${ev.tables.length} tables` : "Switch or create wedding"}</span>
                <ChevronDown size={13} />
              </button>
            </div>
          </div>

          <div className="header-actions">
            <span className="aws-pill" title={meta ? `State Machine: ${meta.stateMachine}` : "Connected to AWS"}>
              <span className="dot" />
              <Cloud size={11} /> AWS Live
            </span>

            {ev && (
              <>
                <button className="primary sm" onClick={() => solve("full")} disabled={!!busy}>
                  <Play size={13} /> Solve Seating
                </button>
                <button className="sm" onClick={() => solve("repair")} disabled={!!busy || !plan}>
                  <Refresh size={13} /> Repair
                </button>
                <button className="sm" onClick={() => handleExport("full")} disabled={!!busy || !plan}>
                  <Download size={13} /> Export
                </button>
              </>
            )}
            <button className="sm ghost" onClick={() => setEventModalOpen(true)}>
              <Plus size={13} /> Weddings
            </button>
          </div>
        </div>

        {ev && (
          <div className="header-tabs">
            <nav className="tab-list" aria-label="Workspace views">
              {[
                ["floor", "Floor Plan", MapPin, null],
                ["guests", "Guests & Rules", Users, ev.guests.length],
                ["lab", "Live Lab & History", History, versions.length || null],
                ["print", "Print & Gate", Printer, null],
              ].map(([id, lbl, Icon, badge]) => (
                <button
                  key={id}
                  className={"tab-btn" + (tab === id ? " active" : "")}
                  onClick={() => setTab(id)}
                >
                  <Icon size={14} /> {lbl}
                  {badge !== null && <span className="tab-badge">{badge}</span>}
                </button>
              ))}
            </nav>

            <div className="header-search">
              <Search size={13} color="#8a7e73" />
              <input
                ref={searchRef}
                list="all-guests-dl"
                value={quickFind}
                onChange={(e) => locateGuest(e.target.value)}
                placeholder="Find guest..."
              />
              <span className="kbd">/</span>
            </div>
          </div>
        )}
      </header>

      <datalist id="all-guests-dl">
        {(ev?.guests || []).map((g) => (
          <option key={g.id} value={g.name} />
        ))}
      </datalist>

      <main className="workspace">
        {!ev ? (
          <div className="card hero-empty">
            <h2>Plan a warm, drama-free winter wedding.</h2>
            <p>
              Seat 400 guests in seconds with real thermal warmth physics, step-free wheelchair bays,
              Jain &amp; Veg harmony, and instant minimal-move repair powered by AWS Step Functions.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <button className="primary" onClick={() => createEvent({ preset: "courtyard", guestCount: 400, seed: 7 })} disabled={!!busy}>
                <Flame size={15} /> Load 400-Guest Demo Wedding
              </button>
              <button onClick={() => setEventModalOpen(true)} disabled={!!busy}>
                <Plus size={15} /> Custom Venue / CSV
              </button>
            </div>
          </div>
        ) : tab === "floor" ? (
          <div className="floor-grid">
            <FloorPlan
              ev={ev}
              plan={plan}
              byT={byT}
              selectedTable={selectedTable}
              onSelectTable={setSelectedTable}
              highlightGuestId={selectedGuestId}
              movingGuest={movingGuest}
              onCancelMove={() => setMovingGuest(null)}
              onMoveHere={handleMoveHere}
              editMode={editMode}
              onToggleEditMode={() => setEditMode(!editMode)}
              onVenueItemDrag={handleVenueItemDrag}
              onTableDrag={handleTableDrag}
              layoutDirty={layoutDirty}
              onSaveLayout={saveLayout}
              onDiscardLayout={discardLayout}
              busy={busy}
            />
            <Inspector
              ev={ev}
              plan={plan}
              byId={byId}
              byT={byT}
              selectedTable={selectedTable}
              onSelectTable={setSelectedTable}
              selectedGuestId={selectedGuestId}
              onSelectGuest={setSelectedGuestId}
              onStartMoveGuest={(g) => setMovingGuest(g)}
              onPinGuest={handlePinGuest}
              onDeleteGuest={handleDeleteGuest}
              onUpdateTable={handleUpdateTable}
              onRsvp={handleRsvp}
              onToggleHeater={handleToggleHeater}
              onToggleDoor={handleToggleDoor}
              editMode={editMode}
              busy={busy}
            />
          </div>
        ) : tab === "guests" ? (
          <GuestsTab
            ev={ev}
            plan={plan}
            byId={byId}
            onJumpToTable={(tid) => {
              setSelectedTable(tid);
              setTab("floor");
            }}
            onAddGuest={handleAddGuest}
            onDeleteGuest={handleDeleteGuest}
            onPinGuest={handlePinGuest}
            onImportCsv={handleImportCsv}
            onUpdateRules={handleUpdateRules}
            busy={busy}
          />
        ) : tab === "lab" ? (
          <LabTab
            ev={ev}
            plan={plan}
            versions={versions}
            byId={byId}
            onRunScenario={handleScenario}
            onSaveWeights={handleSaveWeights}
            onRollback={handleRollback}
            busy={busy}
          />
        ) : (
          <PrintTab
            ev={ev}
            plan={plan}
            byT={byT}
            onExportCsv={handleExport}
            onToggleCheckIn={handleCheckIn}
            busy={busy}
          />
        )}
      </main>

      <EventModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        events={events}
        currentId={eventId}
        presets={meta?.presets}
        onSelectEvent={loadEvent}
        onDeleteEvent={deleteEvent}
        onCreateEvent={createEvent}
        busy={busy}
      />

      {(busy || toast) && (
        <div className={"toast-bar " + (busy ? "" : toast?.tone || "")} role="status" aria-live="polite">
          {busy && <span className="spinner" />}
          <span>{busy ? `${busy}…` : toast.text}</span>
        </div>
      )}
    </div>
  );
}
