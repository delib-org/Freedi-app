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
};

export default teacherHome;
