"""High-speed Incremental Simulated Annealing seating solver + feasibility analyzer.

Hard rules:
  - Every guest is seated (no unseated guests)
  - Table capacity respected (wheelchair user uses 2 seat-equivalents)
  - Elders never placed in draught zones
  - Wheelchair users only placed at step-free (accessible) tables
  - Separated ('separate') pairs never share a table
  - Pinned guests remain locked to their pinned_table

Soft objectives (tunable via event weights):
  - Warm tables go to highest-need guests (elders, wheelchair users, children, VIPs)
  - Families/parties kept whole at one table
  - Friends/together pairs kept at the same table
  - Noise-sensitive guests & elders kept away from DJ booth
  - VIPs & elders get better stage sightline
  - Bride/Groom side harmony (gentle clustering, avoiding isolated single opposite-side guest)
  - Jain/Pure-Veg dining harmony
  - Avoid awkwardly sparse tables (1-3 seats)
  - Repair mode: strong penalty for moving previously seated guests
"""
import math
import random
import time

AGE_W = {"elder": 3.2, "child": 1.4, "adult": 1.0}

STRATEGIES = {
    "balanced": {
        "label": "Balanced SA",
        "hard_pen": 1200.0,
        "temp0": 18.0,
        "swap_prob": 0.36,
        "ruin_every": 4000,
    },
    "feasibility-first": {
        "label": "Feasibility First + LNS",
        "hard_pen": 4500.0,
        "temp0": 32.0,
        "swap_prob": 0.42,
        "ruin_every": 2200,
    },
    "conflict-heavy": {
        "label": "Conflict-Aware Restart",
        "hard_pen": 6500.0,
        "temp0": 45.0,
        "swap_prob": 0.48,
        "ruin_every": 1600,
    },
}


def seat_cost(g):
    return 2 if g.get("wheelchair") else 1


def guest_need(g):
    return (
        AGE_W.get(g.get("age_group", "adult"), 1.0)
        + (3.2 if g.get("wheelchair") else 0.0)
        + 0.65 * float(g.get("vip", 0) or 0)
    )


def _pair_ids(item):
    return str(item[0]), str(item[1])


def analyze_event(ev):
    """Pre-solve feasibility audit and strategy recommendation for Step Functions."""
    tables = ev.get("tables") or []
    guests = ev.get("guests") or []
    G = {g["id"]: g for g in guests}
    T = {t["id"]: t for t in tables}

    total_cap = sum(int(t.get("capacity", 10)) for t in tables)
    total_need = sum(seat_cost(g) for g in guests)

    draught_free_cap = sum(int(t["capacity"]) for t in tables if not t.get("draught"))
    elder_seats = sum(seat_cost(g) for g in guests if g.get("age_group") == "elder")
    elder_count = sum(1 for g in guests if g.get("age_group") == "elder")

    acc_cap = sum(int(t["capacity"]) for t in tables if t.get("accessible"))
    wc_count = sum(1 for g in guests if g.get("wheelchair"))
    wc_seats = wc_count * 2

    sep_pairs = [_pair_ids(p) for p in ev.get("separate", []) if p[0] in G and p[1] in G]
    degree = {}
    for a, b in sep_pairs:
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1
    max_deg = max(degree.values(), default=0)

    # Check pinned conflicts
    pinned_issues = []
    pinned_by_t = {}
    for g in guests:
        pt = g.get("pinned_table")
        if not pt:
            continue
        if pt not in T:
            pinned_issues.append(f"{g['name']} is pinned to missing table {pt}")
            continue
        tb = T[pt]
        if g.get("age_group") == "elder" and tb.get("draught"):
            pinned_issues.append(f"Pinned elder {g['name']} is in a draught at {pt}")
        if g.get("wheelchair") and not tb.get("accessible"):
            pinned_issues.append(f"Pinned wheelchair guest {g['name']} is at non-step-free {pt}")
        pinned_by_t[pt] = pinned_by_t.get(pt, 0) + seat_cost(g)
    for pt, load in pinned_by_t.items():
        if load > T[pt]["capacity"]:
            pinned_issues.append(f"Pinned guests exceed {pt} capacity ({load}/{T[pt]['capacity']})")

    risks = list(pinned_issues)
    impossible = False
    if total_need > total_cap:
        risks.append(f"Venue overbooked: {total_need} seats needed vs {total_cap} capacity")
        impossible = True
    if elder_seats > draught_free_cap:
        risks.append(f"Elders need {elder_seats} draught-free seats, only {draught_free_cap} available")
        impossible = True
    if wc_seats > acc_cap:
        risks.append(f"Wheelchair bays need {wc_seats} step-free seats, only {acc_cap} available")
        impossible = True
    if not tables:
        risks.append("No tables configured in venue")
        impossible = True

    util = round((total_need / total_cap) * 100.0, 1) if total_cap else 100.0
    if max_deg >= 4 or len(sep_pairs) >= 8:
        rec = "conflict-heavy"
    elif util >= 93 or wc_seats > acc_cap * 0.7 or elder_seats > draught_free_cap * 0.8:
        rec = "feasibility-first"
    else:
        rec = "balanced"

    return {
        "guestCount": len(guests),
        "tableCount": len(tables),
        "seatsNeeded": total_need,
        "seatsCapacity": total_cap,
        "utilizationPct": util,
        "elderCount": elder_count,
        "draughtFreeSeats": draught_free_cap,
        "wheelchairCount": wc_count,
        "accessibleSeats": acc_cap,
        "separateRules": len(sep_pairs),
        "togetherRules": len(ev.get("together", [])),
        "pinnedCount": sum(1 for g in guests if g.get("pinned_table")),
        "maxConflictDegree": max_deg,
        "impossible": impossible,
        "risks": risks[:12],
        "recommendedStrategy": rec,
    }


def _build_units(guests, max_cap, sep_pairs):
    """Group guests into indivisible family seating units.
    Split a family ONLY if:
      - it exceeds max_cap, OR
      - two members of the same party are explicitly in `separate`, OR
      - members are pinned to different tables.
    """
    sep_set = {tuple(sorted((a, b))) for a, b in sep_pairs}
    parties = {}
    for g in guests:
        parties.setdefault(g.get("party") or g["id"], []).append(g)

    units = []
    gid_to_uid = {}

    for pid, members in parties.items():
        # First bucket by explicit pin (unpinned grouped together)
        buckets = {}
        for g in members:
            buckets.setdefault(g.get("pinned_table") or "__free__", []).append(g)

        chunk_idx = 0
        for pin_key, b_members in buckets.items():
            pinned_table = None if pin_key == "__free__" else pin_key
            b_members = sorted(b_members, key=lambda g: (-seat_cost(g), -guest_need(g)))
            chunks = []
            for g in b_members:
                placed = False
                for ch in chunks:
                    csize = sum(seat_cost(x) for x in ch)
                    conflict = any(tuple(sorted((g["id"], x["id"]))) in sep_set for x in ch)
                    if not conflict and csize + seat_cost(g) <= max_cap:
                        ch.append(g)
                        placed = True
                        break
                if not placed:
                    chunks.append([g])
            for ch in chunks:
                uid = f"{pid}#{chunk_idx}"
                chunk_idx += 1
                ids = [g["id"] for g in ch]
                for gid in ids:
                    gid_to_uid[gid] = uid
                diets = {"veg": 0, "jain": 0, "nonveg": 0, "vegan": 0}
                sides = {"bride": 0, "groom": 0, "mutual": 0}
                for g in ch:
                    d = g.get("diet", "veg")
                    diets[d if d in diets else "veg"] += 1
                    s = g.get("side", "mutual")
                    sides[s if s in sides else "mutual"] += 1
                units.append({
                    "uid": uid,
                    "party": pid,
                    "ids": ids,
                    "size": sum(seat_cost(g) for g in ch),
                    "count": len(ch),
                    "elder": sum(1 for g in ch if g.get("age_group") == "elder"),
                    "wc": sum(1 for g in ch if g.get("wheelchair")),
                    "noise_sens": sum(1 for g in ch if g.get("noise_sensitive") or g.get("age_group") == "elder"),
                    "vip_w": sum(float(g.get("vip", 0) or 0) + (1.2 if g.get("age_group") == "elder" else 0.0) for g in ch),
                    "w": sum(guest_need(g) for g in ch),
                    "pinned": pinned_table,
                    "diets": diets,
                    "sides": sides,
                })
    return units, gid_to_uid


def audit(ev, asg):
    """Exact ground-truth audit of an assignment against every hard & soft rule."""
    tables = {t["id"]: t for t in ev.get("tables") or []}
    G = {g["id"]: g for g in ev.get("guests") or []}
    issues = []
    issue_tables = set()
    load = {}
    wsum = wtot = esum = ecnt = nsum = ncnt = vsum = vcnt = 0.0
    unseated = 0
    pin_broken = 0

    for gid, g in G.items():
        tid = asg.get(gid)
        if not tid or tid not in tables:
            issues.append({"type": "unseated", "table": None, "guest": gid, "text": f"{g['name']} has no seat"})
            unseated += 1
            continue
        t = tables[tid]
        load[tid] = load.get(tid, 0) + seat_cost(g)
        gw = guest_need(g)
        wsum += gw * t["warmth"]
        wtot += gw
        if g.get("age_group") == "elder":
            esum += t["warmth"]
            ecnt += 1
            if t.get("draught"):
                issues.append({"type": "draught", "table": tid, "guest": gid, "text": f"{g['name']} (elder) is in a draught at {tid}"})
                issue_tables.add(tid)
        if g.get("wheelchair") and not t.get("accessible"):
            issues.append({"type": "access", "table": tid, "guest": gid, "text": f"{g['name']} (wheelchair) at non-step-free {tid}"})
            issue_tables.add(tid)
        if g.get("noise_sensitive") or g.get("age_group") == "elder":
            nsum += (10.0 - t.get("noise", 0.0))
            ncnt += 1
        if float(g.get("vip", 0) or 0) > 0 or g.get("age_group") == "elder":
            vsum += t.get("stage_score", 5.0)
            vcnt += 1
        pt = g.get("pinned_table")
        if pt and pt != tid:
            issues.append({"type": "pin", "table": tid, "guest": gid, "text": f"{g['name']} moved off pinned table {pt}"})
            issue_tables.add(tid)
            pin_broken += 1

    for tid, l in load.items():
        cap = tables[tid]["capacity"]
        if l > cap:
            issues.append({"type": "capacity", "table": tid, "guest": None, "text": f"{tid} over capacity ({l}/{cap})"})
            issue_tables.add(tid)

    sep_broken = 0
    for item in ev.get("separate", []):
        a, b = _pair_ids(item)
        if a in G and b in G and asg.get(a) and asg.get(a) == asg.get(b):
            tid = asg[a]
            issues.append({"type": "separate", "table": tid, "guest": a, "text": f"{G[a]['name']} & {G[b]['name']} share {tid}"})
            issue_tables.add(tid)
            sep_broken += 1

    tog_total = 0
    tog_apart = 0
    for item in ev.get("together", []):
        a, b = _pair_ids(item)
        if a in G and b in G and asg.get(a) and asg.get(b):
            tog_total += 1
            if asg[a] != asg[b]:
                tog_apart += 1

    # Family cohesion
    party_tables = {}
    for gid, g in G.items():
        tid = asg.get(gid)
        if tid:
            party_tables.setdefault(g.get("party") or gid, set()).add(tid)
    families_total = len(party_tables)
    families_split = sum(1 for ts in party_tables.values() if len(ts) > 1)

    # Pure veg/jain table count
    jain_mixed_tables = 0
    diet_by_t = {}
    for gid, g in G.items():
        tid = asg.get(gid)
        if not tid:
            continue
        dt = diet_by_t.setdefault(tid, {"veg": 0, "jain": 0, "nonveg": 0, "vegan": 0})
        d = g.get("diet", "veg")
        dt[d if d in dt else "veg"] += 1
    for tid, dt in diet_by_t.items():
        if dt["jain"] > 0 and dt["nonveg"] > 0:
            jain_mixed_tables += 1

    used_tables = sum(1 for l in load.values() if l > 0)
    return {
        "hardViolations": len(issues),
        "issues": [x["text"] for x in issues[:25]],
        "issueDetails": issues[:25],
        "issueTables": sorted(issue_tables),
        "unseated": unseated,
        "sepBroken": sep_broken,
        "pinBroken": pin_broken,
        "avgWarmth": round(wsum / wtot, 2) if wtot else 0.0,
        "elderAvgWarmth": round(esum / ecnt, 2) if ecnt else 0.0,
        "quietScore": round(nsum / ncnt, 2) if ncnt else 0.0,
        "stageScore": round(vsum / vcnt, 2) if vcnt else 0.0,
        "friendsApart": tog_apart,
        "friendsTogether": tog_total - tog_apart,
        "friendsTotal": tog_total,
        "familiesSplit": families_split,
        "familiesTotal": families_total,
        "jainMixedTables": jain_mixed_tables,
        "seatsUsed": int(sum(load.values())),
        "seatsTotal": sum(int(t["capacity"]) for t in ev.get("tables") or []),
        "tablesUsed": used_tables,
        "tablesTotal": len(tables),
    }


def solve(ev, prev=None, seed=0, budget=2.5, strategy="balanced", move_pen=None):
    """Incremental Simulated Annealing solver with Greedy Warm-Start & Ruin-and-Recreate."""
    t_start = time.time()
    rng = random.Random(int(seed))
    strat = STRATEGIES.get(strategy) or STRATEGIES["balanced"]
    tables = ev.get("tables") or []
    guests = ev.get("guests") or []
    if not tables or not guests:
        stats = audit(ev, {})
        stats.update({"iterations": 0, "moved": 0, "elapsedMs": 0, "strategy": strategy, "seed": seed, "cost": 0.0, "scoreCurve": []})
        return {"assignments": {}, "stats": stats, "moved": [], "moveDiff": {}}

    T = len(tables)
    tidx = {t["id"]: i for i, t in enumerate(tables)}
    cap = [int(t["capacity"]) for t in tables]
    warm = [float(t["warmth"]) for t in tables]
    draught = [1 if t.get("draught") else 0 for t in tables]
    access = [1 if t.get("accessible") else 0 for t in tables]
    noise = [float(t.get("noise", 0.0)) for t in tables]
    stage = [float(t.get("stage_score", 5.0)) for t in tables]

    wt = ev.get("weights") or {}
    w_warm = float(wt.get("warmth", 1.0))
    w_fam = float(wt.get("family", 1.0))
    w_fri = float(wt.get("friends", 1.0))
    w_noise = float(wt.get("noise", 1.0))
    w_stage = float(wt.get("stage", 0.8))
    w_side = float(wt.get("side", 0.5))
    w_diet = float(wt.get("diet", 0.5))
    mp = float(move_pen if move_pen is not None else wt.get("movePenalty", 55.0))
    if not prev:
        mp = 0.0

    hard_pen = strat["hard_pen"]
    sep_pairs = [_pair_ids(p) for p in ev.get("separate", [])]
    tog_pairs = [_pair_ids(p) for p in ev.get("together", [])]
    units, gid_to_uid = _build_units(guests, max(cap), sep_pairs)
    U = len(units)
    uid_to_idx = {u["uid"]: i for i, u in enumerate(units)}

    # Unit arrays for fast integer-indexed loops
    u_size = [u["size"] for u in units]
    u_elder = [u["elder"] for u in units]
    u_wc = [u["wc"] for u in units]
    u_noise = [u["noise_sens"] for u in units]
    u_vip = [u["vip_w"] for u in units]
    u_w = [u["w"] for u in units]
    u_pin = [tidx[u["pinned"]] if u["pinned"] in tidx else -1 for u in units]
    u_prev = [-1] * U
    if prev:
        for i, u in enumerate(units):
            # Majority previous table of members in this unit
            votes = {}
            for gid in u["ids"]:
                pt = prev.get(gid)
                if pt in tidx:
                    votes[tidx[pt]] = votes.get(tidx[pt], 0) + 1
            if votes:
                u_prev[i] = max(votes.items(), key=lambda x: x[1])[0]

    u_jain = [u["diets"]["jain"] for u in units]
    u_nonveg = [u["diets"]["nonveg"] for u in units]
    u_bride = [u["sides"]["bride"] for u in units]
    u_groom = [u["sides"]["groom"] for u in units]

    # Precompute adjacency lists for separation, together, and multi-unit families
    sep_adj = [{} for _ in range(U)]
    for a, b in sep_pairs:
        ua, ub = gid_to_uid.get(a), gid_to_uid.get(b)
        if ua is None or ub is None or ua == ub:
            continue
        ia, ib = uid_to_idx[ua], uid_to_idx[ub]
        sep_adj[ia][ib] = sep_adj[ia].get(ib, 0) + 1
        sep_adj[ib][ia] = sep_adj[ib].get(ia, 0) + 1
    sep_list = [list(d.items()) for d in sep_adj]

    tog_adj = [{} for _ in range(U)]
    for a, b in tog_pairs:
        ua, ub = gid_to_uid.get(a), gid_to_uid.get(b)
        if ua is None or ub is None or ua == ub:
            continue
        ia, ib = uid_to_idx[ua], uid_to_idx[ub]
        tog_adj[ia][ib] = tog_adj[ia].get(ib, 0) + 1
        tog_adj[ib][ia] = tog_adj[ib].get(ia, 0) + 1
    tog_list = [list(d.items()) for d in tog_adj]

    party_groups = {}
    for i, u in enumerate(units):
        party_groups.setdefault(u["party"], []).append(i)
    fam_adj = [[] for _ in range(U)]
    for members in party_groups.values():
        if len(members) > 1:
            for i in members:
                fam_adj[i] = [j for j in members if j != i]

    # Precompute static unit->table base cost matrix (warmth, draught, access, noise, stage, move, pin)
    base_cost = [[0.0] * T for _ in range(U)]
    for i in range(U):
        row = base_cost[i]
        el = u_elder[i]
        wc = u_wc[i]
        ns = u_noise[i]
        vw = u_vip[i]
        uw = u_w[i]
        pr = u_prev[i]
        pn = u_pin[i]
        for t in range(T):
            h = 0.0
            if el and draught[t]:
                h += el
            if wc and not access[t]:
                h += wc
            if pn >= 0 and t != pn:
                h += 2.0  # Strong hard penalty to respect pins
            s = uw * (10.0 - warm[t]) * w_warm
            if ns:
                s += ns * noise[t] * 0.48 * w_noise
            if vw:
                s += vw * (10.0 - stage[t]) * 0.38 * w_stage
            if pr >= 0 and t != pr:
                s += mp
            row[t] = h * hard_pen + s

    # Mutable state arrays
    a = [-1] * U
    t_load = [0] * T
    t_jain = [0] * T
    t_nonveg = [0] * T
    t_bride = [0] * T
    t_groom = [0] * T

    def table_extra(t, load_v, jain_v, nv_v, br_v, gr_v):
        """Table-level penalty (capacity overflow, sparse table, Jain+nonveg mix, side clash)."""
        c = 0.0
        if load_v > cap[t]:
            c += (load_v - cap[t]) * hard_pen
        elif 0 < load_v < 4:
            c += 3.5 * (4 - load_v)
        if w_diet > 0 and jain_v > 0 and nv_v > 0:
            c += 3.2 * w_diet * min(jain_v, nv_v)
        if w_side > 0 and br_v > 0 and gr_v > 0:
            c += 0.55 * w_side * min(br_v, gr_v)
        return c

    def total_cost():
        c = 0.0
        for i in range(U):
            ti = a[i]
            if ti < 0:
                c += u_size[i] * hard_pen
                continue
            c += base_cost[i][ti]
            for j, cnt in sep_list[i]:
                if j > i and a[j] == ti:
                    c += cnt * hard_pen
            for j, cnt in tog_list[i]:
                if j > i and a[j] >= 0 and a[j] != ti:
                    c += cnt * 8.0 * w_fri
            if fam_adj[i]:
                for j in fam_adj[i]:
                    if j > i and a[j] >= 0 and a[j] != ti:
                        c += 26.0 * w_fam
        for t in range(T):
            c += table_extra(t, t_load[t], t_jain[t], t_nonveg[t], t_bride[t], t_groom[t])
        return c

    def unit_pair_delta(i, old_t, new_t):
        """Exact cost delta of moving unit i from old_t to new_t (assuming a[i]==old_t currently)."""
        d = base_cost[i][new_t] - base_cost[i][old_t]
        sz = u_size[i]
        # Table-level delta for old_t and new_t
        lo, jo, no, bo, go = t_load[old_t], t_jain[old_t], t_nonveg[old_t], t_bride[old_t], t_groom[old_t]
        ln, jn, nn, bn, gn = t_load[new_t], t_jain[new_t], t_nonveg[new_t], t_bride[new_t], t_groom[new_t]
        uj, un, ub, ug = u_jain[i], u_nonveg[i], u_bride[i], u_groom[i]
        d += table_extra(old_t, lo - sz, jo - uj, no - un, bo - ub, go - ug) - table_extra(old_t, lo, jo, no, bo, go)
        d += table_extra(new_t, ln + sz, jn + uj, nn + un, bn + ub, gn + ug) - table_extra(new_t, ln, jn, nn, bn, gn)
        # Pair interactions
        for j, cnt in sep_list[i]:
            aj = a[j]
            if aj == new_t:
                d += cnt * hard_pen
            elif aj == old_t:
                d -= cnt * hard_pen
        if tog_list[i]:
            tp = 8.0 * w_fri
            for j, cnt in tog_list[i]:
                aj = a[j]
                if aj == old_t:
                    d += cnt * tp
                elif aj == new_t:
                    d -= cnt * tp
        if fam_adj[i]:
            fp = 26.0 * w_fam
            for j in fam_adj[i]:
                aj = a[j]
                if aj == old_t:
                    d += fp
                elif aj == new_t:
                    d -= fp
        return d

    def apply_move(i, old_t, new_t):
        sz = u_size[i]
        uj, un, ub, ug = u_jain[i], u_nonveg[i], u_bride[i], u_groom[i]
        if old_t >= 0:
            t_load[old_t] -= sz
            t_jain[old_t] -= uj
            t_nonveg[old_t] -= un
            t_bride[old_t] -= ub
            t_groom[old_t] -= ug
        a[i] = new_t
        if new_t >= 0:
            t_load[new_t] += sz
            t_jain[new_t] += uj
            t_nonveg[new_t] += un
            t_bride[new_t] += ub
            t_groom[new_t] += ug

    # Step 1: Lock pinned units first
    for i in range(U):
        if u_pin[i] >= 0:
            apply_move(i, -1, u_pin[i])

    # Step 2: Repair mode preserves valid previous seating first (unless pin overrides)
    if prev:
        for i in range(U):
            if a[i] < 0 and u_prev[i] >= 0:
                apply_move(i, -1, u_prev[i])

    # Step 3: Greedy warm-start for unseated units (neediest / most constrained first)
    unseated_order = [i for i in range(U) if a[i] < 0]
    if strategy == "conflict-heavy":
        unseated_order.sort(key=lambda i: (-len(sep_list[i]), -(u_wc[i] > 0), -(u_elder[i] > 0), -u_w[i], rng.random()))
    else:
        unseated_order.sort(key=lambda i: (-(u_wc[i] > 0), -(u_elder[i] > 0), -len(sep_list[i]), -u_w[i], rng.random()))

    for i in unseated_order:
        best_t = 0
        best_sc = float("inf")
        sz = u_size[i]
        uj, un, ub, ug = u_jain[i], u_nonveg[i], u_bride[i], u_groom[i]
        for t in range(T):
            sc = base_cost[i][t]
            lo, jo, no, bo, go = t_load[t], t_jain[t], t_nonveg[t], t_bride[t], t_groom[t]
            sc += table_extra(t, lo + sz, jo + uj, no + un, bo + ub, go + ug) - table_extra(t, lo, jo, no, bo, go)
            for j, cnt in sep_list[i]:
                if a[j] == t:
                    sc += cnt * hard_pen
            if tog_list[i]:
                for j, cnt in tog_list[i]:
                    if a[j] == t:
                        sc -= cnt * 8.0 * w_fri
            if fam_adj[i]:
                for j in fam_adj[i]:
                    if a[j] == t:
                        sc -= 26.0 * w_fam
            if sc < best_sc:
                best_sc = sc
                best_t = t
        apply_move(i, -1, best_t)

    cur = total_cost()
    best_c = cur
    best_a = list(a)

    movable = [i for i in range(U) if u_pin[i] < 0]
    score_curve = [{"it": 0, "cost": round(cur, 1), "best": round(best_c, 1)}]
    temp0 = strat["temp0"]
    temp_end = 0.04
    swap_prob = strat["swap_prob"]
    ruin_every = strat["ruin_every"]
    it = 0
    max_iters = 160000
    rand = rng.random
    randrange = rng.randrange
    exp = math.exp
    temp = temp0
    M = len(movable)

    def find_problem_units():
        probs = []
        for i in movable:
            ti = a[i]
            if (u_elder[i] and draught[ti]) or (u_wc[i] and not access[ti]) or t_load[ti] > cap[ti]:
                probs.append(i)
                continue
            for j, _ in sep_list[i]:
                if a[j] == ti:
                    probs.append(i)
                    break
        return probs

    while it < max_iters and M > 0 and T >= 2:
        it += 1
        if it & 127 == 0:
            frac = (time.time() - t_start) / max(0.25, budget)
            if frac >= 1.0:
                break
            temp = temp0 * ((temp_end / temp0) ** frac)
            if it % 2048 == 0:
                score_curve.append({"it": it, "cost": round(cur, 1), "best": round(best_c, 1)})

        # Periodic targeted LNS kick if stuck with a hard violation
        if it % ruin_every == 0 and best_c >= hard_pen:
            probs = find_problem_units()
            if probs:
                pick_u = probs[randrange(len(probs))]
                old_t = a[pick_u]
                best_t = old_t
                best_d = 0.0
                for cand_t in range(T):
                    if cand_t == old_t:
                        continue
                    d = unit_pair_delta(pick_u, old_t, cand_t)
                    if d < best_d:
                        best_d = d
                        best_t = cand_t
                if best_t != old_t:
                    apply_move(pick_u, old_t, best_t)
                    cur += best_d
                    if cur < best_c:
                        best_c = cur
                        best_a = list(a)
                continue

        if M >= 2 and rand() < swap_prob:
            idx1 = randrange(M)
            idx2 = randrange(M - 1)
            if idx2 >= idx1:
                idx2 += 1
            i = movable[idx1]
            j = movable[idx2]
            ti, tj = a[i], a[j]
            if ti == tj:
                continue
            d1 = unit_pair_delta(i, ti, tj)
            apply_move(i, ti, tj)
            d2 = unit_pair_delta(j, tj, ti)
            delta = d1 + d2
            if delta <= 0.0 or (delta / temp < 40.0 and rand() < exp(-delta / temp)):
                apply_move(j, tj, ti)
                cur += delta
                if cur < best_c:
                    best_c = cur
                    best_a = list(a)
            else:
                apply_move(i, tj, ti)
        else:
            i = movable[randrange(M)]
            ti = a[i]
            tj = randrange(T - 1)
            if tj >= ti:
                tj += 1
            delta = unit_pair_delta(i, ti, tj)
            if delta <= 0.0 or (delta / temp < 40.0 and rand() < exp(-delta / temp)):
                apply_move(i, ti, tj)
                cur += delta
                if cur < best_c:
                    best_c = cur
                    best_a = list(a)

    # Final greedy single-unit polish pass on best solution
    a = list(best_a)
    t_load = [0] * T
    t_jain = [0] * T
    t_nonveg = [0] * T
    t_bride = [0] * T
    t_groom = [0] * T
    for i in range(U):
        ti = a[i]
        t_load[ti] += u_size[i]
        t_jain[ti] += u_jain[i]
        t_nonveg[ti] += u_nonveg[i]
        t_bride[ti] += u_bride[i]
        t_groom[ti] += u_groom[i]

    for _ in range(2):
        improved = False
        for i in movable:
            old_t = a[i]
            best_t = old_t
            best_d = -1e-6
            for cand_t in range(T):
                if cand_t == old_t:
                    continue
                d = unit_pair_delta(i, old_t, cand_t)
                if d < best_d:
                    best_d = d
                    best_t = cand_t
            if best_t != old_t:
                apply_move(i, old_t, best_t)
                best_c += best_d
                improved = True
        if not improved:
            break
    best_a = list(a)

    # Keep score curve compact (<= 24 points)
    score_curve.append({"it": it, "cost": round(best_c, 1), "best": round(best_c, 1)})
    if len(score_curve) > 24:
        step = len(score_curve) / 23.0
        compact = [score_curve[int(k * step)] for k in range(23)] + [score_curve[-1]]
        score_curve = compact

    asg = {}
    for i, u in enumerate(units):
        tid = tables[best_a[i]]["id"] if best_a[i] >= 0 else None
        for gid in u["ids"]:
            asg[gid] = tid

    move_diff = {}
    moved = []
    if prev:
        for gid, new_t in asg.items():
            old_t = prev.get(gid)
            if old_t and new_t and old_t != new_t:
                moved.append(gid)
                move_diff[gid] = [old_t, new_t]

    elapsed_ms = int((time.time() - t_start) * 1000)
    stats = audit(ev, asg)
    stats["iterations"] = it
    stats["moved"] = len(moved)
    stats["elapsedMs"] = elapsed_ms
    stats["strategy"] = strategy
    stats["strategyLabel"] = strat["label"]
    stats["seed"] = int(seed)
    stats["cost"] = round(best_c, 2)
    stats["scoreCurve"] = score_curve
    return {"assignments": asg, "stats": stats, "moved": moved, "moveDiff": move_diff}


def build_insights(ev, plan):
    """Build executive insights and per-table catering/composition breakdown."""
    asg = plan.get("assignments") or {}
    st = plan.get("stats") or {}
    G = {g["id"]: g for g in ev.get("guests") or []}
    tables = ev.get("tables") or []

    insights = []
    if st.get("hardViolations", 0) == 0:
        insights.append({
            "tone": "good",
            "title": "All hard rules satisfied",
            "detail": f"All {st.get('seatsUsed', 0)} seat-equivalents placed with zero draught, accessibility, capacity, or feud conflicts.",
        })
    else:
        insights.append({
            "tone": "bad",
            "title": f"{st['hardViolations']} hard rule conflict(s) remain",
            "detail": "Check the flagged tables on the floor plan or try adding a step-free table / relaxing a pin.",
        })

    if st.get("elderAvgWarmth", 0) >= 7.0:
        insights.append({
            "tone": "good",
            "title": f"Elders kept cozy ({st['elderAvgWarmth']}/10)",
            "detail": f"Grandparents & seniors average {st['elderAvgWarmth']}/10 warmth vs {st.get('avgWarmth', 0)}/10 hall-wide.",
        })
    elif st.get("elderAvgWarmth", 0) > 0:
        insights.append({
            "tone": "warn",
            "title": f"Warmth is tight ({st['elderAvgWarmth']}/10)",
            "detail": "Consider moving a heater closer to south tables or turning off a propped-door draught.",
        })

    if plan.get("mode") == "repair":
        mv = len(plan.get("moved") or [])
        insights.append({
            "tone": "good" if mv <= 10 else "info",
            "title": f"Minimal-disruption repair ({mv} moved)",
            "detail": f"{max(0, len(G) - mv)} guests stayed at their exact prior table.",
        })

    if st.get("familiesTotal", 0) > 0:
        whole = st["familiesTotal"] - st.get("familiesSplit", 0)
        insights.append({
            "tone": "good" if st.get("familiesSplit", 0) <= 3 else "warn",
            "title": f"{whole}/{st['familiesTotal']} families kept at one table",
            "detail": f"{st.get('friendsTogether', 0)}/{st.get('friendsTotal', 0)} friend pairs seated together.",
        })

    # Per-table catering / demographic summary
    by_t = {t["id"]: [] for t in tables}
    for gid, tid in asg.items():
        if tid in by_t and gid in G:
            by_t[tid].append(G[gid])

    table_summaries = {}
    catering_totals = {"veg": 0, "jain": 0, "nonveg": 0, "vegan": 0, "kids": 0, "elders": 0, "wheelchair": 0}
    for t in tables:
        ms = by_t[t["id"]]
        d = {"veg": 0, "jain": 0, "nonveg": 0, "vegan": 0}
        s = {"bride": 0, "groom": 0, "mutual": 0}
        eld = ch = wc = load = 0
        for g in ms:
            load += seat_cost(g)
            dk = g.get("diet", "veg")
            d[dk if dk in d else "veg"] += 1
            sk = g.get("side", "mutual")
            s[sk if sk in s else "mutual"] += 1
            if g.get("age_group") == "elder":
                eld += 1
            elif g.get("age_group") == "child":
                ch += 1
            if g.get("wheelchair"):
                wc += 1
        for k in ("veg", "jain", "nonveg", "vegan"):
            catering_totals[k] += d[k]
        catering_totals["kids"] += ch
        catering_totals["elders"] += eld
        catering_totals["wheelchair"] += wc
        table_summaries[t["id"]] = {
            "guests": len(ms),
            "load": load,
            "capacity": t["capacity"],
            "elders": eld,
            "children": ch,
            "wheelchair": wc,
            "diets": d,
            "sides": s,
        }

    return {
        "insights": insights,
        "catering": {"totals": catering_totals, "byTable": table_summaries},
    }
