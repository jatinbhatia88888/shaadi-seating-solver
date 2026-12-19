import store, solver

def handler(e, ctx=None):
    task, eid = e["task"], e["eventId"]
    if task == "solve":
        ev = store.get_event(eid)
        mode = e.get("mode", "full"); attempt = int(e.get("attempt", 0))
        prev = ((store.get_plan(eid) or {}).get("assignments")) if mode == "repair" else None
        plan = solver.solve(ev, prev=prev, seed=attempt * 7919 + 13, budget=3.0 if prev else 5.0)
        plan["mode"] = mode
        return {"eventId": eid, "mode": mode, "attempt": attempt, "plan": plan}
    if task == "persist":
        plan = e["plan"]; store.put_plan(eid, plan)
        return {"eventId": eid, "plan": plan}
    raise ValueError(f"unknown task {task}")
