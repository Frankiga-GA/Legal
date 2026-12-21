"""Generate a response using only the selected chat provider."""
import asyncio
import os
from typing import Any

import httpx
from fastapi import HTTPException
from ai_budget import reserve_budget, settle_budget


def _estimated_tokens(messages: list[dict[str, str]]) -> int:
    return sum(len(message["content"].encode("utf-8")) // 3 + 12 for message in messages)


def _fit_groq_history(messages: list[dict[str, str]], input_limit: int) -> None:
    # Preserve the system instructions and current question. Drop oldest turns first.
    while _estimated_tokens(messages) > input_limit and len(messages) > 1:
        first_history = 1 if messages[0]["role"] == "system" else 0
        if first_history >= len(messages) - 1:
            break
        messages.pop(first_history)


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

    if file_text and file_text.strip():
        prompt_text = (f"Archivo adjunto: {file_name or 'documento'}\n"
                       f"--- INICIO DEL ARCHIVO ---\n{file_text.strip()}\n"
                       f"--- FIN DEL ARCHIVO ---\n\n{prompt_text}")
    messages: list[dict[str, str]] = []
    if system_prompt and system_prompt.strip():
        messages.append({"role": "system", "content": system_prompt.strip()})
    for entry in history or []:
        role = entry.get("role") if isinstance(entry, dict) else None
        content = entry.get("content") if isinstance(entry, dict) else None
        if role in ("user", "ai", "assistant", "system", "model") and content:
            messages.append({"role": "assistant" if role in ("ai", "model") else role, "content": str(content)})
    messages.append({"role": "user", "content": prompt_text})

    target_max_tokens = min(max_output_tokens, output_limit, 3072)
    if selected == "groq":
        target_max_tokens = min(target_max_tokens, 1536)
        _fit_groq_history(messages, 7000 - target_max_tokens)
        # Reserve less output space when the current input needs more room.
        available = 7000 - _estimated_tokens(messages)
        if available >= 256:
            target_max_tokens = min(target_max_tokens, available)
        if _estimated_tokens(messages) + target_max_tokens > 7000:
            instructions = len((system_prompt or "").encode("utf-8"))
            question = len(prompt_text.encode("utf-8"))
            raise HTTPException(status_code=413, detail=(
                f"El contexto de Groq es demasiado largo. Instrucciones: {instructions} bytes, "
                f"consulta y adjunto: {question} bytes. Reduce las instrucciones del asistente "
                "o divide el documento."
            ))
    elif selected.startswith("deepseek"):
        estimated_input = sum(len(m["content"].encode("utf-8")) // 3 + 12 for m in messages)
        if estimated_input > 12000:
            raise HTTPException(status_code=413, detail="La consulta es demasiado extensa. Reduce el contexto o divide el documento.")

    payload: dict[str, Any] = {"model": current_model, "messages": messages,
                               "temperature": temperature, "max_tokens": target_max_tokens, "top_p": 0.9}
    if response_json:
        payload["response_format"] = {"type": "json_object"}
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    reservation = None
    if selected.startswith("deepseek"):
        reservation = await reserve_budget("deepseek", current_model, messages, target_max_tokens)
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
    if not text:
        raise HTTPException(status_code=503, detail=f"{name} devolvió una respuesta vacía. Intenta nuevamente.")
    return text
