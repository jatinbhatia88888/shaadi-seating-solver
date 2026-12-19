import math, random, uuid

FIRST = ["Aarav","Ananya","Vihaan","Diya","Kabir","Meera","Arjun","Isha","Rohan","Tara","Neel","Riya","Dev","Sana","Yash","Kiara","Ishaan","Naina","Aditya","Pooja","Veer","Anika","Reyansh","Myra"]
LAST = ["Sharma","Verma","Gupta","Kapoor","Mehta","Iyer","Nair","Reddy","Singh","Khanna","Malhotra","Bansal","Joshi","Chopra","Bhatia","Sethi","Arora","Menon","Das","Rao"]

def make_tables(cols=7, rows=6, cap=10):
    heaters = [(1, 0.7), (5, 0.7), (3, 2.6)]
    doors = [(-0.6, 5.6), (6.6, 5.6)]
    out = []
    for r in range(rows):
        for c in range(cols):
            dh = min(math.hypot(c - x, r - y) for x, y in heaters)
            dd = min(math.hypot(c - x, r - y) for x, y in doors)
            draught = dd < 2.3
            w = max(0.0, min(10.0, 10 - 2.2 * dh)) - (3 if draught else 0)
            out.append({"id": f"T{len(out)+1}", "x": c, "y": r, "capacity": cap,
                        "warmth": round(max(0.0, w), 1), "draught": draught, "accessible": c in (0, 3, 6)})
    return out, {"heaters": heaters, "doors": doors}

def new_guest(name, age="adult", party=None, wc=False, vip=0):
    return {"id": "g" + uuid.uuid4().hex[:7], "name": name, "age_group": age,
            "party": party, "wheelchair": wc, "vip": vip}

def make_event(seed=7):
    rng = random.Random(seed)
    tables, venue = make_tables()
    guests, used = [], set()

    def add(name, age="adult", party=None, wc=False, vip=0):
        base, n = name, 2
        while name in used: name = f"{base} ({n})"; n += 1
        used.add(name); g = new_guest(name, age, party, wc, vip); guests.append(g); return g

    def fam(label, members, vip=0):
        pid = "p" + uuid.uuid4().hex[:6]
        return [add(n, a, pid, w, vip) for n, a, w in members]

    fam("dada", [("Dadaji Sharma", "elder", False), ("Dadiji Sharma", "elder", True)], 2)
    fam("nana", [("Nanaji Verma", "elder", False), ("Naniji Verma", "elder", False)], 2)
    fam("bride", [("Sunita Verma", "adult", False), ("Anil Verma", "adult", False), ("Kavya Verma", "adult", False)], 2)
    fam("groom", [("Meena Sharma", "adult", False), ("Vikram Sharma", "adult", False), ("Aman Sharma", "adult", False)], 2)
    u1 = fam("u1", [("Rajesh Chacha", "adult", False), ("Sudha Chachi", "adult", False), ("Pihu Sharma", "child", False)], 1)[0]
    u2 = fam("u2", [("Mahesh Mama", "adult", False), ("Rekha Mami", "adult", False), ("Tanvi Verma", "child", False)], 1)[0]

    while len(guests) < 400:
        sur = rng.choice(LAST); size = min(rng.choice([1, 2, 2, 3, 4, 4, 5, 6]), 400 - len(guests))
        elders = size <= 2 and rng.random() < 0.25
        pid = "p" + uuid.uuid4().hex[:6]
        for i in range(size):
            age = "elder" if elders else ("child" if size >= 3 and i >= size - 1 and rng.random() < 0.5 else "adult")
            add(f"{rng.choice(FIRST)} {sur}", age, pid)
    for g in rng.sample([g for g in guests if g["age_group"] == "elder" and not g["wheelchair"]], 3):
        g["wheelchair"] = True
    ids = [g["id"] for g in guests]
    together = [rng.sample(ids[20:], 2) for _ in range(8)]
    return {"id": uuid.uuid4().hex[:8], "name": "Sharma x Verma winter wedding", "tables": tables,
            "venue": venue, "guests": guests, "separate": [[u1["id"], u2["id"]]], "together": together}
