import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareAttachment } from '../src/services/documentRetrieval.js';

test('broad analysis requests select passages from a long PDF', () => {
  const text = 'Contrato de trabajo. Remuneración mensual del trabajador. '.repeat(300);
  for (const query of ['analicemos', 'analicemos el documento', 'haz un resumen', 'analiza este PDF']) {
    const result = prepareAttachment(text, 'contrato.pdf', query);
    assert.match(result, /fragmentos seleccionados/);
    assert.match(result, /Contrato de trabajo/);
  }
});

test('a specific question selects matching passages', () => {
  const text = 'Información general. '.repeat(300) + 'La remuneración mensual es de 2500 soles.';
  assert.match(prepareAttachment(text, 'contrato.pdf', '¿Cuál es la remuneración?'), /2500 soles/);
});
