import type { FeedbackWords } from '@/lib/feedback/feedbackWords';

const words: FeedbackWords = {
	tab: 'כתבו לנו',
	tabDraft: 'כתבו לנו (יש הודעה שהתחלתם)',
	to: 'ההודעה מגיעה לצוות שבנה את האפליקציה',
	messageLabel: 'מה רציתם לספר לנו?',
	messagePlaceholder: 'משהו לא עובד? יש רעיון?',
	attached: 'נצרף לבד: המסך שאתם בו, המשחק והשלב, השם שלכם במשחק, והמכשיר',
	attachedTeacher: 'נצרף לבד: המסך שאתם בו, המשחק והשלב, החשבון שלכם, והמכשיר',
	contactLegend: 'רוצים תשובה? (לא חובה)',
	email: 'אימייל',
	phone: 'טלפון',
	firstName: 'שם פרטי',
	phoneHint: 'אם כתבתם טלפון, כתבו גם שם פרטי',
	send: 'שליחה',
	sending: 'שולחים…',
	close: 'סגירה',
	sentTitle: 'תודה, ההודעה נשלחה',
	sentContact: 'נכתוב או נתקשר אם תהיה לנו שאלה',
	sentAgain: 'לכתוב הודעה נוספת',
	problems: {
		empty: 'כתבו קודם כמה מילים',
		long: 'ההודעה ארוכה מדי. קצרו אותה מעט',
		email: 'בדקו את כתובת האימייל',
		phone: 'בדקו את מספר הטלפון',
		name: 'הוסיפו שם פרטי, כדי שנדע את מי לבקש',
		offline: 'אין חיבור. ההודעה נשארה כאן. נסו שוב בעוד רגע',
		limit: 'נשלחו יותר מדי הודעות. נסו שוב מאוחר יותר',
		generic: 'ההודעה לא נשלחה. נסו שוב',
	},
};

export default words;
