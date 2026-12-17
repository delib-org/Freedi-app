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
	'teacher.actions.more': 'Weitere Aktionen',
	'teacher.actions.pause': 'Pausieren',
	'teacher.actions.resume': 'Fortsetzen',
	'teacher.actions.restart': 'Neu beginnen',
	'teacher.actions.restart_title': 'Die Stunde neu beginnen?',
	'teacher.actions.restart_body':
		'Die Stunde geht zurück zum ersten Schritt. Was die Schülerinnen und Schüler geschrieben, bewertet und gewählt haben, bleibt erhalten.',
	'teacher.actions.restart_yes': 'Neu beginnen',
	'teacher.actions.archive_title': 'Die Stunde ins Archiv verschieben?',
	'teacher.actions.archive_body': 'Sie lässt sich jederzeit aus dem Archiv zurückholen.',
	'teacher.actions.paused_done': 'Stunde pausiert: {{name}}',
	'teacher.actions.resumed_done': 'Stunde läuft weiter: {{name}}',
	'teacher.actions.restarted_done': 'Stunde wieder am Anfang: {{name}}',
	'classPlan.single_game': 'Spiel: {{name}}',
};

export default teacherHome;
