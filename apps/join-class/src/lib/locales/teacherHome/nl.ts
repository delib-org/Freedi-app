// NL strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../nl.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Mijn lessen',
	'teacher.home.current': 'Ga hier verder',
	'teacher.row.continue': 'Verder naar de les',
	'teacher.home.recent': 'Recente lessen',
	'teacher.home.classes': 'Klassen',
	'teacher.summary.lessons': 'Lessen: {{n}} · laatste: {{when}}',
	'teacher.summary.none': 'Nog geen lessen',
	'classPlan.games': 'Spellen: {{list}}',
	'teacher.when.today': 'vandaag',
	'teacher.when.yesterday': 'gisteren',
	'teacher.class.empty': 'Nog geen lessen met deze klas.',
	'teacher.class.not_found':
		'We hebben deze klas niet gevonden. Misschien is ze verwijderd, of klopt de link niet.',
	'teacher.class.from': 'Uit: {{plan}}',
	'teacher.archive.action': 'Archiveren',
	'teacher.archive.running':
		'Een les die nog open is kan niet worden gearchiveerd. Beëindig hem eerst.',
	'teacher.archive.done': '"{{name}}" is gearchiveerd',
	'teacher.archive.restored': '"{{name}}" is teruggezet',
	'teacher.archive.title': 'Archief ({{n}})',
	'teacher.archive.help':
		'Hier bewaard, met alles wat leerlingen schreven. "Terugzetten" zet het terug op je lijsten.',
	'teacher.archive.plans': 'Lesplannen',
	'teacher.archive.games': 'Spellen',
	'teacher.archive.lessons': 'Lessen',
	'classPlan.archived': 'Dit lesplan is gearchiveerd',
	'game.archived': 'Dit spel is gearchiveerd',
	'teacher.actions.more': 'Meer acties',
	'teacher.actions.pause': 'Pauzeren',
	'teacher.actions.resume': 'Hervatten',
	'teacher.actions.restart': 'Opnieuw beginnen',
	'teacher.actions.restart_title': 'De les opnieuw beginnen?',
	'teacher.actions.restart_body':
		'De les gaat terug naar de eerste stap. Wat de leerlingen schreven, beoordeelden en kozen blijft bewaard.',
	'teacher.actions.restart_yes': 'Opnieuw beginnen',
	'teacher.actions.archive_title': 'De les naar het archief verplaatsen?',
	'teacher.actions.archive_body': 'Je kunt hem altijd uit het archief terughalen.',
	'teacher.actions.paused_done': 'Les gepauzeerd: {{name}}',
	'teacher.actions.resumed_done': 'Les gaat verder: {{name}}',
	'teacher.actions.restarted_done': 'Les weer bij het begin: {{name}}',
	'classPlan.single_game': 'Spel: {{name}}',
};

export default teacherHome;
