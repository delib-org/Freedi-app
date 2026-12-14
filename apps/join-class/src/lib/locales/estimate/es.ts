// Spanish strings of the impact estimate on proposals
// (docs/ia/join-class-impact-estimate.md 13): the line, the explanation page,
// the model page and the teacher's settings group. Spread into
// ../es.ts, so they ship in the same locale chunk. Estimate text, pack names,
// card names and block titles are content, never keys.

const estimate: Record<string, string> = {
	'estimate.label': 'Estimación',
	'estimate.kind.model': 'Según el modelo',
	'estimate.kind.hypothesis': 'Hipótesis',
	'estimate.why': '¿Por qué?',
	'estimate.why_aria': '¿Por qué? La estimación explicada',
	'estimate.arrived': 'Se añadió una estimación a vuestra propuesta',
	'estimate.back_lesson': 'Volver a la clase',
	'estimate.page.name': 'La estimación explicada',
	'estimate.page.intro_model':
		'Esta es una primera estimación, no una respuesta final. Podéis comprobarla y discutirla.',
	'estimate.page.intro_hypothesis':
		'Esta es una hipótesis de una IA. Todavía no hay un modelo detrás. Podéis comprobarla y discutirla.',
	'estimate.page.understood_mine': 'Entendí que tu propuesta es:',
	'estimate.page.understood': 'Entendí que la propuesta es:',
	'estimate.page.block.personal': 'Qué cambia para quien lo hace',
	'estimate.page.block.collective': 'Si muchos lo hacen',
	'estimate.page.block.collective_law': 'Si el Estado lo hace',
	'estimate.page.block.who_pays': 'Quién paga',
	'estimate.page.disputed': 'Hay desacuerdo sobre esto',
	'estimate.page.assumption': 'La suposición principal',
	'estimate.page.gaps': 'Lo que la estimación no tiene en cuenta',
	'estimate.page.to_model': 'Al modelo completo',
	'estimate.page.loading': 'Cargando la explicación',
	'estimate.page.gone': 'Ahora no hay una estimación para esta propuesta.',
	'estimate.model.title': 'El modelo completo',
	'estimate.model.back': 'Volver a la explicación',
	'estimate.model.pack_line': 'Modelo: {{pack}} · versión {{version}}',
	'estimate.model.claim': 'La afirmación',
	'estimate.model.plain': 'En palabras sencillas',
	'estimate.model.formulas': 'Cómo se calcula',
	'estimate.model.parameters': 'Los números que usa el modelo',
	'estimate.model.param.value': 'Valor',
	'estimate.model.param.range': 'Rango: de {{low}} a {{high}}',
	'estimate.model.param.source': 'Fuente',
	'estimate.model.status.sourced': 'Tiene fuente',
	'estimate.model.status.partial': 'Fuente parcial',
	'estimate.model.status.assumption': 'Suposición nuestra',
	'estimate.model.status.disputed': 'En disputa',
	'estimate.model.confidence': 'Cuánto se puede confiar en esto',
	'estimate.model.gaps': 'Lo que el modelo no sabe',
	'estimate.model.tests': 'Casos del pasado',
	'estimate.model.flag.law': 'Solo el Estado puede hacer esto.',
	'estimate.model.flag.paper': 'El ahorro aquí es solo sobre el papel.',
	'estimate.model.flag.late': 'Hoy no cambia nada. El efecto llega años después.',
	'estimate.model.gone': 'No encontramos este modelo.',
	'console.estimate.group': 'Estimación de impacto',
	'console.estimate.on': 'Mostrar una estimación en cada propuesta',
	'console.estimate.help':
		'Una estimación breve de IA: qué pasaría si la propuesta se llevara a cabo. Solo la ve quien escribió la propuesta, y vosotros.',
	'console.estimate.help_from_now': 'Se aplica a las propuestas enviadas o editadas desde ahora.',
	'console.estimate.pack': 'Según qué modelo',
	'console.estimate.pack_none': 'Sin modelo, solo hipótesis',
	'console.estimate.pack_help': 'Una propuesta que no encaja en el modelo recibe una hipótesis.',
	'console.estimate.classmates': 'Toda la clase ve las estimaciones al valorar',
	'console.estimate.classmates_help':
		'Apagado: solo quien escribió una propuesta ve su estimación.',
	'console.estimate.status': 'La estimación de impacto está activa · {{pack}}',
	'console.estimate.failed':
		'No hay estimación para esta propuesta. El cálculo falló y los alumnos no ven nada.',
};

export default estimate;
