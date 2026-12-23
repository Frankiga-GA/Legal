import { useEffect, useMemo, useState } from 'react';
import { BookOpenText, Bookmark, Check, FileText, Search, X } from 'lucide-react';
import { filterWritingCatalog, WRITING_CATEGORIES, WRITING_CATALOG } from '../data/writingCatalog';
import { SPECIFIC_WRITING_TEMPLATE_IDS } from '../data/writingTemplatesExtra';

const readFavorites = (key) => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(saved) ? saved : []);
  } catch { return new Set(); }
};

function WritingDetails({ item }) {
  return <>
    <p className="text-xs font-semibold uppercase tracking-widest text-brand-accent">Ficha del escrito</p>
    <span className="mt-4 inline-block rounded-full bg-brand-gold/15 px-3 py-1 text-xs font-semibold text-brand-gold">{item.category}</span>
    <h2 className="mt-3 text-xl font-bold">{item.title}</h2>
    <p className="mt-2 text-sm leading-relaxed text-brand-accent">{item.description}</p>
    {SPECIFIC_WRITING_TEMPLATE_IDS.has(item.id) && <p className="mt-3 text-xs font-semibold text-emerald-500">
      Plantilla disponible en Redactar del expediente
    </p>}
    <div className="mt-5 border-t border-brand-gray pt-4">
      <h3 className="text-sm font-bold">Información para preparar</h3>
      <ul className="mt-3 space-y-3">
        {item.fields.map((field) => <li key={field} className="flex items-start gap-2 text-sm text-brand-accent">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-gold" aria-hidden="true" /> {field}
        </li>)}
      </ul>
    </div>
    <p className="mt-5 rounded-lg bg-brand-black p-3 text-xs leading-relaxed text-brand-accent">
      Ficha orientativa. Verifica los requisitos aplicables al caso antes de redactar.
    </p>
  </>;
}

export default function WritingLibrary({ userId }) {
  const storageKey = `lusti-writing-favorites-${userId || 'local'}`;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState(() => readFavorites(storageKey));
  const [selectedId, setSelectedId] = useState('');
  const items = useMemo(() => filterWritingCatalog(query, category, favoritesOnly ? favorites : null),
    [query, category, favoritesOnly, favorites]);
  const selected = items.find((item) => item.id === selectedId) || items[0];

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify([...favorites])); } catch { /* almacenamiento no disponible */ }
  }, [favorites, storageKey]);

  const toggleFavorite = (id) => setFavorites((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const reset = () => { setQuery(''); setCategory(''); setFavoritesOnly(false); };

  return (
    <main className="h-full overflow-y-auto bg-brand-black text-brand-ivory">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8 lg:px-10 lg:py-9">
        <header className="rounded-2xl border border-brand-gray bg-brand-dark p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-gold">
              <BookOpenText className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-accent">Consulta jurídica</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Biblioteca de Escritos</h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-accent">
                Explora tipos de escritos y consulta qué información conviene reunir para cada uno.
              </p>
            </div>
          </div>
        </header>

        <section aria-label="Buscar escritos" className="space-y-4 rounded-2xl border border-brand-gray bg-brand-dark p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Buscar escritos</span>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-accent" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, materia o dato…"
                className="w-full rounded-lg border border-brand-gray bg-brand-black py-3 pl-10 pr-3 text-sm outline-none placeholder:text-brand-accent focus:border-brand-gold" />
            </label>
            <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly((value) => !value)}
              className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-sm font-semibold transition ${favoritesOnly ? 'border-brand-gold bg-brand-gold/15 text-brand-gold' : 'border-brand-gray text-brand-accent hover:text-brand-ivory'}`}>
              <Bookmark className="h-4 w-4" aria-hidden="true" /> Favoritos ({favorites.size})
            </button>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Filtrar por materia">
            {['', ...WRITING_CATEGORIES].map((value) => (
              <button key={value || 'all'} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${category === value ? 'border-brand-gold bg-brand-gold/15 text-brand-gold' : 'border-brand-gray text-brand-accent hover:text-brand-ivory'}`}>
                {value || 'Todas'}
              </button>
            ))}
          </div>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
          <section aria-label="Resultados del catálogo" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Escritos disponibles</h2>
              <span role="status" className="text-xs text-brand-accent">{items.length} de {WRITING_CATALOG.length}</span>
            </div>
            {!items.length && <div className="rounded-xl border border-brand-gray bg-brand-dark p-6 text-sm text-brand-accent">
              <p>No hay escritos que coincidan con estos filtros.</p>
              <button type="button" onClick={reset} className="mt-3 inline-flex items-center gap-2 font-semibold text-brand-gold">
                <X className="h-4 w-4" /> Limpiar filtros
              </button>
            </div>}
            {items.map((item) => (
              <div key={item.id}>
              <div className={`flex items-start gap-2 rounded-xl border p-3 transition ${selected?.id === item.id ? 'border-brand-gold/60 bg-brand-gold/10' : 'border-brand-gray bg-brand-dark'}`}>
                <button type="button" aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}
                  className="flex min-w-0 flex-1 items-start gap-3 rounded-lg p-1 text-left focus-visible:outline focus-visible:outline-brand-gold">
                  <span className="rounded-lg bg-brand-gray/50 p-2 text-brand-accent"><FileText className="h-4 w-4" aria-hidden="true" /></span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-semibold text-brand-gold">{item.category}</span>
                    <span className="mt-0.5 block font-bold">{item.title}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-brand-accent">{item.description}</span>
                  </span>
                </button>
                <button type="button" aria-label={`${favorites.has(item.id) ? 'Quitar de' : 'Añadir a'} favoritos: ${item.title}`}
                  aria-pressed={favorites.has(item.id)} onClick={() => toggleFavorite(item.id)}
                  className={`rounded-lg p-2 transition hover:bg-brand-gray ${favorites.has(item.id) ? 'text-brand-gold' : 'text-brand-accent'}`}>
                  <Bookmark className="h-4 w-4" fill={favorites.has(item.id) ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
              </div>
              {selectedId === item.id && <div className="mt-2 rounded-xl border border-brand-gray bg-brand-dark p-4 lg:hidden">
                <WritingDetails item={item} />
              </div>}
              </div>
            ))}
          </section>

          <aside aria-label="Ficha del escrito" className="hidden rounded-2xl border border-brand-gray bg-brand-dark p-5 lg:sticky lg:top-4 lg:block">
            {selected ? <WritingDetails item={selected} /> : <p className="text-sm text-brand-accent">Selecciona un escrito cuando haya resultados.</p>}
          </aside>
        </div>
        <p className="text-xs text-brand-accent">Los favoritos se guardan en este navegador.</p>
      </div>
    </main>
  );
}
