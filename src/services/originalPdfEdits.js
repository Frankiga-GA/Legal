import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function findPdfEditOverflow(edits) {
  const document = await PDFDocument.create();
  const fonts = {};
  const overflow = [];
  for (const [id, edit] of Object.entries(edits)) {
    const family = edit.fontChoice || edit.item.family;
    if (!fonts[family]) fonts[family] = await document.embedFont(StandardFonts[family]);
    const width = fonts[family].widthOfTextAtSize(edit.text, edit.item.size);
    if (width * 0.75 > edit.item.pdfWidth) {
      overflow.push({ id, text: edit.text, maxWidth: edit.item.pdfWidth, width });
    }
  }
  return overflow;
}

// Draw localized visual replacements on a copy of the original pages.
// This is not redaction. The original text may remain in the PDF content.
export async function applyOriginalPdfEdits(bytes, edits) {
  const output = await PDFDocument.load(bytes);
  const fonts = {};
  const supported = ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic',
    'Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique',
    'Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'];
  for (const { item, text, page, fontChoice = item.family, textColor = '#000000' } of Object.values(edits)) {
    if (!supported.includes(fontChoice)) throw new Error('Fuente no compatible.');
    if (/[\r\n]/.test(text)) throw new Error('Edita un fragmento de una sola línea.');
    if (!fonts[fontChoice]) fonts[fontChoice] = await output.embedFont(StandardFonts[fontChoice]);
    const font = fonts[fontChoice];
    const measured = font.widthOfTextAtSize(text, item.size);
    const size = measured > item.pdfWidth ? item.size * item.pdfWidth / measured : item.size;
    if (size < item.size * 0.75) throw new Error('El texto nuevo es demasiado largo para su espacio. Acórtalo antes de descargar.');
    const target = output.getPage(page - 1);
    target.drawRectangle({ x: item.pdfX, y: item.pdfY - item.size * 0.22,
      width: item.pdfWidth, height: item.size * 1.2, color: rgb(1, 1, 1) });
    const color = /^#[0-9a-f]{6}$/i.test(textColor) ? parseInt(textColor.slice(1), 16) : 0;
    target.drawText(text, { x: item.pdfX, y: item.pdfY, size, font,
      color: rgb((color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255) });
  }
  return output.save();
}
