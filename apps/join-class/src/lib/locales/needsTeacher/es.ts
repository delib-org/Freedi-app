// The needs game's words that only the teacher's screen draws.
const words: Record<string, string> = {
	'needs.clock.stop': 'Parar el reloj',
	'needs.clock.run': 'Poner en marcha el reloj',
	'needs.clock.add': '+ minuto',
	'needs.bar.label': 'Conducción del juego',
	'needs.bar.steps': 'Pasos del juego',
	'needs.bar.back': 'Paso atrás',
	'needs.bar.more': 'Más',
	'needs.bar.start': 'Empezar el juego',
	'needs.bar.next': 'Abrir el siguiente paso: {{name}}',
	'needs.bar.mix': 'Mezclar las necesidades',
	'needs.bar.open_pick': 'Abrir la elección a la clase',
	'needs.bar.finish': 'Terminar el juego',
	'needs.bar.back_to_plan': 'Volver a {{plan}}',
	'needs.bar.failed': 'Este paso no se cargó. Se puede volver un paso o seguir',
	'needs.end.body':
		'Los estudiantes verán que el juego terminó. Todo lo que escribieron se conserva.',
	'needs.more.qr': 'Código de entrada grande',
	'needs.more.home': 'Inicio',
	'needs.status.waiting': '{{n}} dentro · {{k}} listos',
	'needs.status.side': '{{k}} de {{n}} han elegido',
	'needs.status.joined': '{{n}} dentro',
	'needs.late.qr': '¿Llegas tarde? Escanea y entra',
	'needs.stage.own_phone': 'Cada quien en su teléfono',
	'needs.stage.students': 'estudiantes ya dentro',
	'needs.stage.phones_rest': 'Los teléfonos descansan. Todos miran la pantalla grande.',
	'needs.stage.videos': 'Videos',
	'needs.stage.video_n': 'Video {{n}}',
	'needs.stage.chosen': '{{k}} de {{n}} eligieron su posición',
	'needs.peek.go': 'Ir a este paso',
	'needs.peek.here': 'La clase ya está en este paso',
	'needs.peek.close': 'Cerrar',
	'needs.peek.minutes': '{{n}} min',
	'needs.peek.waiting.body': 'Cada estudiante en su teléfono, con el código del juego.',
	'needs.peek.opening.body':
		'Uno o dos videos explican el desafío antes de que alguien elija un lado.',
	'needs.peek.side.body':
		'Cada quien marca a solas su posición. Con esa elección se forman los grupos.',
	'needs.peek.tables.body':
		'Se sientan juntos quienes piensan distinto, así el debate ocurre dentro del grupo.',
	'needs.peek.needs.body':
		'Una ronda con reloj personal: un minuto entero para cada quien. Después cada uno escribe una necesidad con sus palabras.',
	'needs.peek.needsPick.body':
		'La IA reúne todo lo escrito en 10 necesidades con una redacción común. Cada estudiante elige 3 y las ordena.',
	'needs.peek.groupProposal.body':
		'Una ronda de ideas con reloj personal y luego una sola propuesta. La IA dice a qué necesidades responde.',
	'needs.peek.compare.body':
		'Ni nota ni me gusta. Cada quien arrastra una propuesta a cada una de sus tres necesidades. Una propuesta puede responder a varias.',
	'needs.peek.results.body':
		'Hay un grupo ganador y un campeón por necesidad, y la más difícil de responder abre la conversación.',
	'needs.peek.back.side': 'Los grupos quedan como están. Cambiar de lado no mueve a nadie.',
	'needs.peek.back.tables': 'Los grupos quedan como están.',
	'needs.peek.back.needs':
		'Las necesidades y elecciones se guardan, y se vuelve a abrir la escritura.',
	'needs.peek.back.needsPick':
		'Las elecciones se guardan y se pueden cambiar. Los puntos se vuelven a calcular.',
	'needs.peek.back.groupProposal':
		'Las propuestas se guardan. Si un grupo envía una nueva versión, la comparación empieza de nuevo.',
	'needs.peek.back.compare': 'Todo lo ya colocado se guarda.',
	'needs.peek.back.other': 'Todo lo hecho hasta ahora se guarda.',
	'needs.refusal.no_groups': 'Todavía no hay grupos',
	'needs.refusal.no_class_needs': 'Todavía no hay necesidades de la clase',
	'needs.refusal.too_few_proposals':
		'Hay menos de tres propuestas, así que aún no hay qué comparar',
	'needs.refusal.no_comparison': 'Aún no hubo comparación, así que no hay resultados que mostrar',
	'needs.refusal.not_live': 'El juego no está en marcha ahora',
	'needs.refusal.other': 'Ahora no se puede pasar. La clase sigue en el mismo paso',
	'needs.status.seated': '{{k}} de {{n}} en grupos',
	'needs.stage.groups_note':
		'En cada grupo hay estudiantes que eligieron lados distintos. Buscad vuestro nombre y sentaos juntos.',
	'needs.stage.talk_question': '¿Qué necesitáis de la solución?',
	'needs.stage.ideas_question': '¿Qué solución responde a las necesidades?',
	'needs.stage.speaking': '{{time}} cada persona. El nombre resaltado habla ahora.',
	'needs.sheet.move': 'Mover a otro grupo',
	'needs.sheet.add': 'Añadir a alguien sin grupo',
	'needs.sheet.free_pen': 'Liberar el lápiz',
	'needs.sheet.missing': 'Este grupo ya no existe',
	'needs.more.seat_again': 'Volver a repartir',
	'needs.again.title': '¿Volver a repartir la clase?',
	'needs.again.body': 'Todos pasarán a grupos nuevos, con nombres y mesas nuevos.',
	'needs.refusal.groups_write':
		'Un grupo ya está escribiendo su propuesta, así que no se puede volver a repartir',
};

export default words;
