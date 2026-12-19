"""Seating solver: greedy seed + simulated annealing over family units.
Hard rules (weight 1000): capacity (wheelchair = 2 seats), elders away from draughts,
wheelchair users at step-free tables, separated pairs never share a table.
Soft: warm tables go to those who need them most, friends together, families together,
and (in repair mode) as few existing guests moved as possible."""
import math, random, time

W = {"elder": 3.0, "child": 1.5, "adult": 1.0}

def sc(g):
    return 2 if g.get("wheelchair") else 1

def gw(g):
    return W.get(g.get("age_group", "adult"), 1.0) + (3.0 if g.get("wheelchair") else 0) + 0.5 * g.get("vip", 0)

def build_units(guests, cap):
    parties = {}
    for g in guests:
        parties.setdefault(g.get("party") or g["id"], []).append(g)
    units = []
    for pid, ms in parties.items():
        ms = sorted(ms, key=lambda g: -sc(g))
        chunks, c = [[]], 0
        for g in ms:
            if c + sc(g) > cap:
                chunks.append([]); c = 0
            chunks[-1].append(g); c += sc(g)
        for k, ch in enumerate(chunks):
            units.append({
                "uid": f"{pid}#{k}", "party": pid, "ids": [g["id"] for g in ch],
                "size": sum(sc(g) for g in ch),
                "elder": any(g.get("age_group") == "elder" for g in ch),
                "wc": any(g.get("wheelchair") for g in ch),
                "w": sum(gw(g) for g in ch)})
    return units

def audit(ev, asg):
    tables = {t["id"]: t for t in ev["tables"]}
    G = {g["id"]: g for g in ev["guests"]}
    issues, load = [], {}
    wsum = wtot = esum = ecnt = 0.0
    for gid, g in G.items():
        tid = asg.get(gid)
        if not tid:
            issues.append(f"{g['name']} has no seat"); continue
        t = tables[tid]; load[tid] = load.get(tid, 0) + sc(g)
        if g.get("age_group") == "elder":
            esum += t["warmth"]; ecnt += 1
            if t["draught"]: issues.append(f"{g['name']} (elder) is in a draught at {tid}")
        if g.get("wheelchair") and not t["accessible"]:
            issues.append(f"{g['name']} (wheelchair) is at {tid}, which is not step-free")
        wsum += gw(g) * t["warmth"]; wtot += gw(g)
    for tid, l in load.items():
        if l > tables[tid]["capacity"]: issues.append(f"{tid} is over capacity ({l}/{tables[tid]['capacity']})")
    for a, b in ev.get("separate", []):
        if a in asg and asg.get(a) and asg.get(a) == asg.get(b):
            issues.append(f"{G[a]['name']} and {G[b]['name']} share {asg[a]}")
    tog = sum(1 for a, b in ev.get("together", []) if asg.get(a) and asg.get(b) and asg[a] != asg[b])
    return {"hardViolations": len(issues), "issues": issues[:20],
            "avgWarmth": round(wsum / wtot, 2) if wtot else 0,
            "elderAvgWarmth": round(esum / ecnt, 2) if ecnt else 0,
            "friendsApart": tog, "seatsUsed": int(sum(load.values())),
            "seatsTotal": sum(t["capacity"] for t in ev["tables"])}

def solve(ev, prev=None, seed=0, budget=5.0, move_pen=40.0):
    rng = random.Random(seed)
    tables = ev["tables"]; T = len(tables)
    sep = [tuple(p) for p in ev.get("separate", [])]
    tog = [tuple(p) for p in ev.get("together", [])]
    units = build_units(ev["guests"], max(t["capacity"] for t in tables))
    tidx = {t["id"]: i for i, t in enumerate(tables)}
    prev_u = {}
    for u in units:
        t = (prev or {}).get(u["ids"][0])
        if t in tidx: prev_u[u["uid"]] = tidx[t]
    parts = {}
    for u in units: parts.setdefault(u["party"], []).append(u["uid"])
    multi = {p: v for p, v in parts.items() if len(v) > 1}

    def cost(a):
        load = [0] * T; hard = 0; soft = 0.0; gt = {}
        for u in units:
            t = a[u["uid"]]
            if t < 0:
                hard += u["size"]; continue
            tb = tables[t]; load[t] += u["size"]
            soft += u["w"] * (10 - tb["warmth"])
            if u["elder"] and tb["draught"]: hard += 1
            if u["wc"] and not tb["accessible"]: hard += 1
            for i in u["ids"]: gt[i] = t
            p = prev_u.get(u["uid"])
            if p is not None and p != t: soft += move_pen
        for t in range(T):
            if load[t] > tables[t]["capacity"]: hard += load[t] - tables[t]["capacity"]
            elif 0 < load[t] < 4: soft += 3 * (4 - load[t])
        for x, y in sep:
            if x in gt and gt[x] == gt.get(y): hard += 1
        for x, y in tog:
            if x in gt and y in gt and gt[x] != gt[y]: soft += 6
        for uids in multi.values():
            soft += 25 * (len({a[u] for u in uids}) - 1)
        return hard * 1000 + soft

    a = {u["uid"]: prev_u.get(u["uid"], -1) for u in units}
    order = sorted([u for u in units if a[u["uid"]] < 0],
                   key=lambda u: (-(u["elder"] or u["wc"]), -u["w"], rng.random()))
    for u in order:  # neediest first grab the warm tables
        best = None
        for t in range(T):
            a[u["uid"]] = t; c = cost(a)
            if best is None or c < best[0]: best = (c, t)
        a[u["uid"]] = best[1]

    cur = cost(a); best_a, best_c = dict(a), cur
    uids = [u["uid"] for u in units]; start = time.time(); temp = 15.0; it = 0
    while it < 40000 and len(uids) > 1:
        it += 1
        if it % 50 == 0:
            frac = (time.time() - start) / budget
            if frac >= 1: break
            temp = 15.0 * (0.02 / 15.0) ** frac
        if rng.random() < 0.6:
            u = rng.choice(uids); old = a[u]; new = rng.randrange(T)
            if new == old: continue
            a[u] = new; c = cost(a)
            if c <= cur or rng.random() < math.exp((cur - c) / temp): cur = c
            else: a[u] = old
        else:
            u, v = rng.sample(uids, 2)
            if a[u] == a[v]: continue
            a[u], a[v] = a[v], a[u]; c = cost(a)
            if c <= cur or rng.random() < math.exp((cur - c) / temp): cur = c
            else: a[u], a[v] = a[v], a[u]
        if cur < best_c: best_c, best_a = cur, dict(a)

    asg = {}
    for u in units:
        t = best_a[u["uid"]]
        for i in u["ids"]: asg[i] = tables[t]["id"] if t >= 0 else None
    moved = [g for g, t in (prev or {}).items() if g in asg and asg[g] != t]
    stats = audit(ev, asg); stats["iterations"] = it; stats["moved"] = len(moved)
    return {"assignments": asg, "stats": stats, "moved": moved}
