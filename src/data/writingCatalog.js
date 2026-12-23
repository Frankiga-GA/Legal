// Fichas orientativas del catálogo. No contienen plantillas ni instrucciones de generación.
export const WRITING_CATEGORIES = [
  'Civil', 'Familia', 'Laboral', 'Penal', 'Administrativo', 'Constitucional', 'Comercial', 'Trámite general',
];

const entries = [
  ['demanda-desalojo', 'Demanda de desalojo', 'Civil', 'Solicita la restitución de un inmueble.', ['Identificación de las partes', 'Datos del inmueble', 'Hechos y documentos de sustento']],
  ['contestacion-civil', 'Contestación de demanda civil', 'Civil', 'Presenta la posición del demandado frente a una demanda.', ['Demanda recibida', 'Respuesta a los hechos', 'Medios probatorios']],
  ['demanda-obligacion', 'Demanda de obligación de dar suma de dinero', 'Civil', 'Plantea una pretensión de pago de dinero.', ['Datos de la obligación', 'Monto reclamado', 'Documentos de sustento']],
  ['medida-cautelar', 'Solicitud de medida cautelar', 'Civil', 'Solicita una medida provisional vinculada a una pretensión.', ['Pretensión principal', 'Medida solicitada', 'Sustento y contracautela']],
  ['demanda-alimentos', 'Demanda de alimentos', 'Familia', 'Solicita una pensión de alimentos.', ['Datos de las partes', 'Necesidades y monto solicitado', 'Documentos de sustento']],
  ['variacion-alimentos', 'Solicitud de variación de alimentos', 'Familia', 'Plantea una modificación de una pensión existente.', ['Resolución o acuerdo previo', 'Circunstancias actuales', 'Monto solicitado']],
  ['tenencia', 'Demanda de tenencia', 'Familia', 'Plantea una solicitud sobre la tenencia de un menor.', ['Datos familiares', 'Situación actual', 'Propuesta y sustento']],
  ['visitas', 'Solicitud de régimen de visitas', 'Familia', 'Propone un régimen de contacto familiar.', ['Datos familiares', 'Propuesta de visitas', 'Circunstancias relevantes']],
  ['divorcio', 'Demanda de divorcio', 'Familia', 'Plantea la disolución del vínculo matrimonial.', ['Datos del matrimonio', 'Hechos y pretensión', 'Documentos de sustento']],
  ['despido', 'Demanda por despido', 'Laboral', 'Presenta una pretensión relacionada con la terminación laboral.', ['Datos de la relación laboral', 'Hechos del cese', 'Pretensión y pruebas']],
  ['beneficios', 'Demanda de beneficios sociales', 'Laboral', 'Reclama conceptos laborales pendientes de pago.', ['Periodo laboral', 'Conceptos y montos', 'Documentos de sustento']],
  ['apelacion-laboral', 'Apelación laboral', 'Laboral', 'Solicita la revisión de una resolución laboral.', ['Resolución impugnada', 'Fecha de notificación', 'Agravios']],
  ['denuncia-penal', 'Denuncia penal', 'Penal', 'Comunica hechos que podrían tener relevancia penal.', ['Relato de los hechos', 'Datos disponibles', 'Elementos de sustento']],
  ['constitucion-actor', 'Solicitud de constitución en actor civil', 'Penal', 'Solicita la participación como actor civil en un proceso penal.', ['Datos del proceso', 'Daño alegado', 'Sustento de la solicitud']],
  ['apelacion-penal', 'Apelación penal', 'Penal', 'Plantea la revisión de una resolución penal.', ['Resolución impugnada', 'Fecha de notificación', 'Agravios']],
  ['apelacion-administrativa', 'Recurso de apelación administrativo', 'Administrativo', 'Solicita la revisión de un acto administrativo.', ['Acto impugnado', 'Fecha de notificación', 'Fundamentos del recurso']],
  ['reconsideracion', 'Recurso de reconsideración', 'Administrativo', 'Solicita reconsiderar un acto administrativo.', ['Acto cuestionado', 'Sustento de la solicitud', 'Documentos disponibles']],
  ['descargos', 'Escrito de descargos', 'Administrativo', 'Presenta una respuesta a observaciones o imputaciones administrativas.', ['Comunicación recibida', 'Respuesta a cada hecho', 'Documentos de sustento']],
  ['amparo', 'Demanda de amparo', 'Constitucional', 'Plantea una solicitud de tutela constitucional.', ['Acto cuestionado', 'Derechos invocados', 'Hechos y sustento']],
  ['habeas-data', 'Demanda de hábeas data', 'Constitucional', 'Plantea una solicitud de tutela sobre información o datos.', ['Solicitud previa', 'Respuesta recibida', 'Pretensión y sustento']],
  ['contrato-servicios', 'Contrato de prestación de servicios', 'Comercial', 'Formaliza las condiciones de un servicio.', ['Partes y servicio', 'Plazo y retribución', 'Obligaciones acordadas']],
  ['contrato-compraventa', 'Contrato de compraventa', 'Comercial', 'Documenta una operación de compraventa.', ['Partes y bien', 'Precio y forma de pago', 'Condiciones de entrega']],
  ['carta-notarial', 'Carta notarial', 'Trámite general', 'Comunica formalmente un requerimiento o hecho.', ['Destinatario', 'Asunto y hechos', 'Solicitud concreta']],
  ['apersonamiento', 'Escrito de apersonamiento', 'Trámite general', 'Comunica la comparecencia en un expediente.', ['Número de expediente', 'Datos del compareciente', 'Domicilio procesal']],
  ['copias', 'Solicitud de copias', 'Trámite general', 'Solicita copias de actuaciones o documentos.', ['Datos del expediente', 'Documentos solicitados', 'Datos del solicitante']],
  ['recurso-apelacion', 'Recurso de apelación', 'Trámite general', 'Solicita la revisión de una resolución.', ['Resolución cuestionada', 'Fecha de notificación', 'Agravios y petición']],
];

export const WRITING_CATALOG = entries.map(([id, title, category, description, fields]) => ({
  id, title, category, description, fields,
}));

export const normalizeCatalogText = (value) => String(value || '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const filterWritingCatalog = (query = '', category = '', favorites = null) => {
  const terms = normalizeCatalogText(query).split(/\s+/).filter(Boolean);
  return WRITING_CATALOG.filter((item) => {
    if (category && item.category !== category) return false;
    if (favorites && !favorites.has(item.id)) return false;
    const text = normalizeCatalogText([item.title, item.category, item.description, ...item.fields].join(' '));
    return terms.every((term) => text.includes(term));
  });
};
