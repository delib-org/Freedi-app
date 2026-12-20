import type { FeedbackWords } from '@/lib/feedback/feedbackWords';

const words: FeedbackWords = {
	tab: 'Schreibt uns',
	tabDraft: 'Schreibt uns (eine angefangene Nachricht)',
	to: 'Das geht an das Team, das die App gebaut hat',
	messageLabel: 'Was möchtet ihr uns sagen?',
	messagePlaceholder: 'Funktioniert etwas nicht? Eine Idee?',
	attached:
		'Wir fügen selbst hinzu: den Bildschirm, auf dem ihr seid, das Spiel und den Schritt, euren Namen im Spiel und euer Gerät',
	attachedTeacher:
		'Wir fügen selbst hinzu: den Bildschirm, auf dem ihr seid, das Spiel und den Schritt, euer Konto und euer Gerät',
	contactLegend: 'Möchtet ihr eine Antwort? (freiwillig)',
	email: 'E-Mail',
	phone: 'Telefon',
	firstName: 'Vorname',
	phoneHint: 'Mit Telefonnummer bitte auch einen Vornamen angeben',
	send: 'Senden',
	sending: 'Wird gesendet…',
	close: 'Schließen',
	sentTitle: 'Danke, die Nachricht wurde gesendet',
	sentContact: 'Wir schreiben oder rufen an, wenn wir eine Frage haben',
	sentAgain: 'Noch eine Nachricht schreiben',
	problems: {
		empty: 'Schreibt zuerst ein paar Worte',
		long: 'Die Nachricht ist zu lang. Kürzt sie etwas',
		email: 'Prüft die E-Mail-Adresse',
		phone: 'Prüft die Telefonnummer',
		name: 'Gebt einen Vornamen an, damit wir wissen, nach wem wir fragen',
		offline: 'Keine Verbindung. Eure Nachricht ist noch da. Versucht es gleich noch einmal',
		limit: 'Zu viele Nachrichten. Versucht es später noch einmal',
		generic: 'Die Nachricht wurde nicht gesendet. Versucht es noch einmal',
	},
};

export default words;
