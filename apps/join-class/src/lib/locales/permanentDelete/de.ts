// DE strings of "Delete permanently" on the removed list (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../de.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Endgültig löschen',
	'teacher.delete.title': '„{{name}}“ endgültig löschen?',
	'teacher.delete.body_lesson':
		'Die Stunde wird gelöscht, zusammen mit allem, was die Schülerinnen und Schüler darin geschrieben und bewertet haben: Antworten, Erwiderungen, Bewertungen und Stimmen, die Tische und der Beitrittscode.',
	'teacher.delete.body_plan':
		'Der Unterrichtsplan wird samt allen Spielen, deren Fragen und Einführungen gelöscht.',
	'teacher.delete.body_game': 'Das Spiel wird samt seinen Fragen und seiner Einführung gelöscht.',
	'teacher.delete.irreversible': 'Das lässt sich nicht rückgängig machen.',
	'teacher.delete.busy': 'Löschen …',
	'teacher.delete.done': '„{{name}}“ wurde gelöscht',
	'teacher.delete.blocked': 'Noch enthaltene Stunden: {{n}}. Zuerst entfernen und löschen.',
	'teacher.delete.refused_has_lessons': 'Es enthält noch Stunden. Zuerst entfernen und löschen.',
	'teacher.delete.refused_running': 'Eine laufende Stunde kann nicht gelöscht werden.',
	'teacher.delete.refused_not_removed':
		'Es ist nicht mehr entfernt und wurde deshalb nicht gelöscht.',
	'teacher.delete.refused_denied':
		'Nur die Lehrkraft, die ihn erstellt hat, kann ihn endgültig löschen.',
	'teacher.delete.refused_old':
		'Eine ältere Stunde kann entfernt und zurückgeholt, aber nicht endgültig gelöscht werden.',
	'teacher.delete.unfinished': 'Das Löschen wurde nicht beendet. Drücke noch einmal auf Löschen.',
};

export default permanentDelete;
