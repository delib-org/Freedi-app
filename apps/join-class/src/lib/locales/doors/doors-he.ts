// Hebrew words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'הקלידו את קוד הכיתה',
	'door.code.enter': 'כניסה',
	'front.back': 'חזרה למשחק',
	'front.back.over': 'המשחק הזה הסתיים.',
	'login.title': 'כניסת מורים',
	'login.tagline': 'התחברו עם Google כדי להכין משחקים לכיתה ולמצוא אותם בכל מחשב.',
	'login.google': 'המשך עם Google',
	'login.signing_in': 'מתחברים…',
	'login.hint': 'תלמידים לא צריכים להתחבר.',
	'login.error.failed': 'ההתחברות נכשלה. נסו שוב.',
	'front.title': 'דיון כיתתי שמסתיים בהסכמה',
	'front.how.title': 'איך נראה משחק',
	'front.how.1.title': 'מתכננים',
	'front.how.2.title': 'התלמידים נכנסים',
	'front.how.3.title': 'הכיתה מסכימה',
};

export default doors;
