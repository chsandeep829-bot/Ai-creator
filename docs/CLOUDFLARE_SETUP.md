# Cloudflare deployment and training setup

## 1. Deploy the web app and API

1. Open the Cloudflare dashboard and select **Workers & Pages**.
2. Create a Worker from the GitHub repository `chsandeep829-bot/Ai-creator`, or use the Wrangler deployment command in the root README.
3. Set the build/deploy command to `npm install && npm run deploy` if using a GitHub-connected build.
4. Confirm that the Worker is named `codevanta-ai-studio`.
5. Open the deployed URL. The app should show **Application API online**.

The Worker serves the static PWA from `public/` and handles API requests under `/api/*`.

## 2. Configure Creator AI providers

Users configure their own provider and API key from **Settings** inside the app. The supported providers are OpenAI, Gemini, Groq, OpenRouter and Together AI.

Keys are held in browser `sessionStorage`, included only in the request to the CODEVANTA Worker, and forwarded to the selected provider. They are not stored in D1, R2, or localStorage. Provider calls may incur charges.

## 3. Protect training endpoints with Cloudflare Access

Do not enable training on a public, unauthenticated endpoint.

1. Add a custom domain to the Worker.
2. In Cloudflare Zero Trust, create a Self-hosted Access application for the app's training API path: `https://YOUR-DOMAIN/api/training/*`.
3. Create an allow policy for the people permitted to run training.
4. Copy the Access application's AUD tag.
5. In Worker Settings → Variables and Secrets, add:
   - `CF_ACCESS_TEAM_DOMAIN` — your team domain, e.g. `my-team.cloudflareaccess.com` (domain only, no scheme).
   - `CF_ACCESS_AUD` — the Access application's AUD tag.
6. Keep the training API path protected by that Access application.

The Worker verifies the `Cf-Access-Jwt-Assertion` signature, issuer, audience and expiry before proxying training requests.

## 4. Deploy the Python training runner separately

Cloudflare Workers are not the Python training host. Deploy the `trainer/` service on a trusted machine or compute host with Python and PyTorch. Keep it private behind HTTPS and a trusted network gateway. Do not expose the runner directly to the public internet.

Set these Worker secrets:
- `TRAINER_URL` — private HTTPS base URL reachable by the Worker.
- `TRAINER_API_KEY` — same long random token configured as `CODEVANTA_RUNNER_TOKEN` on the runner.

Set `CODEVANTA_RUNNER_TOKEN` on the Python runner to a random secret of at least 24 characters. Never commit it to GitHub.

The runner uses a small byte-level Transformer with random initialization. It is an educational starter model; meaningful quality requires suitable data and sufficient compute.

## 5. Optional persistent storage

The current browser keeps model blueprints, dataset metadata and job display records locally. To share data across devices:
1. Create a Cloudflare D1 database and apply `database/schema.sql`.
2. Create a private R2 bucket for datasets and model checkpoints.
3. Add the D1 and R2 bindings to `wrangler.jsonc` using the actual resource IDs from your Cloudflare account.
4. Implement user authentication and per-user authorization before storing private projects.

Do not add placeholder database IDs or expose a public R2 bucket for private user data.
