/** Every word on screen, in the seven languages of the main app. Labels follow docs/ia/timer.md. */

export type Lang = 'en' | 'he' | 'ar' | 'fa' | 'de' | 'es' | 'nl';

export interface BaseStrings {
	appName: string;
	turnLength: string;
	less: string;
	more: string;
	start: string;
	pause: string;
	resume: string;
	paused: string;
	tapToPause: string;
	reset: string;
	timeUp: string;
	nextTurn: string;
	changeTurnLength: string;
	settings: string;
	gongVolume: string;
	language: string;
	close: string;
	screenMaySleep: string;
	slogan: string;
}

export const DICTIONARY: Record<Lang, BaseStrings> = {
	en: {
		appName: 'WizCol Timer',
		turnLength: 'Turn length',
		less: '15 seconds less',
		more: '15 seconds more',
		start: 'Start',
		pause: 'Pause',
		resume: 'Continue',
		paused: 'Paused · tap to continue',
		tapToPause: 'Tap the numbers to pause',
		reset: 'Reset',
		timeUp: "Time's up",
		nextTurn: 'Next speaker',
		changeTurnLength: 'Change turn length',
		settings: 'Settings',
		gongVolume: 'Gong volume',
		language: 'Language',
		close: 'Close',
		screenMaySleep: 'The screen may turn off during a turn',
		slogan: 'Supporting wise decisions',
	},
	he: {
		appName: 'WizCol Timer',
		turnLength: 'אורך התור',
		less: '15 שניות פחות',
		more: '15 שניות יותר',
		start: 'התחלה',
		pause: 'השהיה',
		resume: 'המשך',
		paused: 'בהשהיה · הקישו להמשך',
		tapToPause: 'הקישו על המספרים להשהיה',
		reset: 'איפוס',
		timeUp: 'הזמן נגמר',
		nextTurn: 'התור הבא',
		changeTurnLength: 'שינוי אורך התור',
		settings: 'הגדרות',
		gongVolume: 'עוצמת הגונג',
		language: 'שפה',
		close: 'סגירה',
		screenMaySleep: 'המסך עלול לכבות במהלך התור',
		slogan: 'תומכים בהחלטות נבונות',
	},
	ar: {
		appName: 'WizCol Timer',
		turnLength: 'مدة الدور',
		less: 'أقل بـ 15 ثانية',
		more: 'أكثر بـ 15 ثانية',
		start: 'ابدأ',
		pause: 'إيقاف مؤقت',
		resume: 'متابعة',
		paused: 'متوقف مؤقتًا · اضغط للمتابعة',
		tapToPause: 'اضغط على الأرقام للإيقاف المؤقت',
		reset: 'إعادة ضبط',
		timeUp: 'انتهى الوقت',
		nextTurn: 'الدور التالي',
		changeTurnLength: 'تغيير مدة الدور',
		settings: 'الإعدادات',
		gongVolume: 'مستوى صوت الغونغ',
		language: 'اللغة',
		close: 'إغلاق',
		screenMaySleep: 'قد تنطفئ الشاشة أثناء الدور',
		slogan: 'ندعم القرارات الحكيمة',
	},
	fa: {
		appName: 'WizCol Timer',
		turnLength: 'مدت نوبت',
		less: '15 ثانیه کمتر',
		more: '15 ثانیه بیشتر',
		start: 'شروع',
		pause: 'توقف',
		resume: 'ادامه',
		paused: 'متوقف شد · برای ادامه ضربه بزنید',
		tapToPause: 'برای توقف روی اعداد ضربه بزنید',
		reset: 'بازنشانی',
		timeUp: 'وقت تمام شد',
		nextTurn: 'نوبت بعدی',
		changeTurnLength: 'تغییر مدت نوبت',
		settings: 'تنظیمات',
		gongVolume: 'بلندی صدای گونگ',
		language: 'زبان',
		close: 'بستن',
		screenMaySleep: 'ممکن است صفحه در طول نوبت خاموش شود',
		slogan: 'پشتیبان تصمیم‌های خردمندانه',
	},
	de: {
		appName: 'WizCol Timer',
		turnLength: 'Redezeit',
		less: '15 Sekunden weniger',
		more: '15 Sekunden mehr',
		start: 'Start',
		pause: 'Pause',
		resume: 'Weiter',
		paused: 'Pausiert · zum Fortsetzen tippen',
		tapToPause: 'Zum Pausieren auf die Zahlen tippen',
		reset: 'Zurücksetzen',
		timeUp: 'Die Zeit ist um',
		nextTurn: 'Nächster Beitrag',
		changeTurnLength: 'Redezeit ändern',
		settings: 'Einstellungen',
		gongVolume: 'Gong-Lautstärke',
		language: 'Sprache',
		close: 'Schließen',
		screenMaySleep: 'Der Bildschirm kann sich während der Redezeit ausschalten',
		slogan: 'Für weise Entscheidungen',
	},
	es: {
		appName: 'WizCol Timer',
		turnLength: 'Duración del turno',
		less: '15 segundos menos',
		more: '15 segundos más',
		start: 'Empezar',
		pause: 'Pausa',
		resume: 'Seguir',
		paused: 'En pausa · toca para seguir',
		tapToPause: 'Toca los números para pausar',
		reset: 'Reiniciar',
		timeUp: 'Se acabó el tiempo',
		nextTurn: 'Siguiente turno',
		changeTurnLength: 'Cambiar la duración del turno',
		settings: 'Ajustes',
		gongVolume: 'Volumen del gong',
		language: 'Idioma',
		close: 'Cerrar',
		screenMaySleep: 'La pantalla puede apagarse durante el turno',
		slogan: 'Apoyando decisiones sabias',
	},
	nl: {
		appName: 'WizCol Timer',
		turnLength: 'Beurtduur',
		less: '15 seconden minder',
		more: '15 seconden meer',
		start: 'Start',
		pause: 'Pauze',
		resume: 'Doorgaan',
		paused: 'Gepauzeerd · tik om verder te gaan',
		tapToPause: 'Tik op de cijfers om te pauzeren',
		reset: 'Opnieuw',
		timeUp: 'De tijd is om',
		nextTurn: 'Volgende beurt',
		changeTurnLength: 'Beurtduur wijzigen',
		settings: 'Instellingen',
		gongVolume: 'Gongvolume',
		language: 'Taal',
		close: 'Sluiten',
		screenMaySleep: 'Het scherm kan uitgaan tijdens een beurt',
		slogan: 'Ondersteunt wijze beslissingen',
	},
};
