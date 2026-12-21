// NL strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../nl.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Spellen',
	'teacher.home.current': 'Ga hier verder',
	'teacher.row.continue': 'Verder naar het spel',
	'teacher.home.recent': 'Recente spellen',
	'teacher.home.classes': 'Mijn klassen',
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
	'teacher.archive.plans': 'Spelplannen',
	'teacher.archive.games': 'Activiteiten',
	'teacher.archive.lessons': 'Spellen',
	'classPlan.archived': 'Dit spelplan is gearchiveerd',
	'game.archived': 'Deze activiteit is gearchiveerd',
	'teacher.actions.more': 'Meer acties',
	'teacher.actions.pause': 'Pauzeren',
	'teacher.actions.resume': 'Activeren',
	'teacher.actions.restart': 'Opnieuw beginnen',
	'teacher.actions.restart_title': 'Het spel opnieuw beginnen?',
	'teacher.actions.restart_body':
		'Het spel gaat terug naar de eerste stap. Wat de leerlingen schreven, beoordeelden en kozen blijft bewaard.',
	'teacher.actions.restart_yes': 'Opnieuw beginnen',
	'teacher.actions.archive_title': 'Het spel naar het archief verplaatsen?',
	'teacher.actions.archive_body': 'Je kunt het altijd uit het archief terughalen.',
	'teacher.actions.paused_done': 'Spel gepauzeerd: {{name}}',
	'teacher.actions.resumed_done': 'Spel geactiveerd: {{name}}',
	'teacher.actions.restarted_done': 'Spel weer bij het begin: {{name}}',
	'classPlan.single_game': 'Activiteit: {{name}}',
	'teacher.classes.new': 'Nieuwe klas',
	'teacher.classes.name_label': 'Naam van de klas',
	'teacher.classes.name_placeholder': 'bijv. 3B',
	'teacher.classes.school_label': 'Op welke school?',
	'teacher.classes.create': 'Klas openen',
	'teacher.classes.name_missing': 'Schrijf een naam voor de klas',
	'teacher.classes.school_missing': 'Kies een school',
	'teacher.classes.failed': 'Opslaan is niet gelukt. Probeer het opnieuw.',
	'teacher.classes.rename': 'Klas hernoemen',
	'teacher.classes.archive_title': 'De klas naar het archief verplaatsen?',
	'teacher.classes.archive_body':
		'De spellen en resultaten blijven bewaard. Je kunt de klas op elk moment terughalen uit het archief.',
	'teacher.classes.archived': 'Deze klas staat in het archief',
	'teacher.classes.archived_done': 'De klas staat nu in het archief: {{name}}',
	'teacher.classes.restored_done': 'De klas is terug uit het archief: {{name}}',
	'teacher.classes.created_done': 'De klas is geopend: {{name}}',
	'teacher.classes.renamed_done': 'De klas is hernoemd: {{name}}',
	'teacher.archive.classes': 'Klassen',
};

export default teacherHome;
