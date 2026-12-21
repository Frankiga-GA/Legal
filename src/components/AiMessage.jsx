// =============================================================================
// src/components/AiMessage.jsx
// =============================================================================
// Renderiza la respuesta de la IA con formateo completo de Markdown:
//   - Tablas (| Aspecto | Contenido |) estilizadas como tablas HTML
//   - Negritas (**texto**), cursivas (*texto*), código (`código`)
//   - Encabezados (#, ##, ###), divisores (---), listas con viñetas y números
//   - Citas legales extraídas como chips interactivos.
// =============================================================================

import { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import CitationBadge from './CitationBadge';
import { parseCitations } from '../utils/citationParser';

/**
 * Formatea texto inline: negritas, cursivas, código y saltos de línea <br>
 */
const renderInlineFormattedText = (text) => {
  if (!text) return null;

  // Separar por etiquetas <br> o <br/>
  const parts = String(text).split(/(<br\s*\/?>)/gi);

  return parts.map((part, pIdx) => {
    if (/<br\s*\/?>/i.test(part)) {
      return <br key={pIdx} />;
    }

    // Tokenizar por **negrita**, `código` o *cursiva*
    const tokens = part.split(/(\*\*[^*]+?\*\*|`[^`]+?`|\*[^*]+?\*)/g);
    return (
      <span key={pIdx}>
        {tokens.map((token, tIdx) => {
          if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
            return (
              <strong key={tIdx} className="font-bold text-brand-ivory">
                {token.slice(2, -2)}
              </strong>
            );
          }
          if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
            return (
              <code key={tIdx} className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[11px] text-amber-300">
                {token.slice(1, -1)}
              </code>
            );
          }
          if (token.startsWith('*') && token.endsWith('*') && token.length >= 2) {
            return (
              <em key={tIdx} className="italic text-brand-accent">
                {token.slice(1, -1)}
              </em>
            );
          }
          return token;
        })}
      </span>
    );
  });
};

/**
 * Extrae las celdas de una fila de tabla Markdown
 */
const parseTableCells = (rowStr) => {
  let clean = String(rowStr || '').trim();
  if (clean.startsWith('|')) clean = clean.slice(1);
  if (clean.endsWith('|')) clean = clean.slice(0, -1);
  return clean.split('|').map((c) => c.trim());
};

/**
 * Renderiza una tabla Markdown como una tabla HTML limpia y responsiva
 */
const renderTable = (rows, blockIdx) => {
  if (!rows || rows.length === 0) return null;

  let headerRow = null;
  let dataRows = [];

  const isSeparator = (r) => /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(r.trim());

  if (rows.length >= 2 && isSeparator(rows[1])) {
    headerRow = parseTableCells(rows[0]);
    dataRows = rows.slice(2).map(parseTableCells);
  } else {
    dataRows = rows.map(parseTableCells);
  }

  return (
    <div key={blockIdx} className="my-3.5 overflow-x-auto rounded-xl border border-brand-gray bg-white/[0.015] shadow-sm">
      <table className="w-full border-collapse text-left text-xs">
        {headerRow && headerRow.length > 0 && (
          <thead>
            <tr className="border-b border-brand-gray bg-white/[0.04]">
              {headerRow.map((cell, idx) => (
                <th
                  key={idx}
                  className="px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-brand-gold border-r border-brand-gray last:border-r-0"
                >
                  {renderInlineFormattedText(cell)}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="divide-y divide-brand-gray/50">
          {dataRows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="transition-colors hover:bg-white/[0.02]"
            >
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="px-4 py-3 text-brand-ivory/90 align-top leading-relaxed border-r border-brand-gray/40 last:border-r-0 font-normal"
                >
                  {renderInlineFormattedText(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/**
 * Analiza el texto en bloques estructurales (tablas, encabezados, listas, divisores, párrafos)
 */
const parseBlocks = (rawText) => {
  const lines = String(rawText || '').split(/\r?\n/);
  const blocks = [];
  let currentTable = null;
  let currentList = null;
  let currentParagraph = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      blocks.push({ type: 'paragraph', lines: [...currentParagraph] });
      currentParagraph = [];
    }
  };

  const flushList = () => {
    if (currentList) {
      blocks.push(currentList);
      currentList = null;
    }
  };

  const flushTable = () => {
    if (currentTable) {
      blocks.push(currentTable);
      currentTable = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Línea vacía
    if (!trimmed) {
      flushParagraph();
      flushList();
      flushTable();
      continue;
    }

    // Separador horizontal (--- o ***)
    if (/^(\-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      flushList();
      flushTable();
      blocks.push({ type: 'hr' });
      continue;
    }

    // Fila de tabla Markdown (| ... |)
    const isTableRow = trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.includes('|');
    if (isTableRow) {
      flushParagraph();
      flushList();
      if (!currentTable) {
        currentTable = { type: 'table', rows: [] };
      }
      currentTable.rows.push(trimmed);
      continue;
    } else if (currentTable) {
      flushTable();
    }

    // Encabezados Markdown (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      flushTable();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        content: headingMatch[2],
      });
      continue;
    }

    // Elemento de lista (- , * , • o 1.)
    const listMatch = trimmed.match(/^([-*•]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      flushParagraph();
      flushTable();
      const isOrdered = /^\d+[.)]/.test(listMatch[1]);
      if (!currentList || currentList.isOrdered !== isOrdered) {
        flushList();
        currentList = { type: 'list', isOrdered, items: [] };
      }
      currentList.items.push(listMatch[2]);
      continue;
    } else if (currentList) {
      flushList();
    }

    // Párrafo normal
    currentParagraph.push(trimmed);
  }

  flushParagraph();
  flushList();
  flushTable();

  return blocks;
};

/**
 * Renderizador de todos los bloques de contenido
 */
const renderRichContent = (text) => {
  const blocks = parseBlocks(text);

  return blocks.map((block, idx) => {
    switch (block.type) {
      case 'table':
        return renderTable(block.rows, idx);

      case 'heading': {
        const HeadingTag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4';
        const headingStyles = {
          1: 'text-base font-bold text-brand-ivory mt-4 mb-2 tracking-tight flex items-center gap-2',
          2: 'text-sm font-bold text-brand-ivory mt-3 mb-1.5',
          3: 'text-xs font-bold uppercase tracking-wider text-brand-gold mt-3 mb-1',
          4: 'text-xs font-semibold text-brand-accent mt-2 mb-1',
        }[block.level] || 'text-sm font-bold text-brand-ivory';

        return (
          <HeadingTag key={idx} className={headingStyles}>
            {renderInlineFormattedText(block.content)}
          </HeadingTag>
        );
      }

      case 'hr':
        return <hr key={idx} className="my-3 border-brand-gray/50" />;

      case 'list': {
        const ListTag = block.isOrdered ? 'ol' : 'ul';
        return (
          <ListTag
            key={idx}
            className={`my-2 space-y-1 pl-5 ${block.isOrdered ? 'list-decimal' : 'list-disc'} text-brand-ivory/95`}
          >
            {block.items.map((item, itemIdx) => (
              <li key={itemIdx} className="leading-relaxed">
                {renderInlineFormattedText(item)}
              </li>
            ))}
          </ListTag>
        );
      }

      case 'paragraph':
      default:
        return (
          <p key={idx} className="my-2 leading-relaxed text-brand-ivory/90">
            {block.lines.map((line, lIdx) => (
              <span key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineFormattedText(line)}
              </span>
            ))}
          </p>
        );
    }
  });
};

const AiMessage = ({ content, author = 'ai' }) => {
  const [expanded, setExpanded] = useState(false);
  const citations = author === 'ai' ? parseCitations(content) : [];
  const textLength = String(content || '').length;
  const isLong = textLength > 2800;
  const visible = isLong && !expanded ? `${content.slice(0, 2800)}...` : content;

  if (author !== 'ai') {
    return (
      <p className="my-1.5 whitespace-pre-wrap leading-relaxed">{content}</p>
    );
  }

  return (
    <div>
      <div className="text-sm leading-relaxed text-brand-ivory">
        {renderRichContent(visible)}
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-gold hover:underline"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3 w-3" /> Ver menos
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" /> Ver respuesta completa ({Math.round(textLength / 5)} palabras)
            </>
          )}
        </button>
      )}

      {citations.length > 0 && (
        <div className="mt-4 border-t border-brand-gray/60 pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-accent">
            <Sparkles className="h-3 w-3 text-brand-gold" />
            Citas y Fuentes Legales
          </p>
          <div className="flex flex-wrap gap-1.5">
            {citations.map((citation) => (
              <CitationBadge
                key={`${citation.type}-${citation.label}`}
                citation={citation}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AiMessage;
