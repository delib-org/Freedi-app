/** Words for phases and sharing (docs/ia/timer.md, v2). `{n}`, `{name}`, `{max}` are filled by `fill()`. */

import type { Lang } from './strings';

export interface PhaseStrings {
	phases: string;
	phasesAndSharing: string;
	phaseN: string;
	phaseName: string;
	addPhase: string;
	removePhase: string;
	phasesIntro: string;
	phasesFull: string;
	clearPhases: string;
	clearPhasesConfirm: string;
	cancel: string;
	done: string;
	share: string;
	shareIntro: string;
	qrAlt: string;
	copyLink: string;
	linkCopied: string;
	sendLink: string;
	back: string;
	phasesLoaded: string;
	linkInvalid: string;
}

export const PHASE_DICTIONARY: Record<Lang, PhaseStrings> = {
	en: {
		phases: 'Phases',
		phasesAndSharing: 'Phases and sharing',
		phaseN: 'Phase {n}',
		phaseName: 'Phase name',
		addPhase: 'Add phase',
		removePhase: 'Remove {name}',
		phasesIntro:
			'Give each part of the meeting its own turn length. Then share it, so every phone shows the same phases.',
		phasesFull: 'Up to {max} phases',
		clearPhases: 'Clear phases',
		clearPhasesConfirm: 'Remove all phases from this device?',
		cancel: 'Cancel',
		done: 'Done',
		share: 'Share',
		shareIntro:
			'Scanning the code opens WizCol Timer with these phases. Each phone counts on its own.',
		qrAlt: 'QR code that opens WizCol Timer with these phases',
		copyLink: 'Copy link',
		linkCopied: 'Link copied',
		sendLink: 'Send link',
		back: 'Back',
		phasesLoaded: 'Phases loaded from the link',
		linkInvalid: 'The phases in this link could not be read',
	},
	he: {
		phases: 'שלבים',
		phasesAndSharing: 'שלבים ושיתוף',
		phaseN: 'שלב {n}',
		phaseName: 'שם השלב',
		addPhase: 'הוספת שלב',
		removePhase: 'הסרת {name}',
		phasesIntro: 'קבעו אורך תור לכל חלק במפגש. אחר כך שתפו, כדי שבכל הטלפונים יופיעו אותם שלבים.',
		phasesFull: 'עד {max} שלבים',
		clearPhases: 'ניקוי השלבים',
		clearPhasesConfirm: 'להסיר את כל השלבים מהמכשיר הזה?',
		cancel: 'ביטול',
		done: 'סיום',
		share: 'שיתוף',
		shareIntro: 'סריקת הקוד פותחת את WizCol Timer עם השלבים האלה. כל טלפון סופר בנפרד.',
		qrAlt: 'קוד QR שפותח את WizCol Timer עם השלבים האלה',
		copyLink: 'העתקת הקישור',
		linkCopied: 'הקישור הועתק',
		sendLink: 'שליחת הקישור',
		back: 'חזרה',
		phasesLoaded: 'השלבים נטענו מהקישור',
		linkInvalid: 'לא ניתן לקרוא את השלבים שבקישור',
	},
	ar: {
		phases: 'المراحل',
		phasesAndSharing: 'المراحل والمشاركة',
		phaseN: 'المرحلة {n}',
		phaseName: 'اسم المرحلة',
		addPhase: 'إضافة مرحلة',
		removePhase: 'إزالة {name}',
		phasesIntro: 'حدّدوا مدة دور لكل جزء من اللقاء، ثم شاركوها ليعرض كل هاتف المراحل نفسها.',
		phasesFull: 'حتى {max} مراحل',
		clearPhases: 'مسح المراحل',
		clearPhasesConfirm: 'إزالة كل المراحل من هذا الجهاز؟',
		cancel: 'إلغاء',
		done: 'تم',
		share: 'مشاركة',
		shareIntro: 'مسح الرمز يفتح WizCol Timer بهذه المراحل. كل هاتف يعدّ وحده.',
		qrAlt: 'رمز QR يفتح WizCol Timer بهذه المراحل',
		copyLink: 'نسخ الرابط',
		linkCopied: 'تم نسخ الرابط',
		sendLink: 'إرسال الرابط',
		back: 'رجوع',
		phasesLoaded: 'تم تحميل المراحل من الرابط',
		linkInvalid: 'تعذّرت قراءة المراحل في هذا الرابط',
	},
	fa: {
		phases: 'مراحل',
		phasesAndSharing: 'مراحل و اشتراک‌گذاری',
		phaseN: 'مرحله {n}',
		phaseName: 'نام مرحله',
		addPhase: 'افزودن مرحله',
		removePhase: 'حذف {name}',
		phasesIntro:
			'برای هر بخش از جلسه مدت نوبت جداگانه تعیین کنید، سپس آن را به اشتراک بگذارید تا همه گوشی‌ها همین مراحل را نشان دهند.',
		phasesFull: 'حداکثر {max} مرحله',
		clearPhases: 'پاک کردن مراحل',
		clearPhasesConfirm: 'همه مراحل از این دستگاه حذف شوند؟',
		cancel: 'لغو',
		done: 'تمام',
		share: 'اشتراک‌گذاری',
		shareIntro: 'اسکن کد، WizCol Timer را با همین مراحل باز می‌کند. هر گوشی جداگانه می‌شمارد.',
		qrAlt: 'کد QR که WizCol Timer را با این مراحل باز می‌کند',
		copyLink: 'کپی پیوند',
		linkCopied: 'پیوند کپی شد',
		sendLink: 'ارسال پیوند',
		back: 'بازگشت',
		phasesLoaded: 'مراحل از پیوند بارگذاری شد',
		linkInvalid: 'مراحل این پیوند قابل خواندن نیست',
	},
	de: {
		phases: 'Phasen',
		phasesAndSharing: 'Phasen und Teilen',
		phaseN: 'Phase {n}',
		phaseName: 'Name der Phase',
		addPhase: 'Phase hinzufügen',
		removePhase: '{name} entfernen',
		phasesIntro:
			'Gib jedem Teil des Treffens seine eigene Redezeit. Teile sie dann, damit jedes Handy dieselben Phasen zeigt.',
		phasesFull: 'Bis zu {max} Phasen',
		clearPhases: 'Phasen löschen',
		clearPhasesConfirm: 'Alle Phasen von diesem Gerät entfernen?',
		cancel: 'Abbrechen',
		done: 'Fertig',
		share: 'Teilen',
		shareIntro: 'Der Code öffnet WizCol Timer mit diesen Phasen. Jedes Handy zählt für sich.',
		qrAlt: 'QR-Code, der WizCol Timer mit diesen Phasen öffnet',
		copyLink: 'Link kopieren',
		linkCopied: 'Link kopiert',
		sendLink: 'Link senden',
		back: 'Zurück',
		phasesLoaded: 'Phasen aus dem Link geladen',
		linkInvalid: 'Die Phasen in diesem Link konnten nicht gelesen werden',
	},
	es: {
		phases: 'Fases',
		phasesAndSharing: 'Fases y compartir',
		phaseN: 'Fase {n}',
		phaseName: 'Nombre de la fase',
		addPhase: 'Añadir fase',
		removePhase: 'Quitar {name}',
		phasesIntro:
			'Da a cada parte de la reunión su propia duración de turno. Luego compártela para que todos los teléfonos muestren las mismas fases.',
		phasesFull: 'Hasta {max} fases',
		clearPhases: 'Borrar fases',
		clearPhasesConfirm: '¿Quitar todas las fases de este dispositivo?',
		cancel: 'Cancelar',
		done: 'Listo',
		share: 'Compartir',
		shareIntro:
			'Al escanear el código se abre WizCol Timer con estas fases. Cada teléfono cuenta por su cuenta.',
		qrAlt: 'Código QR que abre WizCol Timer con estas fases',
		copyLink: 'Copiar enlace',
		linkCopied: 'Enlace copiado',
		sendLink: 'Enviar enlace',
		back: 'Atrás',
		phasesLoaded: 'Fases cargadas desde el enlace',
		linkInvalid: 'No se pudieron leer las fases de este enlace',
	},
	nl: {
		phases: 'Fases',
		phasesAndSharing: 'Fases en delen',
		phaseN: 'Fase {n}',
		phaseName: 'Naam van de fase',
		addPhase: 'Fase toevoegen',
		removePhase: '{name} verwijderen',
		phasesIntro:
			'Geef elk deel van de bijeenkomst een eigen beurtduur. Deel het daarna, zodat elke telefoon dezelfde fases toont.',
		phasesFull: 'Maximaal {max} fases',
		clearPhases: 'Fases wissen',
		clearPhasesConfirm: 'Alle fases van dit apparaat verwijderen?',
		cancel: 'Annuleren',
		done: 'Klaar',
		share: 'Delen',
		shareIntro: 'Scannen opent WizCol Timer met deze fases. Elke telefoon telt zelf.',
		qrAlt: 'QR-code die WizCol Timer met deze fases opent',
		copyLink: 'Link kopiëren',
		linkCopied: 'Link gekopieerd',
		sendLink: 'Link versturen',
		back: 'Terug',
		phasesLoaded: 'Fases geladen uit de link',
		linkInvalid: 'De fases in deze link konden niet worden gelezen',
	},
};

/** Fills `{key}` placeholders: fill('Phase {n}', { n: 2 }) → 'Phase 2'. */
export function fill(template: string, values: Record<string, string | number>): string {
	return template.replace(/\{(\w+)\}/g, (match, key: string) =>
		key in values ? String(values[key]) : match,
	);
}
