// DE strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../de.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Meine Spiele',
	'teacher.home.current': 'Hier geht es weiter',
	'teacher.row.continue': 'Weiter zum Spiel',
	'teacher.home.recent': 'Letzte Spiele',
	'teacher.home.classes': 'Klassen',
	'teacher.summary.lessons': 'Spiele: {{n}} · zuletzt: {{when}}',
	'teacher.summary.none': 'Noch keine Spiele',
	'classPlan.games': 'Aktivitäten: {{list}}',
	'teacher.when.today': 'heute',
	'teacher.when.yesterday': 'gestern',
	'teacher.class.empty': 'Noch keine Spiele mit dieser Klasse.',
	'teacher.class.not_found':
		'Diese Klasse haben wir nicht gefunden. Vielleicht wurde sie gelöscht, oder der Link stimmt nicht.',
	'teacher.class.from': 'Aus: {{plan}}',
	'teacher.archive.action': 'Archivieren',
	'teacher.archive.running':
		'Ein Spiel, das noch offen ist, kann nicht archiviert werden. Beende es zuerst.',
	'teacher.archive.done': '„{{name}}“ wurde archiviert',
	'teacher.archive.restored': '„{{name}}“ wurde wiederhergestellt',
	'teacher.archive.title': 'Archiv ({{n}})',
	'teacher.archive.help':
		'Hier aufbewahrt, mit allem, was die Lernenden geschrieben haben. „Wiederherstellen“ holt es auf deine Listen zurück.',
	'teacher.archive.plans': 'Unterrichtspläne',
	'teacher.archive.games': 'Aktivitäten',
	'teacher.archive.lessons': 'Spiele',
	'classPlan.archived': 'Dieser Unterrichtsplan ist archiviert',
	'game.archived': 'Diese Aktivität ist archiviert',
	'teacher.actions.more': 'Weitere Aktionen',
	'teacher.actions.pause': 'Pausieren',
	'teacher.actions.resume': 'Fortsetzen',
	'teacher.actions.restart': 'Neu beginnen',
	'teacher.actions.restart_title': 'Das Spiel neu beginnen?',
	'teacher.actions.restart_body':
		'Das Spiel geht zurück zum ersten Schritt. Was die Schülerinnen und Schüler geschrieben, bewertet und gewählt haben, bleibt erhalten.',
	'teacher.actions.restart_yes': 'Neu beginnen',
	'teacher.actions.archive_title': 'Das Spiel ins Archiv verschieben?',
	'teacher.actions.archive_body': 'Es lässt sich jederzeit aus dem Archiv zurückholen.',
	'teacher.actions.paused_done': 'Spiel pausiert: {{name}}',
	'teacher.actions.resumed_done': 'Spiel läuft weiter: {{name}}',
	'teacher.actions.restarted_done': 'Spiel wieder am Anfang: {{name}}',
	'classPlan.single_game': 'Aktivität: {{name}}',
};

export default teacherHome;
