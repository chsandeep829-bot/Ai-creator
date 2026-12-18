interface Env {
  ASSETS: Fetcher;
  TRAINER_URL?: string;
  TRAINER_API_KEY?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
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

const GENERATION_PROMPT = `You are CODEVANTA AI Studio's reviewed-code generator. Generate starter source artifacts for a new model using the user's blueprint. The model must start from random initialization and must not load pretrained weights.

Return ONLY one valid JSON object with this exact shape:
{"files":[{"path":"model.py","content":"complete Python source"},{"path":"train.py","content":"complete Python source"},{"path":"README.md","content":"instructions"}]}

Requirements:
- Use Python and PyTorch for a small decoder-only Transformer, unless the blueprint explicitly specifies a different supported architecture.
- Keep generated source self-contained and compatible with the blueprint's vocabulary, context, dimensions, layers and heads.
- Do not use subprocess, os.system, eval, exec, dynamic imports, network access, credential access, or destructive file operations.
- Do not include API keys, tokens, or secrets.
- Include random initialization and a clear note that generated source must be reviewed before running.
- Never claim that the model is trained.
- Keep each path relative and limited to simple filenames. Do not generate absolute paths or parent-directory traversal.
- If the requested architecture is infeasible, return a JSON object with a files array containing a README.md that explains the limitation.`;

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

async function creatorChat(request: Request, task: "chat" | "generate" = "chat"): Promise<Response> {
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

  const systemPrompt = task === "generate" ? GENERATION_PROMPT : SYSTEM_PROMPT;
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
            systemInstruction: { parts: [{ text: systemPrompt }] },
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
          messages: [{ role: "system", content: systemPrompt }, ...messages],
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



async function providerModels(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const provider = body.provider;
  const apiKey = body.apiKey;
  if (!validProvider(provider)) return json({ error: "Choose a supported AI provider." }, 400);
  if (typeof apiKey !== "string" || apiKey.trim().length < 8 || apiKey.length > 500) {
    return json({ error: "A valid provider API key is required." }, 400);
  }
  const endpoints: Record<ProviderId, string> = {
    openai: "https://api.openai.com/v1/models",
    gemini: "https://generativelanguage.googleapis.com/v1beta/models",
    groq: "https://api.groq.com/openai/v1/models",
    openrouter: "https://openrouter.ai/api/v1/models",
    together: "https://api.together.xyz/v1/models"
  };
  try {
    const headers = new Headers({ "cache-control": "no-store" });
    if (provider === "gemini") headers.set("x-goog-api-key", apiKey.trim());
    else headers.set("authorization", "Bearer " + apiKey.trim());
    const upstream = await fetch(endpoints[provider], { method: "GET", headers });
    if (!upstream.ok) {
      return json({
        error: "Could not load this provider's model catalogue.",
        providerStatus: upstream.status,
        hint: upstream.status === 401 || upstream.status === 403
          ? "Check the API key and model-list permissions."
          : "The provider may be rate-limiting requests. You can still enter a model ID manually."
      }, upstream.status === 429 ? 429 : 502);
    }
    const result = await upstream.json() as Record<string, any>;
    const source = Array.isArray(result.models) ? result.models : Array.isArray(result.data) ? result.data : [];
    const models = source.map((item: Record<string, any>) => {
      const raw = typeof item.name === "string" ? item.name : item.id;
      const id = typeof raw === "string" ? raw.replace(/^models\//, "") : "";
      const methods = item.supportedGenerationMethods;
      const isGeminiText = provider !== "gemini" || !Array.isArray(methods) || methods.includes("generateContent");
      return { id, displayName: typeof item.displayName === "string" ? item.displayName : id, usable: isGeminiText };
    }).filter((item: {id:string;usable:boolean}) => item.id && item.usable)
      .slice(0, 300);
    if (!models.length) return json({ error: "No chat models were returned. Enter a model ID manually." }, 502);
    return json({ provider, models });
  } catch {
    return json({ error: "Could not reach the provider model catalogue. You can enter a model ID manually." }, 502);
  }
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function verifyCloudflareAccess(request: Request, env: Env): Promise<boolean> {
  const domain = env.CF_ACCESS_TEAM_DOMAIN;
  const audience = env.CF_ACCESS_AUD;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!domain || !audience || !token) return false;
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(domain)) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as Record<string, unknown>;
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as Record<string, unknown>;
    if (header.alg !== "RS256" || typeof header.kid !== "string") return false;
    const issuer = "https://" + domain;
    const aud = claims.aud;
    const audOk = typeof aud === "string" ? aud === audience : Array.isArray(aud) && aud.includes(audience);
    if (claims.iss !== issuer || !audOk || typeof claims.exp !== "number" || claims.exp <= Date.now() / 1000) return false;
    const jwksResponse = await fetch(issuer + "/cdn-cgi/access/certs");
    if (!jwksResponse.ok) return false;
    const jwks = await jwksResponse.json() as { keys?: JsonWebKey[] };
    const jwk = jwks.keys?.find(key => (key as JsonWebKey & { kid?: string }).kid === header.kid);
    if (!jwk) return false;
    const publicKey = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    return await crypto.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      publicKey,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
  } catch {
    return false;
  }
}

async function trainingProxy(request: Request, env: Env, jobId?: string): Promise<Response> {
  if (!(await verifyCloudflareAccess(request, env))) {
    return json({ error: "Training access requires an authenticated Cloudflare Access session." }, 401);
  }
  if (!env.TRAINER_URL || !env.TRAINER_API_KEY) {
    return json({ error: "Training runner is not configured yet. Configure TRAINER_URL and TRAINER_API_KEY after deploying the Python runner." }, 503);
  }
  const base = env.TRAINER_URL.replace(/\/+$/, "");
  const headers = new Headers({
    "authorization": "Bearer " + env.TRAINER_API_KEY,
    "content-type": "application/json"
  });
  try {
    if (jobId) {
      const upstream = await fetch(base + "/jobs/" + encodeURIComponent(jobId), { method: "GET", headers });
      const data = await upstream.json();
      return json(data, upstream.status);
    }
    let body: Record<string, any>;
    try {
      body = await request.json() as Record<string, any>;
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }
    if (body.approved !== true) return json({ error: "Explicit approval is required before training." }, 400);
    if (typeof body.datasetText !== "string" || body.datasetText.length < 128 || body.datasetText.length > 1_500_000) {
      return json({ error: "Upload a text dataset between 128 and 1,500,000 characters." }, 400);
    }
    const source = body.model && typeof body.model === "object" ? body.model : {};
    const training = body.training && typeof body.training === "object" ? body.training : {};
    const model = {
      dimension: Number(source.dimension) || 64,
      layers: Number(source.layers) || 2,
      attention_heads: Number(source.attention_heads) || 4,
      context_length: Number(source.context_length) || 64
    };
    const config = {
      epochs: Number(training.epochs) || 2,
      batch_size: Number(training.batch_size) || 8,
      learning_rate: Number(training.learning_rate) || 0.0003
    };
    const upstream = await fetch(base + "/jobs", {
      method: "POST",
      headers,
      body: JSON.stringify({
        approved: true,
        dataset_text: body.datasetText,
        model,
        training: config
      })
    });
    const data = await upstream.json();
    return json(data, upstream.status);
  } catch {
    return json({ error: "Could not contact the configured training runner." }, 502);
  }
}

async function trainingDownloadProxy(request: Request, env: Env, jobId: string): Promise<Response> {
  if (!(await verifyCloudflareAccess(request, env))) return json({ error: "Checkpoint download requires an authenticated Cloudflare Access session." }, 401);
  if (!env.TRAINER_URL || !env.TRAINER_API_KEY) return json({ error: "Training runner is not configured." }, 503);
  try {
    const base = env.TRAINER_URL.replace(/\/+$/, "");
    const upstream = await fetch(base + "/jobs/" + encodeURIComponent(jobId) + "/checkpoint", {
      method: "GET",
      headers: { "authorization": "Bearer " + env.TRAINER_API_KEY }
    });
    if (!upstream.ok) {
      let data: unknown = { error: "Checkpoint download failed." };
      try { data = await upstream.json(); } catch { /* keep generic error */ }
      return json(data, upstream.status);
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": "attachment; filename=\"codevanta-" + jobId + ".pt\"",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff"
      }
    });
  } catch { return json({ error: "Could not contact the configured training runner." }, 502); }
}
async function trainingGenerateProxy(request: Request, env: Env, jobId: string): Promise<Response> {
  if (!(await verifyCloudflareAccess(request, env))) return json({ error: "Model inference requires an authenticated Cloudflare Access session." }, 401);
  if (!env.TRAINER_URL || !env.TRAINER_API_KEY) return json({ error: "Training runner is not configured." }, 503);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const prompt = body.prompt;
  const maxNewTokens = Number(body.maxNewTokens) || 100;
  const temperature = Number(body.temperature) || 0.8;
  if (typeof prompt !== "string" || prompt.length < 1 || prompt.length > 2000) return json({ error: "Prompt must contain between 1 and 2,000 characters." }, 400);
  if (!Number.isInteger(maxNewTokens) || maxNewTokens < 1 || maxNewTokens > 512) return json({ error: "maxNewTokens must be between 1 and 512." }, 400);
  if (!Number.isFinite(temperature) || temperature <= 0.05 || temperature > 2) return json({ error: "Temperature must be greater than 0.05 and at most 2." }, 400);
  try {
    const base = env.TRAINER_URL.replace(/\/+$/, "");
    const upstream = await fetch(base + "/jobs/" + encodeURIComponent(jobId) + "/generate", {
      method: "POST",
      headers: { "authorization": "Bearer " + env.TRAINER_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ prompt, max_new_tokens: maxNewTokens, temperature })
    });
    const data = await upstream.json();
    return json(data, upstream.status);
  } catch { return json({ error: "Could not contact the configured training runner." }, 502); }
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ status: "ok", app: "CODEVANTA AI Studio", version: "0.2.0" });
    }

    if (url.pathname === "/api/provider/models") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
      return providerModels(request);
    }

    if (url.pathname === "/api/creator/chat") {
      if (request.method !== "POST") {
        return json({ error: "Method not allowed." }, 405);
      }
      const length = Number(request.headers.get("content-length") || "0");
      if (length > 500_000) return json({ error: "Request is too large." }, 413);
      return creatorChat(request);
    }

    if (url.pathname === "/api/creator/generate") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
      const length = Number(request.headers.get("content-length") || "0");
      if (length > 500_000) return json({ error: "Request is too large." }, 413);
      return creatorChat(request, "generate");
    }

    if (url.pathname === "/api/training/jobs" && request.method === "POST") {
      return trainingProxy(request, env);
    }

    const checkpointMatch = url.pathname.match(/^\/api\/training\/jobs\/([0-9a-f-]{36})\/checkpoint$/i);
    if (checkpointMatch && request.method === "GET") {
      return trainingDownloadProxy(request, env, checkpointMatch[1]);
    }
    const generateMatch = url.pathname.match(/^\/api\/training\/jobs\/([0-9a-f-]{36})\/generate$/i);
    if (generateMatch && request.method === "POST") {
      return trainingGenerateProxy(request, env, generateMatch[1]);
    }
    const jobMatch = url.pathname.match(/^\/api\/training\/jobs\/([0-9a-f-]{36})$/i);
    if (jobMatch && request.method === "GET") {
      return trainingProxy(request, env, jobMatch[1]);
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
