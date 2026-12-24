// ES strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../es.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Eliminar para siempre',
	'teacher.delete.title': '¿Eliminar «{{name}}» para siempre?',
	'teacher.delete.body_lesson':
		'Se eliminará el juego junto con todo lo que los estudiantes escribieron y valoraron en él: respuestas, réplicas, valoraciones y votos, las mesas y el código de acceso.',
	'teacher.delete.body_plan':
		'Se eliminará el plan de juego junto con todas sus actividades, sus preguntas y sus introducciones.',
	'teacher.delete.body_game':
		'Se eliminará la actividad junto con sus preguntas y su introducción.',
	'teacher.delete.running': 'El juego aún no ha terminado. Los estudiantes perderán el acceso.',
	'teacher.delete.plan_lessons':
		'Juegos hechos con este plan que también se eliminarán, con todo lo que los estudiantes escribieron y valoraron: {{n}}.',
	'teacher.delete.refused_others':
		'Otro docente tiene un juego de este plan, así que no se puede eliminar. Puedes archivarlo.',
	'teacher.delete.irreversible': 'No se puede deshacer.',
	'teacher.delete.busy': 'Eliminando…',
	'teacher.delete.done': 'Se eliminó {{name}}',
	'teacher.delete.blocked': 'Juegos que aún tiene: {{n}}. Archívalos y elimínalos primero.',
	'teacher.delete.refused_has_lessons': 'Aún tiene juegos. Archívalos y elimínalos primero.',
	'teacher.delete.refused_running': 'No se puede eliminar un juego en curso.',
	'teacher.delete.refused_not_removed': 'Ya no está en el archivo, así que no se eliminó.',
	'teacher.delete.refused_denied': 'Solo quien lo creó puede eliminarlo para siempre.',
	'teacher.delete.refused_old':
		'Un juego antiguo se puede archivar y restaurar, pero no eliminar para siempre.',
	'teacher.delete.unfinished': 'La eliminación no terminó. Pulsa eliminar de nuevo.',
};

export default permanentDelete;
