import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai_provider
from chat_context import plan_chat_context, estimate


class GroqContextTests(unittest.IsolatedAsyncioTestCase):
    async def test_extracted_pdf_text_is_explicitly_included(self):
        messages, _ = plan_chat_context(
            system_prompt="Eres LABORIS", question="Analicemos el documento",
            file_text="El trabajador recibe una remuneración mensual de 2500 soles.",
            file_name="contrato.pdf", history=None, input_budget=4800)
        self.assertIn("2500 soles", messages[-1]["content"])
        self.assertIn("ya fue extraído", messages[-1]["content"])

    async def test_empty_completion_retries_once_with_more_room(self):
        import json
        requests = []

        def handler(request):
            requests.append(json.loads(request.content))
            if len(requests) == 1:
                return httpx.Response(200, json={"choices": [{"finish_reason": "length", "message": {"content": None}}]})
            return httpx.Response(200, json={"choices": [{"message": {"content": "Análisis del contrato."}}]})

        original = httpx.AsyncClient
        def factory(**kwargs):
            return original(transport=httpx.MockTransport(handler), **kwargs)

        with patch.dict(os.environ, {"GROQ_API_KEY": "test"}), patch.object(httpx, "AsyncClient", side_effect=factory):
            result = await ai_provider.ask_selected_provider(
                "Analicemos el documento", temperature=.2, max_output_tokens=3072,
                response_json=False, system_prompt="Eres LABORIS", history=None,
                file_name="contrato.pdf", file_text="Contrato laboral. " * 300,
                provider="groq", model=None)
        self.assertEqual(result, "Análisis del contrato.")
        self.assertEqual(len(requests), 2)
        self.assertGreater(requests[1]["max_tokens"], requests[0]["max_tokens"])

    async def test_long_history_keeps_current_question_and_instructions(self):
        seen = []

        def handler(request):
            import json
            seen.append(json.loads(request.content))
            return httpx.Response(200, json={"choices": [{"message": {"content": "Hola"}}]})

        original = httpx.AsyncClient
        def factory(**kwargs):
            return original(transport=httpx.MockTransport(handler), **kwargs)

        history = [{"role": "user" if i % 2 == 0 else "assistant", "content": "anterior " * 600}
                   for i in range(100)]
        with patch.dict(os.environ, {"GROQ_API_KEY": "test"}), patch.object(httpx, "AsyncClient", side_effect=factory):
            result = await ai_provider.ask_selected_provider(
                "hola bro me llamo juan", temperature=.2, max_output_tokens=3072,
                response_json=False, system_prompt="Eres LABORIS", history=history,
                file_name=None, file_text=None, provider="groq", model=None)
        self.assertEqual(result, "Hola")
        messages = seen[0]["messages"]
        self.assertEqual(messages[0]["content"], "Eres LABORIS")
        self.assertEqual(messages[-1]["content"], "hola bro me llamo juan")
        self.assertLess(len(messages), len(history) + 2)
        self.assertLessEqual(ai_provider._estimated_tokens(messages) + seen[0]["max_tokens"], 7000)

    async def test_oversized_question_is_not_silently_truncated(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test"}):
            with self.assertRaises(HTTPException) as error:
                await ai_provider.ask_selected_provider(
                    "consulta " * 10000, temperature=.2, max_output_tokens=3072,
                    response_json=False, system_prompt="Eres LABORIS", history=None,
                    file_name=None, file_text=None, provider="groq", model=None)
        self.assertEqual(error.exception.status_code, 413)

    async def test_large_context_is_bounded_with_explicit_notice(self):
        messages, notes = plan_chat_context(
            system_prompt="Eres LABORIS.\n\n" + "Instrucciones laborales. " * 1000,
            question="¿Qué plazo tiene el despido?",
            file_text="Texto de referencia laboral. " * 1000,
            file_name="manual", history=[{"role": "user", "content": "historial " * 1000}] * 20,
            input_budget=5400)
        self.assertTrue(notes)
        self.assertIn("¿Qué plazo tiene el despido?", messages[-1]["content"])
        self.assertLessEqual(sum(estimate(m["content"]) + 12 for m in messages), 5400)
