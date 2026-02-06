# AgentFlow

AgentFlow is a full-stack demo of an AI agent that can route user requests to real tools,
execute them, and persist results.

## Features
- Chat UI + tickets panel
- Agent routing with slot-filling
- Real weather lookup (Open-Meteo)
- Ticket creation + persistence (SQLite)
- API key auth
- Workflow runner + webhook endpoint (Botpress-style)

## Requirements
- Node 20 LTS recommended (better-sqlite3 prebuilds)
- npm

If you’re on Node 22, `better-sqlite3` may require building from source.

## Setup

### Backend
```bash
cd backend
npm install
npm run dev
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Open the frontend URL (usually `http://localhost:5173`).

## Auth
Set your API key in `backend/.env`:

```env
AGENTFLOW_API_KEY=dev-local-key
```

Enter the same key in the UI header field.

## Usage
Examples:
- Weather: `weather in Paris`
- Ticket: `create ticket title=Login broken; description=OAuth fails on Safari`

## Endpoints
- `GET /health`
- `POST /api/agent`
- `GET /api/tickets`
- `GET /api/conversations/:id`
- `POST /api/webhooks/onboarding-demo`

## Workflow Test
```bash
curl -X POST http://localhost:3001/api/webhooks/onboarding-demo \
  -H "x-api-key: dev-local-key"
```

## Troubleshooting
- **401 Unauthorized**: delete `backend/data/agentflow.db` if the DB has a different key.
- **better-sqlite3 binding error**: use Node 20 or rebuild from source.
