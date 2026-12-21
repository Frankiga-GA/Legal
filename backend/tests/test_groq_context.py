import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai_provider


class GroqContextTests(unittest.IsolatedAsyncioTestCase):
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

    async def test_oversized_current_document_is_not_silently_truncated(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test"}):
            with self.assertRaises(HTTPException) as error:
                await ai_provider.ask_selected_provider(
                    "analiza", temperature=.2, max_output_tokens=3072,
                    response_json=False, system_prompt="Eres LABORIS", history=None,
                    file_name="documento", file_text="texto " * 10000, provider="groq", model=None)
        self.assertEqual(error.exception.status_code, 413)
