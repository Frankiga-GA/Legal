import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReviewParts, buildCaseEvidence, completedReview, reviewLabel } from '../src/services/caseDocumentReview.js';

test('parts cover the complete text and stay within the byte limit', () => {
  const text = '[Página 1]\n' + 'Texto jurídico 😀 '.repeat(500) + '\n[Página 2]\n' + 'Hechos y fechas. '.repeat(500);
  const { version, parts } = buildReviewParts(text);
  assert.equal(parts.map((p) => p.text).join(''), text);
  assert.ok(parts.length > 1);
  for (const part of parts) assert.ok(new TextEncoder().encode(part.text).length <= 4300);
  assert.equal(parts[0].start, 0);
  assert.equal(parts.at(-1).end, text.length);
  assert.equal(reviewLabel(parts[0]), parts[0].firstPage === parts[0].lastPage ? 'Página 1' : 'Páginas 1–2');
  assert.notEqual(version, buildReviewParts(text + 'cambio').version);
  assert.equal(completedReview({ reviewParts: { [parts[0].id]: { text: 'guardado' } } }, parts[0]).text, 'guardado');
});

test('case evidence describes partial coverage and finds relevant passages', () => {
  const docs = [{ name: 'Contrato', content: 'Antecedentes generales. '.repeat(500) + 'La remuneración es 2500 soles.' }];
  const evidence = buildCaseEvidence(docs, '¿Cuál es la remuneración?');
  assert.equal(evidence.totalDocumentos, 1);
  assert.ok(evidence.fragmentos.some((p) => p.texto.includes('2500 soles')));
  assert.match(evidence.alcance, /No representan una revisión íntegra/);
  assert.ok(evidence.fragmentos.reduce((n, p) => n + p.texto.length, 0) <= 3600);
});
