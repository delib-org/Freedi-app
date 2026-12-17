// FA strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../fa.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'بازی‌های من',
	'teacher.home.current': 'از همین‌جا ادامه دهید',
	'teacher.row.continue': 'ادامهٔ بازی',
	'teacher.home.recent': 'بازی‌های اخیر',
	'teacher.home.classes': 'کلاس‌ها',
	'teacher.summary.lessons': 'بازی‌ها: {{n}} · آخرین: {{when}}',
	'teacher.summary.none': 'هنوز بازی‌ای نبوده',
	'classPlan.games': 'فعالیت‌ها: {{list}}',
	'teacher.when.today': 'امروز',
	'teacher.when.yesterday': 'دیروز',
	'teacher.class.empty': 'هنوز با این کلاس بازی‌ای نبوده است.',
	'teacher.class.not_found': 'این کلاس را پیدا نکردیم. شاید حذف شده یا پیوند اشتباه است.',
	'teacher.class.from': 'از: {{plan}}',
	'teacher.archive.action': 'بایگانی',
	'teacher.archive.running': 'بازی‌ای که هنوز باز است بایگانی نمی‌شود. اول آن را تمام کنید.',
	'teacher.archive.done': '«{{name}}» بایگانی شد',
	'teacher.archive.restored': '«{{name}}» از بایگانی برگشت',
	'teacher.archive.title': 'بایگانی ({{n}})',
	'teacher.archive.help':
		'اینجا همراه با هرچه دانش‌آموزان نوشته‌اند نگه داشته می‌شود. «بازگرداندن» آن را به فهرست‌ها برمی‌گرداند.',
	'teacher.archive.plans': 'طرح‌های درس',
	'teacher.archive.games': 'فعالیت‌ها',
	'teacher.archive.lessons': 'بازی‌ها',
	'classPlan.archived': 'این طرح درس بایگانی شده است',
	'game.archived': 'این فعالیت بایگانی شده است',
	'teacher.actions.more': 'کارهای دیگر',
	'teacher.actions.pause': 'توقف موقت',
	'teacher.actions.resume': 'ادامه',
	'teacher.actions.restart': 'شروع دوباره',
	'teacher.actions.restart_title': 'بازی از اول شروع شود؟',
	'teacher.actions.restart_body':
		'بازی به مرحلهٔ اول برمی‌گردد. آنچه دانش‌آموزان نوشته‌اند، ارزیابی و انتخاب کرده‌اند حفظ می‌شود.',
	'teacher.actions.restart_yes': 'شروع دوباره',
	'teacher.actions.archive_title': 'بازی به بایگانی برود؟',
	'teacher.actions.archive_body': 'هر زمان می\u200cتوانید آن را از بایگانی برگردانید.',
	'teacher.actions.paused_done': 'بازی متوقف شد: {{name}}',
	'teacher.actions.resumed_done': 'بازی ادامه دارد: {{name}}',
	'teacher.actions.restarted_done': 'بازی به آغاز برگشت: {{name}}',
	'classPlan.single_game': 'فعالیت: {{name}}',
};

export default teacherHome;
