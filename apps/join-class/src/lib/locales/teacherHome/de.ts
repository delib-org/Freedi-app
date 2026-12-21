// DE strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../de.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Spiele',
	'teacher.home.current': 'Hier geht es weiter',
	'teacher.row.continue': 'Weiter zum Spiel',
	'teacher.home.recent': 'Letzte Spiele',
	'teacher.home.classes': 'Meine Klassen',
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
	'teacher.archive.plans': 'Spielpläne',
	'teacher.archive.games': 'Aktivitäten',
	'teacher.archive.lessons': 'Spiele',
	'classPlan.archived': 'Dieser Spielplan ist archiviert',
	'game.archived': 'Diese Aktivität ist archiviert',
	'teacher.actions.more': 'Weitere Aktionen',
	'teacher.actions.pause': 'Pausieren',
	'teacher.actions.resume': 'Aktivieren',
	'teacher.actions.restart': 'Neu beginnen',
	'teacher.actions.restart_title': 'Das Spiel neu beginnen?',
	'teacher.actions.restart_body':
		'Das Spiel geht zurück zum ersten Schritt. Was die Schülerinnen und Schüler geschrieben, bewertet und gewählt haben, bleibt erhalten.',
	'teacher.actions.restart_yes': 'Neu beginnen',
	'teacher.actions.archive_title': 'Das Spiel ins Archiv verschieben?',
	'teacher.actions.archive_body': 'Es lässt sich jederzeit aus dem Archiv zurückholen.',
	'teacher.actions.paused_done': 'Spiel pausiert: {{name}}',
	'teacher.actions.resumed_done': 'Spiel aktiviert: {{name}}',
	'teacher.actions.restarted_done': 'Spiel wieder am Anfang: {{name}}',
	'classPlan.single_game': 'Aktivität: {{name}}',
	'teacher.classes.new': 'Neue Klasse',
	'teacher.classes.name_label': 'Name der Klasse',
	'teacher.classes.name_placeholder': 'z. B. 9c',
	'teacher.classes.school_label': 'An welcher Schule?',
	'teacher.classes.create': 'Klasse eröffnen',
	'teacher.classes.name_missing': 'Geben Sie der Klasse einen Namen',
	'teacher.classes.school_missing': 'Wählen Sie eine Schule',
	'teacher.classes.failed': 'Speichern nicht möglich. Bitte erneut versuchen.',
	'teacher.classes.rename': 'Klasse umbenennen',
	'teacher.classes.archive_title': 'Klasse ins Archiv verschieben?',
	'teacher.classes.archive_body':
		'Ihre Spiele und Ergebnisse bleiben erhalten. Sie können sie jederzeit aus dem Archiv zurückholen.',
	'teacher.classes.archived': 'Diese Klasse ist im Archiv',
	'teacher.classes.archived_done': 'Die Klasse ist jetzt im Archiv: {{name}}',
	'teacher.classes.restored_done': 'Die Klasse ist zurück aus dem Archiv: {{name}}',
	'teacher.classes.created_done': 'Die Klasse wurde eröffnet: {{name}}',
	'teacher.classes.renamed_done': 'Die Klasse wurde umbenannt: {{name}}',
	'teacher.archive.classes': 'Klassen',
};

export default teacherHome;
