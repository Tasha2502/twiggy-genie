import { Router } from "express";
import { stepCountIs, streamText } from "ai";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { createAgentModel, hasLlmCredentials } from "../agent/llm.js";
import { getUserPreferenceMemory } from "../agent/memory.js";
import { buildGenieSystemPrompt } from "../agent/prompt.js";
import { createAuthenticatedMcpToolset } from "../agent/mcpTools.js";

export const chatRouter = Router();

const ChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

const ChatRequestSchema = z.union([
  z.object({
    messages: z.array(ChatMessageSchema).min(1),
  }),
  z.object({
    message: z.string().min(1),
    history: z.array(ChatMessageSchema).optional(),
  }),
]);

chatRouter.post("/", requireAuth, async (req, res) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid chat payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  if (!hasLlmCredentials()) {
    res.status(503).json({
      error:
        "LLM credentials not configured. Set GEMINI_API_KEY (or LLM_API_KEY) on the server.",
    });
    return;
  }

  const user = req.user!;
  const authHeader = req.headers.authorization ?? "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : user.apiToken;

  const messages =
    "messages" in parsed.data
      ? parsed.data.messages
      : [...(parsed.data.history ?? []), { role: "user" as const, content: parsed.data.message }];

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const sendEvent = (eventType: string, payload: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${eventType}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const port = Number(process.env.PORT ?? 4000);
  const mcpUrl = process.env.INTERNAL_MCP_URL ?? `http://127.0.0.1:${port}/mcp`;

  let toolset: Awaited<ReturnType<typeof createAuthenticatedMcpToolset>> | null =
    null;

  try {
    const [memory, connectedToolset] = await Promise.all([
      getUserPreferenceMemory(user.id),
      createAuthenticatedMcpToolset({
        mcpUrl,
        bearerToken,
        onTrace: (trace) => {
          sendEvent(trace.type, trace);
        },
      }),
    ]);

    toolset = connectedToolset;
    const systemPrompt = buildGenieSystemPrompt(user, memory);
    const model = createAgentModel();

    let streamError: string | null = null;
    const result = streamText({
      model,
      system: systemPrompt,
      messages,
      tools: toolset.tools,
      stopWhen: stepCountIs(8),
      onError: ({ error }) => {
        streamError =
          error instanceof Error ? error.message : String(error);
      },
    });

    let fullText = "";
    for await (const delta of result.textStream) {
      fullText += delta;
      sendEvent("text_delta", { type: "text_delta", delta });
    }

    if (streamError) {
      sendEvent("error", { type: "error", message: streamError });
    } else {
      sendEvent("done", { type: "done", text: fullText });
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process chat request";
    sendEvent("error", { type: "error", message });
  } finally {
    if (toolset) {
      await toolset.close().catch(() => {});
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
});
