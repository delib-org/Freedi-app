// DE strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../de.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Endgültig löschen',
	'teacher.delete.title': '„{{name}}“ endgültig löschen?',
	'teacher.delete.body_lesson':
		'Das Spiel wird gelöscht, zusammen mit allem, was die Schülerinnen und Schüler darin geschrieben und bewertet haben: Antworten, Erwiderungen, Bewertungen und Stimmen, die Tische und der Beitrittscode.',
	'teacher.delete.body_plan':
		'Der Spielplan wird samt allen Aktivitäten, deren Fragen und Einführungen gelöscht.',
	'teacher.delete.body_game': 'Die Aktivität wird samt ihren Fragen und ihrer Einführung gelöscht.',
	'teacher.delete.running':
		'Das Spiel ist noch nicht beendet. Die Schülerinnen und Schüler werden davon getrennt.',
	'teacher.delete.plan_lessons':
		'Daraus gespielte Spiele, die mitgelöscht werden, samt allem, was darin geschrieben und bewertet wurde: {{n}}.',
	'teacher.delete.refused_others':
		'Eine andere Lehrkraft hat ein Spiel aus diesem Plan, deshalb kann er nicht gelöscht werden. Du kannst ihn archivieren.',
	'teacher.delete.irreversible': 'Das lässt sich nicht rückgängig machen.',
	'teacher.delete.busy': 'Löschen …',
	'teacher.delete.done': '„{{name}}“ wurde gelöscht',
	'teacher.delete.blocked': 'Noch enthaltene Spiele: {{n}}. Zuerst archivieren und löschen.',
	'teacher.delete.refused_has_lessons': 'Es enthält noch Spiele. Zuerst archivieren und löschen.',
	'teacher.delete.refused_running': 'Ein laufendes Spiel kann nicht gelöscht werden.',
	'teacher.delete.refused_not_removed':
		'Es ist nicht mehr im Archiv und wurde deshalb nicht gelöscht.',
	'teacher.delete.refused_denied':
		'Nur die Lehrkraft, die ihn erstellt hat, kann ihn endgültig löschen.',
	'teacher.delete.refused_old':
		'Ein älteres Spiel kann archiviert und wiederhergestellt, aber nicht endgültig gelöscht werden.',
	'teacher.delete.unfinished': 'Das Löschen wurde nicht beendet. Drücke noch einmal auf Löschen.',
};

export default permanentDelete;
