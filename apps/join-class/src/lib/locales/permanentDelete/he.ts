// HE strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../he.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'מחיקה לצמיתות',
	'teacher.delete.title': 'למחוק לצמיתות את „{{name}}”?',
	'teacher.delete.body_lesson':
		'המשחק יימחק יחד עם כל מה שהתלמידים כתבו ודירגו בו: תשובות, תגובות, דירוגים והצבעות, השולחנות וקוד ההצטרפות.',
	'teacher.delete.body_plan': 'תוכנית המשחק תימחק יחד עם כל הפעילויות שלה, השאלות שלהן והפתיחים.',
	'teacher.delete.body_game': 'הפעילות תימחק יחד עם השאלות והפתיח שלה.',
	'teacher.delete.running': 'המשחק עוד לא הסתיים. התלמידים ינותקו ממנו.',
	'teacher.delete.plan_lessons':
		'משחקים ששוחקו ממנה ויימחקו איתה, עם כל מה שהתלמידים כתבו ודירגו: {{n}}.',
	'teacher.delete.refused_others':
		'למורה אחר יש משחק מהתוכנית הזו, ולכן אי אפשר למחוק אותה. אפשר להעביר אותה לארכיון.',
	'teacher.delete.irreversible': 'אי אפשר לבטל את המחיקה.',
	'teacher.delete.busy': 'מוחק…',
	'teacher.delete.done': '{{name}} נמחק',
	'teacher.delete.blocked': 'משחקים שעדיין בו: {{n}}. קודם מעבירים אותם לארכיון ומוחקים.',
	'teacher.delete.refused_has_lessons': 'עדיין יש בו משחקים. קודם מעבירים אותם לארכיון ומוחקים.',
	'teacher.delete.refused_running': 'אי אפשר למחוק משחק שמתנהל כרגע.',
	'teacher.delete.refused_not_removed': 'הפריט כבר לא בארכיון, ולכן לא נמחק.',
	'teacher.delete.refused_denied': 'רק המורה שיצרה אותו יכולה למחוק אותו לצמיתות.',
	'teacher.delete.refused_old': 'משחק ישן אפשר להעביר לארכיון ולהחזיר, אבל לא למחוק לצמיתות.',
	'teacher.delete.unfinished': 'המחיקה לא הסתיימה. יש ללחוץ שוב על מחיקה.',
};

export default permanentDelete;
