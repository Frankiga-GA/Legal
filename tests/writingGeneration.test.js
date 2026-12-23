import test from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { createServer } from 'vite';
import { WRITING_TEMPLATES, getWritingTemplate } from '../src/data/writingDraftTemplates.js';
import { buildWritingValues, buildWritingQuestion } from '../src/services/writingDraft.js';

test('every selectable template prepares a case-aware generation request', async () => {
  const oldUrl = process.env.VITE_SUPABASE_URL;
  const oldKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const originalFetch = globalThis.fetch;
  process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
  const requests = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/ai/raw');
    requests.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ text: 'Borrador de prueba para revisión.' }), { status: 200 });
  };
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
  try {
    const { askGeminiAboutCase } = await server.ssrLoadModule('/src/services/geminiService.js');
    const caseData = { id: 'EXP-PRUEBA', clientName: 'Ana Prueba', counterparty: 'Luis Prueba',
      type: 'Civil', summary: 'Resumen ficticio del expediente', documents: [], notes: [], importantDates: [], officialReferences: [] };
    const ids = new Set(WRITING_TEMPLATES.map((item) => item.id));
    assert.equal(ids.size, WRITING_TEMPLATES.length);
    assert.ok(WRITING_TEMPLATES.filter((item) => item.id !== 'escrito-personalizado').length >= 13);
    for (const template of WRITING_TEMPLATES) {
      assert.equal(getWritingTemplate(template.id), template);
      const values = buildWritingValues(caseData, { lawyerName: 'Abogada Prueba', calNumber: '123' }, template.id);
      const question = buildWritingQuestion(template, values, 'Formal', true);
      assert.doesNotMatch(question, /\{\{\w+\}\}/);
      const result = await askGeminiAboutCase({ caseData, documents: [], notes: [], importantDates: [], officialReferences: [],
        question, retrievalQuery: template.title });
      assert.match(result, /Borrador de prueba/);
      const request = requests.at(-1);
      assert.ok(request.prompt.includes('Ana Prueba'));
      assert.ok(request.prompt.includes('EXP-PRUEBA'));
      assert.ok(request.prompt.includes('Plantilla a seguir'));
    }
    assert.equal(requests.length, WRITING_TEMPLATES.length);
  } finally {
    await server.close();
    globalThis.fetch = originalFetch;
    if (oldUrl === undefined) delete process.env.VITE_SUPABASE_URL; else process.env.VITE_SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY; else process.env.VITE_SUPABASE_PUBLISHABLE_KEY = oldKey;
  }
});
