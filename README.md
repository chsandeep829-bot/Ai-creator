# CODEVANTA AI Studio

A black-and-gold AI creation studio for designing new models through conversation, preparing datasets, and managing from-scratch training workflows.

## Current implementation

- Cloudflare Worker API gateway and static web application.
- Responsive web interface with dark and light black/gold themes.
- Creator chat adapters for OpenAI, Google Gemini, Groq, OpenRouter, and Together AI.
- Provider API keys are entered by the user and held in browser session storage; they are sent only to this Worker for the requested provider call and are not written to D1, R2, or browser local storage.
- Local project drafts and chat history in the browser.
- Training approval workflow UI and a database schema foundation.

## Important training boundary

Cloudflare Workers handle application/API requests; they are not a long-running Python model-training host. The training execution adapter must connect to a separately provisioned compute runner. No training is represented as complete until a real runner reports completion. Model weights must be randomly initialized by that runner for a from-scratch run.

## Run locally

Requirements: Node.js 20+.

```bash
npm install
npm run dev
```

## Deploy

Connect this GitHub repository to Cloudflare Workers Builds, or deploy with Wrangler:

```bash
npm install
npx wrangler login
npm run deploy
```

## Provider setup

Open **Settings → AI Provider**, select a provider, enter its API key and model name, then save for this browser session. The key is not stored server-side by this app.

Supported providers: OpenAI, Google Gemini, Groq, OpenRouter, and Together AI. Provider accounts and API usage may incur charges.

## Cloudflare resources

The initial app can serve the UI and Creator API without a database. To persist projects and datasets across devices, create D1 and R2 resources, then add their binding IDs to `wrangler.jsonc`. The SQL starting point is in `database/schema.sql`.

## Security

Never commit API keys, `.dev.vars`, or `.env` files. Treat AI-generated code and model blueprints as untrusted artifacts and review them before execution. Do not expose a training runner publicly without authentication, authorization, quotas, and resource limits.

## License

MIT. See `LICENSE`.
