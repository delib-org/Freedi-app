// The needs game's words that only the teacher's screen draws.
const words: Record<string, string> = {
	'needs.clock.stop': 'توقف ساعت',
	'needs.clock.run': 'راه‌اندازی ساعت',
	'needs.clock.add': '+ دقیقه',
	'needs.bar.label': 'ادارهٔ بازی',
	'needs.bar.steps': 'مراحل بازی',
	'needs.bar.back': 'یک مرحله به عقب',
	'needs.bar.more': 'بیشتر',
	'needs.bar.start': 'شروع بازی',
	'needs.bar.next': 'باز کردن مرحلهٔ بعد: {{name}}',
	'needs.bar.mix': 'ترکیب نیازها',
	'needs.bar.open_pick': 'باز کردن انتخاب برای کلاس',
	'needs.bar.finish': 'پایان بازی',
	'needs.bar.back_to_plan': 'بازگشت به {{plan}}',
	'needs.bar.failed': 'این مرحله بارگذاری نشد. یک مرحله به عقب برگردید یا ادامه دهید',
	'needs.end.body': 'دانش‌آموزان می‌بینند که بازی تمام شده است. همهٔ نوشته‌هایشان می‌ماند.',
	'needs.more.qr': 'کد ورود بزرگ',
	'needs.more.home': 'صفحهٔ اصلی',
	'needs.status.waiting': '{{n}} وارد شدند · {{k}} آماده',
	'needs.status.side': '{{k}} از {{n}} انتخاب کرده‌اند',
	'needs.status.joined': '{{n}} وارد شدند',
	'needs.late.qr': 'دیر رسیدید؟ اسکن کنید و بپیوندید',
	'needs.stage.own_phone': 'هر کس با گوشی خودش',
	'needs.stage.students': 'دانش‌آموز وارد شده‌اند',
	'needs.stage.phones_rest': 'گوشی‌ها استراحت می‌کنند. همه به پرده نگاه می‌کنند.',
	'needs.stage.videos': 'ویدیوها',
	'needs.stage.video_n': 'ویدیوی {{n}}',
	'needs.stage.chosen': '{{k}} از {{n}} جایگاه خود را انتخاب کرده‌اند',
	'needs.peek.go': 'رفتن به این مرحله',
	'needs.peek.here': 'کلاس هم‌اکنون در این مرحله است',
	'needs.peek.close': 'بستن',
	'needs.peek.minutes': '{{n}} دقیقه',
	'needs.peek.waiting.body': 'هر دانش‌آموز با گوشی خودش و کد بازی.',
	'needs.peek.opening.body':
		'یک یا دو ویدیو چالش را توضیح می‌دهد، پیش از آن‌که کسی طرفی را انتخاب کند.',
	'needs.peek.side.body':
		'هر کس به‌تنهایی جایگاهش را مشخص می‌کند. گروه‌ها از همین انتخاب ساخته می‌شوند.',
	'needs.peek.tables.body':
		'کسانی که متفاوت فکر می‌کنند کنار هم می‌نشینند تا بحث درون گروه شکل بگیرد.',
	'needs.peek.needs.body':
		'یک دور گفت‌وگو با ساعت شخصی: برای هر نفر یک دقیقهٔ کامل. سپس هر کس یک نیاز را با کلمات خودش می‌نویسد.',
	'needs.peek.needsPick.body':
		'هوش مصنوعی همهٔ نوشته‌ها را به ۱۰ نیاز با بیانی یکدست تبدیل می‌کند. هر دانش‌آموز ۳ تا را انتخاب و رتبه‌بندی می‌کند.',
	'needs.peek.groupProposal.body':
		'یک دور ایده با ساعت شخصی، سپس یک پیشنهاد نوشته می‌شود. هوش مصنوعی می‌گوید به کدام نیازها پاسخ می‌دهد.',
	'needs.peek.compare.body':
		'نه نمره و نه لایک. هر کس برای هر یک از سه نیازش یک پیشنهاد را می‌کشد. یک پیشنهاد می‌تواند به چند نیاز پاسخ دهد.',
	'needs.peek.results.body':
		'یک گروه برنده و برای هر نیاز یک قهرمان داریم، و دشوارترین نیاز گفت‌وگو را آغاز می‌کند.',
	'needs.peek.back.side': 'گروه‌ها همان‌طور می‌مانند. تغییر طرف کسی را جابه‌جا نمی‌کند.',
	'needs.peek.back.tables': 'گروه‌ها همان‌طور می‌مانند.',
	'needs.peek.back.needs': 'نیازها و انتخاب‌ها می‌مانند و نوشتن دوباره باز می‌شود.',
	'needs.peek.back.needsPick':
		'انتخاب‌ها می‌مانند و قابل تغییر می‌شوند. امتیازها دوباره حساب می‌شود.',
	'needs.peek.back.groupProposal':
		'پیشنهادها می‌مانند. اگر گروهی نسخهٔ تازه‌ای بفرستد، مقایسه از نو آغاز می‌شود.',
	'needs.peek.back.compare': 'همهٔ آنچه چیده شده می‌ماند.',
	'needs.peek.back.other': 'همهٔ کارهای انجام‌شده می‌ماند.',
	'needs.refusal.no_groups': 'هنوز گروهی نیست',
	'needs.refusal.no_class_needs': 'هنوز نیازهای کلاس آماده نیست',
	'needs.refusal.too_few_proposals': 'کمتر از سه پیشنهاد هست، پس هنوز چیزی برای مقایسه نیست',
	'needs.refusal.no_comparison': 'هنوز مقایسه‌ای نشده، پس نتیجه‌ای برای نمایش نیست',
	'needs.refusal.not_live': 'بازی اکنون در جریان نیست',
	'needs.refusal.other': 'اکنون نمی‌شود جابه‌جا شد. کلاس در همان مرحله ماند',
	'needs.status.seated': '{{k}} از {{n}} در گروه‌ها',
	'needs.stage.groups_note':
		'در هر گروه دانش‌آموزانی هستند که سمت‌های متفاوتی انتخاب کرده‌اند. نام خود را پیدا کنید و کنار هم بنشینید.',
	'needs.stage.talk_question': 'از راه‌حل چه نیازی دارید؟',
	'needs.stage.ideas_question': 'کدام راه‌حل به نیازها پاسخ می‌دهد؟',
	'needs.stage.speaking': 'هر نفر {{time}}. نام پررنگ اکنون صحبت می‌کند.',
	'needs.sheet.move': 'انتقال به گروه دیگر',
	'needs.sheet.add': 'افزودن کسی که گروه ندارد',
	'needs.sheet.free_pen': 'آزاد کردن قلم',
	'needs.sheet.missing': 'این گروه دیگر وجود ندارد',
	'needs.more.seat_again': 'گروه‌بندی دوباره',
	'needs.again.title': 'کلاس دوباره گروه‌بندی شود؟',
	'needs.again.body': 'همه به گروه‌های تازه با نام‌ها و میزهای تازه می‌روند.',
	'needs.refusal.groups_write': 'گروهی در حال نوشتن پیشنهاد خود است، پس گروه‌بندی دوباره ممکن نیست',
};

export default words;
