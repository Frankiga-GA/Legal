import test from 'node:test';
import assert from 'node:assert/strict';
import { filterWritingCatalog, WRITING_CATEGORIES, WRITING_CATALOG } from '../src/data/writingCatalog.js';

test('catalog entries have unique ids and valid categories', () => {
  assert.equal(new Set(WRITING_CATALOG.map((item) => item.id)).size, WRITING_CATALOG.length);
  for (const item of WRITING_CATALOG) {
    assert.ok(WRITING_CATEGORIES.includes(item.category));
    assert.ok(item.fields.length > 0);
  }
});

test('search ignores accents and combines category and favorite filters', () => {
  assert.ok(filterWritingCatalog('apelacion laboral').some((item) => item.id === 'apelacion-laboral'));
  const results = filterWritingCatalog('alimentos', 'Familia', new Set(['demanda-alimentos']));
  assert.deepEqual(results.map((item) => item.id), ['demanda-alimentos']);
  assert.deepEqual(filterWritingCatalog('sin coincidencias'), []);
});
