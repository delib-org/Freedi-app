// DE strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../de.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Meine Stunden',
	'teacher.home.current': 'Hier geht es weiter',
	'teacher.row.continue': 'Weiter zur Stunde',
	'teacher.home.recent': 'Letzte Stunden',
	'teacher.home.classes': 'Klassen',
	'teacher.summary.lessons': 'Stunden: {{n}} · zuletzt: {{when}}',
	'teacher.summary.none': 'Noch keine Stunden',
	'classPlan.games': 'Spiele: {{list}}',
	'teacher.when.today': 'heute',
	'teacher.when.yesterday': 'gestern',
	'teacher.class.empty': 'Noch keine Stunden mit dieser Klasse.',
	'teacher.class.not_found':
		'Diese Klasse haben wir nicht gefunden. Vielleicht wurde sie gelöscht, oder der Link stimmt nicht.',
	'teacher.class.from': 'Aus: {{plan}}',
	'teacher.archive.action': 'Archivieren',
	'teacher.archive.running':
		'Eine Stunde, die noch offen ist, kann nicht archiviert werden. Beende sie zuerst.',
	'teacher.archive.done': '„{{name}}“ wurde archiviert',
	'teacher.archive.restored': '„{{name}}“ wurde wiederhergestellt',
	'teacher.archive.title': 'Archiv ({{n}})',
	'teacher.archive.help':
		'Hier aufbewahrt, mit allem, was die Lernenden geschrieben haben. „Wiederherstellen“ holt es auf deine Listen zurück.',
	'teacher.archive.plans': 'Unterrichtspläne',
	'teacher.archive.games': 'Spiele',
	'teacher.archive.lessons': 'Stunden',
	'classPlan.archived': 'Dieser Unterrichtsplan ist archiviert',
	'game.archived': 'Dieses Spiel ist archiviert',
};

export default teacherHome;
