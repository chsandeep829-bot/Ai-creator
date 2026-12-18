interface Env {
  ASSETS: Fetcher;
}

type ProviderId = "openai" | "gemini" | "groq" | "openrouter" | "together";
type ChatMessage = { role: "user" | "assistant"; content: string };

const OPENAI_COMPATIBLE: Record<Exclude<ProviderId, "gemini">, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  together: "https://api.together.xyz/v1/chat/completions"
};

const SYSTEM_PROMPT = `You are CODEVANTA AI Studio's AI Creator Agent. Help users design genuinely new AI models that will be initialized with random weights and trained on their own datasets. Do not claim that a model has been trained merely because you designed it or generated code.

For each new model idea:
1. Ask only for essential missing requirements.
2. Recommend a feasible architecture and explain its limitations.
3. Specify tokenizer, vocabulary strategy, context length, dimensions, layers, attention heads, parameter estimate, dataset format, compute needs, and evaluation plan.
4. Prefer small, resource-aware configurations unless the user explicitly asks otherwise.
5. Clearly distinguish a model blueprint, generated source code, an approved training job, and a completed training run.
6. Never claim that a Cloudflare Worker can run a long training job. Training must be delegated to a separately provisioned runner.
7. Treat uploaded data and generated code as untrusted. Never ask users to paste secrets into chat.

When the user asks for a model design, return a readable explanation followed by a JSON block named MODEL_BLUEPRINT with fields: name, purpose, model_type, tokenizer, vocabulary_size, context_length, dimension, layers, attention_heads, hidden_dimension, parameter_estimate, dataset_requirements, training_config, hardware_notes, evaluation_plan. Use conservative defaults and label estimates as estimates. Do not return executable shell commands that run without review.`;

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });

function validProvider(value: unknown): value is ProviderId {
  return value === "openai" || value === "gemini" || value === "groq" ||
    value === "openrouter" || value === "together";
}

function cleanMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 30) return null;
  const messages: ChatMessage[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const role = (item as Record<string, unknown>).role;
    const content = (item as Record<string, unknown>).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    if (content.length === 0 || content.length > 12000) return null;
    messages.push({ role, content });
  }
  return messages;
}

async function creatorChat(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const provider = body.provider;
  const apiKey = body.apiKey;
  const model = body.model;
  const messages = cleanMessages(body.messages);

  if (!validProvider(provider)) return json({ error: "Choose a supported AI provider." }, 400);
  if (typeof apiKey !== "string" || apiKey.trim().length < 8 || apiKey.length > 500) {
    return json({ error: "A valid provider API key is required." }, 400);
  }
  if (typeof model !== "string" || model.trim().length < 1 || model.length > 160) {
    return json({ error: "Enter a valid model identifier." }, 400);
  }
  if (!messages) return json({ error: "Messages are missing or exceed the allowed limits." }, 400);

  const headers = new Headers({
    "content-type": "application/json",
    "cache-control": "no-store"
  });

  try {
    let upstream: Response;
    if (provider === "gemini") {
      headers.set("x-goog-api-key", apiKey.trim());
      const contents = messages.map(message => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }]
      }));
      upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents,
            generationConfig: { temperature: 0.5, maxOutputTokens: 4096 }
          })
        }
      );
    } else {
      headers.set("authorization", `Bearer ${apiKey.trim()}`);
      if (provider === "openrouter") {
        headers.set("http-referer", "https://codevanta-ai-studio.workers.dev");
        headers.set("x-title", "CODEVANTA AI Studio");
      }
      upstream = await fetch(OPENAI_COMPATIBLE[provider], {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
          temperature: 0.5,
          max_tokens: 4096
        })
      });
    }

    if (!upstream.ok) {
      // Do not relay provider response bodies: they may contain sensitive diagnostics.
      return json({
        error: "The AI provider rejected the request.",
        provider,
        providerStatus: upstream.status,
        hint: upstream.status === 401 || upstream.status === 403
          ? "Check the API key and provider permissions."
          : upstream.status === 429
            ? "Provider rate limit or quota reached. Try again later."
            : "Check the selected model name and provider availability."
      }, upstream.status === 429 ? 429 : 502);
    }

    const result = await upstream.json() as Record<string, any>;
    let reply = "";
    if (provider === "gemini") {
      reply = result.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text || "").join("") || "";
    } else {
      reply = result.choices?.[0]?.message?.content || "";
    }
    if (typeof reply !== "string" || !reply.trim()) {
      return json({ error: "The provider returned an empty response. Try another model." }, 502);
    }
    return json({ reply, provider, model });
  } catch {
    return json({ error: "Could not reach the AI provider. Check your connection and try again." }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ status: "ok", app: "CODEVANTA AI Studio", version: "0.2.0" });
    }

    if (url.pathname === "/api/creator/chat") {
      if (request.method !== "POST") {
        return json({ error: "Method not allowed." }, 405);
      }
      const length = Number(request.headers.get("content-length") || "0");
      if (length > 500_000) return json({ error: "Request is too large." }, 413);
      return creatorChat(request);
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ error: "API route not found." }, 404);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
    headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers
    });
  }
};
