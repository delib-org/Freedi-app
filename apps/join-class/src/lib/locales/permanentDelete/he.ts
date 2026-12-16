// HE strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../he.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'מחיקה לצמיתות',
	'teacher.delete.title': 'למחוק לצמיתות את „{{name}}”?',
	'teacher.delete.body_lesson':
		'השיעור יימחק יחד עם כל מה שהתלמידים כתבו ודירגו בו: תשובות, תגובות, דירוגים והצבעות, השולחנות וקוד ההצטרפות.',
	'teacher.delete.body_plan': 'מערך השיעור יימחק יחד עם כל המשחקים שלו, השאלות שלהם והפתיחים.',
	'teacher.delete.body_game': 'המשחק יימחק יחד עם השאלות והפתיח שלו.',
	'teacher.delete.irreversible': 'אי אפשר לבטל את המחיקה.',
	'teacher.delete.busy': 'מוחק…',
	'teacher.delete.done': '{{name}} נמחק',
	'teacher.delete.blocked': 'שיעורים שעדיין בו: {{n}}. קודם מעבירים אותם לארכיון ומוחקים.',
	'teacher.delete.refused_has_lessons': 'עדיין יש בו שיעורים. קודם מעבירים אותם לארכיון ומוחקים.',
	'teacher.delete.refused_running': 'אי אפשר למחוק שיעור שמתנהל כרגע.',
	'teacher.delete.refused_not_removed': 'הפריט כבר לא בארכיון, ולכן לא נמחק.',
	'teacher.delete.refused_denied': 'רק המורה שיצרה אותו יכולה למחוק אותו לצמיתות.',
	'teacher.delete.refused_old': 'שיעור ישן אפשר להעביר לארכיון ולהחזיר, אבל לא למחוק לצמיתות.',
	'teacher.delete.unfinished': 'המחיקה לא הסתיימה. יש ללחוץ שוב על מחיקה.',
};

export default permanentDelete;
