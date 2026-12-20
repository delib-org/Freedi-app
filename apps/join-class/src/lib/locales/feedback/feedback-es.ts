import type { FeedbackWords } from '@/lib/feedback/feedbackWords';

const words: FeedbackWords = {
	tab: 'Escribidnos',
	tabDraft: 'Escribidnos (hay un mensaje empezado)',
	to: 'Esto llega al equipo que creó la aplicación',
	messageLabel: '¿Qué queréis contarnos?',
	messagePlaceholder: '¿Algo no funciona? ¿Una idea?',
	attached:
		'Añadimos nosotros: la pantalla en la que estáis, el juego y el paso, vuestro nombre en el juego y vuestro dispositivo',
	attachedTeacher:
		'Añadimos nosotros: la pantalla en la que estáis, el juego y el paso, vuestra cuenta y vuestro dispositivo',
	contactLegend: '¿Queréis respuesta? (opcional)',
	email: 'Correo electrónico',
	phone: 'Teléfono',
	firstName: 'Nombre',
	phoneHint: 'Si escribís un teléfono, escribid también un nombre',
	send: 'Enviar',
	sending: 'Enviando…',
	close: 'Cerrar',
	sentTitle: 'Gracias, el mensaje se ha enviado',
	sentContact: 'Escribiremos o llamaremos si tenemos alguna pregunta',
	sentAgain: 'Escribir otro mensaje',
	problems: {
		empty: 'Escribid primero unas palabras',
		long: 'El mensaje es demasiado largo. Acortadlo un poco',
		email: 'Revisad la dirección de correo',
		phone: 'Revisad el número de teléfono',
		name: 'Añadid un nombre, para saber por quién preguntar',
		offline: 'Sin conexión. Vuestro mensaje sigue aquí. Probad de nuevo en un momento',
		limit: 'Demasiados mensajes por ahora. Probad más tarde',
		generic: 'El mensaje no se ha enviado. Probad de nuevo',
	},
};

export default words;
