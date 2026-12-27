// Persian words of the two doors: the front door (`/`) and teacher sign-in (`/login`).
// Fetched with those screens (lib/i18n.ts), so a student who scans the QR never downloads them.

const doors: Record<string, string> = {
	'front.code.label': 'کد کلاس را وارد کنید',
	'door.code.enter': 'ورود',
	'front.back': 'بازگشت به بازی',
	'front.back.over': 'آن بازی تمام شده است.',
	'login.title': 'ورود معلمان',
	'login.tagline':
		'با Google وارد شوید تا برای کلاستان بازی آماده کنید و آن‌ها را روی هر رایانه‌ای بیابید.',
	'login.google': 'ادامه با Google',
	'login.signing_in': 'در حال ورود…',
	'login.hint': 'دانش‌آموزان نیازی به ورود ندارند.',
	'login.error.failed': 'ورود ناموفق بود. دوباره تلاش کنید.',
	'front.title': 'گفت‌وگوی کلاسی که به توافق می‌رسد',
	'front.how.title': 'یک بازی چطور پیش می‌رود',
	'front.how.1.title': 'برنامه‌ریزی',
	'front.how.2.title': 'دانش‌آموزان وارد می‌شوند',
	'front.how.3.title': 'کلاس به توافق می‌رسد',
};

export default doors;
