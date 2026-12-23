import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { applyOriginalPdfEdits, findPdfEditOverflow } from '../src/services/originalPdfEdits.js';

test('localized edits retain all original pages', async () => {
  const original = await PDFDocument.create();
  const font = await original.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 21; i++) {
    original.addPage([600, 800]).drawText('Página original ' + (i + 1), { x: 50, y: 700, size: 12, font });
  }
  const bytes = await original.save();
  const overflow = await findPdfEditOverflow({
    '1:0': { text: 'Texto demasiado largo '.repeat(20), item: { family: 'Helvetica', size: 12, pdfWidth: 20 } },
    '1:1': { text: 'Bien', item: { family: 'Helvetica', size: 12, pdfWidth: 60 } },
  });
  assert.deepEqual(overflow.map((entry) => entry.id), ['1:0']);
  const edited = await applyOriginalPdfEdits(bytes, {
    '5:0': { page: 5, text: 'Texto nuevo', item: { family: 'Helvetica', size: 12, pdfX: 50, pdfY: 700, pdfWidth: 160 } },
  });
  const result = await PDFDocument.load(edited);
  assert.equal(result.getPageCount(), 21);
  assert.deepEqual(result.getPage(20).getSize(), { width: 600, height: 800 });
});

test('rejects text that cannot fit the selected space', async () => {
  const original = await PDFDocument.create();
  original.addPage();
  const bytes = await original.save();
  await assert.rejects(() => applyOriginalPdfEdits(bytes, {
    edit: { page: 1, text: 'Texto demasiado largo '.repeat(20),
      item: { family: 'Helvetica', size: 12, pdfX: 50, pdfY: 700, pdfWidth: 20 } },
  }), /demasiado largo/);
});
