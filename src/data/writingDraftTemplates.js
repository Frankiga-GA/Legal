import { EXTRA_WRITING_TEMPLATES } from './writingTemplatesExtra.js';

// Plantillas específicas disponibles en el editor.
const INLINE_TEMPLATES = [
  {
    id: 'demanda-alimentos',
    title: 'Demanda de Alimentos',
    description: 'Solicitud de pensión alimenticia para menores',
    icon: 'Shield',
    prompt: `Redacta una DEMANDA DE ALIMENTOS muy extensa, formal y sumamente detallada, propia de un estudio jurídico especializado en Derecho de Familia en Perú.

DATOS DEL DEMANDANTE (Representante del menor):
- Nombre: {{cliente}}
- DNI: {{dni}}

DATOS DEL DEMANDADO:
- Nombre: {{demandado}}
- Domicilio: {{domicilioDemandado}}

DATOS ESPECÍFICOS A DESARROLLAR:
- Monto solicitado: {{montoSolicitado}}
- Gastos del menor (Estado de necesidad): {{gastosMenor}}
- Ingresos del demandado (Capacidad económica): {{ingresosDemandado}}

INSTRUCCIONES DE REDACCIÓN PARA LA IA (MUY IMPORTANTE):
1. Desarrolla los hechos acreditados sobre necesidades y capacidad económica. Señala lo que falte por confirmar.
2. Incluye fundamentos jurídicos pertinentes solo cuando puedas verificar la norma aplicable.
3. Organiza los hechos de forma clara y proporcional a la información disponible.

REGLAS DE FORMATO OBLIGATORIAS:
1. AUTORIDAD:
SEÑOR JUEZ DE PAZ LETRADO:

2. APERSONAMIENTO:
{{cliente}}, identificado con DNI N° {{dni}}, con domicilio procesal en {{domicilioProcesal}}; a Usted respetuosamente digo:

4. ESTRUCTURA (Debe contener estos apartados en Romanos y bien detallados):
I. PETITORIO
[Redactar el petitorio claro y directo solicitando {{montoSolicitado}} a favor del menor...]

II. FUNDAMENTOS DE HECHO
[Desarrollar la relación familiar y las necesidades con {{gastosMenor}}. Describir la capacidad económica solo según los datos disponibles: {{ingresosDemandado}}.]

III. FUNDAMENTOS JURÍDICOS
[Desarrollar la base legal, citando los Códigos y la Constitución...]

IV. MONTO DEL PETITORIO
[Reiterar el monto: {{montoSolicitado}}]

V. VÍA PROCEDIMENTAL
[Indicar la vía que corresponda si consta en las fuentes. Dejarla por confirmar si hay dudas.]

VI. MEDIOS PROBATORIOS
[Enumerar únicamente los medios probatorios disponibles.]

VII. ANEXOS
[Enumerar únicamente los anexos disponibles.]

POR TANTO:
A Usted Señor Juez solicito admitir a trámite la presente demanda, declararla fundada en su oportunidad, con expresa condena de costos y costas.`,
  },
  {
    id: 'contradiccion-mandato',
    title: 'Contradicción a Mandato Ejecutivo',
    description: 'Defensa ante una ejecución (ej. Letra de Cambio, Pagaré)',
    icon: 'Gavel',
    prompt: `Redacta un escrito de CONTRADICCIÓN AL MANDATO EJECUTIVO dirigido al JUZGADO {{juzgado}}.

DATOS DEL DEMANDADO (Cliente):
- Nombre: {{cliente}}
- DNI: {{dni}}
- Demandante: {{demandado}}
- Título valor: {{tituloValor}}
- Fundamento: {{fundamentoContradiccion}}

REGLAS DE FORMATO OBLIGATORIAS:
1. SUMILLA EXACTA:
EXPEDIENTE: {{expedienteNumero}}
ESPECIALISTA: {{especialista}}
CUADERNO: PRINCIPAL
ESCRITO: [CONFIRMAR]
SUMILLA: FORMULO CONTRADICCIÓN A MANDATO EJECUTIVO

2. AUTORIDAD: "SEÑOR JUEZ DEL JUZGADO {{juzgado}}:"

3. APERSONAMIENTO: "{{cliente}}, identificado con DNI N° {{dni}}, señalando domicilio procesal en {{domicilioProcesal}}, en el proceso seguido por {{demandado}}; a Usted respetuosamente digo:"

4. ESTRUCTURA:
I. PETITORIO (Solicito se declare fundada la contradicción por {{motivoContradiccion}})
II. FUNDAMENTOS DE HECHO (Desarrollar detalladamente: {{fundamentoContradiccion}})
III. FUNDAMENTOS JURÍDICOS
IV. MEDIOS PROBATORIOS (Enumerar 1. El mérito de la Letra, etc.)
V. ANEXOS (Enumerar 1-A Copia de DNI, 1-B Tasa judicial, etc.)

POR TANTO:
A Usted Señor Juez solicito admitir el presente escrito.`,
  },
  {
    id: 'recurso-apelacion',
    title: 'Recurso de Apelación',
    description: 'Apelación contra sentencia o auto',
    icon: 'FileText',
    prompt: `Redacta un RECURSO DE APELACIÓN dirigido al JUZGADO {{juzgado}}.

DATOS:
- Apelante: {{cliente}}, DNI: {{dni}}
- Resolución Apelada: {{numeroResolucion}} de fecha {{fechaResolucion}}
- Agravio: {{agravioPrincipal}}

REGLAS DE FORMATO OBLIGATORIAS:
1. SUMILLA EXACTA:
EXPEDIENTE: {{expedienteNumero}}
ESPECIALISTA: {{especialista}}
CUADERNO: PRINCIPAL
ESCRITO: [CONFIRMAR]
SUMILLA: INTERPONGO RECURSO DE APELACIÓN

2. AUTORIDAD: "SEÑOR JUEZ DEL JUZGADO {{juzgado}}:"

3. APERSONAMIENTO: "{{cliente}}, identificado con DNI N° {{dni}}, en los seguidos por el expediente de la referencia; a Usted respetuosamente digo:"

4. ESTRUCTURA:
I. PETITORIO (Revocar o anular la Resolución {{numeroResolucion}})
II. EXPRESIÓN DE AGRAVIOS (Desarrollar: {{agravioPrincipal}})
III. ERRORES DE HECHO Y DERECHO
IV. FUNDAMENTACIÓN JURÍDICA
V. ANEXOS (1-A Copia de DNI, 1-B Tasa judicial por apelación)

POR TANTO:
A Usted Señor Juez solicito conceder la apelación.`,
  },
  {
    id: 'demanda-desalojo',
    title: 'Demanda de Desalojo',
    description: 'Desalojo por falta de pago u ocupación precaria',
    icon: 'Gavel',
    prompt: `Redacta una DEMANDA DE DESALOJO por {{tipoDemanda}} dirigida al JUZGADO {{juzgado}} de {{distritoJudicial}}.

DATOS DEL DEMANDANTE:
- Nombre: {{cliente}}
- DNI/RUC: {{dni}}
- Domicilio procesal: {{domicilioProcesal}}

DATOS DEL DEMANDADO:
- Nombre: {{demandado}}
- Domicilio: {{domicilioDemandado}}

DATOS DEL INMUEBLE:
- Dirección: {{inmueble}}
- Descripción: {{descripcionInmueble}}

RELACIÓN CONTRACTUAL:
- Tipo de contrato: {{tipoContrato}}
- Fecha de inicio: {{fechaInicio}}
- Fecha de vencimiento: {{fechaVencimiento}}
- Monto de renta mensual: {{montoRenta}}
- {{detallesIncumplimiento}}

Escribe la demanda en formato profesional con los siguientes títulos numerados en romanos:
I. DEMANDANTE
II. DEMANDADO
III. PETITORIO
IV. FUNDAMENTOS DE HECHO
V. FUNDAMENTOS DE DERECHO
VI. MONTO DEL PETITORIO
VII. VÍA PROCEDIMENTAL
VIII. MEDIOS PROBATORIOS
IX. ANEXOS`,
  },
  {
    id: 'carta-notarial',
    title: 'Carta Notarial',
    description: 'Requiere pago, desalojo o cese de actividad',
    icon: 'Mail',
    prompt: `Redacta una CARTA NOTARIAL sumamente extensa, detallada y de muy alto nivel jurídico en Perú. Inspírate en el estilo de los mejores estudios de abogados corporativos.

DATOS DEL DESTINATARIO:
- Dirigida a: {{destinatario}}
- Domicilio: {{domicilioDestinatario}}

DATOS DEL REMITENTE (Cliente):
- De: {{cliente}}
- Identificado con {{tipoDocumento}} N° {{dni}}
- Domicilio: {{domicilioCliente}}

ASUNTO PRINCIPAL / MATERIA:
{{asuntoCarta}}

HECHOS Y FUNDAMENTOS A DESARROLLAR:
{{cuerpoCarta}}

PLAZO: {{plazoDias}} días hábiles.
TIPO DE INTIMACIÓN: {{tipoIntimacion}}.

INSTRUCCIONES DE REDACCIÓN PARA LA IA (MUY IMPORTANTE):
Usa un lenguaje formal y una extensión acorde con los hechos disponibles. Organiza la carta con las siguientes secciones cuando correspondan:

CARTA NOTARIAL
[Añadir 2 o 3 líneas de título central describiendo el objetivo, ej: "REQUERIMIENTO DE PAGO Y RESOLUCIÓN DE CONTRATO / INVITACIÓN A CONCILIACIÓN"]

[Nombre del Destinatario: {{destinatario}}]
[Dirección: {{domicilioDestinatario}}]

Estimados señores (o señor/a):

I. ANTECEDENTES Y HECHOS RELEVANTES
[Desarrollar los hechos en varios sub-puntos numerados, ej: 1.1., 1.2., 1.3., detallando cronológicamente el vínculo jurídico, las obligaciones, y el incumplimiento. Sé muy exhaustivo].

II. MARCO NORMATIVO APLICABLE
[Explicar las normas pertinentes que puedan verificarse. Evitar atribuir infracciones sin sustento.]

III. RESPONSABILIDAD JURÍDICA Y DAÑOS
[Explicar los daños generados (daño emergente, lucro cesante, daño moral, etc.) y la responsabilidad civil, penal o administrativa que recae sobre el destinatario].

IV. INTIMACIÓN FORMAL Y REQUERIMIENTO
Por medio de la presente carta notarial, INTIMO FORMALMENTE a usted(es) a:
[Listar las exigencias de forma imperativa y numerada, ej: 4.1. PAGAR DE INMEDIATO..., 4.2. ABSTENERSE DE..., 4.3. CUMPLIR CON...].

V. PLAZO Y APERCIBIMIENTO
Para ello, otorgo un plazo de {{plazoDias}} DÍAS HÁBILES contados desde la recepción de la presente.
CUMPLIDO EL PLAZO y de no tener respuesta favorable, procederé de inmediato a:
[Mencionar únicamente las acciones indicadas por el usuario y pertinentes al requerimiento.]

Vencido dicho plazo, asumirá(n) la plena responsabilidad por las consecuencias jurídicas, administrativas y patrimoniales que ello pudiera acarrear. La presente carta notarial servirá como medio probatorio en caso de iniciar las acciones legales correspondientes.

Atentamente,

DATOS DE CONTACTO:
Domicilio: {{domicilioCliente}}`,
  },
  {
    id: 'escrito-personalizado',
    title: 'Escrito Libre / Personalizado',
    description: 'Redacta cualquier tipo de escrito, contrato, absolución o medida cautelar',
    icon: 'PenLine',
    prompt: `Redacta un documento jurídico formal denominado {{tipoDocumentoLibre}} de alta calidad para el sistema judicial peruano.

DATOS PRINCIPALES:
- Título o Tipo de Escrito: {{tipoDocumentoLibre}}
- Cliente / Solicitante: {{cliente}}
- DNI: {{dni}}
- Juzgado / Autoridad: {{juzgado}}
- Expediente N°: {{expedienteNumero}}
- Sumilla u Objetivo: {{sumillaLibre}}

INSTRUCCIONES Y DETALLES DEL CASO:
{{instruccionesDetalladas}}

REGLAS DE FORMATO OBLIGATORIAS:
1. SUMILLA EXACTA AL INICIO:
EXPEDIENTE: {{expedienteNumero}}
ESPECIALISTA: {{especialista}}
CUADERNO: PRINCIPAL
SUMILLA: {{sumillaLibre}}

2. AUTORIDAD: "SEÑOR JUEZ DEL {{juzgado}}:" (o la autoridad competente según el tipo de documento).

3. APERSONAMIENTO: "{{cliente}}, identificado con DNI N° {{dni}}, a Usted respetuosamente digo:"

4. ESTRUCTURA COMPLETA:
I. PETITORIO
II. FUNDAMENTOS DE HECHO (Desarrollar amplia y elocuentemente en base a: {{instruccionesDetalladas}})
III. FUNDAMENTOS JURÍDICOS (Citar normas del Código Procesal Civil, Código Civil o Constitución peruana aplicables)
IV. MEDIOS PROBATORIOS
V. ANEXOS

POR TANTO:
A Usted solicito proveer conforme a ley.`,
  }
];

const legacyCategories = {
  'demanda-alimentos': 'Familia', 'contradiccion-mandato': 'Civil', 'recurso-apelacion': 'Trámite general',
  'demanda-desalojo': 'Civil', 'carta-notarial': 'Trámite general', 'escrito-personalizado': 'Personalizado',
};
export const WRITING_TEMPLATES = [
  ...INLINE_TEMPLATES.map((template) => ({ ...template, category: legacyCategories[template.id] })),
  ...EXTRA_WRITING_TEMPLATES,
];
export const getWritingTemplate = (id) => WRITING_TEMPLATES.find((t) => t.id === id);

