"""Generate a response using only the selected chat provider."""
import asyncio
import os
from typing import Any

import httpx
from fastapi import HTTPException
from ai_budget import reserve_budget, settle_budget
from chat_context import plan_chat_context


def _estimated_tokens(messages: list[dict[str, str]]) -> int:
    return sum(len(message["content"].encode("utf-8")) // 3 + 12 for message in messages)


async def ask_selected_provider(
    prompt_text: str, *, temperature: float, max_output_tokens: int,
    response_json: bool, system_prompt: str | None, history: list[dict[str, str]] | None,
    file_name: str | None, file_text: str | None, provider: str | None, model: str | None,
) -> str:
    selected = (provider or "").lower().strip()
    selected = {"deepseek": "deepseek-flash", "deepseek_flash": "deepseek-flash",
                "deepseek_pro": "deepseek-pro"}.get(selected, selected)
    # A paid provider must be selected explicitly.
    selected = selected or "groq"
    # Keep the integration available for a future release, but do not serve it now.
    if selected == "bluesminds":
        raise HTTPException(status_code=503, detail="Bluesminds ya no está disponible.")

    deepseek_url = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/") + "/chat/completions"
    bluesminds_url = os.getenv("BLUESMINDS_BASE_URL", "https://api.bluesminds.com/v1").rstrip("/") + "/chat/completions"
    providers = {
        "groq": ("Groq", "https://api.groq.com/openai/v1/chat/completions", "GROQ_API_KEY", "openai/gpt-oss-120b", 4096),
        "bluesminds": ("Bluesminds", bluesminds_url, "BLUESMINDS_API_KEY", "nvidia/nemotron-3-ultra-550b-a55b", 4096),
        "deepseek-flash": ("DeepSeek Flash", deepseek_url, "DEEPSEEK_API_KEY", "deepseek-flash", 8192),
        "deepseek-pro": ("DeepSeek Pro", deepseek_url, "DEEPSEEK_API_KEY", "deepseek-v4-pro", 8192),
    }
    if selected not in providers:
        raise HTTPException(status_code=400, detail="El modelo seleccionado no es válido.")
    name, url, key_name, current_model, output_limit = providers[selected]
    api_key = os.getenv(key_name)
    if not api_key:
        raise HTTPException(status_code=503, detail=f"{name} no está disponible en este momento.")

    target_max_tokens = min(max_output_tokens, output_limit, 3072)
    if selected == "groq":
        target_max_tokens = min(target_max_tokens, 2048)
    input_budget = 4800 if selected == "groq" else 11000
    try:
        messages, context_notes = plan_chat_context(
            system_prompt=system_prompt, question=prompt_text, file_text=file_text,
            file_name=file_name, history=history, input_budget=input_budget,
        )
    except ValueError as error:
        raise HTTPException(status_code=413, detail=str(error)) from error

    payload: dict[str, Any] = {"model": current_model, "messages": messages,
                               "temperature": temperature, "max_tokens": target_max_tokens, "top_p": 0.9}
    if selected == "groq":
        payload["reasoning_effort"] = "low"
        payload["include_reasoning"] = False
    if response_json:
        payload["response_format"] = {"type": "json_object"}
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    text = ""
    for attempt in range(2):
        reservation = None
        if selected.startswith("deepseek"):
            reservation = await reserve_budget("deepseek", current_model, payload["messages"], payload["max_tokens"])
        try:
            async with httpx.AsyncClient(timeout=45) as client:
                response = await client.post(url, json=payload, headers=headers)
                if response.status_code == 429 and not reservation:
                    try:
                        delay = float(response.headers.get("Retry-After", ""))
                    except ValueError:
                        delay = 0
                    if 0 < delay <= 2:
                        await asyncio.sleep(delay)
                        response = await client.post(url, json=payload, headers=headers, timeout=8)
        except httpx.TimeoutException:
            raise HTTPException(status_code=504, detail=f"{name} tardó demasiado en responder. Intenta nuevamente.")
        except httpx.RequestError:
            raise HTTPException(status_code=503, detail=f"No se pudo conectar con {name}. Intenta nuevamente.")

        if response.status_code == 429:
            raise HTTPException(status_code=429, detail=f"{name} alcanzó su límite temporal de solicitudes o tokens. Espera un momento y vuelve a intentar.")
        if response.status_code == 413:
            raise HTTPException(status_code=413, detail=f"{name} recibió una consulta demasiado grande. Divide el documento o reduce el historial.")
        if response.status_code != 200:
            print(f"Proveedor {name} respondió HTTP {response.status_code}")
            raise HTTPException(status_code=503, detail=f"{name} no está disponible en este momento. Selecciona otro modelo o intenta más tarde.")
        try:
            data = response.json()
            if reservation and isinstance(data.get("usage"), dict):
                await settle_budget(reservation, data["usage"])
            choices = data.get("choices") or []
            message = (choices[0].get("message") or {}) if choices else {}
            text = (message.get("content") or "").strip()
        except (ValueError, TypeError, AttributeError):
            text = ""
        if text:
            break
        if attempt == 0:
            # Some reasoning models can use the whole output allowance before
            # producing visible text. Retry once with a larger allowance.
            retry_limit = min(max(target_max_tokens * 2, 1024), 3072 if selected == "groq" else 6144)
            try:
                retry_messages, retry_notes = plan_chat_context(
                    system_prompt=system_prompt, question=prompt_text, file_text=file_text,
                    file_name=file_name, history=history,
                    input_budget=3800 if selected == "groq" else 11000,
                )
            except ValueError:
                break
            payload["messages"] = retry_messages
            payload["max_tokens"] = retry_limit
            context_notes = retry_notes
    if not text:
        raise HTTPException(status_code=503, detail=f"{name} no generó texto tras reintentar. Intenta nuevamente o divide el documento.")
    if context_notes and not response_json:
        text += "\n\n" + " ".join(context_notes)
    return text
