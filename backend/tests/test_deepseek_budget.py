import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai_provider
import deepseek_budget as budget


class BudgetTests(unittest.IsolatedAsyncioTestCase):
    def test_cost_uses_peak_price_and_margin(self):
        self.assertEqual(budget.cost_microusd("deepseek-v4-pro", 1000, 1000), 6600)
        self.assertEqual(budget.cost_microusd("deepseek-flash", 1000, 1000), 1875)

    async def test_reservation_denied(self):
        with patch.object(budget, "_rpc", new_callable=AsyncMock, return_value=False):
            with self.assertRaises(HTTPException) as error:
                await budget.reserve_budget("deepseek-flash", [{"role": "user", "content": "hola"}], 100)
            self.assertEqual(error.exception.status_code, 429)

    async def test_storage_failure_blocks_paid_call(self):
        args = dict(temperature=.2, max_output_tokens=100, response_json=False, system_prompt=None,
                    history=None, file_name=None, file_text=None, provider="deepseek-pro", model=None)
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "fake"}), \
             patch.object(budget, "_rpc", new_callable=AsyncMock, side_effect=RuntimeError), \
             patch.object(ai_provider.httpx, "AsyncClient") as client:
            with self.assertRaises(HTTPException) as error:
                await ai_provider.ask_selected_provider("hola", **args)
            self.assertEqual(error.exception.status_code, 503)
            client.assert_not_called()

    async def test_success_reconciles_usage(self):
        calls = []
        def handler(request):
            calls.append(request.url.host)
            return httpx.Response(200, json={"choices": [{"message": {"content": "Respuesta"}}],
                                            "usage": {"prompt_tokens": 100, "completion_tokens": 50}})
        original = httpx.AsyncClient
        def client_factory(**kwargs):
            return original(transport=httpx.MockTransport(handler), **kwargs)
        args = dict(temperature=.2, max_output_tokens=100, response_json=False, system_prompt=None,
                    history=None, file_name=None, file_text=None, provider="deepseek-flash", model=None)
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "fake", "DEEPSEEK_BASE_URL": "https://example.invalid"}), \
             patch.object(budget, "_rpc", new_callable=AsyncMock, return_value=True) as rpc, \
             patch.object(httpx, "AsyncClient", side_effect=client_factory):
            self.assertEqual(await ai_provider.ask_selected_provider("hola", **args), "Respuesta")
            self.assertEqual([call.args[0] for call in rpc.await_args_list],
                             ["reserve_deepseek_budget", "settle_deepseek_budget"])
        self.assertEqual(calls, ["example.invalid"])

    async def test_unknown_usage_keeps_reservation(self):
        with patch.object(budget, "_rpc", new_callable=AsyncMock) as rpc:
            await budget.settle_budget("id", "deepseek-flash", {})
            rpc.assert_not_called()


if __name__ == "__main__":
    unittest.main()
