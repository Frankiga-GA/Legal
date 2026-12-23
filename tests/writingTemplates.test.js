import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTRA_WRITING_FIELDS, EXTRA_WRITING_TEMPLATES, SPECIFIC_WRITING_TEMPLATE_IDS } from '../src/data/writingTemplatesExtra.js';
import { fillWritingPrompt } from '../src/services/writingDraft.js';

test('at least thirteen specific templates are available', () => {
  assert.ok(SPECIFIC_WRITING_TEMPLATE_IDS.size >= 13);
  assert.equal(new Set(EXTRA_WRITING_TEMPLATES.map((item) => item.id)).size, EXTRA_WRITING_TEMPLATES.length);
});

test('new templates have distinct structures and recognized fields', () => {
  const structures = new Set();
  for (const template of EXTRA_WRITING_TEMPLATES) {
    assert.ok(template.title && template.category && template.description);
    const keys = [...template.prompt.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]);
    assert.ok(keys.length > 0);
    for (const key of keys) assert.ok(EXTRA_WRITING_FIELDS[key], `${template.id}: ${key}`);
    const structure = template.prompt.split('Organiza el escrito')[1];
    assert.ok(structure);
    structures.add(structure);
    assert.match(fillWritingPrompt(template.prompt, {}), /\[Por confirmar:/);
  }
  assert.equal(structures.size, EXTRA_WRITING_TEMPLATES.length);
});
