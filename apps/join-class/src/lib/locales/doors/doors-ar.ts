// Arabic words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'اكتبوا رمز الصف',
	'door.code.enter': 'دخول',
	'front.back': 'العودة إلى اللعبة',
	'front.back.over': 'انتهت تلك اللعبة.',
	'login.title': 'دخول المعلّمين',
	'login.tagline': 'سجّل الدخول عبر Google لتجهيز ألعاب لصفّك والعثور عليها على أي حاسوب.',
	'login.google': 'المتابعة باستخدام Google',
	'login.signing_in': 'جارٍ تسجيل الدخول…',
	'login.hint': 'لا يحتاج الطلاب إلى تسجيل الدخول.',
	'login.error.failed': 'فشل تسجيل الدخول. حاول مرة أخرى.',
	'front.title': 'نقاش صفّي ينتهي باتفاق',
	'front.how.title': 'كيف تسير اللعبة',
	'front.how.1.title': 'التخطيط',
	'front.how.2.title': 'الطلاب ينضمّون',
	'front.how.3.title': 'الصف يتّفق',
};

export default doors;
