import { WRITING_TEMPLATES } from './writingDraftTemplates.js';

const categoryAssistants = {
  Civil: ['civis'],
  Familia: ['familia'],
  Laboral: ['laboris'],
  Penal: ['penalis'],
  Administrativo: ['adminis'],
  Constitucional: ['constitutio'],
  Comercial: ['corporatio'],
};

const specificAssistants = {
  'demanda-desalojo': ['civis', 'registral'],
  'carta-notarial': ['civis', 'registral'],
  'apelacion-administrativa': ['adminis', 'contrata-peru', 'indecopi'],
  reconsideracion: ['adminis', 'contrata-peru', 'indecopi'],
  descargos: ['adminis', 'contrata-peru', 'indecopi'],
};

const generalAssistants = ['procesalis', 'redactor-forense'];

export const writingTemplatesForAssistant = (assistant) => {
  if (!assistant || generalAssistants.includes(assistant.id) || assistant.specialty === 'General') return WRITING_TEMPLATES;
  return WRITING_TEMPLATES.filter((template) => {
    if (template.category === 'Personalizado' || template.category === 'Trámite general') return true;
    const ids = specificAssistants[template.id] || categoryAssistants[template.category] || [];
    return ids.includes(assistant.id) || (!Object.values(categoryAssistants).flat().includes(assistant.id)
      && !Object.values(specificAssistants).flat().includes(assistant.id)
      && template.category === assistant.specialty);
  });
};
