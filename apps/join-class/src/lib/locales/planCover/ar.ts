// AR words of the AI picture on a plan's cover (menu items and the card's status lines).

const planCover: Record<string, string> = {
	'classPlan.cover.paint': 'صورة بالذكاء الاصطناعي',
	'classPlan.cover.repaint': 'صورة جديدة بالذكاء الاصطناعي',
	'classPlan.cover.remove': 'إزالة الصورة',
	'classPlan.cover.busy': 'نرسم صورة من السؤال. يستغرق ذلك نحو نصف دقيقة.',
	'classPlan.cover.failed': 'تعذّر رسم الصورة',
	'classPlan.cover.limit': 'تم اليوم رسم {{n}} صور لهذه اللعبة. جرّبوا غدًا.',
	'classPlan.cover.refused': 'لا يمكن رسم صورة لهذا السؤال.',
	'classPlan.cover.remove_failed': 'تعذّرت إزالة الصورة',
};

export default planCover;
