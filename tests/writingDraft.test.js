import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWritingValues, fillWritingPrompt } from '../src/services/writingDraft.js';

test('draft uses registered case and firm data and respects explicit values', () => {
  const values = buildWritingValues({ id: 'EXP-1', clientName: 'Ana', counterparty: 'Luis', summary: 'Hechos', _templateValues: { juzgado: 'Juzgado 1' } },
    { lawyerName: 'Abogada', calNumber: '123', firmName: 'Estudio' }, 'escrito-personalizado');
  assert.equal(values.cliente, 'Ana');
  assert.equal(values.abogado, 'Abogada');
  assert.equal(values.cal, '123');
  assert.equal(values.juzgado, 'Juzgado 1');
  assert.equal(values.instruccionesDetalladas, 'Hechos');
  assert.equal(values.distritoJudicial, '');
});

test('missing facts remain explicitly marked for confirmation', () => {
  const values = buildWritingValues({ clientName: 'Ana' });
  assert.equal(fillWritingPrompt('{{cliente}} / {{montoSolicitado}}', values), 'Ana / [Por confirmar: montoSolicitado]');
});
