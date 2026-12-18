from __future__ import annotations

import asyncio
import hmac
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import torch
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from torch import nn

APP_DIR = Path(__file__).resolve().parent
CHECKPOINT_DIR = APP_DIR / "checkpoints"
CHECKPOINT_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title="CODEVANTA Training Runner",
    version="0.1.0",
    description="A separately hosted, authenticated from-scratch model training service.",
)

JOBS: dict[str, dict[str, Any]] = {}


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ModelConfig(StrictModel):
    dimension: int = Field(default=64, ge=16, le=256)
    layers: int = Field(default=2, ge=1, le=8)
    attention_heads: int = Field(default=4, ge=1, le=8)
    context_length: int = Field(default=64, ge=16, le=512)


class TrainingConfig(StrictModel):
    epochs: int = Field(default=2, ge=1, le=10)
    batch_size: int = Field(default=8, ge=1, le=32)
    learning_rate: float = Field(default=0.0003, gt=0.000001, le=0.01)


class TrainingRequest(StrictModel):
    approved: bool
    dataset_text: str = Field(min_length=128, max_length=1_500_000)
    model: ModelConfig = ModelConfig()
    training: TrainingConfig = TrainingConfig()


class TinyByteTransformer(nn.Module):
    """Small decoder-only Transformer trained from random initialization."""

    def __init__(self, config: ModelConfig):
        super().__init__()
        dim = config.dimension
        self.token_embedding = nn.Embedding(256, dim)
        self.position_embedding = nn.Embedding(config.context_length, dim)
        layer = nn.TransformerEncoderLayer(
            d_model=dim,
            nhead=config.attention_heads,
            dim_feedforward=dim * 4,
            dropout=0.1,
            batch_first=True,
            norm_first=True,
            activation="gelu",
        )
        self.blocks = nn.TransformerEncoder(layer, num_layers=config.layers)
        self.final_norm = nn.LayerNorm(dim)
        self.output = nn.Linear(dim, 256, bias=False)
        self.context_length = config.context_length

    def forward(self, tokens: torch.Tensor) -> torch.Tensor:
        _, length = tokens.shape
        positions = torch.arange(length, device=tokens.device).unsqueeze(0)
        hidden = self.token_embedding(tokens) + self.position_embedding(positions)
        causal_mask = torch.triu(
            torch.ones(length, length, device=tokens.device, dtype=torch.bool),
            diagonal=1,
        )
        hidden = self.blocks(hidden, mask=causal_mask)
        return self.output(self.final_norm(hidden))


def _train_sync(job_id: str, request: TrainingRequest) -> None:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    config = request.model
    train = request.training
    if config.dimension % config.attention_heads != 0:
        JOBS[job_id].update(status="failed", error="Dimension must be divisible by attention_heads.")
        return

    raw = request.dataset_text.encode("utf-8")
    tokens = torch.tensor(list(raw), dtype=torch.long)
    if len(tokens) <= config.context_length + 1:
        JOBS[job_id].update(status="failed", error="Dataset is too short for the selected context length.")
        return

    model = TinyByteTransformer(config).to(device)
    # No pretrained checkpoint is loaded. PyTorch's default parameter initialization is random.
    optimizer = torch.optim.AdamW(model.parameters(), lr=train.learning_rate)
    criterion = nn.CrossEntropyLoss()
    max_steps_per_epoch = 40
    steps_per_epoch = min(
        max_steps_per_epoch,
        max(1, len(tokens) // max(config.context_length * train.batch_size, 1)),
    )
    losses: list[float] = []
    total_steps = train.epochs * steps_per_epoch
    step = 0

    try:
        model.train()
        for epoch in range(train.epochs):
            for _ in range(steps_per_epoch):
                starts = torch.randint(
                    0,
                    len(tokens) - config.context_length - 1,
                    (train.batch_size,),
                )
                x = torch.stack([tokens[s : s + config.context_length] for s in starts]).to(device)
                y = torch.stack([tokens[s + 1 : s + config.context_length + 1] for s in starts]).to(device)

                optimizer.zero_grad(set_to_none=True)
                logits = model(x)
                loss = criterion(logits.reshape(-1, 256), y.reshape(-1))
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()

                step += 1
                loss_value = float(loss.detach().cpu())
                losses.append(loss_value)
                JOBS[job_id].update(
                    status="running",
                    progress=round(step / total_steps * 100, 1),
                    current_epoch=epoch + 1,
                    total_epochs=train.epochs,
                    step=step,
                    total_steps=total_steps,
                    latest_loss=loss_value,
                    loss_history=losses[-100:],
                    device=str(device),
                )

        checkpoint_path = CHECKPOINT_DIR / f"{job_id}.pt"
        torch.save(
            {
                "model_state_dict": model.cpu().state_dict(),
                "model_config": config.model_dump(),
                "tokenizer": "utf8-byte-v1",
                "vocab_size": 256,
                "initialized_from": "random",
                "training_config": train.model_dump(),
                "final_loss": losses[-1] if losses else None,
            },
            checkpoint_path,
        )
        JOBS[job_id].update(
            status="completed",
            progress=100,
            checkpoint=f"checkpoints/{job_id}.pt",
            completed_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as exc:  # keep internal tracebacks out of API responses
        JOBS[job_id].update(status="failed", error=f"Training failed: {type(exc).__name__}")


async def run_training(job_id: str, request: TrainingRequest) -> None:
    await asyncio.to_thread(_train_sync, job_id, request)


def require_runner_token(authorization: str | None) -> None:
    expected = os.environ.get("CODEVANTA_RUNNER_TOKEN", "")
    if len(expected) < 24:
        raise HTTPException(status_code=503, detail="Training runner authentication is not configured.")
    supplied = authorization or ""
    prefix = "Bearer "
    if not supplied.startswith(prefix) or not hmac.compare_digest(supplied[len(prefix):], expected):
        raise HTTPException(status_code=401, detail="Unauthorized")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "CODEVANTA Training Runner"}


@app.post("/jobs", status_code=202)
async def create_job(
    request: TrainingRequest,
    background_tasks: BackgroundTasks,
    authorization: str | None = Header(default=None),
) -> dict[str, str]:
    require_runner_token(authorization)
    if request.approved is not True:
        raise HTTPException(status_code=400, detail="Explicit user approval is required before training.")
    if request.model.dimension % request.model.attention_heads != 0:
        raise HTTPException(status_code=400, detail="Dimension must be divisible by attention_heads.")
    if len(request.dataset_text.encode("utf-8")) < request.model.context_length + 2:
        raise HTTPException(status_code=400, detail="Dataset is too short for the selected context length.")

    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "id": job_id,
        "status": "queued",
        "progress": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "initialized_from": "random",
    }
    background_tasks.add_task(run_training, job_id, request)
    return {"job_id": job_id, "status": "queued", "initialized_from": "random"}


@app.get("/jobs/{job_id}")
async def get_job(job_id: str, authorization: str | None = Header(default=None)) -> dict[str, Any]:
    require_runner_token(authorization)
    job = JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Training job not found.")
    return job
