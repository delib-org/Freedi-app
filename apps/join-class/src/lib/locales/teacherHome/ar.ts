// AR strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../ar.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'دروسي',
	'teacher.home.current': 'نكمل من هنا',
	'teacher.row.continue': 'متابعة الدرس',
	'teacher.home.recent': 'دروس حديثة',
	'teacher.home.classes': 'الصفوف',
	'teacher.summary.lessons': 'الدروس: {{n}} · الأخير: {{when}}',
	'teacher.summary.none': 'لا دروس بعد',
	'classPlan.games': 'الألعاب: {{list}}',
	'teacher.when.today': 'اليوم',
	'teacher.when.yesterday': 'أمس',
	'teacher.class.empty': 'لا دروس مع هذا الصف بعد.',
	'teacher.class.not_found': 'لم نجد هذا الصف. ربما حُذف، أو أن الرابط خاطئ.',
	'teacher.class.from': 'من: {{plan}}',
	'teacher.archive.action': 'نقل إلى الأرشيف',
	'teacher.archive.running': 'لا يمكن أرشفة درس ما زال مفتوحًا. أنهِه أولًا.',
	'teacher.archive.done': 'نُقل «{{name}}» إلى الأرشيف',
	'teacher.archive.restored': 'أُعيد «{{name}}» من الأرشيف',
	'teacher.archive.title': 'الأرشيف ({{n}})',
	'teacher.archive.help': 'محفوظ هنا مع كل ما كتبه الطلاب. «استعادة» تعيده إلى قوائمك.',
	'teacher.archive.plans': 'خطط الدروس',
	'teacher.archive.games': 'ألعاب',
	'teacher.archive.lessons': 'دروس',
	'classPlan.archived': 'خطة الدرس هذه في الأرشيف',
	'game.archived': 'هذه اللعبة في الأرشيف',
};

export default teacherHome;
