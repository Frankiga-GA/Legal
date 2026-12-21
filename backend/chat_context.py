"""Bound chat context locally before sending it to a model."""
import re
import unicodedata


def estimate(text: str) -> int:
    # An approximate size for budgeting, not a tokenizer.
    return (len(text.encode("utf-8")) + 2) // 3


def _terms(text: str) -> set[str]:
    normalized = unicodedata.normalize("NFD", text.lower())
    normalized = "".join(c for c in normalized if unicodedata.category(c) != "Mn")
    return {word for word in re.findall(r"[a-z0-9]+", normalized) if len(word) > 3}


def select_text(text: str, query: str, budget: int) -> tuple[str, bool]:
    """Select bounded excerpts without calling a model. Preserve original order."""
    if not text or budget <= 0:
        return "", bool(text)
    if estimate(text) <= budget:
        return text, False
    notice = "[Extractos seleccionados. Puede faltar contenido del original.]\n"
    if estimate(notice) >= budget:
        return "", True
    paragraphs = re.split(r"\n\s*\n", text)
    chunks = [part[i:i + 1000] for part in paragraphs for i in range(0, len(part), 1000)]
    terms = _terms(query)
    ranked = sorted(range(len(chunks)), key=lambda i: (-len(terms & _terms(chunks[i])), i))
    # Keep the opening for role and purpose, then favor relevant passages.
    order = list(dict.fromkeys([0, *ranked, len(chunks) - 1]))
    chosen = {}
    for index in order:
        candidate = {**chosen, index: chunks[index]}
        result = notice + "\n\n".join(candidate[i] for i in sorted(candidate))
        if estimate(result) <= budget:
            chosen = candidate
    if not chosen:
        # A very small budget can still hold a useful beginning.
        part = chunks[0] if chunks else ""
        while part and estimate(notice + part) > budget:
            part = part[:len(part) * 3 // 4]
        return notice + part if part else "", True
    return notice + "\n\n".join(chosen[i] for i in sorted(chosen)), True


def plan_chat_context(*, system_prompt: str | None, question: str, file_text: str | None,
                      file_name: str | None, history: list[dict] | None,
                      input_budget: int) -> tuple[list[dict[str, str]], list[str]]:
    """Keep the current question, then allocate space to instructions and sources."""
    notes = []
    if estimate(question) > input_budget - 256:
        raise ValueError("La consulta actual es demasiado larga. Divide el texto en partes.")
    marker = "\n\nFragmentos de la base del agente relacionados con la consulta."
    base, separator, knowledge = (system_prompt or "").partition(marker)
    remaining = input_budget - estimate(question) - 96
    base, shortened = select_text(base.strip(), question, min(2400, remaining))
    if shortened:
        notes.append("Se usó una selección de las instrucciones extensas del asistente.")
    remaining -= estimate(base)
    if separator:
        knowledge, shortened = select_text(knowledge.strip(), question, min(1500, max(0, remaining)))
        if knowledge:
            base += marker + "\n" + knowledge
            remaining -= estimate(knowledge) + 32
        if shortened:
            notes.append("Se usaron fragmentos seleccionados de la base del asistente.")
    current = question
    if file_text:
        excerpt, shortened = select_text(file_text, question, min(1800, max(0, remaining - 48)))
        if not excerpt:
            raise ValueError("No queda espacio para el adjunto. Reduce las instrucciones del asistente.")
        current = (
            f"Solicitud del usuario:\n{question}\n\n"
            f"El siguiente texto ya fue extraído del archivo {file_name or 'documento'}. "
            "Analiza el contenido incluido y responde a la solicitud.\n"
            f"--- INICIO DEL TEXTO EXTRAÍDO ---\n{excerpt}\n--- FIN DEL TEXTO EXTRAÍDO ---"
        )
        remaining -= estimate(excerpt) + 48
        if shortened:
            notes.append("Se usaron fragmentos seleccionados del archivo adjunto.")
    recent = []
    for entry in reversed(history or []):
        if not isinstance(entry, dict):
            continue
        role, content = entry.get("role"), entry.get("content")
        if role not in ("user", "assistant", "ai", "model") or not content:
            continue
        content = str(content)
        cost = estimate(content) + 12
        if cost > min(remaining, 1200):
            continue
        recent.append({"role": "assistant" if role in ("ai", "model") else role, "content": content})
        remaining -= cost
        if len(recent) >= 8:
            break
    messages = ([{"role": "system", "content": base}] if base else [])
    messages.extend(reversed(recent))
    messages.append({"role": "user", "content": current})
    return messages, notes
