// NL strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../nl.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Mijn spellen',
	'teacher.home.current': 'Ga hier verder',
	'teacher.row.continue': 'Verder naar het spel',
	'teacher.home.recent': 'Recente spellen',
	'teacher.home.classes': 'Klassen',
	'teacher.summary.lessons': 'Spellen: {{n}} · laatste: {{when}}',
	'teacher.summary.none': 'Nog geen spellen',
	'classPlan.games': 'Activiteiten: {{list}}',
	'teacher.when.today': 'vandaag',
	'teacher.when.yesterday': 'gisteren',
	'teacher.class.empty': 'Nog geen spellen met deze klas.',
	'teacher.class.not_found':
		'We hebben deze klas niet gevonden. Misschien is ze verwijderd, of klopt de link niet.',
	'teacher.class.from': 'Uit: {{plan}}',
	'teacher.archive.action': 'Archiveren',
	'teacher.archive.running':
		'Een spel dat nog open is kan niet worden gearchiveerd. Beëindig het eerst.',
	'teacher.archive.done': '"{{name}}" is gearchiveerd',
	'teacher.archive.restored': '"{{name}}" is teruggezet',
	'teacher.archive.title': 'Archief ({{n}})',
	'teacher.archive.help':
		'Hier bewaard, met alles wat leerlingen schreven. "Terugzetten" zet het terug op je lijsten.',
	'teacher.archive.plans': 'Lesplannen',
	'teacher.archive.games': 'Activiteiten',
	'teacher.archive.lessons': 'Spellen',
	'classPlan.archived': 'Dit lesplan is gearchiveerd',
	'game.archived': 'Deze activiteit is gearchiveerd',
	'teacher.actions.more': 'Meer acties',
	'teacher.actions.pause': 'Pauzeren',
	'teacher.actions.resume': 'Hervatten',
	'teacher.actions.restart': 'Opnieuw beginnen',
	'teacher.actions.restart_title': 'Het spel opnieuw beginnen?',
	'teacher.actions.restart_body':
		'Het spel gaat terug naar de eerste stap. Wat de leerlingen schreven, beoordeelden en kozen blijft bewaard.',
	'teacher.actions.restart_yes': 'Opnieuw beginnen',
	'teacher.actions.archive_title': 'Het spel naar het archief verplaatsen?',
	'teacher.actions.archive_body': 'Je kunt het altijd uit het archief terughalen.',
	'teacher.actions.paused_done': 'Spel gepauzeerd: {{name}}',
	'teacher.actions.resumed_done': 'Spel gaat verder: {{name}}',
	'teacher.actions.restarted_done': 'Spel weer bij het begin: {{name}}',
	'classPlan.single_game': 'Activiteit: {{name}}',
};

export default teacherHome;
