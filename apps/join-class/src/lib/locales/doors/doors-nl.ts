// Dutch words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'Typ de klascode',
	'door.code.enter': 'Binnengaan',
	'front.back': 'Terug naar je spel',
	'front.back.over': 'Dat spel is afgelopen.',
	'login.title': 'Inloggen voor leraren',
	'login.tagline':
		'Log in met Google om spellen voor je klas voor te bereiden en ze op elke computer terug te vinden.',
	'login.google': 'Doorgaan met Google',
	'login.signing_in': 'Bezig met aanmelden…',
	'login.hint': 'Leerlingen hoeven niet in te loggen.',
	'login.error.failed': 'Aanmelden mislukt. Probeer het opnieuw.',
	'front.title': 'Een klassengesprek dat eindigt in overeenstemming',
	'front.how.title': 'Zo verloopt een spel',
	'front.how.1.title': 'Voorbereiden',
	'front.how.2.title': 'Leerlingen doen mee',
	'front.how.3.title': 'De klas wordt het eens',
};

export default doors;
