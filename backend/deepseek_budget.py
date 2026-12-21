"""Conservative, persistent budget accounting for LUSTI's DeepSeek calls."""
import json
import os
from decimal import Decimal, ROUND_CEILING
from uuid import uuid4

import httpx
from fastapi import HTTPException

# Peak cache-miss prices in USD per million tokens, plus a 25% margin.
# Review against https://api-docs.deepseek.com/quick_start/pricing/ when prices change.
RATES = {
    "deepseek-flash": (Decimal("0.30"), Decimal("1.20")),
    "deepseek-v4-pro": (Decimal("1.32"), Decimal("3.96")),
}
MARGIN = Decimal("1.25")


def cost_microusd(model: str, input_tokens: int, output_tokens: int) -> int:
    input_rate, output_rate = RATES[model]
    amount = (input_rate * input_tokens + output_rate * output_tokens) * MARGIN
    return int(amount.to_integral_value(rounding=ROUND_CEILING))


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


async def reserve_budget(model: str, messages: list[dict], max_output: int) -> str:
    # A byte count with extra room for message framing is deliberately conservative.
    input_bound = len(json.dumps(messages, ensure_ascii=False).encode("utf-8")) + 1024 + 64 * len(messages)
    amount = max(1, cost_microusd(model, input_bound, max_output))
    reservation = str(uuid4())
    try:
        accepted = await _rpc("reserve_deepseek_budget", {"p_id": reservation, "p_amount": amount})
    except (httpx.HTTPError, ValueError, RuntimeError):
        raise HTTPException(503, "El control de presupuesto de DeepSeek no está disponible. No se envió la consulta.")
    if not accepted:
        raise HTTPException(429, "El presupuesto de DeepSeek se agotó o no alcanza para esta consulta.")
    return reservation


async def settle_budget(reservation: str, model: str, usage: dict) -> None:
    try:
        input_tokens = usage["prompt_tokens"]
        output_tokens = usage["completion_tokens"]
        if type(input_tokens) is not int or type(output_tokens) is not int or min(input_tokens, output_tokens) < 0:
            return
        amount = cost_microusd(model, input_tokens, output_tokens)
        await _rpc("settle_deepseek_budget", {"p_id": reservation, "p_actual": amount})
    except (KeyError, TypeError, ValueError, httpx.HTTPError, RuntimeError):
        # Keep the full reservation committed if usage cannot be reconciled.
        print("No se pudo conciliar el consumo de DeepSeek; se conserva la reserva.")
