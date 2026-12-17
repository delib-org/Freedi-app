// ES strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../es.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'Mis clases',
	'teacher.home.current': 'Continúa desde aquí',
	'teacher.row.continue': 'Volver a la clase',
	'teacher.home.recent': 'Clases recientes',
	'teacher.home.classes': 'Grupos',
	'teacher.summary.lessons': 'Clases: {{n}} · última: {{when}}',
	'teacher.summary.none': 'Aún no hay clases',
	'classPlan.games': 'Juegos: {{list}}',
	'teacher.when.today': 'hoy',
	'teacher.when.yesterday': 'ayer',
	'teacher.class.empty': 'Aún no hay clases con este grupo.',
	'teacher.class.not_found':
		'No encontramos este grupo. Puede que se haya borrado o que el enlace sea incorrecto.',
	'teacher.class.from': 'De: {{plan}}',
	'teacher.archive.action': 'Archivar',
	'teacher.archive.running': 'Una clase que sigue abierta no se puede archivar. Termínala primero.',
	'teacher.archive.done': '«{{name}}» se archivó',
	'teacher.archive.restored': '«{{name}}» se restauró',
	'teacher.archive.title': 'Archivo ({{n}})',
	'teacher.archive.help':
		'Se guarda aquí con todo lo que escribió el alumnado. «Restaurar» lo devuelve a tus listas.',
	'teacher.archive.plans': 'Planes de clase',
	'teacher.archive.games': 'Juegos',
	'teacher.archive.lessons': 'Clases',
	'classPlan.archived': 'Este plan de clase está archivado',
	'game.archived': 'Este juego está archivado',
	'teacher.actions.more': 'Más acciones',
	'teacher.actions.pause': 'Pausar',
	'teacher.actions.resume': 'Reanudar',
	'teacher.actions.restart': 'Empezar de nuevo',
	'teacher.actions.restart_title': '¿Empezar la clase de nuevo?',
	'teacher.actions.restart_body':
		'La clase vuelve al primer paso. Lo que el alumnado escribió, valoró y eligió se conserva.',
	'teacher.actions.restart_yes': 'Empezar de nuevo',
	'teacher.actions.archive_title': '¿Mover la clase al archivo?',
	'teacher.actions.archive_body': 'Puedes recuperarla del archivo en cualquier momento.',
	'teacher.actions.paused_done': 'Clase en pausa: {{name}}',
	'teacher.actions.resumed_done': 'La clase continúa: {{name}}',
	'teacher.actions.restarted_done': 'La clase volvió al inicio: {{name}}',
	'classPlan.single_game': 'Juego: {{name}}',
};

export default teacherHome;
