import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { writingTemplatesForAssistant } from '../data/assistantWritingTemplates';
import { normalizeCatalogText } from '../data/writingCatalog';

export default function AssistantTemplatePicker({ assistant, onSelect, onClose }) {
  const [query, setQuery] = useState('');
  const templates = writingTemplatesForAssistant(assistant).filter((item) =>
    normalizeCatalogText(item.title + ' ' + item.category).includes(normalizeCatalogText(query)));
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3" role="dialog" aria-modal="true" aria-label="Plantillas del asistente">
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col gap-3 rounded-xl border border-brand-gray bg-brand-dark p-4 text-brand-ivory">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Plantillas de {assistant?.name || 'LUSTI'}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar plantilla"
          className="rounded-lg border border-brand-gray bg-brand-black px-3 py-2 text-sm" />
        <div className="min-h-0 space-y-2 overflow-y-auto">
          {templates.map((item) => <button key={item.id} type="button" onClick={() => onSelect(item)}
            className="block w-full rounded-lg border border-brand-gray p-3 text-left hover:border-brand-gold">
            <span className="block text-xs text-brand-gold">{item.category}</span>
            <span className="block text-sm font-semibold">{item.title}</span>
          </button>)}
          {!templates.length && <p className="text-sm text-brand-accent">No hay plantillas disponibles para esta búsqueda.</p>}
        </div>
      </div>
    </div>, document.body);
}
