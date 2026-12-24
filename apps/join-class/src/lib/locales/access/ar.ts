// Arabic strings of teacher sign-up (`/teach/request`). Spread into ../ar.ts.

const access: Record<string, string> = {
	'access.title': 'طلب الوصول كمعلّم',
	'access.to_school': 'سيصل طلبك إلى المنسّقين الإقليميين للمدرسة في هذا الرابط.',
	'access.to_admin': 'سيصل طلبك إلى مديري النظام، وهم من سيختار المدرسة أو يفتحها.',
	'access.full_name': 'الاسم الكامل',
	'access.school_name': 'اسم المدرسة',
	'access.city': 'البلدة',
	'access.note': 'ملاحظة (اختياري)',
	'access.submit': 'إرسال الطلب',
	'access.submitting': 'جارٍ الإرسال…',
	'access.err_name': 'يرجى إدخال الاسم الكامل.',
	'access.err_school': 'يرجى إدخال اسم المدرسة.',
	'access.err_city': 'يرجى إدخال البلدة.',
	'access.err_too_long': 'النص طويل جدًا.',
	'access.err_unknown_school':
		'لم يُعثر على المدرسة في هذا الرابط أو أنها أُغلقت. اطلب رابطًا جديدًا من المنسّق.',
	'access.err_limit': 'تم إرسال طلبات كثيرة هذا الأسبوع. حاول لاحقًا.',
	'access.err_generic': 'تعذّر إرسال الطلب. حاول مرة أخرى.',
	'access.pending': 'بانتظار الموافقة',
	'access.for_school': 'المدرسة: {{school}}',
	'access.declined': 'لم تتم الموافقة',
	'access.declined_text': 'لم تتم الموافقة على الطلب. يمكنك إرسال طلب جديد.',
	'access.declined_reason': 'السبب: {{reason}}',
	'access.withdraw': 'سحب طلبي',
	'access.withdraw_confirm': 'هل تريد سحب الطلب؟',
	'access.withdraw_yes': 'نعم، سحب',
	'access.withdraw_no': 'لا، إبقاء',
	'access.withdraw_error': 'تعذّر السحب. حاول مرة أخرى.',
	'access.status_error': 'تعذّر التحقق من حالة طلبك.',
	'access.login_line': 'سجّلوا الدخول عبر Google لطلب الوصول كمعلّم.',
	'access.another_school': 'تمت الموافقة عليك كمعلّم من قبل. هذا الطلب خاص بهذه المدرسة.',
	'access.without_link': 'طلب بدون رابط',
	'access.pending_text':
		'تم إرسال الطلب. عد إلى هذه الصفحة لرؤية الرد. في هذه الأثناء يمكنك إعداد خطط ألعاب وبدء ألعاب بدون صف.',
};

export default access;
