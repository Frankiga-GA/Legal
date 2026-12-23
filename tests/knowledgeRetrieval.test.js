import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('each base assistant retrieves only relevant active excerpts within the limit', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  try {
    const { DEFAULT_BASE_AGENTS } = await server.ssrLoadModule('/src/services/subscriptionStore.js');
    const { buildKnowledgeContext } = await server.ssrLoadModule('/src/services/agentKnowledgeStore.js');
    const storage = new Map();
    globalThis.window = { dispatchEvent() {} };
    globalThis.localStorage = { getItem: (key) => storage.get(key) || null };
    assert.ok(DEFAULT_BASE_AGENTS.length > 0);
    for (const agent of DEFAULT_BASE_AGENTS) {
      const marker = `materia${agent.id.replace(/[^a-z0-9]/gi, '')}`;
      storage.set(`lusti_agent_docs_${agent.id}`, JSON.stringify([
        { name: `Fuente ${agent.id}`, active: true, extractedText: `${marker} criterio aplicable. `.repeat(600) },
        { name: 'Inactiva', active: false, extractedText: `${marker} informacion desactivada` },
      ]));
      const context = buildKnowledgeContext(agent.id, marker, 4800);
      assert.deepEqual(context.sources, [`Fuente ${agent.id}`]);
      assert.equal(context.activeCount, 1);
      assert.ok(context.contextPrompt.includes(marker));
      assert.ok(context.contextPrompt.length < 5500);
      assert.ok(!context.contextPrompt.includes('informacion desactivada'));
    }
  } finally {
    globalThis.window = previousWindow;
    globalThis.localStorage = previousStorage;
    await server.close();
  }
});
