"""DynamoDB persistence with lightweight META index and versioned plan history."""
import json
import os
import time
import boto3
from boto3.dynamodb.conditions import Key

_table = None


def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
    return _table


def _sync_meta(eid, ev, plan=None):
    now = int(time.time())
    existing = table().get_item(Key={"pk": "META", "sk": f"EVENT#{eid}"}).get("Item") or {}
    item = {
        "pk": "META",
        "sk": f"EVENT#{eid}",
        "id": eid,
        "name": ev.get("name", "Winter Wedding"),
        "date": ev.get("date", ""),
        "preset": (ev.get("venue") or {}).get("preset") or ev.get("preset") or "courtyard",
        "guestCount": len(ev.get("guests") or []),
        "tableCount": len(ev.get("tables") or []),
        "updated": now,
        "lastVersion": int(existing.get("lastVersion", 0)),
        "hardViolations": int(existing.get("hardViolations", -1)),
        "elderAvgWarmth": str(existing.get("elderAvgWarmth", "")),
    }
    if plan:
        st = plan.get("stats") or {}
        item["lastVersion"] = int(plan.get("version", item["lastVersion"]))
        item["hardViolations"] = int(st.get("hardViolations", 0))
        item["elderAvgWarmth"] = str(st.get("elderAvgWarmth", 0))
    table().put_item(Item=item)


def list_events():
    r = table().query(KeyConditionExpression=Key("pk").eq("META"))
    items = r.get("Items") or []
    out = []
    for it in items:
        out.append({
            "id": it.get("id"),
            "name": it.get("name"),
            "date": it.get("date", ""),
            "preset": it.get("preset", "courtyard"),
            "guestCount": int(it.get("guestCount", 0)),
            "tableCount": int(it.get("tableCount", 0)),
            "updated": int(it.get("updated", 0)),
            "lastVersion": int(it.get("lastVersion", 0)),
            "hardViolations": int(it.get("hardViolations", -1)),
            "elderAvgWarmth": float(it["elderAvgWarmth"]) if it.get("elderAvgWarmth") not in ("", None) else None,
        })
    out.sort(key=lambda x: -x["updated"])
    return out


def get_event(eid):
    if not eid:
        return None
    r = table().get_item(Key={"pk": f"EVENT#{eid}", "sk": "EVENT"}).get("Item")
    return json.loads(r["data"]) if r else None


def put_event(eid, ev):
    table().put_item(Item={
        "pk": f"EVENT#{eid}",
        "sk": "EVENT",
        "data": json.dumps(ev),
        "updated": int(time.time()),
    })
    _sync_meta(eid, ev)


def ensure_meta(eid, ev, plan=None):
    """Ensure legacy events created before META index appear in event list."""
    existing = table().get_item(Key={"pk": "META", "sk": f"EVENT#{eid}"}).get("Item")
    if not existing:
        _sync_meta(eid, ev, plan=plan)


def get_plan(eid):
    r = table().get_item(Key={"pk": f"EVENT#{eid}", "sk": "PLAN#LATEST"}).get("Item")
    return json.loads(r["data"]) if r else None


def get_plan_version(eid, version):
    r = table().get_item(Key={"pk": f"EVENT#{eid}", "sk": f"PLAN#{int(version):05d}"}).get("Item")
    return json.loads(r["data"]) if r else None


def list_plans(eid, limit=30):
    r = table().query(
        KeyConditionExpression=Key("pk").eq(f"EVENT#{eid}") & Key("sk").begins_with("PLAN#"),
        ScanIndexForward=False,
    )
    out = []
    for it in r.get("Items") or []:
        if it["sk"] == "PLAN#LATEST":
            continue
        if it.get("meta"):
            out.append(json.loads(it["meta"]))
        else:
            # Backward compatibility for plans saved before meta summary field
            p = json.loads(it["data"])
            st = p.get("stats") or {}
            out.append({
                "version": int(p.get("version", 0)),
                "mode": p.get("mode", "full"),
                "trigger": p.get("trigger", p.get("mode", "solve")),
                "createdAt": int(p.get("createdAt", 0)),
                "hardViolations": int(st.get("hardViolations", 0)),
                "elderAvgWarmth": st.get("elderAvgWarmth", 0),
                "avgWarmth": st.get("avgWarmth", 0),
                "moved": int(st.get("moved", len(p.get("moved") or []))),
                "friendsApart": int(st.get("friendsApart", 0)),
                "familiesSplit": int(st.get("familiesSplit", 0)),
                "strategy": st.get("strategy", "balanced"),
                "attempts": len(p.get("trace") or []) or 1,
            })
        if len(out) >= limit:
            break
    out.sort(key=lambda x: -x["version"])
    return out


def put_plan(eid, plan, ev=None):
    prev = get_plan(eid)
    version = int((prev or {}).get("version", 0)) + 1
    plan["version"] = version
    plan["createdAt"] = int(time.time())
    st = plan.get("stats") or {}
    meta = {
        "version": version,
        "mode": plan.get("mode", "full"),
        "trigger": plan.get("trigger", plan.get("mode", "solve")),
        "createdAt": plan["createdAt"],
        "hardViolations": int(st.get("hardViolations", 0)),
        "elderAvgWarmth": st.get("elderAvgWarmth", 0),
        "avgWarmth": st.get("avgWarmth", 0),
        "moved": int(st.get("moved", len(plan.get("moved") or []))),
        "friendsApart": int(st.get("friendsApart", 0)),
        "familiesSplit": int(st.get("familiesSplit", 0)),
        "strategy": st.get("strategy", "balanced"),
        "attempts": len(plan.get("trace") or []) or 1,
    }
    blob = json.dumps(plan)
    meta_blob = json.dumps(meta)
    table().put_item(Item={"pk": f"EVENT#{eid}", "sk": "PLAN#LATEST", "data": blob, "meta": meta_blob})
    table().put_item(Item={"pk": f"EVENT#{eid}", "sk": f"PLAN#{version:05d}", "data": blob, "meta": meta_blob})
    if ev is None:
        ev = get_event(eid)
    if ev:
        _sync_meta(eid, ev, plan=plan)
    return version


def delete_event(eid):
    r = table().query(KeyConditionExpression=Key("pk").eq(f"EVENT#{eid}"))
    with table().batch_writer() as batch:
        for it in r.get("Items") or []:
            batch.delete_item(Key={"pk": it["pk"], "sk": it["sk"]})
        batch.delete_item(Key={"pk": "META", "sk": f"EVENT#{eid}"})
