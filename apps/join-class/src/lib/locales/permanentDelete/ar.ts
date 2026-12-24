// AR strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../ar.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'حذف نهائي',
	'teacher.delete.title': 'هل تريد حذف «{{name}}» نهائيًا؟',
	'teacher.delete.body_lesson':
		'ستُحذف اللعبة مع كل ما كتبه الطلاب وقيّموه فيها: الإجابات والردود والتقييمات والأصوات، والطاولات ورمز الانضمام.',
	'teacher.delete.body_plan': 'ستُحذف خطة اللعبة مع جميع أنشطتها وأسئلتها ومقدماتها.',
	'teacher.delete.body_game': 'سيُحذف النشاط مع أسئلته ومقدمته.',
	'teacher.delete.running': 'لم تنتهِ اللعبة بعد. سينقطع اتصال الطلاب بها.',
	'teacher.delete.plan_lessons':
		'الألعاب التي لُعبت منها وستُحذف معها، مع كل ما كتبه الطلاب وقيّموه: {{n}}.',
	'teacher.delete.refused_others':
		'لدى معلّم آخر لعبة من هذه الخطة، لذلك لا يمكن حذفها. يمكنك نقلها إلى الأرشيف.',
	'teacher.delete.irreversible': 'لا يمكن التراجع عن هذا.',
	'teacher.delete.busy': 'جارٍ الحذف…',
	'teacher.delete.done': 'تم حذف {{name}}',
	'teacher.delete.blocked': 'الألعاب المتبقية فيها: {{n}}. انقلها إلى الأرشيف واحذفها أولًا.',
	'teacher.delete.refused_has_lessons': 'ما زالت فيها ألعاب. انقلها إلى الأرشيف واحذفها أولًا.',
	'teacher.delete.refused_running': 'لا يمكن حذف لعبة قيد التشغيل.',
	'teacher.delete.refused_not_removed': 'لم يعد في الأرشيف، لذلك لم يُحذف.',
	'teacher.delete.refused_denied': 'المعلّم الذي أنشأه فقط يستطيع حذفه نهائيًا.',
	'teacher.delete.refused_old': 'يمكن أرشفة اللعبة القديمة واستعادتها، لكن لا يمكن حذفها نهائيًا.',
	'teacher.delete.unfinished': 'لم يكتمل الحذف. اضغط على حذف مرة أخرى.',
};

export default permanentDelete;
