"""Step Functions Express worker Lambda.

Tasks:
  - analyze : Audit feasibility, pick initial strategy & retry plan.
  - solve   : Run incremental SA solver, keep strictly best candidate across attempts, record trace.
  - insights: Enrich winning plan with executive insights & table-level catering summary.
  - persist : Save versioned plan in DynamoDB and update META index.
"""
import time
import demo
import solver
import store

ESCALATION_ORDER = ["balanced", "feasibility-first", "conflict-heavy"]


def _pick_strategy(attempt, requested, recommended):
    if attempt == 0:
        if requested in solver.STRATEGIES:
            return requested
        return recommended if recommended in solver.STRATEGIES else "balanced"
    # Escalate through strategies not yet tried
    start = ESCALATION_ORDER.index(recommended) if recommended in ESCALATION_ORDER else 0
    return ESCALATION_ORDER[(start + attempt) % len(ESCALATION_ORDER)]


def _is_better(cand, best):
    if not best:
        return True
    cs, bs = cand.get("stats") or {}, best.get("stats") or {}
    c_key = (int(cs.get("hardViolations", 9999)), float(cs.get("cost", 1e12)))
    b_key = (int(bs.get("hardViolations", 9999)), float(bs.get("cost", 1e12)))
    return c_key < b_key


def handler(e, ctx=None):
    task = e["task"]
    eid = e["eventId"]

    if task == "analyze":
        t0 = time.time()
        ev = demo.normalize_event(store.get_event(eid))
        analysis = solver.analyze_event(ev)
        ms = int((time.time() - t0) * 1000)
        return {
            "eventId": eid,
            "mode": e.get("mode") or "full",
            "strategy": e.get("strategy") or "",
            "movePen": e.get("movePen", -1),
            "trigger": e.get("trigger") or (e.get("mode") or "full"),
            "attempt": 0,
            "maxAttempts": 2,
            "analysis": analysis,
            "trace": [{
                "state": "AnalyzeEvent",
                "attempt": 0,
                "strategy": analysis["recommendedStrategy"],
                "elapsedMs": ms,
                "note": (
                    f"{analysis['guestCount']} guests, {analysis['seatsNeeded']}/{analysis['seatsCapacity']} seats "
                    f"({analysis['utilizationPct']}%), {analysis['separateRules']} feud rules"
                ),
            }],
            "best": None,
            "lastHardViolations": 9999,
        }

    if task == "solve":
        ev = demo.normalize_event(store.get_event(eid))
        mode = e.get("mode") or "full"
        attempt = int(e.get("attempt", 0))
        analysis = e.get("analysis") or {}
        req_strat = e.get("strategy") or ""
        strat = _pick_strategy(attempt, req_strat, analysis.get("recommendedStrategy", "balanced"))
        mp = e.get("movePen", -1)
        move_pen = float(mp) if mp is not None and float(mp) >= 0 else None

        prev = ((store.get_plan(eid) or {}).get("assignments")) if mode == "repair" else None
        budget = (1.6 if attempt == 0 else 2.0) if prev else (2.4 if attempt == 0 else 2.2)
        seed = attempt * 7919 + int(time.time() * 100) % 997 + 13

        plan = solver.solve(ev, prev=prev, seed=seed, budget=budget, strategy=strat, move_pen=move_pen)
        plan["mode"] = mode
        st = plan["stats"]

        trace = list(e.get("trace") or [])
        trace.append({
            "state": "SolvePlan",
            "attempt": attempt,
            "strategy": strat,
            "strategyLabel": st.get("strategyLabel", strat),
            "seed": st.get("seed", seed),
            "hardViolations": int(st["hardViolations"]),
            "cost": st["cost"],
            "elderAvgWarmth": st["elderAvgWarmth"],
            "avgWarmth": st["avgWarmth"],
            "moved": int(st["moved"]),
            "iterations": int(st["iterations"]),
            "elapsedMs": int(st["elapsedMs"]),
            "scoreCurve": st.get("scoreCurve") or [],
        })

        # Keep scoreCurve inside trace entry; keep winning `best` compact
        best_prev = e.get("best")
        if _is_better(plan, best_prev):
            best = {
                "assignments": plan["assignments"],
                "stats": st,
                "moved": plan["moved"],
                "moveDiff": plan["moveDiff"],
                "mode": mode,
            }
        else:
            best = best_prev

        return {
            "eventId": eid,
            "mode": mode,
            "strategy": req_strat,
            "movePen": mp,
            "trigger": e.get("trigger") or mode,
            "attempt": attempt,
            "maxAttempts": int(e.get("maxAttempts", 2)),
            "analysis": analysis,
            "trace": trace,
            "best": best,
            "lastHardViolations": int((best or {}).get("stats", {}).get("hardViolations", 0)),
        }

    if task == "insights":
        t0 = time.time()
        ev = demo.normalize_event(store.get_event(eid))
        best = dict(e.get("best") or {})
        best["mode"] = e.get("mode") or "full"
        best["trigger"] = e.get("trigger") or best["mode"]
        best["analysis"] = e.get("analysis") or {}
        extra = solver.build_insights(ev, best)
        best["insights"] = extra["insights"]
        best["catering"] = extra["catering"]
        trace = list(e.get("trace") or [])
        trace.append({
            "state": "BuildInsights",
            "elapsedMs": int((time.time() - t0) * 1000),
            "note": f"Computed {len(extra['insights'])} insights & {len(extra['catering']['byTable'])} table manifests",
        })
        best["trace"] = trace
        return {"eventId": eid, "plan": best}

    if task == "persist":
        ev = demo.normalize_event(store.get_event(eid))
        plan = dict(e["plan"])
        trace = list(plan.get("trace") or [])
        trace.append({"state": "PersistPlan", "elapsedMs": 0, "note": "Saved versioned snapshot to DynamoDB"})
        plan["trace"] = trace
        store.put_plan(eid, plan, ev=ev)
        return {"eventId": eid, "plan": plan}

    raise ValueError(f"unknown task {task}")
