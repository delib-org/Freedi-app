export type Lang = 'en' | 'he' | 'ar' | 'fa' | 'de' | 'es' | 'nl';

export interface Strings {
	title: string;
	subtitle: string;
	label: string;
	placeholder: string;
	clear: string;
	empty: string;
	qrAlt: string;
	downloadPng: string;
	downloadSvg: string;
	copy: string;
	copied: string;
	copyFailed: string;
	tooLong: string;
}

const RTL_LANGS: ReadonlySet<Lang> = new Set<Lang>(['he', 'ar', 'fa']);

const DICTIONARY: Record<Lang, Strings> = {
	en: {
		title: 'QR code', subtitle: 'Paste a link. Your QR code appears right away.',
		label: 'Link', placeholder: 'https://…', clear: 'Clear',
		empty: 'Your QR code will appear here', qrAlt: 'QR code for the link',
		downloadPng: 'Download PNG', downloadSvg: 'Download SVG', copy: 'Copy image',
		copied: 'Copied', copyFailed: 'Copy is not available here', tooLong: 'This text is too long for a QR code',
	},
	he: {
		title: 'קוד QR', subtitle: 'הדביקו קישור וקוד ה-QR יופיע מיד.',
		label: 'קישור', placeholder: 'https://…', clear: 'ניקוי',
		empty: 'קוד ה-QR שלכם יופיע כאן', qrAlt: 'קוד QR לקישור',
		downloadPng: 'הורדת PNG', downloadSvg: 'הורדת SVG', copy: 'העתקת תמונה',
		copied: 'הועתק', copyFailed: 'ההעתקה לא זמינה כאן', tooLong: 'הטקסט ארוך מדי לקוד QR',
	},
	ar: {
		title: 'رمز QR', subtitle: 'الصق رابطًا ويظهر رمز QR فورًا.',
		label: 'الرابط', placeholder: 'https://…', clear: 'مسح',
		empty: 'سيظهر رمز QR هنا', qrAlt: 'رمز QR للرابط',
		downloadPng: 'تنزيل PNG', downloadSvg: 'تنزيل SVG', copy: 'نسخ الصورة',
		copied: 'تم النسخ', copyFailed: 'النسخ غير متاح هنا', tooLong: 'النص طويل جدًا لرمز QR',
	},
	fa: {
		title: 'کد QR', subtitle: 'پیوندی را جای‌گذاری کنید؛ کد QR فوراً نمایش داده می‌شود.',
		label: 'پیوند', placeholder: 'https://…', clear: 'پاک کردن',
		empty: 'کد QR شما اینجا نمایش داده می‌شود', qrAlt: 'کد QR برای پیوند',
		downloadPng: 'دانلود PNG', downloadSvg: 'دانلود SVG', copy: 'کپی تصویر',
		copied: 'کپی شد', copyFailed: 'کپی در اینجا ممکن نیست', tooLong: 'این متن برای کد QR بیش از حد طولانی است',
	},
	de: {
		title: 'QR-Code', subtitle: 'Link einfügen. Der QR-Code erscheint sofort.',
		label: 'Link', placeholder: 'https://…', clear: 'Leeren',
		empty: 'Dein QR-Code erscheint hier', qrAlt: 'QR-Code für den Link',
		downloadPng: 'PNG herunterladen', downloadSvg: 'SVG herunterladen', copy: 'Bild kopieren',
		copied: 'Kopiert', copyFailed: 'Kopieren ist hier nicht verfügbar', tooLong: 'Dieser Text ist für einen QR-Code zu lang',
	},
	es: {
		title: 'Código QR', subtitle: 'Pega un enlace y el código QR aparece al instante.',
		label: 'Enlace', placeholder: 'https://…', clear: 'Borrar',
		empty: 'Tu código QR aparecerá aquí', qrAlt: 'Código QR del enlace',
		downloadPng: 'Descargar PNG', downloadSvg: 'Descargar SVG', copy: 'Copiar imagen',
		copied: 'Copiado', copyFailed: 'Copiar no está disponible aquí', tooLong: 'Este texto es demasiado largo para un código QR',
	},
	nl: {
		title: 'QR-code', subtitle: 'Plak een link. Je QR-code verschijnt meteen.',
		label: 'Link', placeholder: 'https://…', clear: 'Wissen',
		empty: 'Je QR-code verschijnt hier', qrAlt: 'QR-code voor de link',
		downloadPng: 'PNG downloaden', downloadSvg: 'SVG downloaden', copy: 'Afbeelding kopiëren',
		copied: 'Gekopieerd', copyFailed: 'Kopiëren is hier niet beschikbaar', tooLong: 'Deze tekst is te lang voor een QR-code',
	},
};

export const LANGS: readonly Lang[] = ['en', 'he', 'ar', 'fa', 'de', 'es', 'nl'];

export const LANG_NAMES: Record<Lang, string> = {
	en: 'English', he: 'עברית', ar: 'العربية', fa: 'فارسی', de: 'Deutsch', es: 'Español', nl: 'Nederlands',
};

const STORAGE_KEY = 'qr.lang';

function isLang(value: string | null): value is Lang {
	return value !== null && (LANGS as readonly string[]).includes(value);
}

export const DEFAULT_LANG: Lang = 'he';

/** The visitor's saved choice, otherwise Hebrew. */
export function detectLang(): Lang {
	const stored = localStorage.getItem(STORAGE_KEY);

	return isLang(stored) ? stored : DEFAULT_LANG;
}

export function saveLang(lang: Lang): void {
	localStorage.setItem(STORAGE_KEY, lang);
}

export function stringsFor(lang: Lang): Strings {
	return DICTIONARY[lang];
}

export function dirFor(lang: Lang): 'rtl' | 'ltr' {
	return RTL_LANGS.has(lang) ? 'rtl' : 'ltr';
}
