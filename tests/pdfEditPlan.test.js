import test from 'node:test';
import assert from 'node:assert/strict';
import { requestsPdfEdit, validatePdfPlan } from '../src/services/pdfEditPlan.js';

const items = { '1:3': { page: 1, original: 'Nombre anterior', item: { size: 12 } } };

test('recognizes conversational edit requests', () => {
  for (const text of ['Edítame el nombre', 'Corrige el segundo párrafo', 'Hazlo más formal', 'mejorar redccion', 'mejorar la redacción']) {
    assert.equal(requestsPdfEdit(text), true);
  }
  assert.equal(requestsPdfEdit('¿Qué dice la página 2?'), false);
});

test('preserves earlier edits and supports clarification', () => {
  const first = validatePdfPlan({ status: 'edit', edits: [{ id: '1:3', text: 'Nombre nuevo' }] }, items);
  assert.equal(first.edits['1:3'].text, 'Nombre nuevo');
  const clarification = validatePdfPlan({ status: 'clarify', message: '¿Qué nombre?' }, items, first.edits);
  assert.deepEqual(clarification.edits, first.edits);
  const revert = validatePdfPlan({ status: 'edit', edits: [{ id: '1:3', text: 'Nombre anterior' }] }, items, first.edits);
  assert.deepEqual(revert.edits, {});
});

test('rejects unknown or multiline fragments', () => {
  for (const change of [{ id: '9:0', text: 'Otro' }, { id: '1:3', text: 'Dos\nlíneas' }]) {
    assert.throws(() => validatePdfPlan({ status: 'edit', edits: [change] }, items));
  }
});
