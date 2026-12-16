// German strings of teacher sign-up (`/teach/request`). Spread into ../de.ts.

const access: Record<string, string> = {
	'access.title': 'Zugang als Lehrkraft beantragen',
	'access.to_school': 'Deine Anfrage geht an die regionale Koordination der Schule in diesem Link.',
	'access.to_admin':
		'Deine Anfrage geht an die Systemadministration, die die Schule auswählt oder eröffnet.',
	'access.full_name': 'Vollständiger Name',
	'access.school_name': 'Name der Schule',
	'access.city': 'Ortschaft',
	'access.note': 'Notiz (optional)',
	'access.submit': 'Anfrage senden',
	'access.submitting': 'Wird gesendet…',
	'access.err_name': 'Bitte gib deinen vollständigen Namen ein.',
	'access.err_school': 'Bitte gib den Namen der Schule ein.',
	'access.err_city': 'Bitte gib die Ortschaft ein.',
	'access.err_too_long': 'Dieser Text ist zu lang.',
	'access.err_unknown_school':
		'Die Schule in diesem Link wurde nicht gefunden oder ist geschlossen. Bitte die Koordination um einen neuen Link.',
	'access.err_limit': 'Zu viele Anfragen diese Woche. Bitte versuche es später erneut.',
	'access.err_generic': 'Die Anfrage konnte nicht gesendet werden. Bitte versuche es erneut.',
	'access.pending': 'Wartet auf Freigabe',
	'access.for_school': 'Schule: {{school}}',
	'access.declined': 'Abgelehnt',
	'access.declined_text': 'Deine Anfrage wurde nicht freigegeben. Du kannst eine neue senden.',
	'access.declined_reason': 'Grund: {{reason}}',
	'access.withdraw': 'Meine Anfrage zurückziehen',
	'access.withdraw_confirm': 'Diese Anfrage zurückziehen?',
	'access.withdraw_yes': 'Ja, zurückziehen',
	'access.withdraw_no': 'Nein, behalten',
	'access.withdraw_error': 'Das Zurückziehen ist fehlgeschlagen. Bitte versuche es erneut.',
	'access.status_error': 'Der Status deiner Anfrage konnte nicht geprüft werden.',
	'access.login_line': 'Melde dich mit Google an, um Zugang als Lehrkraft zu beantragen.',
	'access.another_school':
		'Du bist bereits als Lehrkraft freigegeben. Diese Anfrage gilt für diese Schule.',
	'access.without_link': 'Anfrage ohne Link',
	'access.pending_text':
		'Deine Anfrage wurde gesendet. Komm auf diese Seite zurück, um die Antwort zu sehen. Bis dahin kannst du Unterrichtspläne vorbereiten und Stunden ohne Klasse starten.',
};

export default access;
