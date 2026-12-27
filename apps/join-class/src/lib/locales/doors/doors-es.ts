// Spanish words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'Escribid el código de la clase',
	'door.code.enter': 'Entrar',
	'front.back': 'Volver a tu juego',
	'front.back.over': 'Ese juego ya terminó.',
	'login.title': 'Acceso de docentes',
	'login.tagline':
		'Inicia sesión con Google para preparar juegos para tu grupo y encontrarlos en cualquier ordenador.',
	'login.google': 'Continuar con Google',
	'login.signing_in': 'Iniciando sesión…',
	'login.hint': 'Los estudiantes no necesitan iniciar sesión.',
	'login.error.failed': 'Error al iniciar sesión. Inténtalo de nuevo.',
	'front.title': 'Un debate en clase que termina en acuerdo',
	'front.how.title': 'Cómo es un juego',
	'front.how.1.title': 'Planificar',
	'front.how.2.title': 'Los alumnos entran',
	'front.how.3.title': 'La clase se pone de acuerdo',
};

export default doors;
