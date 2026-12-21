/**
 * The two lines of the boot splash that are written by a tiny inline script in index.html before
 * any dictionary has loaded: the tagline and the first stage word. `entry.connecting` in the
 * locale files says the same thing (a test keeps them equal). No imports: the build reads this too.
 */
export const BOOT_WORDS: Record<string, { tagline: string; connecting: string }> = {
	he: { tagline: 'מעצימים קבלת החלטות משותפת', connecting: 'מתחברים' },
	en: { tagline: 'Empowering collective decisions', connecting: 'Connecting' },
	ar: { tagline: 'تمكين القرارات الجماعية', connecting: 'جارٍ الاتصال' },
	de: { tagline: 'Kollektive Entscheidungen stärken', connecting: 'Verbinden' },
	es: { tagline: 'Potenciando las decisiones colectivas', connecting: 'Conectando' },
	fa: { tagline: 'تصمیم‌های جمعی را توانمند می‌کنیم', connecting: 'در حال اتصال' },
	nl: { tagline: 'Collectieve beslissingen krachtiger maken', connecting: 'Verbinden' },
};
