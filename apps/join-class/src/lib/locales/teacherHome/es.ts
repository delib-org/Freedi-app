// ES strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../es.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Mis juegos',
	'teacher.home.current': 'Continúa desde aquí',
	'teacher.row.continue': 'Volver al juego',
	'teacher.home.recent': 'Juegos recientes',
	'teacher.home.classes': 'Grupos',
	'teacher.summary.lessons': 'Juegos: {{n}} · último: {{when}}',
	'teacher.summary.none': 'Aún no hay juegos',
	'classPlan.games': 'Actividades: {{list}}',
	'teacher.when.today': 'hoy',
	'teacher.when.yesterday': 'ayer',
	'teacher.class.empty': 'Aún no hay juegos con este grupo.',
	'teacher.class.not_found':
		'No encontramos este grupo. Puede que se haya borrado o que el enlace sea incorrecto.',
	'teacher.class.from': 'De: {{plan}}',
	'teacher.archive.action': 'Archivar',
	'teacher.archive.running': 'Un juego que sigue abierto no se puede archivar. Termínalo primero.',
	'teacher.archive.done': '«{{name}}» se archivó',
	'teacher.archive.restored': '«{{name}}» se restauró',
	'teacher.archive.title': 'Archivo ({{n}})',
	'teacher.archive.help':
		'Se guarda aquí con todo lo que escribió el alumnado. «Restaurar» lo devuelve a tus listas.',
	'teacher.archive.plans': 'Planes de clase',
	'teacher.archive.games': 'Actividades',
	'teacher.archive.lessons': 'Juegos',
	'classPlan.archived': 'Este plan de clase está archivado',
	'game.archived': 'Esta actividad está archivada',
	'teacher.actions.more': 'Más acciones',
	'teacher.actions.pause': 'Pausar',
	'teacher.actions.resume': 'Reanudar',
	'teacher.actions.restart': 'Empezar de nuevo',
	'teacher.actions.restart_title': '¿Empezar el juego de nuevo?',
	'teacher.actions.restart_body':
		'El juego vuelve al primer paso. Lo que el alumnado escribió, valoró y eligió se conserva.',
	'teacher.actions.restart_yes': 'Empezar de nuevo',
	'teacher.actions.archive_title': '¿Mover el juego al archivo?',
	'teacher.actions.archive_body': 'Puedes recuperarlo del archivo en cualquier momento.',
	'teacher.actions.paused_done': 'Juego en pausa: {{name}}',
	'teacher.actions.resumed_done': 'El juego continúa: {{name}}',
	'teacher.actions.restarted_done': 'El juego volvió al inicio: {{name}}',
	'classPlan.single_game': 'Actividad: {{name}}',
};

export default teacherHome;
