// English words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'Type the class code',
	'door.code.enter': 'Enter',
	'front.back': 'Back to your game',
	'front.back.over': 'That game is over.',
	'login.title': 'Teacher sign-in',
	'login.tagline':
		'Sign in with Google to prepare games for your class and find them on any computer.',
	'login.google': 'Continue with Google',
	'login.signing_in': 'Signing in…',
	'login.hint': "Students don't need to sign in.",
	'login.error.failed': 'Sign-in failed. Please try again.',
	'front.title': 'A class discussion that ends in agreement',
	'front.how.title': 'How a game works',
	'front.how.1.title': 'Plan',
	'front.how.2.title': 'Students join',
	'front.how.3.title': 'The class agrees',
};

export default doors;
