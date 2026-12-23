export const requestsPdfEdit = (question) =>
  /\b(?:edita(?:r|me|lo|la)?|edite|modifica(?:r|me|lo|la)?|modifique|corrige(?:me|lo|la)?|corrija|corregir|reemplaza(?:r)?|sustituye|cambia(?:r|me|lo|la)?|cambie|reescribe|actualiza(?:r)?|hazlo|hazla|mejora(?:r)?\s+(?:la|el|los|las|este|esta|sus|su))\b/i
    .test(String(question || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) ||
  /\bmejor(?:ar|a|ame|emos)\s+(?:la\s+)?reda?c+ion\b/i
    .test(String(question || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

export function validatePdfPlan(plan, items, previousEdits = {}) {
  if (!plan || !['edit', 'clarify', 'no_change'].includes(plan.status)) throw new Error('La IA no devolvió un plan válido.');
  if (plan.status !== 'edit') return { status: plan.status, message: String(plan.message || 'Indica qué cambio necesitas.'), edits: previousEdits };
  if (!Array.isArray(plan.edits) || !plan.edits.length) throw new Error('La IA no indicó cambios concretos.');
  const edits = { ...previousEdits };
  for (const change of plan.edits) {
    const entry = typeof change?.id === 'string' && Object.hasOwn(items, change.id) ? items[change.id] : null;
    if (!entry || typeof change.text !== 'string' || !change.text.trim() || /[\r\n]/.test(change.text)) {
      throw new Error('La IA propuso un cambio que no se pudo ubicar en el PDF.');
    }
    if (change.text === entry.original) delete edits[change.id];
    else edits[change.id] = { page: entry.page, item: entry.item, text: change.text };
  }
  return { status: 'edit', message: String(plan.message || 'Preparé el PDF editado. Revisa el resultado.'), edits };
}
