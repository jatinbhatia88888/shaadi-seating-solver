"""REST API handler for Shaadi Seating Solver (HTTP API v2 + Step Functions + DynamoDB + S3)."""
import csv
import io
import json
import os
import re
import time
import uuid
import boto3
from botocore.config import Config
import demo
import solver
import store
import venue as venue_mod

sfn = boto3.client("stepfunctions")
s3 = boto3.client("s3", config=Config(signature_version="s3v4"))


def resp(code, body):
    return {
        "statusCode": code,
        "headers": {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
        },
        "body": json.dumps(body),
    }


def csv_safe(val):
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def table_sort_key(tid):
    if not tid:
        return (1, 999999, "UNSEATED")
    m = re.search(r"(\d+)", str(tid))
    return (0, int(m.group(1)) if m else 99999, str(tid))


def run_workflow(eid, mode="full", strategy="", move_pen=None, trigger=""):
    sm_arn = os.environ["STATE_MACHINE_ARN"]
    payload = {
        "eventId": eid,
        "mode": "repair" if mode == "repair" else "full",
        "strategy": strategy if strategy in solver.STRATEGIES else "",
        "movePen": float(move_pen) if move_pen is not None else -1,
        "trigger": (trigger or mode)[:60],
    }
    r = sfn.start_sync_execution(stateMachineArn=sm_arn, input=json.dumps(payload))
    if r["status"] != "SUCCEEDED":
        raise RuntimeError(r.get("cause") or r.get("error") or r["status"])
    return json.loads(r["output"])["plan"]


def _req_info(event):
    http = (event.get("requestContext") or {}).get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "GET").upper()
    path = (event.get("rawPath") or event.get("path") or "/").rstrip("/") or "/"
    # Handle stage prefixes if present
    stage = (event.get("requestContext") or {}).get("stage")
    if stage and stage != "$default" and path.startswith(f"/{stage}/"):
        path = path[len(stage) + 1:]
    qs = event.get("queryStringParameters") or {}
    body_raw = event.get("body") or ""
    if event.get("isBase64Encoded") and body_raw:
        import base64
        body_raw = base64.b64decode(body_raw).decode("utf-8", errors="replace")
    body = json.loads(body_raw) if body_raw else {}
    return method, path, qs, body


def _parse_bool(v):
    return str(v or "").strip().lower() in ("1", "true", "yes", "y", "wc", "wheelchair")


def _import_guests_from_csv(ev, csv_text, clear_existing=False):
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    if not reader.fieldnames:
        raise ValueError("CSV is empty or missing headers")
    norm_keys = {k: re.sub(r"[^a-z]", "", k.lower()) for k in reader.fieldnames if k}
    new_guests = []
    party_map = {}
    sep_names = []
    tog_names = []
    for row in reader:
        r = {norm_keys[k]: (v or "").strip() for k, v in row.items() if k in norm_keys}
        name = r.get("name") or r.get("guest") or r.get("guestname") or r.get("fullname")
        if not name:
            continue
        fam = r.get("family") or r.get("party") or r.get("group") or r.get("household") or f"{name.split()[-1]} Family"
        if fam not in party_map:
            party_map[fam] = "p" + uuid.uuid4().hex[:6]
        age_raw = (r.get("agegroup") or r.get("age") or r.get("type") or "adult").lower()
        age = "elder" if ("eld" in age_raw or "sen" in age_raw or "grand" in age_raw) else ("child" if ("chi" in age_raw or "kid" in age_raw) else "adult")
        wc = _parse_bool(r.get("wheelchair") or r.get("wc") or r.get("accessible"))
        side_raw = (r.get("side") or "mutual").lower()
        side = "bride" if "bri" in side_raw else ("groom" if "gro" in side_raw else "mutual")
        diet_raw = (r.get("diet") or r.get("dietary") or r.get("food") or "veg").lower()
        diet = "jain" if "jain" in diet_raw else ("nonveg" if "non" in diet_raw else ("vegan" if "vegan" in diet_raw else "veg"))
        vip_raw = r.get("vip") or "0"
        vip = 2 if str(vip_raw).lower() in ("2", "vvip") else (1 if str(vip_raw).lower() in ("1", "true", "yes", "vip") else 0)
        note = r.get("note") or r.get("notes") or ""
        g = demo.new_guest(name, age=age, party=party_map[fam], wc=wc, vip=vip, side=side, diet=diet, party_name=fam, note=note)
        new_guests.append(g)
        apart = r.get("keepapart") or r.get("separate") or r.get("avoid") or ""
        if apart:
            for target in re.split(r"[;|]", apart):
                if target.strip():
                    sep_names.append((name.lower(), target.strip().lower()))
        tog = r.get("keeptogether") or r.get("together") or r.get("friend") or ""
        if tog:
            for target in re.split(r"[;|]", tog):
                if target.strip():
                    tog_names.append((name.lower(), target.strip().lower()))

    if not new_guests:
        raise ValueError("No valid guest rows found (needs a 'name' column)")

    if clear_existing:
        ev["guests"] = new_guests
        ev["separate"] = []
        ev["together"] = []
    else:
        ev["guests"] = (ev.get("guests") or []) + new_guests

    by_name = {g["name"].lower(): g["id"] for g in ev["guests"]}
    for a, b in sep_names:
        if a in by_name and b in by_name and by_name[a] != by_name[b]:
            ev["separate"].append([by_name[a], by_name[b], "Imported rule"])
    for a, b in tog_names:
        if a in by_name and b in by_name and by_name[a] != by_name[b]:
            ev["together"].append([by_name[a], by_name[b], "Imported rule"])
    return len(new_guests)


def handler(event, ctx=None):
    try:
        method, path, qs, body = _req_info(event)
        if method == "OPTIONS":
            return resp(200, {"ok": True})

        # Health & architecture metadata
        if method == "GET" and path in ("/", "/meta"):
            sm_arn = os.environ.get("STATE_MACHINE_ARN", "")
            sm_name = sm_arn.split(":")[-1] if sm_arn else "solver"
            return resp(200, {
                "service": "Shaadi Seating Solver",
                "status": "live",
                "region": os.environ.get("AWS_REGION", ""),
                "stateMachine": sm_name,
                "presets": venue_mod.get_presets_summary(),
                "strategies": {k: v["label"] for k, v in solver.STRATEGIES.items()},
                "workflowStates": ["AnalyzeEvent", "SolvePlan", "ValidateConstraints", "EscalateStrategy", "BuildInsights", "PersistPlan"],
            })

        # List events
        if method == "GET" and path == "/events":
            return resp(200, {"events": store.list_events()})

        # Create event (custom generated OR blank)
        if method == "POST" and path == "/events":
            if body.get("blank"):
                ev = demo.make_blank_event(
                    name=body.get("name") or "New Winter Wedding",
                    preset=body.get("preset") or "courtyard",
                    cap_override=body.get("capacity"),
                    date=body.get("date") or "2026-12-20",
                )
            else:
                ev = demo.make_event(
                    seed=int(body.get("seed", 7)),
                    name=body.get("name") or None,
                    guest_count=int(body.get("guestCount", 400)),
                    preset=body.get("preset") or "courtyard",
                    cap_override=body.get("capacity"),
                    elder_pct=int(body.get("elderPct", 14)),
                    wheelchair_count=int(body.get("wheelchairCount", 5)),
                    feud_count=int(body.get("feudCount", 4)),
                    diet_mode=body.get("dietMode") or "mixed",
                    date=body.get("date") or "2026-12-20",
                )
            store.put_event(ev["id"], ev)
            return resp(200, {"event": ev, "versions": []})

        # Match /events/{id}/...
        m = re.match(r"^/events/([^/]+)(?:/(.*))?$", path)
        if not m:
            return resp(404, {"error": f"Unknown route: {method} {path}"})
        eid = m.group(1)
        sub = (m.group(2) or "").rstrip("/")

        raw_ev = store.get_event(eid)
        if not raw_ev:
            return resp(404, {"error": "Event not found"})
        ev = demo.normalize_event(raw_ev)

        # GET /events/{id}
        if method == "GET" and sub == "":
            plan = store.get_plan(eid)
            store.ensure_meta(eid, ev, plan=plan)
            if plan and not plan.get("catering"):
                extra = solver.build_insights(ev, plan)
                plan["insights"] = extra["insights"]
                plan["catering"] = extra["catering"]
            return resp(200, {
                "event": ev,
                "plan": plan,
                "versions": store.list_plans(eid),
                "analysis": solver.analyze_event(ev),
            })

        # PUT /events/{id}
        if method == "PUT" and sub == "":
            for k in ("name", "date", "separate", "together", "guests", "tables", "venue", "weights"):
                if k in body:
                    ev[k] = body[k]
            ev = demo.normalize_event(ev)
            store.put_event(eid, ev)
            return resp(200, {"event": ev, "analysis": solver.analyze_event(ev)})

        # DELETE /events/{id}
        if method == "DELETE" and sub == "":
            store.delete_event(eid)
            return resp(200, {"deleted": eid})

        # POST /events/{id}/solve
        if method == "POST" and sub == "solve":
            mode = "repair" if body.get("mode") == "repair" else "full"
            plan = run_workflow(
                eid,
                mode=mode,
                strategy=body.get("strategy") or "",
                move_pen=body.get("movePen"),
                trigger=body.get("trigger") or ("Minimal-move repair" if mode == "repair" else "Full solve"),
            )
            return resp(200, {"event": ev, "plan": plan, "versions": store.list_plans(eid)})

        # POST /events/{id}/rsvp
        if method == "POST" and sub == "rsvp":
            pid = "p" + uuid.uuid4().hex[:6]
            sur = (body.get("surname") or "Late Guest").strip()[:40]
            fam_label = f"{sur} Family"
            side = body.get("side") if body.get("side") in ("bride", "groom", "mutual") else "mutual"
            diet = body.get("diet") if body.get("diet") in ("veg", "jain", "nonveg", "vegan") else "veg"
            note = (body.get("note") or "Last-minute RSVP")[:120]
            new = []
            for n, age in (("elders", "elder"), ("adults", "adult"), ("children", "child")):
                for _ in range(max(0, min(12, int(body.get(n, 0))))):
                    new.append(demo.new_guest(
                        f"{sur} {age.title()} {len(new) + 1}", age=age, party=pid,
                        side=side, diet=diet, party_name=fam_label, is_late_rsvp=True, note=note,
                    ))
            if body.get("wheelchair") and new:
                target = next((g for g in new if g["age_group"] == "elder"), new[0])
                target["wheelchair"] = True
            if not new:
                return resp(400, {"error": "Add at least one guest"})
            ev["guests"].extend(new)
            store.put_event(eid, ev)
            plan = run_workflow(eid, mode="repair", trigger=f"Late RSVP: {fam_label} (+{len(new)})")
            return resp(200, {
                "event": ev,
                "plan": plan,
                "added": [g["id"] for g in new],
                "versions": store.list_plans(eid),
            })

        # POST /events/{id}/guests
        if method == "POST" and sub == "guests":
            name = (body.get("name") or "").strip()
            if not name:
                return resp(400, {"error": "Guest name is required"})
            fam_name = (body.get("party_name") or f"{name.split()[-1]} Family").strip()[:50]
            existing_pid = next((g["party"] for g in ev["guests"] if g.get("party_name", "").lower() == fam_name.lower()), None)
            pid = body.get("party") or existing_pid or ("p" + uuid.uuid4().hex[:6])
            g = demo.new_guest(
                name,
                age=body.get("age_group") or "adult",
                party=pid,
                wc=bool(body.get("wheelchair")),
                vip=int(body.get("vip", 0) or 0),
                side=body.get("side") or "mutual",
                diet=body.get("diet") or "veg",
                party_name=fam_name,
                noise_sensitive=body.get("noise_sensitive"),
                pinned_table=body.get("pinned_table") or None,
                note=body.get("note") or "",
            )
            ev["guests"].append(g)
            store.put_event(eid, ev)
            plan = None
            if body.get("repair"):
                plan = run_workflow(eid, mode="repair", trigger=f"Added {name}")
            return resp(200, {"event": ev, "guest": g, "plan": plan, "versions": store.list_plans(eid)})

        # DELETE /events/{id}/guests/{gid}
        mdel = re.match(r"^guests/([^/]+)$", sub)
        if method == "DELETE" and mdel:
            gid = mdel.group(1)
            ev["guests"] = [g for g in ev["guests"] if g["id"] != gid]
            ev["separate"] = [p for p in ev["separate"] if gid not in p[:2]]
            ev["together"] = [p for p in ev["together"] if gid not in p[:2]]
            store.put_event(eid, ev)
            plan = store.get_plan(eid)
            if plan and gid in (plan.get("assignments") or {}):
                plan["assignments"].pop(gid, None)
                plan["stats"] = solver.audit(ev, plan["assignments"])
                extra = solver.build_insights(ev, plan)
                plan["insights"] = extra["insights"]
                plan["catering"] = extra["catering"]
                plan["moved"] = []
                plan["moveDiff"] = {}
                plan["trigger"] = "Guest removed"
                plan["mode"] = "edit"
                store.put_plan(eid, plan, ev=ev)
            return resp(200, {"event": ev, "plan": plan, "versions": store.list_plans(eid)})

        # PATCH /events/{id}/checkin
        if method == "POST" and sub == "checkin":
            gid = body.get("guestId")
            checked = bool(body.get("checkedIn", True))
            found = next((g for g in ev["guests"] if g["id"] == gid), None)
            if not found:
                return resp(404, {"error": "Guest not found"})
            found["checked_in"] = checked
            store.put_event(eid, ev)
            return resp(200, {"event": ev, "guest": found})

        # POST /events/{id}/import
        if method == "POST" and sub == "import":
            csv_text = body.get("csv") or ""
            clear = bool(body.get("replace", False))
            count = _import_guests_from_csv(ev, csv_text, clear_existing=clear)
            ev = demo.normalize_event(ev)
            store.put_event(eid, ev)
            plan = None
            if body.get("solve", True) and ev["guests"]:
                plan = run_workflow(eid, mode="full", trigger=f"CSV import ({count} guests)")
            return resp(200, {"event": ev, "imported": count, "plan": plan, "versions": store.list_plans(eid)})

        # POST /events/{id}/move (manual seat move / swap / pin)
        if method == "POST" and sub == "move":
            gid = body.get("guestId")
            to_table = body.get("toTable")
            pin = body.get("pin")
            g = next((x for x in ev["guests"] if x["id"] == gid), None)
            if not g:
                return resp(404, {"error": "Guest not found"})
            valid_t = {t["id"] for t in ev["tables"]}
            if to_table and to_table not in valid_t:
                return resp(400, {"error": f"Unknown table {to_table}"})
            if pin is not None:
                g["pinned_table"] = to_table if (pin and to_table) else None
                store.put_event(eid, ev)
            plan = store.get_plan(eid)
            if plan and to_table:
                asg = dict(plan.get("assignments") or {})
                old_t = asg.get(gid)
                asg[gid] = to_table
                # Optional swap with guest at target table
                swap_id = body.get("swapWithId")
                if swap_id and old_t and asg.get(swap_id) == to_table:
                    asg[swap_id] = old_t
                stats = solver.audit(ev, asg)
                moved = [gid] if old_t != to_table else []
                diff = {gid: [old_t, to_table]} if (old_t and old_t != to_table) else {}
                if swap_id and old_t and old_t != to_table:
                    moved.append(swap_id)
                    diff[swap_id] = [to_table, old_t]
                stats["moved"] = len(moved)
                trigger_label = (
                    f"Pinned {g['name']} to {to_table}" if (pin and old_t == to_table)
                    else (f"Unpinned {g['name']}" if (pin is False and old_t == to_table)
                          else f"Moved {g['name']} → {to_table}")
                )
                new_plan = {
                    "assignments": asg,
                    "stats": stats,
                    "moved": moved,
                    "moveDiff": diff,
                    "mode": "manual",
                    "trigger": trigger_label,
                    "trace": [{"state": "ManualEdit", "elapsedMs": 0, "note": f"{g['name']} moved {old_t or '?'} → {to_table}"}],
                    "analysis": solver.analyze_event(ev),
                }
                extra = solver.build_insights(ev, new_plan)
                new_plan["insights"] = extra["insights"]
                new_plan["catering"] = extra["catering"]
                store.put_plan(eid, new_plan, ev=ev)
                plan = new_plan
            return resp(200, {"event": ev, "plan": plan, "versions": store.list_plans(eid)})

        # POST /events/{id}/scenario (live stress-test demos!)
        if method == "POST" and sub == "scenario":
            kind = body.get("kind") or ""
            plan = store.get_plan(eid)
            label = "Scenario"
            if kind == "heater_outage":
                active_h = [h for h in ev["venue"]["heaters"] if h.get("active", True)]
                if not active_h:
                    return resp(400, {"error": "All heaters are already offline"})
                # Shut off the requested heater or the warmest central/first heater
                target_id = body.get("targetId")
                h = next((x for x in active_h if x["id"] == target_id), active_h[0])
                h["active"] = False
                label = f"Heater outage: {h['label']} OFF"
            elif kind == "door_open":
                doors = ev["venue"]["doors"]
                closed = [d for d in doors if not d.get("propped")]
                target_id = body.get("targetId")
                d = next((x for x in doors if x["id"] == target_id), (closed[0] if closed else doors[0]))
                d["propped"] = True
                label = f"Draught alert: {d['label']} propped open"
            elif kind == "reset_venue":
                for h in ev["venue"]["heaters"]:
                    h["active"] = True
                for d in ev["venue"]["doors"]:
                    d["propped"] = False
                label = "Venue restored (all heaters on, doors shut)"
            elif kind == "rsvp_surge":
                batches = [
                    ("Patel", "bride", "jain", 2, 1, 1, True),
                    ("Bhatia", "groom", "veg", 3, 1, 0, False),
                    ("Kulkarni", "mutual", "nonveg", 2, 0, 1, False),
                ]
                for sur, side, diet, ad, ch, el, wc in batches:
                    pid = "p" + uuid.uuid4().hex[:6]
                    fam_label = f"{sur} Family"
                    added = []
                    for _ in range(el):
                        added.append(demo.new_guest(f"{sur} Elder {len(added)+1}", "elder", pid, side=side, diet=diet, party_name=fam_label, is_late_rsvp=True, note="Surge RSVP"))
                    for _ in range(ad):
                        added.append(demo.new_guest(f"{sur} Adult {len(added)+1}", "adult", pid, side=side, diet=diet, party_name=fam_label, is_late_rsvp=True, note="Surge RSVP"))
                    for _ in range(ch):
                        added.append(demo.new_guest(f"{sur} Child {len(added)+1}", "child", pid, side=side, diet=diet, party_name=fam_label, is_late_rsvp=True, note="Surge RSVP"))
                    if wc and added:
                        added[0]["wheelchair"] = True
                    ev["guests"].extend(added)
                label = "RSVP surge (+11 guests, 3 families, 1 wheelchair)"
            elif kind == "surprise_feud":
                if not plan or not plan.get("assignments"):
                    return resp(400, {"error": "Solve the plan first before adding a feud"})
                by_t = {}
                G = {g["id"]: g for g in ev["guests"]}
                existing_sep = {tuple(sorted(p[:2])) for p in ev["separate"]}
                for gid, tid in plan["assignments"].items():
                    if tid and gid in G and G[gid]["age_group"] != "child":
                        by_t.setdefault(tid, []).append(G[gid])
                picked = None
                for tid, ms in by_t.items():
                    for i in range(len(ms)):
                        for j in range(i + 1, len(ms)):
                            a, b = ms[i], ms[j]
                            if a["party"] != b["party"] and tuple(sorted((a["id"], b["id"]))) not in existing_sep:
                                picked = (a, b, tid)
                                break
                        if picked:
                            break
                    if picked:
                        break
                if not picked:
                    return resp(400, {"error": "No valid pair found sharing a table"})
                a, b, tid = picked
                ev["separate"].append([a["id"], b["id"], f"Surprise dispute at {tid}"])
                label = f"New feud: {a['name']} × {b['name']}"
            else:
                return resp(400, {"error": f"Unknown scenario: {kind}"})

            ev = demo.normalize_event(ev)
            store.put_event(eid, ev)
            plan = run_workflow(eid, mode="repair", trigger=label)
            return resp(200, {"event": ev, "plan": plan, "scenario": label, "versions": store.list_plans(eid)})

        # GET /events/{id}/versions
        if method == "GET" and sub == "versions":
            return resp(200, {"versions": store.list_plans(eid)})

        # GET /events/{id}/versions/{ver}
        mver = re.match(r"^versions/(\d+)$", sub)
        if method == "GET" and mver:
            p = store.get_plan_version(eid, int(mver.group(1)))
            if not p:
                return resp(404, {"error": "Version not found"})
            return resp(200, {"plan": p})

        # POST /events/{id}/rollback
        if method == "POST" and sub == "rollback":
            ver = int(body.get("version", 0))
            old_p = store.get_plan_version(eid, ver)
            if not old_p:
                return resp(404, {"error": f"Version v{ver} not found"})
            old_p["mode"] = "rollback"
            old_p["trigger"] = f"Restored from v{ver}"
            old_p["stats"] = solver.audit(ev, old_p.get("assignments") or {})
            extra = solver.build_insights(ev, old_p)
            old_p["insights"] = extra["insights"]
            old_p["catering"] = extra["catering"]
            old_p["trace"] = [{"state": "Rollback", "elapsedMs": 0, "note": f"Restored snapshot v{ver}"}]
            store.put_plan(eid, old_p, ev=ev)
            return resp(200, {"event": ev, "plan": old_p, "versions": store.list_plans(eid)})

        # GET /events/{id}/export?type=full|catering
        if method == "GET" and sub == "export":
            plan = store.get_plan(eid)
            if not plan:
                return resp(400, {"error": "Solve the plan first"})
            exp_type = (qs.get("type") or "full").lower()
            tabs = {t["id"]: t for t in ev["tables"]}
            out = io.StringIO()
            w = csv.writer(out)
            if exp_type == "catering":
                extra = solver.build_insights(ev, plan)
                by_t = extra["catering"]["byTable"]
                w.writerow(["Table", "Zone", "Warmth", "Step-Free", "Draught", "Guests", "Seat Load", "Capacity", "Veg", "Jain", "Non-Veg", "Vegan", "Kids", "Elders", "Wheelchair Bays"])
                for t in sorted(ev["tables"], key=lambda x: table_sort_key(x["id"])):
                    s = by_t.get(t["id"]) or {}
                    d = s.get("diets") or {}
                    w.writerow([
                        csv_safe(t["id"]), csv_safe(t.get("zone", "")), t["warmth"],
                        "Yes" if t.get("accessible") else "No",
                        "Yes" if t.get("draught") else "No",
                        s.get("guests", 0), s.get("load", 0), t["capacity"],
                        d.get("veg", 0), d.get("jain", 0), d.get("nonveg", 0), d.get("vegan", 0),
                        s.get("children", 0), s.get("elders", 0), s.get("wheelchair", 0),
                    ])
                fname = "catering-manifest.csv"
            else:
                moved_set = set(plan.get("moved") or [])
                w.writerow(["Table", "Zone", "Guest", "Family", "Side", "Age Group", "Wheelchair", "Dietary", "VIP", "Pinned", "Late RSVP", "Checked In", "Moved Last Repair", "Warmth", "Step-Free", "Note"])
                for g in sorted(ev["guests"], key=lambda x: (table_sort_key(plan["assignments"].get(x["id"])), x["name"])):
                    tid = plan["assignments"].get(g["id"])
                    tb = tabs.get(tid) if tid else None
                    w.writerow([
                        csv_safe(tid or "UNSEATED"), csv_safe(tb.get("zone", "") if tb else ""),
                        csv_safe(g["name"]), csv_safe(g.get("party_name") or g.get("party")),
                        csv_safe(g.get("side", "mutual")), csv_safe(g.get("age_group", "adult")),
                        "Yes" if g.get("wheelchair") else "No", csv_safe(g.get("diet", "veg")),
                        g.get("vip", 0), csv_safe(g.get("pinned_table") or ""),
                        "Yes" if g.get("is_late_rsvp") else "No", "Yes" if g.get("checked_in") else "No",
                        "Yes" if g["id"] in moved_set else "No",
                        tb["warmth"] if tb else "", "Yes" if (tb and tb.get("accessible")) else "No",
                        csv_safe(g.get("note", "")),
                    ])
                fname = "seating-plan.csv"

            key = f"exports/{eid}/{exp_type}-{int(time.time())}.csv"
            s3.put_object(Bucket=os.environ["BUCKET_NAME"], Key=key, Body=out.getvalue().encode("utf-8"), ContentType="text/csv; charset=utf-8")
            url = s3.generate_presigned_url("get_object", ExpiresIn=900, Params={
                "Bucket": os.environ["BUCKET_NAME"],
                "Key": key,
                "ResponseContentDisposition": f'attachment; filename="{fname}"',
            })
            return resp(200, {"url": url, "filename": fname})

        return resp(404, {"error": f"Unknown route: {method} {path}"})
    except ValueError as e:
        return resp(400, {"error": str(e)})
    except Exception as e:
        return resp(500, {"error": str(e)})
