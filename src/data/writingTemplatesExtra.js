// Plantillas de redacción por tipo de escrito. Los datos ausentes quedan para revisión.
export const EXTRA_WRITING_FIELDS = {
  cliente: 'Cliente o representado', dni: 'DNI/RUC', expedienteNumero: 'N° de expediente',
  juzgado: 'Juzgado', especialista: 'Especialista', cuaderno: 'Cuaderno', abogado: 'Abogado',
  cal: 'N° de colegiatura', estudio: 'Estudio jurídico', contraparte: 'Contraparte',
  hechosCaso: 'Resumen del expediente', pretension: 'Petición concreta', pruebas: 'Medios de sustento',
  resolucion: 'Resolución o acto cuestionado', fechaNotificacion: 'Fecha de notificación',
  agravios: 'Agravios o motivos', medida: 'Medida solicitada', bien: 'Bien o alcance de la medida',
  contracautela: 'Contracautela propuesta', menor: 'Datos del menor', propuesta: 'Propuesta solicitada',
  relacionLaboral: 'Datos de la relación laboral', conceptos: 'Conceptos y montos reclamados',
  autoridad: 'Autoridad destinataria', imputaciones: 'Observaciones o imputaciones recibidas',
  documentosSolicitados: 'Documentos solicitados', domicilioProcesal: 'Domicilio procesal',
};

const definitions = [
  ['contestacion-civil', 'Contestación de demanda civil', 'Civil', 'Responde una demanda civil con los hechos y argumentos disponibles.',
    ['contraparte', 'pretension', 'pruebas'], ['Identificación y sumilla', 'Respuesta a los hechos de la demanda', 'Fundamentos de la posición', 'Petición, medios probatorios y anexos']],
  ['demanda-obligacion', 'Demanda de obligación de dar suma de dinero', 'Civil', 'Prepara una pretensión de pago de dinero.',
    ['contraparte', 'pretension', 'pruebas'], ['Identificación de las partes', 'Petitorio y monto acreditado', 'Hechos de la obligación', 'Fundamentos, pruebas y anexos']],
  ['medida-cautelar', 'Solicitud de medida cautelar', 'Civil', 'Describe una medida solicitada y su sustento.',
    ['medida', 'bien', 'contracautela', 'pretension', 'pruebas'], ['Identificación del proceso', 'Medida y alcance solicitados', 'Sustento de la solicitud y contracautela', 'Pruebas y anexos']],
  ['tenencia', 'Demanda de tenencia', 'Familia', 'Organiza los hechos y la petición sobre tenencia.',
    ['contraparte', 'menor', 'propuesta', 'pruebas'], ['Identificación de las partes', 'Petitorio', 'Situación familiar y hechos', 'Propuesta, sustento y anexos']],
  ['visitas', 'Solicitud de régimen de visitas', 'Familia', 'Formula una propuesta de régimen de visitas.',
    ['contraparte', 'menor', 'propuesta', 'pruebas'], ['Identificación de las partes', 'Petición de régimen', 'Circunstancias familiares', 'Propuesta concreta y sustento']],
  ['despido', 'Demanda por despido', 'Laboral', 'Prepara una demanda relacionada con el cese laboral.',
    ['contraparte', 'relacionLaboral', 'pretension', 'pruebas'], ['Identificación de las partes', 'Petitorio', 'Relación laboral y hechos del cese', 'Fundamentos, pruebas y anexos']],
  ['beneficios', 'Demanda de beneficios sociales', 'Laboral', 'Ordena los conceptos laborales reclamados y sus montos.',
    ['contraparte', 'relacionLaboral', 'conceptos', 'pruebas'], ['Identificación de las partes', 'Petitorio y conceptos reclamados', 'Hechos y periodos laborales', 'Sustento y anexos']],
  ['descargos', 'Escrito de descargos', 'Administrativo', 'Prepara una respuesta a observaciones administrativas.',
    ['autoridad', 'resolucion', 'fechaNotificacion', 'imputaciones', 'pruebas'], ['Identificación del procedimiento', 'Respuesta a cada observación', 'Fundamentos y sustento', 'Petición y anexos']],
  ['apersonamiento', 'Escrito de apersonamiento', 'Trámite general', 'Prepara la comunicación de comparecencia en un expediente.',
    ['domicilioProcesal', 'pretension'], ['Sumilla e identificación', 'Comparecencia y representación', 'Domicilio procesal si consta', 'Petición y anexos disponibles']],
  ['copias', 'Solicitud de copias', 'Trámite general', 'Prepara una solicitud de copias de actuaciones o documentos.',
    ['documentosSolicitados', 'pretension'], ['Identificación del expediente y solicitante', 'Documentos requeridos', 'Petición concreta', 'Anexos disponibles']],
];

export const EXTRA_WRITING_TEMPLATES = definitions.map(([id, title, category, description, fields, sections]) => {
  const common = ['cliente', 'dni', 'expedienteNumero', 'abogado', 'cal', 'estudio', 'hechosCaso'];
  if (category !== 'Administrativo') common.push('juzgado', 'especialista', 'cuaderno');
  const variables = [...new Set([...common, ...fields])];
  const prompt = `Prepara un borrador de ${title} para revisión profesional en Perú.\n\n` +
    variables.map((key) => `${EXTRA_WRITING_FIELDS[key]}: {{${key}}}`).join('\n') +
    `\n\nOrganiza el escrito con estas secciones según corresponda al caso\n` +
    sections.map((section, index) => `${index + 1}. ${section}`).join('\n') +
    '\n\nUsa únicamente hechos y documentos disponibles. Señala los datos pendientes y evita atribuir pruebas o normas sin verificar.';
  return { id, title, category, description, icon: 'FileText', prompt };
});

export const SPECIFIC_WRITING_TEMPLATE_IDS = new Set([
  'demanda-alimentos', 'contradiccion-mandato', 'recurso-apelacion', 'demanda-desalojo', 'carta-notarial',
  ...EXTRA_WRITING_TEMPLATES.map((template) => template.id),
]);
