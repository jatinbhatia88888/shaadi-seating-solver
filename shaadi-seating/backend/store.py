import json, os, time
import boto3

_table = None

def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
    return _table

def get_event(eid):
    r = table().get_item(Key={"pk": f"EVENT#{eid}", "sk": "EVENT"}).get("Item")
    return json.loads(r["data"]) if r else None

def put_event(eid, ev):
    table().put_item(Item={"pk": f"EVENT#{eid}", "sk": "EVENT", "data": json.dumps(ev), "updated": int(time.time())})

def get_plan(eid):
    r = table().get_item(Key={"pk": f"EVENT#{eid}", "sk": "PLAN#LATEST"}).get("Item")
    return json.loads(r["data"]) if r else None

def put_plan(eid, plan):
    prev = get_plan(eid)
    version = (prev or {}).get("version", 0) + 1
    plan["version"] = version
    blob = json.dumps(plan)
    table().put_item(Item={"pk": f"EVENT#{eid}", "sk": "PLAN#LATEST", "data": blob})
    table().put_item(Item={"pk": f"EVENT#{eid}", "sk": f"PLAN#{version:05d}", "data": blob})
    return version
