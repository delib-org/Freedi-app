// FA strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../fa.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'حذف دائمی',
	'teacher.delete.title': '«{{name}}» برای همیشه حذف شود؟',
	'teacher.delete.body_lesson':
		'بازی همراه با هر چیزی که دانش‌آموزان در آن نوشته و امتیاز داده‌اند حذف می‌شود: پاسخ‌ها، واکنش‌ها، امتیازها و رأی‌ها، میزها و کد ورود.',
	'teacher.delete.body_plan': 'طرح بازی همراه با همه فعالیت‌ها، پرسش‌ها و مقدمه‌هایشان حذف می‌شود.',
	'teacher.delete.body_game': 'فعالیت همراه با پرسش‌ها و مقدمه‌اش حذف می‌شود.',
	'teacher.delete.irreversible': 'این کار برگشت‌پذیر نیست.',
	'teacher.delete.busy': 'در حال حذف…',
	'teacher.delete.done': '{{name}} حذف شد',
	'teacher.delete.blocked': 'بازی‌هایی که هنوز در آن هست: {{n}}. اول آن‌ها را بایگانی و حذف کنید.',
	'teacher.delete.refused_has_lessons': 'هنوز بازی دارد. اول آن‌ها را بایگانی و حذف کنید.',
	'teacher.delete.refused_running': 'بازی‌ای که در حال اجراست حذف نمی‌شود.',
	'teacher.delete.refused_not_removed': 'دیگر در بایگانی نیست، پس حذف نشد.',
	'teacher.delete.refused_denied': 'فقط معلمی که آن را ساخته می‌تواند آن را برای همیشه حذف کند.',
	'teacher.delete.refused_old':
		'بازی قدیمی را می‌شود بایگانی کرد و برگرداند، اما برای همیشه حذف نمی‌شود.',
	'teacher.delete.unfinished': 'حذف کامل نشد. دوباره روی حذف بزنید.',
};

export default permanentDelete;
