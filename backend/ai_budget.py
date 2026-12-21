"""Persistent, configurable accounting for paid model requests."""
import json
import os
from uuid import uuid4

import httpx
from fastapi import HTTPException


async def _rpc(name: str, payload: dict) -> bool:
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        raise RuntimeError("Budget storage is not configured")
    async with httpx.AsyncClient(timeout=5) as client:
        response = await client.post(
            f"{url}/rest/v1/rpc/{name}", json=payload,
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
        )
    response.raise_for_status()
    return response.json() is True


async def reserve_budget(provider: str, model: str, messages: list[dict], max_output: int) -> str:
    # Conservative byte bound with room for message framing.
    input_bound = len(json.dumps(messages, ensure_ascii=False).encode("utf-8")) + 1024 + 64 * len(messages)
    reservation = str(uuid4())
    try:
        accepted = await _rpc("reserve_ai_budget", {
            "p_id": reservation, "p_provider": provider, "p_model": model,
            "p_input": input_bound, "p_output": max_output,
        })
    except (httpx.HTTPError, ValueError, RuntimeError):
        raise HTTPException(503, "El control de presupuesto no está disponible. No se envió la consulta.")
    if not accepted:
        raise HTTPException(429, "El presupuesto de este modelo no alcanza o el modelo está deshabilitado.")
    return reservation


async def settle_budget(reservation: str, usage: dict) -> None:
    try:
        input_tokens = usage["prompt_tokens"]
        output_tokens = usage["completion_tokens"]
        if type(input_tokens) is not int or type(output_tokens) is not int or min(input_tokens, output_tokens) < 0:
            return
        await _rpc("settle_ai_budget", {"p_id": reservation, "p_input": input_tokens, "p_output": output_tokens})
    except (KeyError, TypeError, ValueError, httpx.HTTPError, RuntimeError):
        # A missing usage report must not release the reservation.
        print("No se pudo conciliar el consumo; se conserva la reserva.")
