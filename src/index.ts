import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

interface Env {
  STUDIO_API_URL: string;
  STUDIO_API_TOKEN: string;
}

const id = z.string().min(1).max(160);
const commonShape = {
  projectId: id.optional(),
  objectId: id.optional(),
  name: z.string().min(1).max(160).optional(),
  prompt: z.string().max(12000).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
  format: z.enum(["glb", "gltf", "obj", "fbx", "stl"]).optional(),
  assetUrl: z.string().url().optional(),
  width: z.number().int().min(16).max(8192).optional(),
  height: z.number().int().min(16).max(8192).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  versionId: id.optional(),
  renderId: id.optional()
};

const tools = [
  ["list_projects", "List available Studio projects."],
  ["get_project", "Read project metadata and settings."],
  ["create_project", "Create a new empty Studio project."],
  ["save_project", "Save the current project."],
  ["delete_project", "Delete a project. Backend must require explicit confirmation."],
  ["get_scene", "Read scene hierarchy, objects, transforms, and active camera."],
  ["create_object", "Create a 3D object from a supported primitive or backend-supported asset."],
  ["edit_object", "Edit object properties and metadata."],
  ["delete_object", "Delete an object. Backend must require explicit confirmation."],
  ["duplicate_object", "Duplicate an existing scene object."],
  ["transform_object", "Set object position, rotation, and scale."],
  ["set_geometry", "Change geometry parameters or mesh data using backend-supported operations."],
  ["set_material", "Create or update an object's material."],
  ["set_texture", "Assign or update a texture from an allowed asset URL."],
  ["set_modifier", "Add, update, or remove a supported geometry modifier."],
  ["set_lighting", "Configure scene lights and environment lighting."],
  ["import_model", "Import a model from an allowed URL or uploaded asset reference."],
  ["export_model", "Export a selected model in a supported format."],
  ["export_project", "Export the complete project in a supported format."],
  ["get_asset", "Retrieve metadata for a Studio asset."],
  ["render_preview", "Start a low-cost scene preview render."],
  ["render_image", "Start a full render with bounded output dimensions."],
  ["get_render_status", "Check the status of a render job."],
  ["get_render_result", "Retrieve the result metadata or download URL for a completed render."],
  ["undo_action", "Undo the most recent reversible Studio action."]
] as const;

function createServer() {
  const server = new McpServer({
    name: "claude-3d-studio-mcp",
    version: "1.0.0"
  });

  for (const [toolName, description] of tools) {
    server.registerTool(
      toolName,
      {
        description,
        inputSchema: commonShape
      },
      async (args) => {
        const result = await callStudio(toolName, args);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }]
        };
      }
    );
  }

  server.registerTool(
    "studio_health",
    { description: "Check whether the connected 3D Studio backend is reachable." },
    async () => {
      const result = await callStudio("health", {});
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  return server;
}

async function callStudio(tool: string, args: Record<string, unknown>) {
  const runtimeEnv = env as unknown as Env;
  if (!runtimeEnv.STUDIO_API_URL || !runtimeEnv.STUDIO_API_TOKEN) {
    throw new Error("Studio backend is not configured. Set STUDIO_API_URL and STUDIO_API_TOKEN.");
  }

  const base = new URL(runtimeEnv.STUDIO_API_URL);
  if (base.protocol !== "https:" && base.hostname !== "localhost") {
    throw new Error("STUDIO_API_URL must use HTTPS (except localhost during development).");
  }

  const response = await fetch(new URL("/api/mcp/execute", base), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": `Bearer ${runtimeEnv.STUDIO_API_TOKEN}`
    },
    body: JSON.stringify({ tool, arguments: args })
  });

  const raw = await response.text();
  let payload: unknown;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = { raw };
  }

  if (!response.ok) {
    throw new Error(`Studio backend returned ${response.status}: ${JSON.stringify(payload)}`);
  }
  return payload;
}

const handler = createMcpHandler(createServer);

export default {
  fetch(request: Request, workerEnv: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({
        ok: true,
        service: "claude-3d-studio-mcp",
        mcp: "/mcp"
      });
    }

    if (url.pathname !== "/mcp") {
      return new Response("Not found", { status: 404 });
    }

    return handler(request, workerEnv, ctx);
  }
};
