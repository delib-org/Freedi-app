// Spanish strings of teacher sign-up (`/teach/request`). Spread into ../es.ts.

const access: Record<string, string> = {
	'access.title': 'Solicitar acceso como docente',
	'access.to_school': 'Tu solicitud llega a la coordinación regional de la escuela de este enlace.',
	'access.to_admin':
		'Tu solicitud llega a los administradores del sistema, que elegirán o abrirán la escuela.',
	'access.full_name': 'Nombre completo',
	'access.school_name': 'Nombre de la escuela',
	'access.city': 'Localidad',
	'access.note': 'Nota (opcional)',
	'access.submit': 'Enviar solicitud',
	'access.submitting': 'Enviando…',
	'access.err_name': 'Escribe tu nombre completo.',
	'access.err_school': 'Escribe el nombre de la escuela.',
	'access.err_city': 'Escribe la localidad.',
	'access.err_too_long': 'Este texto es demasiado largo.',
	'access.err_unknown_school':
		'No se encontró la escuela de este enlace o está cerrada. Pide un enlace nuevo a la coordinación.',
	'access.err_limit': 'Demasiadas solicitudes esta semana. Inténtalo más tarde.',
	'access.err_generic': 'No pudimos enviar la solicitud. Inténtalo de nuevo.',
	'access.pending': 'Esperando aprobación',
	'access.for_school': 'Escuela: {{school}}',
	'access.declined': 'No aprobada',
	'access.declined_text': 'Tu solicitud no fue aprobada. Puedes enviar una nueva.',
	'access.declined_reason': 'Motivo: {{reason}}',
	'access.withdraw': 'Retirar mi solicitud',
	'access.withdraw_confirm': '¿Retirar esta solicitud?',
	'access.withdraw_yes': 'Sí, retirar',
	'access.withdraw_no': 'No, mantener',
	'access.withdraw_error': 'No pudimos retirarla. Inténtalo de nuevo.',
	'access.status_error': 'No pudimos comprobar el estado de tu solicitud.',
	'access.login_line': 'Inicia sesión con Google para solicitar acceso como docente.',
	'access.another_school':
		'Ya tienes aprobación como docente. Esta solicitud es para esta escuela.',
	'access.without_link': 'Solicitar sin enlace',
	'access.pending_text':
		'Tu solicitud se envió. Vuelve a esta página para ver la respuesta. Mientras tanto puedes preparar planes de clase e iniciar lecciones sin un grupo.',
};

export default access;
