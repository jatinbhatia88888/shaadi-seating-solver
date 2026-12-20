# Shaadi Seating Solver

A winter wedding seating planner and constraint solver built on **AWS Amplify, API Gateway HTTP API, Lambda, Step Functions Express, DynamoDB, and S3**.

Seats up to 500 guests across customizable venue layouts — keeping grandparents warm and out of draughts, reserving step-free wheelchair bays (2 seat-equivalents), separating feuding relatives, keeping families & friend groups together, balancing Jain/Veg/Non-Veg catering tables, and repairing the plan with minimal disruption when late RSVPs or winter heater outages hit.

## Architecture

```
React (Vite on AWS Amplify)
  -> API Gateway HTTP API (/$default proxy route)
  -> ApiFunction (Python 3.12 Lambda)
  -> Step Functions Express workflow:
       AnalyzeEvent -> SolvePlan -> ValidateConstraints
         -> (if broken rules & feasible: EscalateStrategy -> SolvePlan)
         -> BuildInsights -> PersistPlan
  -> WorkerFunction (Incremental Simulated Annealing + LNS repair)
  -> DynamoDB (multi-event META index + versioned plan history)
  -> S3 (presigned CSV downloads for seating & catering manifests)
```

## Key Features

- **Interactive Courtyard Floor Plan** — Drag tables, heaters, doors, DJ booth, and buffet directly on the floor plan; watch table warmth, draught zones, and acoustic levels recalculate live. Switch overlays between **Warmth**, **Occupancy**, **Dietary Mix**, **Family Side**, and **Rule Alerts**.
- **Multi-Strategy Step Functions Pipeline** — Live visualizer showing every workflow state (`AnalyzeEvent` → `SolvePlan` → `ValidateConstraints` → `EscalateStrategy` → `BuildInsights` → `PersistPlan`), retry attempts, strategy escalation (`balanced` → `feasibility-first` → `conflict-heavy`), and Simulated Annealing convergence curve.
- **Minimal-Move Repair & Move-Diff Arcs** — Seat late-RSVP families or add new rules while moving as few already-seated guests as possible, with curved SVG arrows showing `T4 → T12` movements.
- **Live Stress-Test Scenarios** — One-click *Heater Outage*, *Propped-Open Door*, *RSVP Surge (+11 guests, 1 wheelchair)*, and *Surprise Uncle Feud* demos.
- **Pinning & Manual Editing** — Lock VIPs or elders to specific tables, click-to-move/swap guests manually, adjust solver objective weights live, and inspect plain-English *"Why this seat?"* explanations.
- **Full Guest, Rule & Event Management** — Create multiple custom weddings (4 venue presets: Grand Courtyard, Heritage Palace Hall, Garden Marquee, Intimate Haveli), bulk CSV import/export, add/edit/delete guests, manage both *Keep Apart* and *Keep Together* rules.
- **Version History & Rollback** — Compare any two saved versions side-by-side and roll back in one click.
- **Print & Gate Check-In** — Table-by-table catering manifest (`Veg`, `Jain`, `Non-Veg`, `Vegan`, `Kids`, `Elders`, `Wheelchair Bays`), printable A–Z Escort Board & Table Tent Cards, and a live volunteer Gate Check-In desk.

## Deploy (AWS CloudShell)

```bash
git pull && chmod +x deploy.sh && DEPLOY_AMPLIFY=1 ./deploy.sh
```

Or deploy backend + build `frontend/dist` only:

```bash
./deploy.sh
```

## Environment Variables

- `STACK_NAME` (default: `shaadi-seating-solver`)
- `AMPLIFY_APP_NAME` (default: `shaadi-seating`)
- `AMPLIFY_BRANCH` (default: `main`)
- `DEPLOY_AMPLIFY` (`1` to publish `frontend/dist` to Amplify)

## Local Development

```bash
cd frontend
npm install
VITE_API_URL=https://your-api-url.execute-api.region.amazonaws.com npm run dev
```
