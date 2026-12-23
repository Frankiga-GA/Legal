import { useState } from 'react';
import { FileText, Gavel, Shield, Mail, Loader2, Check, X, PenLine, Search } from 'lucide-react';
import { askGeminiAboutCase } from '../services/geminiService';
import DocumentPdfExport from './DocumentPdfExport';
import { exportToDocx } from '../services/docxExportService';
import { loadAllPreferencesAsync } from '../services/userPreferencesStore';
import { supabase } from '../utils/supabase';
import { buildWritingValues, buildWritingQuestion } from '../services/writingDraft';
import { EXTRA_WRITING_FIELDS } from '../data/writingTemplatesExtra';
import { WRITING_TEMPLATES, getWritingTemplate } from '../data/writingDraftTemplates';
import { normalizeCatalogText } from '../data/writingCatalog';

const ICON_MAP = { FileText, Gavel, Shield, Mail, PenLine };

const VARIABLE_RE = /\{\{(\w+)\}\}/g;

const extractVariables = (prompt) => {
  const vars = new Set();
  let m;
  while ((m = VARIABLE_RE.exec(prompt)) !== null) vars.add(m[1]);
  return [...vars];
};

const DocumentWriter = ({ caseData, onClose, onSave, firmProfile }) => {
  const [step, setStep] = useState('select');
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);
  const [customValues, setCustomValues] = useState({});
  const [editedText, setEditedText] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  
  // Nuevas funciones
  const [includeJurisprudence, setIncludeJurisprudence] = useState(false);
  const [tone, setTone] = useState('Técnico y Persuasivo');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateCategory, setTemplateCategory] = useState('');

  const template = selectedTemplateId ? getWritingTemplate(selectedTemplateId) : null;
  const categories = [...new Set(WRITING_TEMPLATES.map((item) => item.category))];
  const visibleTemplates = WRITING_TEMPLATES.filter((item) => {
    const terms = normalizeCatalogText(templateQuery).split(/\s+/).filter(Boolean);
    const text = normalizeCatalogText(`${item.title} ${item.category} ${item.description}`);
    return (!templateCategory || item.category === templateCategory) && terms.every((term) => text.includes(term));
  });
  const autoValues = buildWritingValues(caseData || {}, firmProfile || {}, selectedTemplateId);
  const allValues = { ...autoValues, ...customValues };

  const handleDownloadPdf = async () => {
    try {
      setError(null);
      setIsExportingPdf(true);

      // Siempre buscar el perfil fresco desde Supabase en el momento de generar
      const sessionResult = await supabase?.auth?.getSession();
      const userId = sessionResult?.data?.session?.user?.id;
      let freshProfile = firmProfile; // fallback al prop si falla

      if (userId) {
        const prefs = await loadAllPreferencesAsync(userId);
        freshProfile = prefs.firm;
      }

      const { pdf } = await import('@react-pdf/renderer');
      const blob = await pdf(
        <DocumentPdfExport
          caseData={caseData}
          documentText={editedText}
          title={template?.title}
          firmProfile={freshProfile}
        />
      ).toBlob();

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${template?.title?.replace(/\s+/g, '_') || 'Escrito'}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      
      // Delay revocation to ensure download starts reliably on all browsers
      setTimeout(() => URL.revokeObjectURL(url), 100);
    } catch (err) {
      console.error('Error al exportar PDF:', err);
      setError('No se pudo exportar el PDF. Intenta nuevamente.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const VARIABLE_LABELS = {
    ...EXTRA_WRITING_FIELDS,
    cliente: 'Nombre del cliente',
    dni: 'DNI/RUC',
    materia: 'Materia',
    expedienteNumero: 'N° de expediente',
    abogado: 'Nombre del abogado',
    cal: 'N° CAL',
    estudio: 'Nombre del estudio',
    juzgado: 'Juzgado',
    distritoJudicial: 'Distrito judicial',
    demandado: 'Demandado / contraparte',
    domicilioProcesal: 'Domicilio procesal',
    destinatario: 'Destinatario',
    domicilioDestinatario: 'Domicilio del destinatario',
    asuntoCarta: 'Asunto de la carta',
    tipoDocumento: 'Tipo de documento',
    domicilioCliente: 'Domicilio del cliente',
    cuerpoCarta: 'Cuerpo de la carta',
    plazoDias: 'Plazo en días',
    tipoIntimacion: 'Tipo de intimación',
    inmueble: 'Dirección del inmueble',
    descripcionInmueble: 'Descripción del inmueble',
    tipoContrato: 'Tipo de contrato',
    fechaInicio: 'Fecha de inicio',
    fechaVencimiento: 'Fecha de vencimiento',
    montoRenta: 'Monto de renta',
    detallesIncumplimiento: 'Detalles del incumplimiento',
    contenidoEscrito: 'Contenido del escrito',
    tipoDemanda: 'Tipo de demanda',
    montoSolicitado: 'Monto solicitado (Ej. S/ 1500)',
    gastosMenor: 'Gastos del menor (Colegio, salud, etc.)',
    ingresosDemandado: 'Ingresos del demandado',
    tituloValor: 'Título valor cuestionado (Ej. Letra de Cambio)',
    motivoContradiccion: 'Motivo (Ej. Inexigibilidad de la obligación)',
    fundamentoContradiccion: 'Fundamento (Ej. Llenado abusivo, no se entregó dinero)',
    numeroResolucion: 'Número de la resolución apelada',
    fechaResolucion: 'Fecha de la resolución',
    agravioPrincipal: 'Agravio principal',
    especialista: 'Especialista Legal',
    cuaderno: 'Cuaderno',
    escritoNro: 'Escrito N°',
    tipoDocumentoLibre: 'Tipo de escrito',
    sumillaLibre: 'Sumilla u objetivo',
    instruccionesDetalladas: 'Hechos e instrucciones adicionales',
  };

  const variables = template ? extractVariables(template.prompt).map((v) => ({
      name: v,
      label: VARIABLE_LABELS[v] || v,
      value: allValues[v] || '',
    })) : [];
  const filledVariables = variables.filter((item) => item.value);
  const missingVariables = variables.filter((item) => !item.value);
  const renderVariable = (v) => (
    <div key={v.name}>
      <label htmlFor={`writing-${v.name}`} className="mb-1 block text-xs font-medium text-brand-accent">{v.label}</label>
      {['instruccionesDetalladas', 'contenidoEscrito', 'cuerpoCarta', 'hechosCaso', 'pretension', 'pruebas', 'resolucion', 'agravios', 'imputaciones', 'relacionLaboral', 'conceptos', 'propuesta'].includes(v.name) ? (
        <textarea id={`writing-${v.name}`} rows={4} value={v.value}
          onChange={(e) => setCustomValues((prev) => ({ ...prev, [v.name]: e.target.value }))}
          className="w-full rounded-lg border border-white/[0.08] bg-white/[0.02] px-4 py-2.5 text-sm text-brand-ivory focus:border-brand-gold/40 focus:outline-none"
          placeholder={v.label} />
      ) : <input id={`writing-${v.name}`} type="text" value={v.value}
          onChange={(e) => setCustomValues((prev) => ({ ...prev, [v.name]: e.target.value }))}
          className="w-full rounded-lg border border-white/[0.08] bg-white/[0.02] px-4 py-2.5 text-sm text-brand-ivory placeholder:text-brand-accent/40 focus:border-brand-gold/40 focus:outline-none"
          placeholder={v.label} />}
    </div>
  );

  const handleSelect = (id) => {
    setSelectedTemplateId(id);
    setStep('review');
    setCustomValues({});
    setEditedText('');
    setError(null);
  };

  const handleGenerate = async () => {
    if (!template) return;
    setGenerating(true);
    setError(null);
    try {
      const finalQuestion = buildWritingQuestion(template, allValues, tone, includeJurisprudence);

      const result = await askGeminiAboutCase({
        caseData,
        documents: Array.isArray(caseData?.documents) ? caseData.documents : [],
        notes: Array.isArray(caseData?.notes) ? caseData.notes : [],
        importantDates: Array.isArray(caseData?.importantDates) ? caseData.importantDates : [],
        officialReferences: Array.isArray(caseData?.officialReferences) ? caseData.officialReferences : [],
        question: finalQuestion,
        retrievalQuery: `${template.title} ${caseData?.summary || ''}`,
      });
      const text = typeof result === 'string' ? result : result?.text;
      if (!text?.trim()) throw new Error('La IA devolvió un borrador vacío. Intenta nuevamente.');
      // Mantener las negritas (**), limpiar otros marcadores de markdown
      const cleaned = text
        .replace(/^###?\s+/gm, '')
        .replace(/^\s*[-*]\s+/gm, '')
        .trim();
      setEditedText(cleaned);
      setStep('result');
    } catch (e) {
      setError(e.message || 'Error al generar el documento');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (saving || !editedText.trim()) return;
    setSaving(true);
    setError(null);
    const doc = {
      id: `doc-${Date.now()}`,
      name: `${template?.title || 'Escrito'} - ${new Date().toLocaleDateString('es-PE')}`,
      date: new Date().toISOString().split('T')[0],
      content: editedText,
      source: 'generated',
    };
    try {
      const saved = await onSave(doc);
      if (saved === false) {
        setError('No se pudo guardar el borrador. Tu texto sigue disponible para reintentar.');
        return;
      }
      onClose();
    } catch {
      setError('No se pudo guardar el borrador. Tu texto sigue disponible para reintentar.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadWord = async () => {
    setError(null);
    try {
      await exportToDocx(editedText, `${template?.title?.replace(/\s+/g, '_') || 'Escrito'}.docx`);
    } catch {
      setError('No se pudo exportar Word. Intenta nuevamente.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4">
      <div className="relative flex max-h-[calc(100dvh-1rem)] min-h-0 w-full min-w-0 max-w-3xl flex-col rounded-2xl border border-white/[0.08] bg-brand-dark shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-3 py-3 sm:px-6 sm:py-4">
          <h2 className="text-lg font-bold text-brand-ivory">
            {step === 'select' ? 'Redactar Escrito' : template?.title || 'Redactar Escrito'}
          </h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-brand-accent hover:bg-white/[0.06] hover:text-brand-ivory transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4 sm:p-6">
          {error && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>
          )}

          {step === 'select' && (<>
            <div className="space-y-3">
              <p className="text-sm text-brand-accent">Elige una plantilla para preparar un borrador con los datos del expediente.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative flex-1">
                  <span className="sr-only">Buscar plantillas</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-accent" aria-hidden="true" />
                  <input value={templateQuery} onChange={(e) => setTemplateQuery(e.target.value)} placeholder="Buscar plantilla…"
                    className="w-full rounded-lg border border-white/[0.08] bg-brand-black py-2.5 pl-10 pr-3 text-sm text-brand-ivory focus:border-brand-gold focus:outline-none" />
                </label>
                <select aria-label="Materia de la plantilla" value={templateCategory} onChange={(e) => setTemplateCategory(e.target.value)}
                  className="rounded-lg border border-white/[0.08] bg-brand-dark px-3 py-2.5 text-sm text-brand-ivory">
                  <option value="">Todas las materias</option>
                  {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </div>
              <p role="status" className="text-xs text-brand-accent">{visibleTemplates.length} opciones</p>
            </div>
            {!visibleTemplates.length && <p className="text-sm text-brand-accent">No hay plantillas que coincidan con la búsqueda.</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visibleTemplates.map((t) => {
                const Icon = ICON_MAP[t.icon] || FileText;
                return (
                  <button
                    key={t.id}
                    onClick={() => handleSelect(t.id)}
                    className="flex items-start gap-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-left transition-colors hover:border-brand-gold/30 hover:bg-white/[0.04]"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-gold/10">
                      <Icon className="h-5 w-5 text-brand-gold" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-gold">{t.category}</p>
                      <p className="text-sm font-bold text-brand-ivory">{t.title}</p>
                      <p className="mt-0.5 text-xs text-brand-accent">{t.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </>)}

          {step === 'review' && template && (
            <>
              <div className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 p-4">
                <p className="text-sm font-bold text-brand-ivory">Borrador con datos del expediente</p>
                <p className="mt-1 text-xs leading-relaxed text-brand-accent">
                  LUSTI incorporará los datos disponibles y los documentos del caso. Puedes generar el borrador sin llenar cada campo. Los datos faltantes quedarán por confirmar.
                </p>
                <p className="mt-2 text-xs font-semibold text-brand-gold">{filledVariables.length} datos disponibles · {missingVariables.length} por confirmar</p>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white/[0.02] p-4 rounded-xl border border-white/[0.06] mb-4">
                <div>
                  <label className="block text-xs font-semibold text-brand-accent mb-2 uppercase tracking-wider">Tono del escrito</label>
                  <select 
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="w-full rounded-lg border border-white/[0.08] bg-brand-dark px-3 py-2 text-sm text-brand-ivory focus:border-brand-gold/40 focus:outline-none"
                  >
                    <option value="Técnico y Persuasivo">Técnico y Persuasivo</option>
                    <option value="Firme y formal">Firme y formal</option>
                    <option value="Conciliador y Formal">Conciliador y Formal</option>
                  </select>
                </div>
                <div className="flex items-center pt-6">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={includeJurisprudence}
                      onChange={(e) => setIncludeJurisprudence(e.target.checked)}
                      className="h-4 w-4 rounded border-white/[0.1] bg-brand-dark text-brand-gold focus:ring-brand-gold/20 focus:ring-offset-0"
                    />
                    <span className="text-sm font-medium text-brand-ivory">Incluir Jurisprudencia (Citas)</span>
                  </label>
                </div>
              </div>

              {filledVariables.length > 0 && <details className="rounded-xl border border-white/[0.08] p-4">
                <summary className="cursor-pointer text-sm font-semibold text-brand-ivory">Revisar datos incorporados ({filledVariables.length})</summary>
                <div className="mt-4 space-y-3">{filledVariables.map(renderVariable)}</div>
              </details>}
              {missingVariables.length > 0 && <details className="rounded-xl border border-white/[0.08] p-4">
                <summary className="cursor-pointer text-sm font-semibold text-brand-ivory">Completar datos faltantes si los tienes ({missingVariables.length})</summary>
                <div className="mt-4 space-y-3">{missingVariables.map(renderVariable)}</div>
              </details>}
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setStep('select'); setError(null); }}
                  className="rounded-lg border border-white/[0.08] px-5 py-2.5 text-sm font-medium text-brand-accent hover:bg-white/[0.04] transition-colors"
                >
                  Volver
                </button>
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="flex items-center gap-2 rounded-lg bg-brand-gold px-6 py-2.5 text-sm font-bold text-brand-black transition-colors hover:bg-white disabled:opacity-50"
                >
                  {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />}
                  {generating ? 'Generando...' : 'Generar borrador'}
                </button>
              </div>
            </>
          )}

          {step === 'result' && (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm text-emerald-400 flex items-center gap-1.5">
                  <Check className="h-4 w-4" /> Documento generado
                </p>
              </div>
              <textarea
                value={editedText}
                onChange={(e) => setEditedText(e.target.value)}
                className="w-full min-h-[35dvh] rounded-xl border border-white/[0.08] bg-brand-black/50 p-3 text-sm text-brand-ivory font-mono leading-relaxed focus:border-brand-gold/40 focus:outline-none resize-y sm:min-h-[400px] sm:p-5"
                spellCheck={false}
              />
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  onClick={() => { setStep('select'); setError(null); }}
                  className="rounded-lg border border-white/[0.08] px-5 py-2.5 text-sm font-medium text-brand-accent hover:bg-white/[0.04] transition-colors"
                >
                  Nueva plantilla
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || !editedText.trim()}
                  className="flex items-center gap-2 rounded-lg bg-brand-ivory px-6 py-2.5 text-sm font-bold text-brand-black transition-colors hover:bg-white disabled:opacity-50"
                >
                  <FileText className="h-4 w-4" />
                  {saving ? 'Guardando...' : 'Guardar en el expediente'}
                </button>
                <button
                  onClick={handleDownloadPdf}
                  disabled={isExportingPdf}
                  className="flex items-center gap-2 rounded-lg bg-brand-accent/20 px-6 py-2.5 text-sm font-bold text-brand-ivory transition-colors hover:bg-brand-accent/30 disabled:opacity-50"
                >
                  <FileText className="h-4 w-4" />
                  {isExportingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                </button>
                <button
                  onClick={handleDownloadWord}
                  className="flex items-center gap-2 rounded-lg bg-blue-600/20 px-6 py-2.5 text-sm font-bold text-blue-400 transition-colors hover:bg-blue-600/30 border border-blue-500/30"
                >
                  <FileText className="h-4 w-4" />
                  Descargar Word
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default DocumentWriter;
