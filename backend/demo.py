"""Rich Indian winter wedding generator and backward-compatible event normalizer."""
import random
import uuid
import venue as venue_mod

FIRST_M = [
    "Aarav", "Vihaan", "Kabir", "Arjun", "Rohan", "Neel", "Dev", "Yash", "Ishaan", "Aditya",
    "Veer", "Reyansh", "Raghav", "Karan", "Nikhil", "Siddharth", "Pranav", "Harsh", "Manish",
    "Deepak", "Suresh", "Ramesh", "Ashok", "Sanjay", "Rajeev", "Amit", "Varun", "Kunal",
    "Sameer", "Gaurav", "Vivek", "Tarun", "Pankaj", "Mohit", "Ankit",
]
FIRST_F = [
    "Ananya", "Diya", "Meera", "Isha", "Tara", "Riya", "Sana", "Kiara", "Naina", "Pooja",
    "Anika", "Myra", "Kavita", "Priya", "Neha", "Shreya", "Aditi", "Simran", "Radhika", "Nandini",
    "Sneha", "Pallavi", "Aarti", "Rekha", "Sunita", "Seema", "Geeta", "Kamla", "Savita", "Asha",
    "Shalini", "Divya", "Kriti", "Tanvi", "Sonal",
]
LAST = [
    "Sharma", "Verma", "Gupta", "Kapoor", "Mehta", "Iyer", "Nair", "Reddy", "Singh", "Khanna",
    "Malhotra", "Bansal", "Joshi", "Chopra", "Bhatia", "Sethi", "Arora", "Menon", "Das", "Rao",
    "Agarwal", "Kulkarni", "Desai", "Patel", "Trivedi", "Saxena", "Bhatt", "Tandon", "Sood", "Gill",
]
FEUD_REASONS = [
    "1998 property dispute",
    "Rival cricket teams",
    "Business disagreement",
    "Long-standing cold war",
    "Sangeet song drama",
]

DEFAULT_WEIGHTS = {
    "warmth": 1.0,
    "family": 1.0,
    "friends": 1.0,
    "noise": 1.0,
    "stage": 0.8,
    "side": 0.5,
    "diet": 0.5,
    "movePenalty": 55.0,
}


def new_guest(name, age="adult", party=None, wc=False, vip=0, side="mutual", diet="veg",
              party_name=None, noise_sensitive=None, pinned_table=None, is_late_rsvp=False, note=""):
    ns = (age == "elder") if noise_sensitive is None else bool(noise_sensitive)
    return {
        "id": "g" + uuid.uuid4().hex[:7],
        "name": name.strip(),
        "age_group": age if age in ("elder", "adult", "child") else "adult",
        "party": party,
        "party_name": party_name or "",
        "wheelchair": bool(wc),
        "vip": int(vip or 0),
        "side": side if side in ("bride", "groom", "mutual") else "mutual",
        "diet": diet if diet in ("veg", "jain", "nonveg", "vegan") else "veg",
        "noise_sensitive": ns,
        "pinned_table": pinned_table or None,
        "checked_in": False,
        "is_late_rsvp": bool(is_late_rsvp),
        "note": (note or "")[:120],
    }


def _norm_pair_list(raw):
    out = []
    seen = set()
    for item in raw or []:
        if not isinstance(item, (list, tuple)) or len(item) < 2:
            continue
        a, b = str(item[0]), str(item[1])
        if a == b:
            continue
        key = tuple(sorted((a, b)))
        if key in seen:
            continue
        seen.add(key)
        reason = str(item[2]).strip()[:80] if len(item) >= 3 and item[2] else ""
        out.append([a, b, reason] if reason else [a, b])
    return out


def normalize_event(ev):
    """Upgrade any legacy event dict cleanly so existing DynamoDB records work seamlessly."""
    if not ev:
        return None
    out = dict(ev)
    out.setdefault("id", uuid.uuid4().hex[:8])
    out.setdefault("name", "Winter Wedding")
    out.setdefault("date", "2026-12-20")
    raw_tables = out.get("tables") or []
    cols = max((int(t.get("x", 0)) for t in raw_tables), default=6) + 1
    rows = max((int(t.get("y", 0)) for t in raw_tables), default=5) + 1
    tables, norm_venue = venue_mod.recompute_table_metrics(
        raw_tables, venue_mod.normalize_venue(out.get("venue"), cols=cols, rows=rows)
    )
    out["tables"] = tables
    out["venue"] = norm_venue

    guests = []
    party_labels = {}
    for g in out.get("guests") or []:
        ng = dict(g)
        ng.setdefault("age_group", "adult")
        ng.setdefault("wheelchair", False)
        ng.setdefault("vip", 0)
        ng.setdefault("side", "groom" if "sharma" in ng.get("name", "").lower() else ("bride" if "verma" in ng.get("name", "").lower() else "mutual"))
        ng.setdefault("diet", "veg")
        ng.setdefault("noise_sensitive", ng["age_group"] == "elder")
        ng.setdefault("pinned_table", None)
        ng.setdefault("checked_in", False)
        ng.setdefault("is_late_rsvp", False)
        ng.setdefault("note", "")
        pid = ng.get("party") or ng["id"]
        ng["party"] = pid
        if not ng.get("party_name"):
            if pid not in party_labels:
                parts = ng.get("name", "Guest").split()
                party_labels[pid] = f"{parts[-1]} Family" if parts else "Family"
            ng["party_name"] = party_labels[pid]
        guests.append(ng)
    out["guests"] = guests

    valid_ids = {g["id"] for g in guests}
    out["separate"] = [p for p in _norm_pair_list(out.get("separate")) if p[0] in valid_ids and p[1] in valid_ids]
    out["together"] = [p for p in _norm_pair_list(out.get("together")) if p[0] in valid_ids and p[1] in valid_ids]
    weights = dict(DEFAULT_WEIGHTS)
    weights.update({k: float(v) for k, v in (out.get("weights") or {}).items() if k in DEFAULT_WEIGHTS})
    out["weights"] = weights
    return out


def make_blank_event(name="New Winter Wedding", preset="courtyard", cap_override=None, date="2026-12-20"):
    tables, venue = venue_mod.make_tables(preset, cap_override=cap_override)
    return {
        "id": uuid.uuid4().hex[:8],
        "name": (name or "New Winter Wedding").strip()[:80],
        "date": date,
        "preset": preset,
        "tables": tables,
        "venue": venue,
        "guests": [],
        "separate": [],
        "together": [],
        "weights": dict(DEFAULT_WEIGHTS),
    }


def make_event(seed=7, name=None, guest_count=400, preset="courtyard", cap_override=None,
               elder_pct=14, wheelchair_count=5, feud_count=4, diet_mode="mixed", date="2026-12-20"):
    rng = random.Random(int(seed))
    tables, venue = venue_mod.make_tables(preset, cap_override=cap_override)
    max_seats = sum(t["capacity"] for t in tables)
    # Leave room for wheelchair extra seats + late RSVPs
    wc_target = max(0, min(14, int(wheelchair_count)))
    guest_count = max(12, min(max_seats - wc_target - 2, int(guest_count)))

    groom_sur = "Sharma" if seed == 7 else rng.choice(LAST)
    bride_sur = "Verma" if seed == 7 else rng.choice([s for s in LAST if s != groom_sur])
    event_name = (name or f"{groom_sur} × {bride_sur} Winter Wedding").strip()[:80]

    guests, used = [], set()

    def pick_diet(side, age):
        if diet_mode == "veg":
            return "jain" if rng.random() < 0.2 else "veg"
        if diet_mode == "jain_heavy":
            return "jain" if rng.random() < 0.45 else "veg"
        r = rng.random()
        if age == "elder":
            return "jain" if r < 0.3 else ("veg" if r < 0.92 else "vegan")
        if r < 0.56:
            return "veg"
        if r < 0.72:
            return "jain"
        if r < 0.94:
            return "nonveg"
        return "vegan"

    def add(nm, age="adult", party=None, wc=False, vip=0, side="mutual", diet=None, party_name=None, note=""):
        base, n = nm, 2
        while nm in used:
            nm = f"{base} ({n})"
            n += 1
        used.add(nm)
        g = new_guest(
            nm, age=age, party=party, wc=wc, vip=vip, side=side,
            diet=diet or pick_diet(side, age), party_name=party_name, note=note,
        )
        guests.append(g)
        return g

    def fam(label, members, vip=0, side="mutual"):
        pid = "p" + uuid.uuid4().hex[:6]
        out = []
        for item in members:
            nm, age, wc = item[0], item[1], item[2]
            diet = item[3] if len(item) > 3 else None
            note = item[4] if len(item) > 4 else ""
            out.append(add(nm, age, pid, wc, vip, side, diet, party_name=label, note=note))
        return out

    # Signature Indian wedding core families
    fam(f"Dadaji {groom_sur} Family", [
        (f"Dadaji {groom_sur}", "elder", False, "jain", "Prefers warm front table"),
        (f"Dadiji {groom_sur}", "elder", True, "jain", "Wheelchair + step-free aisle"),
    ], vip=2, side="groom")
    fam(f"Nanaji {bride_sur} Family", [
        (f"Nanaji {bride_sur}", "elder", False, "veg", "Needs clear Mandap sightline"),
        (f"Naniji {bride_sur}", "elder", False, "jain", "Sensitive to cold draughts"),
    ], vip=2, side="bride")
    if guest_count >= 24:
        fam(f"Bride Parents", [
            (f"Sunita {bride_sur}", "adult", False, "veg", "Mother of the bride"),
            (f"Anil {bride_sur}", "adult", False, "veg", "Father of the bride"),
            (f"Kavya {bride_sur}", "adult", False, "veg", "Bride's sister"),
        ], vip=2, side="bride")
        fam(f"Groom Parents", [
            (f"Meena {groom_sur}", "adult", False, "veg", "Mother of the groom"),
            (f"Vikram {groom_sur}", "adult", False, "veg", "Father of the groom"),
            (f"Aman {groom_sur}", "adult", False, "veg", "Groom's brother"),
        ], vip=2, side="groom")
        u1 = fam("Chacha's Family", [
            ("Rajesh Chacha", "adult", False, "veg", "Do not seat with Mahesh Mama"),
            ("Sudha Chachi", "adult", False, "jain", ""),
            (f"Pihu {groom_sur}", "child", False, "veg", ""),
        ], vip=1, side="groom")[0]
        u2 = fam("Mama's Family", [
            ("Mahesh Mama", "adult", False, "nonveg" if diet_mode == "mixed" else "veg", "Do not seat with Rajesh Chacha"),
            ("Rekha Mami", "adult", False, "veg", ""),
            (f"Tanvi {bride_sur}", "child", False, "veg", ""),
        ], vip=1, side="bride")[0]
        f1 = fam("Bua's Family", [
            ("Sunanda Bua", "elder", False, "jain", ""),
            ("Kishore Fufaji", "elder", False, "veg", ""),
        ], vip=1, side="groom")[0]
        f2 = fam("Mausi's Family", [
            ("Usha Mausi", "elder", False, "veg", ""),
            ("Prakash Mausaji", "elder", False, "veg", ""),
        ], vip=1, side="bride")[0]
    else:
        u1 = u2 = f1 = f2 = None

    elder_ratio = max(0.02, min(0.32, float(elder_pct) / 100.0))
    while len(guests) < guest_count:
        sur = rng.choice(LAST)
        side = rng.choices(["groom", "bride", "mutual"], weights=[0.42, 0.42, 0.16])[0]
        size = min(rng.choice([1, 2, 2, 3, 4, 4, 5, 6]), guest_count - len(guests))
        is_elder_pair = size <= 2 and rng.random() < min(0.85, elder_ratio * 2.1)
        pid = "p" + uuid.uuid4().hex[:6]
        fam_label = f"{sur} Family"
        for i in range(size):
            is_f = rng.random() < 0.5
            first = rng.choice(FIRST_F if is_f else FIRST_M)
            if is_elder_pair:
                age = "elder"
            elif size >= 3 and i == size - 1 and rng.random() < 0.55:
                age = "child"
            elif size >= 4 and i == 0 and rng.random() < elder_ratio:
                age = "elder"
            else:
                age = "adult"
            vip = 1 if (size >= 3 and i == 0 and rng.random() < 0.12) else 0
            add(f"{first} {sur}", age=age, party=pid, side=side, vip=vip, party_name=fam_label)

    # Ensure target wheelchair count (placed mainly on elders first)
    current_wc = sum(1 for g in guests if g["wheelchair"])
    need_wc = max(0, wc_target - current_wc)
    candidates = [g for g in guests if not g["wheelchair"] and g["age_group"] == "elder"]
    if len(candidates) < need_wc:
        candidates += [g for g in guests if not g["wheelchair"] and g["age_group"] == "adult"]
    if need_wc and candidates:
        for g in rng.sample(candidates, min(need_wc, len(candidates))):
            g["wheelchair"] = True
            if not g["note"]:
                g["note"] = "Needs step-free wheelchair space"

    # Separation rules (feuds)
    separate = []
    if u1 and u2:
        separate.append([u1["id"], u2["id"], "Family feud — keep at separate tables"])
    if f1 and f2 and feud_count >= 2:
        separate.append([f1["id"], f2["id"], "Old sangeet rivalry"])
    adult_pool = [g for g in guests[20:] if g["age_group"] != "child"]
    used_parties = {(u1["party"], u2["party"])} if (u1 and u2) else set()
    tries = 0
    while len(separate) < max(1, min(12, int(feud_count))) and len(adult_pool) >= 2 and tries < 50:
        tries += 1
        a, b = rng.sample(adult_pool, 2)
        if a["party"] == b["party"]:
            continue
        pk = tuple(sorted((a["party"], b["party"])))
        if pk in used_parties:
            continue
        used_parties.add(pk)
        separate.append([a["id"], b["id"], rng.choice(FEUD_REASONS)])

    # Keep-together pairs (friends / college buddies)
    together = []
    friend_pool = [g for g in guests[20:] if g["age_group"] == "adult"]
    used_t = set()
    t_count = min(10, max(2, guest_count // 45))
    tries = 0
    while len(together) < t_count and len(friend_pool) >= 2 and tries < 60:
        tries += 1
        a, b = rng.sample(friend_pool, 2)
        if a["party"] == b["party"]:
            continue
        pk = tuple(sorted((a["id"], b["id"])))
        if pk in used_t:
            continue
        used_t.add(pk)
        together.append([a["id"], b["id"], rng.choice(["College friends", "Office buddies", "Childhood cousins", "Gym crew"])])

    return {
        "id": uuid.uuid4().hex[:8],
        "name": event_name,
        "date": date,
        "preset": preset,
        "tables": tables,
        "venue": venue,
        "guests": guests,
        "separate": separate,
        "together": together,
        "weights": dict(DEFAULT_WEIGHTS),
    }
