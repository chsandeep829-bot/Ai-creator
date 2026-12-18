# CODEVANTA Training Runner

This is a separate Python service for actual model training. It is intentionally not executed inside Cloudflare Workers.

## What it does

- Accepts an explicitly approved training job.
- Initializes a small decoder-only Transformer with random weights.
- Uses a UTF-8 byte tokenizer (vocabulary size 256).
- Trains next-byte prediction on user-provided text.
- Reports real job status and training loss.
- Saves a PyTorch checkpoint when training completes.
- Provides a small autoregressive text-generation endpoint for completed checkpoints.

This is an educational starter model, not a competitive production LLM. Model quality depends on dataset size, training time, hardware and hyperparameters.

## Run

Python 3.11+ is recommended. Install requirements, set a strong runner secret, and start the service:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export CODEVANTA_RUNNER_TOKEN="replace-with-a-long-random-secret"
uvicorn main:app --host 127.0.0.1 --port 8788
```

On Windows PowerShell, set the environment variable with:
```powershell
$env:CODEVANTA_RUNNER_TOKEN="replace-with-a-long-random-secret"
```

Do not expose this service directly to the public internet. Put it behind HTTPS and a trusted gateway. Set the same URL and token as Cloudflare Worker secrets `TRAINER_URL` and `TRAINER_API_KEY`.

## API

- `GET /health` — health check.
- `POST /jobs` — create a training job. Requires `Authorization: Bearer <token>` and `approved: true`.
- `GET /jobs/{job_id}` — inspect status, loss and checkpoint location.
- `POST /jobs/{job_id}/generate` — generate text from a completed checkpoint.
- `GET /jobs/{job_id}/checkpoint` — download a completed PyTorch checkpoint.

The runner stores jobs in memory and checkpoints on local disk. Restarting it clears in-memory job status. Production deployment should use durable job storage, per-user authorization, quotas, isolated workers and object storage.

## Request example

```json
{
  "approved": true,
  "dataset_text": "Your training text goes here...",
  "model": {
    "dimension": 64,
    "layers": 2,
    "attention_heads": 4,
    "context_length": 64
  },
  "training": {
    "epochs": 2,
    "batch_size": 8,
    "learning_rate": 0.0003
  }
}
```

Weights are initialized randomly; no pretrained weights are loaded.
