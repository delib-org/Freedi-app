/** Words of the install sheet, shown once on a device's first visit. */

import type { Lang } from './strings';

export interface InstallStrings {
	installTitle: string;
	installBody: string;
	installButton: string;
	installIosSteps: string;
	installNotNow: string;
}

export const INSTALL_DICTIONARY: Record<Lang, InstallStrings> = {
	en: {
		installTitle: 'Install the Timer',
		installBody:
			'It opens from your home screen in one tap, full screen, and works without internet.',
		installButton: 'Install',
		installIosSteps: 'Tap Share, then "Add to Home Screen".',
		installNotNow: 'Not now',
	},
	he: {
		installTitle: 'התקינו את הטיימר',
		installBody: 'נפתח במסך הבית בהקשה אחת, במסך מלא, ועובד גם בלי אינטרנט.',
		installButton: 'התקנה',
		installIosSteps: 'הקישו על "שיתוף" ואז על "הוספה למסך הבית".',
		installNotNow: 'לא עכשיו',
	},
	ar: {
		installTitle: 'ثبّت المؤقت',
		installBody: 'يفتح من الشاشة الرئيسية بلمسة واحدة، بملء الشاشة، ويعمل بدون إنترنت.',
		installButton: 'تثبيت',
		installIosSteps: 'اضغط على "مشاركة" ثم "إضافة إلى الشاشة الرئيسية".',
		installNotNow: 'ليس الآن',
	},
	fa: {
		installTitle: 'زمان‌سنج را نصب کنید',
		installBody: 'با یک ضربه از صفحهٔ اصلی، تمام‌صفحه باز می‌شود و بدون اینترنت هم کار می‌کند.',
		installButton: 'نصب',
		installIosSteps: 'روی «اشتراک‌گذاری» و سپس «افزودن به صفحهٔ اصلی» ضربه بزنید.',
		installNotNow: 'الان نه',
	},
	de: {
		installTitle: 'Timer installieren',
		installBody:
			'Öffnet mit einem Tipp vom Startbildschirm, im Vollbild, und funktioniert ohne Internet.',
		installButton: 'Installieren',
		installIosSteps: 'Tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“.',
		installNotNow: 'Nicht jetzt',
	},
	es: {
		installTitle: 'Instala el temporizador',
		installBody:
			'Se abre desde la pantalla de inicio con un toque, a pantalla completa, y funciona sin internet.',
		installButton: 'Instalar',
		installIosSteps: 'Toca Compartir y luego "Añadir a pantalla de inicio".',
		installNotNow: 'Ahora no',
	},
	nl: {
		installTitle: 'Installeer de timer',
		installBody: 'Opent met één tik vanaf je beginscherm, schermvullend, en werkt zonder internet.',
		installButton: 'Installeren',
		installIosSteps: 'Tik op Delen en dan op "Zet op beginscherm".',
		installNotNow: 'Niet nu',
	},
};
