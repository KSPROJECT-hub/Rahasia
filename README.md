# Claude 3D Studio MCP

Cloudflare Worker MCP gateway for a 3D Studio application.

## What this package does

- Exposes 25 Studio tools plus `studio_health` over Streamable HTTP at `/mcp`.
- Forwards validated MCP tool calls to your Studio backend at `POST /api/mcp/execute`.
- Keeps the Studio API token in a Cloudflare Worker secret, never in browser code.

## Important integration contract

Your Studio backend must implement:

`POST /api/mcp/execute`

Headers:
- `Authorization: Bearer <STUDIO_API_TOKEN>`
- `Content-Type: application/json`

Body:
```json
{
  "tool": "create_object",
  "arguments": {
    "projectId": "project-123",
    "name": "Sphere",
    "data": { "primitive": "sphere" }
  }
}
```

The backend must authenticate the bearer token, validate each tool name and its arguments, enforce project ownership, and execute the operation in the actual editor/scene engine. Return JSON, for example:

```json
{
  "ok": true,
  "tool": "create_object",
  "projectId": "project-123",
  "objectId": "object-456",
  "message": "Object created"
}
```

The Worker is only a gateway. It cannot manipulate a browser-only scene unless the Studio app provides a backend or a secure command queue that the editor consumes.

## Install and deploy

1. Connect the Git repository to Cloudflare Workers.
2. Set `STUDIO_API_URL` in Worker Variables to your backend origin, e.g. `https://studio-api.example.com`.
3. Add the secret:
   ```bash
   npx wrangler secret put STUDIO_API_TOKEN
   ```
4. Install and deploy:
   ```bash
   npm install
   npm run deploy
   ```
5. MCP endpoint:
   `https://<worker-name>.<account>.workers.dev/mcp`
6. Health endpoint:
   `https://<worker-name>.<account>.workers.dev/health`

## Security before connecting Claude

The starter `remote-mcp-server-authless` template is public: anyone who discovers its `/mcp` endpoint can call exposed tools. The backend token protects the Studio API from being exposed in the browser, but it does **not** authenticate MCP callers.

For production, put the MCP endpoint behind OAuth 2.1 using Cloudflare's Workers OAuth Provider / OAuth Resource Server flow, or another MCP-compatible identity layer. Give the connected user only the scopes they need. Do not expose destructive actions to an unauthenticated endpoint.

Recommended scopes:
- `studio:read` — list/read projects, scenes, assets, render status.
- `studio:write` — create/edit objects, materials, lighting, imports.
- `studio:export` — export assets and projects.
- `studio:admin` — delete projects/assets and other destructive actions.

The backend should also require explicit confirmation for `delete_project`, `delete_object`, and overwrite operations; keep an audit log and implement undo/versioning.

## Tool names

Project: `list_projects`, `get_project`, `create_project`, `save_project`, `delete_project`

Scene: `get_scene`, `create_object`, `edit_object`, `delete_object`, `duplicate_object`, `transform_object`

Modeling: `set_geometry`, `set_material`, `set_texture`, `set_modifier`, `set_lighting`

Assets: `import_model`, `export_model`, `export_project`, `get_asset`

Render: `render_preview`, `render_image`, `get_render_status`, `get_render_result`, `undo_action`

Also: `studio_health`.

## Current limitation

The included Worker is a working MCP gateway scaffold, not a complete 3D editor backend. The backend adapter `/api/mcp/execute` must be implemented against your actual Studio source code and rendering engine. The exact adapter depends on the framework and scene library used by your GitHub project.
