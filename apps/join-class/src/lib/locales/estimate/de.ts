// German strings of the impact estimate on proposals
// (docs/ia/join-class-impact-estimate.md 13): the line, the explanation page,
// the model page and the teacher's settings group. Spread into
// ../de.ts, so they ship in the same locale chunk. Estimate text, pack names,
// card names and block titles are content, never keys.

const estimate: Record<string, string> = {
	'estimate.label': 'Einschätzung',
	'estimate.kind.model': 'Nach dem Modell',
	'estimate.kind.hypothesis': 'Hypothese',
	'estimate.why': 'Warum?',
	'estimate.why_aria': 'Warum? Die Einschätzung erklärt',
	'estimate.arrived': 'Zu eurem Vorschlag gibt es jetzt eine Einschätzung',
	'estimate.back_lesson': 'Zurück zur Stunde',
	'estimate.page.name': 'Die Einschätzung erklärt',
	'estimate.page.intro_model':
		'Das ist eine erste Einschätzung, keine endgültige Antwort. Ihr könnt sie prüfen und ihr widersprechen.',
	'estimate.page.intro_hypothesis':
		'Das ist eine Hypothese einer KI. Dahinter steht noch kein Modell. Ihr könnt sie prüfen und ihr widersprechen.',
	'estimate.page.understood_mine': 'Ich habe deinen Vorschlag so verstanden:',
	'estimate.page.understood': 'Ich habe den Vorschlag so verstanden:',
	'estimate.page.block.personal': 'Was sich für die ändert, die es tun',
	'estimate.page.block.collective': 'Wenn viele es tun',
	'estimate.page.block.collective_law': 'Wenn der Staat es tut',
	'estimate.page.block.who_pays': 'Wer bezahlt',
	'estimate.page.disputed': 'Darüber gibt es Streit',
	'estimate.page.assumption': 'Die wichtigste Annahme',
	'estimate.page.gaps': 'Was die Einschätzung nicht berücksichtigt',
	'estimate.page.to_model': 'Zum ganzen Modell',
	'estimate.page.loading': 'Die Erklärung wird geladen',
	'estimate.page.gone': 'Für diesen Vorschlag gibt es gerade keine Einschätzung.',
	'estimate.model.title': 'Das ganze Modell',
	'estimate.model.back': 'Zurück zur Erklärung',
	'estimate.model.pack_line': 'Modell: {{pack}} · Version {{version}}',
	'estimate.model.claim': 'Die Behauptung',
	'estimate.model.plain': 'In einfachen Worten',
	'estimate.model.formulas': 'So wird gerechnet',
	'estimate.model.parameters': 'Die Zahlen, die das Modell verwendet',
	'estimate.model.param.value': 'Wert',
	'estimate.model.param.range': 'Spanne: {{low}} bis {{high}}',
	'estimate.model.param.source': 'Quelle',
	'estimate.model.status.sourced': 'Mit Quelle',
	'estimate.model.status.partial': 'Teilweise belegt',
	'estimate.model.status.assumption': 'Unsere Annahme',
	'estimate.model.status.disputed': 'Umstritten',
	'estimate.model.confidence': 'Wie sehr man sich darauf verlassen kann',
	'estimate.model.gaps': 'Was das Modell nicht weiß',
	'estimate.model.tests': 'Fälle aus der Vergangenheit',
	'estimate.model.flag.law': 'Das kann nur der Staat tun.',
	'estimate.model.flag.paper': 'Die Ersparnis steht hier nur auf dem Papier.',
	'estimate.model.flag.late': 'Heute ändert sich nichts. Die Wirkung kommt erst nach Jahren.',
	'estimate.model.gone': 'Wir haben dieses Modell nicht gefunden.',
	'console.estimate.group': 'Wirkungseinschätzung',
	'console.estimate.on': 'Zu jedem Vorschlag eine Einschätzung zeigen',
	'console.estimate.help':
		'Eine kurze KI-Einschätzung: Was würde passieren, wenn der Vorschlag umgesetzt wird. Nur wer den Vorschlag geschrieben hat, sieht sie, und ihr.',
	'console.estimate.help_from_now':
		'Gilt für Vorschläge, die ab jetzt gesendet oder bearbeitet werden.',
	'console.estimate.pack': 'Nach welchem Modell',
	'console.estimate.pack_none': 'Ohne Modell, nur Hypothese',
	'console.estimate.pack_help':
		'Ein Vorschlag, der nicht zum Modell passt, bekommt eine Hypothese.',
	'console.estimate.classmates': 'Die ganze Klasse sieht die Einschätzungen beim Bewerten',
	'console.estimate.classmates_help':
		'Aus: Nur wer einen Vorschlag geschrieben hat, sieht dessen Einschätzung.',
	'console.estimate.status': 'Wirkungseinschätzung ist an · {{pack}}',
	'console.estimate.failed':
		'Keine Einschätzung für diesen Vorschlag. Die Berechnung ist fehlgeschlagen, und die Schüler sehen nichts.',
};

export default estimate;
