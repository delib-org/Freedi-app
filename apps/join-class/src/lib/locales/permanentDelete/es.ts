// ES strings of "Delete permanently" on the removed list (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../es.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Eliminar para siempre',
	'teacher.delete.title': '¿Eliminar «{{name}}» para siempre?',
	'teacher.delete.body_lesson':
		'Se eliminará la clase junto con todo lo que los estudiantes escribieron y valoraron en ella: respuestas, réplicas, valoraciones y votos, las mesas y el código de acceso.',
	'teacher.delete.body_plan':
		'Se eliminará el plan de clase junto con todos sus juegos, sus preguntas y sus introducciones.',
	'teacher.delete.body_game': 'Se eliminará el juego junto con sus preguntas y su introducción.',
	'teacher.delete.irreversible': 'No se puede deshacer.',
	'teacher.delete.busy': 'Eliminando…',
	'teacher.delete.done': 'Se eliminó {{name}}',
	'teacher.delete.blocked': 'Clases que aún tiene: {{n}}. Quítalas y elimínalas primero.',
	'teacher.delete.refused_has_lessons': 'Aún tiene clases. Quítalas y elimínalas primero.',
	'teacher.delete.refused_running': 'No se puede eliminar una clase en curso.',
	'teacher.delete.refused_not_removed':
		'Ya no está en la lista de quitados, así que no se eliminó.',
	'teacher.delete.refused_denied': 'Solo quien lo creó puede eliminarlo para siempre.',
	'teacher.delete.refused_old':
		'Una lección antigua se puede quitar y restaurar, pero no eliminar para siempre.',
	'teacher.delete.unfinished': 'La eliminación no terminó. Pulsa eliminar de nuevo.',
};

export default permanentDelete;
