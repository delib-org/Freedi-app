// FA strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../fa.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'درس‌های من',
	'teacher.home.current': 'از همین‌جا ادامه دهید',
	'teacher.row.continue': 'ادامهٔ درس',
	'teacher.home.recent': 'درس‌های اخیر',
	'teacher.home.classes': 'کلاس‌ها',
	'teacher.summary.lessons': 'درس‌ها: {{n}} · آخرین: {{when}}',
	'teacher.summary.none': 'هنوز درسی نبوده',
	'classPlan.games': 'بازی‌ها: {{list}}',
	'teacher.when.today': 'امروز',
	'teacher.when.yesterday': 'دیروز',
	'teacher.class.empty': 'هنوز با این کلاس درسی نبوده است.',
	'teacher.class.not_found': 'این کلاس را پیدا نکردیم. شاید حذف شده یا پیوند اشتباه است.',
	'teacher.class.from': 'از: {{plan}}',
	'teacher.archive.action': 'بایگانی',
	'teacher.archive.running': 'درسی که هنوز باز است بایگانی نمی‌شود. اول آن را تمام کنید.',
	'teacher.archive.done': '«{{name}}» بایگانی شد',
	'teacher.archive.restored': '«{{name}}» از بایگانی برگشت',
	'teacher.archive.title': 'بایگانی ({{n}})',
	'teacher.archive.help':
		'اینجا همراه با هرچه دانش‌آموزان نوشته‌اند نگه داشته می‌شود. «بازگرداندن» آن را به فهرست‌ها برمی‌گرداند.',
	'teacher.archive.plans': 'طرح‌های درس',
	'teacher.archive.games': 'بازی‌ها',
	'teacher.archive.lessons': 'درس‌ها',
	'classPlan.archived': 'این طرح درس بایگانی شده است',
	'game.archived': 'این بازی بایگانی شده است',
	'teacher.actions.more': 'کارهای دیگر',
	'teacher.actions.pause': 'توقف موقت',
	'teacher.actions.resume': 'ادامه',
	'teacher.actions.restart': 'شروع دوباره',
	'teacher.actions.restart_title': 'درس از اول شروع شود؟',
	'teacher.actions.restart_body':
		'درس به مرحلهٔ اول برمی\u200cگردد. آنچه دانش\u200cآموزان نوشته\u200cاند، ارزیابی و انتخاب کرده\u200cاند حفظ می\u200cشود.',
	'teacher.actions.restart_yes': 'شروع دوباره',
	'teacher.actions.archive_title': 'درس به بایگانی برود؟',
	'teacher.actions.archive_body': 'هر زمان می\u200cتوانید آن را از بایگانی برگردانید.',
	'teacher.actions.paused_done': 'درس متوقف شد: {{name}}',
	'teacher.actions.resumed_done': 'درس ادامه دارد: {{name}}',
	'teacher.actions.restarted_done': 'درس به آغاز برگشت: {{name}}',
	'classPlan.single_game': 'بازی: {{name}}',
};

export default teacherHome;
