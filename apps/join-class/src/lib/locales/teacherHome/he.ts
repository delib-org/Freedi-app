// HE strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../he.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'השיעורים שלי',
	'teacher.home.current': 'ממשיכים מכאן',
	'teacher.row.continue': 'המשך לשיעור',
	'teacher.home.recent': 'שיעורים אחרונים',
	'teacher.home.classes': 'כיתות',
	'teacher.summary.lessons': 'שיעורים: {{n}} · אחרון: {{when}}',
	'teacher.summary.none': 'עוד לא היו שיעורים',
	'classPlan.games': 'משחקים: {{list}}',
	'teacher.when.today': 'היום',
	'teacher.when.yesterday': 'אתמול',
	'teacher.class.empty': 'עוד לא היו שיעורים עם הכיתה הזאת.',
	'teacher.class.not_found': 'לא מצאנו את הכיתה הזאת. אולי היא נמחקה, או שהקישור שגוי.',
	'teacher.class.from': 'מתוך: {{plan}}',
	'teacher.archive.action': 'העברה לארכיון',
	'teacher.archive.running': 'שיעור שעדיין פתוח אי אפשר להעביר לארכיון. קודם מסיימים אותו.',
	'teacher.archive.done': '„{{name}}” עבר לארכיון',
	'teacher.archive.restored': '„{{name}}” חזר מהארכיון',
	'teacher.archive.title': 'ארכיון ({{n}})',
	'teacher.archive.help': 'נשמר כאן עם כל מה שהתלמידים כתבו. „החזרה” מחזירה לרשימות.',
	'teacher.archive.plans': 'מערכי שיעור',
	'teacher.archive.games': 'משחקים',
	'teacher.archive.lessons': 'שיעורים',
	'classPlan.archived': 'מערך השיעור הזה בארכיון',
	'game.archived': 'המשחק הזה בארכיון',
};

export default teacherHome;
