import test from 'node:test';
import assert from 'node:assert/strict';
import { writingTemplatesForAssistant } from '../src/data/assistantWritingTemplates.js';

test('specialists receive templates for their subject', () => {
  const labor = writingTemplatesForAssistant({ id: 'laboris', specialty: 'Laboral' });
  assert.ok(labor.some((item) => item.id === 'despido'));
  assert.ok(!labor.some((item) => item.id === 'demanda-alimentos'));
  const family = writingTemplatesForAssistant({ id: 'familia', specialty: 'Familia' });
  assert.ok(family.some((item) => item.id === 'demanda-alimentos'));
  assert.ok(!family.some((item) => item.id === 'despido'));
});

test('general drafting assistants can use all available templates', () => {
  assert.equal(writingTemplatesForAssistant({ id: 'redactor-forense', specialty: 'General' }).length,
    writingTemplatesForAssistant(null).length);
});
