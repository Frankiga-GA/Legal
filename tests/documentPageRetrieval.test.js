import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareAttachment, retrieveDocumentFragments } from '../src/services/documentRetrieval.js';

const pages = Array.from({ length: 21 }, (_, i) =>
  `[Página ${i + 1}]\n${i === 18 ? 'El salario mensual asciende a 2500 soles.' : 'Antecedentes generales del expediente judicial. '.repeat(24)}`
).join('\n\n');

test('finds a related legal term on page 19', () => {
  const result = prepareAttachment(pages, 'expediente.pdf', '¿Cuál es la remuneración mensual?');
  assert.match(result, /página 19/);
  assert.match(result, /2500 soles/);
});

test('honors an explicit page request', () => {
  const result = prepareAttachment(pages, 'expediente.pdf', '¿Qué dice la página 19?');
  assert.match(result, /página 19/);
  assert.match(result, /2500 soles/);
});

test('unmatched queries disclose the limited sample', () => {
  const result = prepareAttachment(pages, 'expediente.pdf', '¿Qué dice sobre xilófonos?');
  assert.match(result, /No se localizaron coincidencias claras/);
});

test('shared retrieval preserves page references for other assistants', () => {
  const result = retrieveDocumentFragments([{ name: 'base.pdf', extractedText: pages }], 'salario');
  assert.ok(result.some((part) => part.page === 19));
});
