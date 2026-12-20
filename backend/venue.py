"""Venue presets, thermal/draught/acoustic physics, and layout normalization."""
import math


PRESETS = {
    "courtyard": {
        "label": "Grand Courtyard",
        "subtitle": "42 round tables · 420 seats · Outdoor heaters",
        "cols": 7,
        "rows": 6,
        "capacity": 10,
        "accessible_cols": [0, 3, 6],
        "aisles": [0, 3, 6],
        "stage": {"x": 3.0, "y": -0.78, "w": 4.4, "h": 0.44, "label": "Mandap & Stage"},
        "heaters": [
            {"id": "H1", "label": "West Hearth", "x": 1.0, "y": 0.7, "radius": 2.4, "power": 1.0, "active": True},
            {"id": "H2", "label": "East Hearth", "x": 5.0, "y": 0.7, "radius": 2.4, "power": 1.0, "active": True},
            {"id": "H3", "label": "Center Hearth", "x": 3.0, "y": 2.5, "radius": 2.5, "power": 1.0, "active": True},
        ],
        "doors": [
            {"id": "D1", "label": "West Gate", "x": -0.6, "y": 5.6, "radius": 2.2, "propped": False},
            {"id": "D2", "label": "East Gate", "x": 6.6, "y": 5.6, "radius": 2.2, "propped": False},
        ],
        "dj": {"x": 3.0, "y": 5.75, "radius": 2.4, "label": "DJ & Dance Floor"},
        "buffet": {"x": 6.85, "y": 2.35, "label": "Buffet"},
    },
    "palace": {
        "label": "Heritage Palace Hall",
        "subtitle": "36 banquet tables · 432 seats · Warm side fireplaces",
        "cols": 6,
        "rows": 6,
        "capacity": 12,
        "accessible_cols": [0, 2, 5],
        "aisles": [2, 5],
        "stage": {"x": 2.5, "y": -0.78, "w": 4.0, "h": 0.44, "label": "Royal Stage"},
        "heaters": [
            {"id": "H1", "label": "NW Fireplace", "x": -0.45, "y": 1.0, "radius": 2.6, "power": 1.05, "active": True},
            {"id": "H2", "label": "NE Fireplace", "x": 5.45, "y": 1.0, "radius": 2.6, "power": 1.05, "active": True},
            {"id": "H3", "label": "Central Brazier", "x": 2.5, "y": 2.3, "radius": 2.3, "power": 0.95, "active": True},
        ],
        "doors": [
            {"id": "D1", "label": "South Veranda", "x": 0.2, "y": 5.7, "radius": 2.1, "propped": False},
            {"id": "D2", "label": "Courtyard Arch", "x": 4.8, "y": 5.7, "radius": 2.1, "propped": False},
        ],
        "dj": {"x": 2.5, "y": 5.8, "radius": 2.2, "label": "Sangeet DJ"},
        "buffet": {"x": -0.8, "y": 3.0, "label": "Royal Dastarkhwan"},
    },
    "marquee": {
        "label": "Garden Marquee",
        "subtitle": "50 cozy tables · 400 seats · Winter lawn heaters",
        "cols": 10,
        "rows": 5,
        "capacity": 8,
        "accessible_cols": [0, 4, 5, 9],
        "aisles": [4.5],
        "stage": {"x": 4.5, "y": -0.8, "w": 5.4, "h": 0.44, "label": "Stage & Mandap"},
        "heaters": [
            {"id": "H1", "label": "West Heater", "x": 1.5, "y": 1.0, "radius": 2.7, "power": 1.0, "active": True},
            {"id": "H2", "label": "Center Heater", "x": 4.5, "y": 1.4, "radius": 2.8, "power": 1.05, "active": True},
            {"id": "H3", "label": "East Heater", "x": 7.5, "y": 1.0, "radius": 2.7, "power": 1.0, "active": True},
            {"id": "H4", "label": "South Heater", "x": 4.5, "y": 3.6, "radius": 2.4, "power": 0.9, "active": True},
        ],
        "doors": [
            {"id": "D1", "label": "Entry Flap", "x": -0.65, "y": 4.3, "radius": 2.2, "propped": False},
            {"id": "D2", "label": "Lawn Exit", "x": 9.65, "y": 4.3, "radius": 2.2, "propped": False},
        ],
        "dj": {"x": 4.5, "y": 4.9, "radius": 2.5, "label": "DJ & Dance Floor"},
        "buffet": {"x": 9.8, "y": 1.8, "label": "Chaat Counter"},
    },
    "haveli": {
        "label": "Intimate Haveli",
        "subtitle": "20 tables · 200 seats · Boutique winter wedding",
        "cols": 5,
        "rows": 4,
        "capacity": 10,
        "accessible_cols": [0, 2, 4],
        "aisles": [2],
        "stage": {"x": 2.0, "y": -0.78, "w": 3.2, "h": 0.42, "label": "Courtyard Stage"},
        "heaters": [
            {"id": "H1", "label": "North Hearth", "x": 2.0, "y": 0.7, "radius": 2.3, "power": 1.05, "active": True},
            {"id": "H2", "label": "West Brazier", "x": 0.6, "y": 2.1, "radius": 2.0, "power": 0.95, "active": True},
        ],
        "doors": [
            {"id": "D1", "label": "Main Haveli Gate", "x": 4.55, "y": 3.55, "radius": 2.0, "propped": False},
        ],
        "dj": {"x": 3.8, "y": 3.7, "radius": 2.0, "label": "Acoustic Band"},
        "buffet": {"x": -0.75, "y": 1.5, "label": "Buffet"},
    },
}


def get_presets_summary():
    return [
        {
            "id": k,
            "label": v["label"],
            "subtitle": v["subtitle"],
            "tables": v["cols"] * v["rows"],
            "capacity": v["capacity"],
            "totalSeats": v["cols"] * v["rows"] * v["capacity"],
        }
        for k, v in PRESETS.items()
    ]


def normalize_venue(venue, cols=7, rows=6):
    """Upgrade legacy [[x, y], ...] heater/door arrays into rich dicts safely."""
    v = dict(venue or {})
    preset_id = v.get("preset") or "courtyard"
    base = PRESETS.get(preset_id, PRESETS["courtyard"])

    heaters = []
    for i, h in enumerate(v.get("heaters", base["heaters"])):
        if isinstance(h, (list, tuple)):
            heaters.append({
                "id": f"H{i + 1}",
                "label": f"Heater {i + 1}",
                "x": float(h[0]),
                "y": float(h[1]),
                "radius": 2.4,
                "power": 1.0,
                "active": True,
            })
        elif isinstance(h, dict):
            heaters.append({
                "id": str(h.get("id") or f"H{i + 1}"),
                "label": str(h.get("label") or f"Heater {i + 1}"),
                "x": float(h.get("x", 0)),
                "y": float(h.get("y", 0)),
                "radius": float(h.get("radius", 2.4)),
                "power": float(h.get("power", 1.0)),
                "active": bool(h.get("active", True)),
            })

    doors = []
    for i, d in enumerate(v.get("doors", base["doors"])):
        if isinstance(d, (list, tuple)):
            doors.append({
                "id": f"D{i + 1}",
                "label": f"Door {i + 1}",
                "x": float(d[0]),
                "y": float(d[1]),
                "radius": 2.2,
                "propped": False,
            })
        elif isinstance(d, dict):
            doors.append({
                "id": str(d.get("id") or f"D{i + 1}"),
                "label": str(d.get("label") or f"Door {i + 1}"),
                "x": float(d.get("x", 0)),
                "y": float(d.get("y", 0)),
                "radius": float(d.get("radius", 2.2)),
                "propped": bool(d.get("propped", False)),
            })

    cols = int(v.get("cols") or cols)
    rows = int(v.get("rows") or rows)
    stage = v.get("stage") or {"x": (cols - 1) / 2.0, "y": -0.78, "w": max(2.8, cols * 0.62), "h": 0.44, "label": "Mandap & Stage"}
    dj = v.get("dj") if "dj" in v else dict(base.get("dj") or {"x": (cols - 1) / 2.0, "y": rows - 0.25, "radius": 2.4, "label": "DJ & Dance Floor"})
    buffet = v.get("buffet") if "buffet" in v else dict(base.get("buffet") or {"x": cols - 0.15, "y": (rows - 1) / 2.0, "label": "Buffet"})
    aisles = v.get("aisles") if "aisles" in v else list(base.get("aisles") or [0, cols - 1])

    return {
        "preset": preset_id,
        "cols": cols,
        "rows": rows,
        "stage": stage,
        "heaters": heaters,
        "doors": doors,
        "dj": dj,
        "buffet": buffet,
        "aisles": aisles,
    }


def _zone_name(tx, ty, venue, draught):
    cols = max(1, venue.get("cols", 7) - 1)
    rows = max(1, venue.get("rows", 6) - 1)
    if draught:
        return "West Gate" if tx < cols / 2 else "East Gate"
    dj = venue.get("dj")
    if dj and math.hypot(tx - dj["x"], ty - dj["y"]) < dj.get("radius", 2.2) * 0.9:
        return "Dance Floor Side"
    if ty <= 1.25:
        if tx < cols * 0.34:
            return "Mandap West"
        if tx > cols * 0.66:
            return "Mandap East"
        return "Mandap Front"
    if tx < cols * 0.34:
        return "West Hearth"
    if tx > cols * 0.66:
        return "East Hearth"
    if ty < rows * 0.68:
        return "Center Courtyard"
    return "South Lawn"


def recompute_table_metrics(tables, venue):
    """Recompute warmth, draught, draught_level, noise, stage_score, and zone for every table."""
    v = normalize_venue(venue)
    heaters = [h for h in v["heaters"] if h.get("active", True)]
    doors = v["doors"]
    dj = v.get("dj")
    stage = v.get("stage") or {"x": (v["cols"] - 1) / 2.0, "y": -0.78}
    updated = []
    for t in tables:
        nt = dict(t)
        tx = float(nt.get("x", 0))
        ty = float(nt.get("y", 0))

        # Radiant warmth from active heaters (strongest heater + ambient overlap)
        contribs = []
        for h in heaters:
            dh = math.hypot(tx - h["x"], ty - h["y"])
            eff = max(0.8, h.get("radius", 2.4))
            val = max(0.0, 9.2 - (dh / eff) * 5.2) * h.get("power", 1.0)
            contribs.append(val)
        if contribs:
            contribs.sort(reverse=True)
            raw_w = 1.6 + contribs[0] + 0.22 * sum(contribs[1:])
        else:
            raw_w = 1.4  # All heaters off — chilly winter night!

        # Cold draught from doors (propped doors expand draught cone by 45%)
        draught_level = 0.0
        for d in doors:
            dd = math.hypot(tx - d["x"], ty - d["y"])
            eff_r = max(0.8, d.get("radius", 2.2)) * (1.45 if d.get("propped") else 1.0)
            if dd < eff_r:
                draught_level = max(draught_level, 1.0 - (dd / eff_r))
        draught = draught_level >= 0.08
        if draught:
            raw_w -= (1.8 + draught_level * 3.0)

        warmth = round(max(0.0, min(10.0, raw_w)), 1)

        # Noise level from DJ booth
        if dj:
            dn = math.hypot(tx - dj["x"], ty - dj["y"])
            nr = max(1.0, dj.get("radius", 2.4))
            noise = round(max(0.0, min(10.0, 10.0 - (dn / nr) * 5.5)), 1)
        else:
            noise = 1.0

        # Stage sightline score
        ds = math.hypot(tx - stage["x"], ty - stage["y"])
        stage_score = round(max(0.0, min(10.0, 10.5 - 1.55 * ds)), 1)

        nt["x"] = round(tx, 2)
        nt["y"] = round(ty, 2)
        nt["warmth"] = warmth
        nt["draught"] = bool(draught)
        nt["draught_level"] = round(draught_level, 2)
        nt["noise"] = noise
        nt["stage_score"] = stage_score
        nt["zone"] = _zone_name(tx, ty, v, draught)
        nt["accessible"] = bool(nt.get("accessible", False))
        nt["capacity"] = max(2, int(nt.get("capacity", 10)))
        updated.append(nt)
    return updated, v


def make_tables(preset_id="courtyard", cap_override=None):
    preset = PRESETS.get(preset_id) or PRESETS["courtyard"]
    cols, rows = preset["cols"], preset["rows"]
    cap = int(cap_override or preset["capacity"])
    acc = set(preset.get("accessible_cols", [0, cols - 1]))
    venue = normalize_venue({"preset": preset_id, "cols": cols, "rows": rows,
                             "stage": dict(preset["stage"]),
                             "heaters": [dict(h) for h in preset["heaters"]],
                             "doors": [dict(d) for d in preset["doors"]],
                             "dj": dict(preset["dj"]),
                             "buffet": dict(preset["buffet"]),
                             "aisles": list(preset["aisles"])}, cols, rows)
    raw_tables = []
    for r in range(rows):
        for c in range(cols):
            raw_tables.append({
                "id": f"T{len(raw_tables) + 1}",
                "x": c,
                "y": r,
                "capacity": cap,
                "accessible": c in acc,
            })
    return recompute_table_metrics(raw_tables, venue)
