import csv, io, json, os, time, uuid
import boto3
from botocore.config import Config
import demo, store

sfn = boto3.client("stepfunctions")
s3 = boto3.client("s3", config=Config(signature_version="s3v4"))

def resp(code, body):
    return {"statusCode": code, "headers": {"Content-Type": "application/json"}, "body": json.dumps(body)}

def run_workflow(eid, mode):
    r = sfn.start_sync_execution(stateMachineArn=os.environ["STATE_MACHINE_ARN"],
                                 input=json.dumps({"eventId": eid, "mode": mode, "attempt": 0}))
    if r["status"] != "SUCCEEDED":
        raise RuntimeError(r.get("cause") or r.get("error") or r["status"])
    return json.loads(r["output"])["plan"]

def handler(event, ctx=None):
    rk = event["routeKey"]; eid = (event.get("pathParameters") or {}).get("id")
    body = json.loads(event.get("body") or "{}")
    try:
        if rk == "POST /events":
            ev = demo.make_event()
            store.put_event(ev["id"], ev)
            return resp(200, {"event": ev})
        ev = store.get_event(eid)
        if not ev: return resp(404, {"error": "Event not found"})
        if rk == "GET /events/{id}":
            return resp(200, {"event": ev, "plan": store.get_plan(eid)})
        if rk == "PUT /events/{id}":
            for k in ("name", "separate", "together", "guests", "tables"):
                if k in body: ev[k] = body[k]
            store.put_event(eid, ev)
            return resp(200, {"event": ev})
        if rk == "POST /events/{id}/solve":
            plan = run_workflow(eid, "repair" if body.get("mode") == "repair" else "full")
            return resp(200, {"event": ev, "plan": plan})
        if rk == "POST /events/{id}/rsvp":
            pid = "p" + uuid.uuid4().hex[:6]; sur = (body.get("surname") or "Guest").strip()
            new = []
            for n, age in (("adults", "adult"), ("children", "child"), ("elders", "elder")):
                for i in range(int(body.get(n, 0))):
                    new.append(demo.new_guest(f"{sur} {age.title()} {len(new)+1}", age, pid))
            if body.get("wheelchair") and new:
                next((g for g in new if g["age_group"] == "elder"), new[0])["wheelchair"] = True
            if not new: return resp(400, {"error": "Add at least one guest"})
            ev["guests"] += new; store.put_event(eid, ev)
            plan = run_workflow(eid, "repair")
            return resp(200, {"event": ev, "plan": plan, "added": [g["id"] for g in new]})
        if rk == "GET /events/{id}/export":
            plan = store.get_plan(eid)
            if not plan: return resp(400, {"error": "Solve the plan first"})
            tabs = {t["id"]: t for t in ev["tables"]}
            out = io.StringIO(); w = csv.writer(out)
            w.writerow(["Table", "Guest", "Group", "Elder", "Wheelchair", "Child", "Table warmth"])
            for g in sorted(ev["guests"], key=lambda g: (int((plan["assignments"].get(g["id"]) or "T999")[1:]), g["name"])):
                t = plan["assignments"].get(g["id"])
                w.writerow([t or "UNSEATED", g["name"], g.get("party"), g["age_group"] == "elder",
                            bool(g.get("wheelchair")), g["age_group"] == "child", tabs[t]["warmth"] if t else ""])
            key = f"exports/{eid}/seating-{int(time.time())}.csv"
            s3.put_object(Bucket=os.environ["BUCKET_NAME"], Key=key, Body=out.getvalue().encode(), ContentType="text/csv")
            url = s3.generate_presigned_url("get_object", ExpiresIn=900, Params={
                "Bucket": os.environ["BUCKET_NAME"], "Key": key,
                "ResponseContentDisposition": 'attachment; filename="seating-plan.csv"'})
            return resp(200, {"url": url})
        return resp(404, {"error": "Unknown route"})
    except Exception as e:  # surface the reason to the UI
        return resp(500, {"error": str(e)})
