// German words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'Klassencode eingeben',
	'door.code.enter': 'Beitreten',
	'front.back': 'Zurück zu deinem Spiel',
	'front.back.over': 'Dieses Spiel ist zu Ende.',
	'login.title': 'Anmeldung für Lehrkräfte',
	'login.tagline':
		'Melde dich mit Google an, um Spiele für deine Klasse vorzubereiten und auf jedem Computer wiederzufinden.',
	'login.google': 'Mit Google fortfahren',
	'login.signing_in': 'Anmeldung läuft…',
	'login.hint': 'Schülerinnen und Schüler müssen sich nicht anmelden.',
	'login.error.failed': 'Anmeldung fehlgeschlagen. Bitte erneut versuchen.',
	'front.title': 'Ein Klassengespräch, das mit einer Einigung endet',
	'front.how.title': 'So läuft ein Spiel',
	'front.how.1.title': 'Planen',
	'front.how.2.title': 'Die Schüler kommen dazu',
	'front.how.3.title': 'Die Klasse einigt sich',
};

export default doors;
