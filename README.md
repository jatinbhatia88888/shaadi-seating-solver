# Shaadi Seating Solver

Seats 400 guests at a winter wedding. Elders stay out of draughts and get the warmest tables, wheelchair users get step-free tables with room for the chair, and feuding relatives never share a table. A late RSVP repairs the plan while moving as few existing guests as possible.

**Architecture:** React (Vite, Amplify-ready) -> API Gateway HTTP API -> Lambda -> Step Functions Express workflow (Solve -> Validate -> Reseed/Retry -> Persist) -> Lambda solver (greedy + simulated annealing) -> DynamoDB. CSV export goes to S3 with a presigned URL.

**Deploy (CloudShell):** `git pull && ./deploy.sh`  (add `DEPLOY_AMPLIFY=1` to host the UI on Amplify)

**API:** `POST /events` · `GET|PUT /events/{id}` · `POST /events/{id}/solve` (`{"mode":"full"|"repair"}`) · `POST /events/{id}/rsvp` · `GET /events/{id}/export`
