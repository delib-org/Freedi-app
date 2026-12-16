// AR strings of "Delete permanently" on the removed list (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../ar.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'حذف نهائي',
	'teacher.delete.title': 'هل تريد حذف «{{name}}» نهائيًا؟',
	'teacher.delete.body_lesson':
		'سيُحذف الدرس مع كل ما كتبه الطلاب وقيّموه فيه: الإجابات والردود والتقييمات والأصوات، والطاولات ورمز الانضمام.',
	'teacher.delete.body_plan': 'ستُحذف خطة الدرس مع جميع ألعابها وأسئلتها ومقدماتها.',
	'teacher.delete.body_game': 'ستُحذف اللعبة مع أسئلتها ومقدمتها.',
	'teacher.delete.irreversible': 'لا يمكن التراجع عن هذا.',
	'teacher.delete.busy': 'جارٍ الحذف…',
	'teacher.delete.done': 'تم حذف {{name}}',
	'teacher.delete.blocked': 'الدروس المتبقية فيها: {{n}}. أزلها واحذفها أولًا.',
	'teacher.delete.refused_has_lessons': 'ما زالت فيها دروس. أزلها واحذفها أولًا.',
	'teacher.delete.refused_running': 'لا يمكن حذف درس قيد التشغيل.',
	'teacher.delete.refused_not_removed': 'لم تعد في قائمة المُزالة، لذلك لم تُحذف.',
	'teacher.delete.refused_denied': 'المعلّم الذي أنشأه فقط يستطيع حذفه نهائيًا.',
	'teacher.delete.refused_old': 'يمكن إزالة الدرس القديم واسترجاعه، لكن لا يمكن حذفه نهائيًا.',
	'teacher.delete.unfinished': 'لم يكتمل الحذف. اضغط على حذف مرة أخرى.',
};

export default permanentDelete;
