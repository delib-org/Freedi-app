// The needs game's words that only the teacher's screen draws.
const words: Record<string, string> = {
	'needs.clock.stop': 'Uhr anhalten',
	'needs.clock.run': 'Uhr starten',
	'needs.clock.add': '+ Minute',
	'needs.bar.label': 'Spielleitung',
	'needs.bar.steps': 'Schritte des Spiels',
	'needs.bar.back': 'Schritt zurück',
	'needs.bar.more': 'Mehr',
	'needs.bar.start': 'Spiel starten',
	'needs.bar.next': 'Nächster Schritt: {{name}}',
	'needs.bar.mix': 'Bedürfnisse mischen',
	'needs.bar.open_pick': 'Auswahl für die Klasse öffnen',
	'needs.bar.finish': 'Spiel beenden',
	'needs.bar.back_to_plan': 'Zurück zu {{plan}}',
	'needs.bar.failed': 'Dieser Schritt wurde nicht geladen. Geht einen Schritt zurück oder weiter',
	'needs.end.body':
		'Die Lernenden sehen, dass das Spiel zu Ende ist. Alles Geschriebene bleibt erhalten.',
	'needs.more.qr': 'Großer Zugangscode',
	'needs.more.home': 'Startseite',
	'needs.status.waiting': '{{n}} dabei · {{k}} bereit',
	'needs.status.side': '{{k}} von {{n}} haben gewählt',
	'needs.status.joined': '{{n}} dabei',
	'needs.late.qr': 'Zu spät? Scannen und mitmachen',
	'needs.stage.own_phone': 'Alle am eigenen Handy',
	'needs.stage.students': 'Lernende sind drin',
	'needs.stage.phones_rest': 'Die Handys haben Pause. Alle schauen auf die Leinwand.',
	'needs.stage.videos': 'Videos',
	'needs.stage.video_n': 'Video {{n}}',
	'needs.stage.chosen': '{{k}} von {{n}} haben gewählt, wo sie stehen',
	'needs.peek.go': 'Zu diesem Schritt',
	'needs.peek.here': 'Die Klasse ist schon bei diesem Schritt',
	'needs.peek.close': 'Schließen',
	'needs.peek.minutes': '{{n}} Min.',
	'needs.peek.waiting.body': 'Alle am eigenen Handy, mit dem Spielcode.',
	'needs.peek.opening.body':
		'Ein oder zwei Videos erklären die Herausforderung, bevor jemand eine Seite wählt.',
	'needs.peek.side.body': 'Alle markieren für sich, wo sie stehen. Daraus entstehen die Gruppen.',
	'needs.peek.tables.body':
		'Wer anders denkt, sitzt zusammen. So entsteht die Debatte in der Gruppe.',
	'needs.peek.needs.body':
		'Eine Sprechrunde mit eigener Uhr: eine volle Minute pro Person. Danach schreiben alle ein Bedürfnis in eigenen Worten.',
	'needs.peek.needsPick.body':
		'Die KI fasst alles in 10 einheitlich formulierte Bedürfnisse zusammen. Alle wählen 3 und ordnen sie.',
	'needs.peek.groupProposal.body':
		'Eine Ideenrunde mit eigener Uhr, dann ein gemeinsamer Vorschlag. Die KI sagt, welche Bedürfnisse er erfüllt.',
	'needs.peek.compare.body':
		'Keine Note und kein Like. Alle ziehen zu jedem ihrer drei Bedürfnisse einen Vorschlag. Ein Vorschlag kann mehrere erfüllen.',
	'needs.peek.results.body':
		'Es gibt eine Siegergruppe und einen Sieger je Bedürfnis. Das am schwersten zu erfüllende eröffnet das Gespräch.',
	'needs.peek.back.side':
		'Die Gruppen bleiben, wie sie sind. Ein Seitenwechsel versetzt niemanden.',
	'needs.peek.back.tables': 'Die Gruppen bleiben, wie sie sind.',
	'needs.peek.back.needs': 'Bedürfnisse und Auswahl bleiben, das Schreiben öffnet wieder.',
	'needs.peek.back.needsPick':
		'Die Auswahl bleibt und kann geändert werden. Die Punkte werden neu berechnet.',
	'needs.peek.back.groupProposal':
		'Die Vorschläge bleiben. Schickt eine Gruppe eine neue Fassung, beginnt der Vergleich neu.',
	'needs.peek.back.compare': 'Alles bisher Zugeordnete bleibt.',
	'needs.peek.back.other': 'Alles bisher Gemachte bleibt.',
	'needs.refusal.no_groups': 'Es gibt noch keine Gruppen',
	'needs.refusal.no_class_needs': 'Es gibt noch keine Bedürfnisse der Klasse',
	'needs.refusal.too_few_proposals':
		'Es gibt weniger als drei Vorschläge, also noch nichts zu vergleichen',
	'needs.refusal.no_comparison': 'Es wurde noch nicht verglichen, also gibt es keine Ergebnisse',
	'needs.refusal.not_live': 'Das Spiel läuft gerade nicht',
	'needs.refusal.other': 'Gerade nicht möglich. Die Klasse bleibt beim selben Schritt',
	'needs.status.seated': '{{k}} von {{n}} in Gruppen',
	'needs.stage.groups_note':
		'In jeder Gruppe sitzen Schüler, die verschiedene Seiten gewählt haben. Findet euren Namen und setzt euch zusammen.',
	'needs.stage.talk_question': 'Was braucht ihr von der Lösung?',
	'needs.stage.ideas_question': 'Welche Lösung erfüllt die Bedürfnisse?',
	'needs.stage.speaking': 'Wer hervorgehoben ist, spricht gerade.',
	'needs.sheet.move': 'In eine andere Gruppe',
	'needs.sheet.add': 'Jemanden ohne Gruppe hinzufügen',
	'needs.sheet.free_pen': 'Stift freigeben',
	'needs.sheet.missing': 'Diese Gruppe gibt es nicht mehr',
	'needs.more.seat_again': 'Neu einteilen',
	'needs.again.title': 'Klasse neu einteilen?',
	'needs.again.body': 'Alle kommen in neue Gruppen mit neuen Namen und Tischen.',
	'needs.refusal.groups_write':
		'Eine Gruppe schreibt schon ihren Vorschlag, deshalb geht das Neueinteilen nicht mehr',
	'needs.stage.sent': 'Bedürfnisse sind da',
	'needs.stage.points':
		'Alle wählen auf dem eigenen Handy. Platz eins gibt {{a}} Punkte, Platz zwei {{b}}, Platz drei {{c}}.',
	'needs.status.sent': '{{k}} von {{n}} haben ein Bedürfnis gesendet',
	'needs.status.review': '{{k}} Bedürfnisse der Klasse. Die Klasse wählt noch nicht',
	'needs.status.pick': '{{k}} von {{n}} haben gewählt',
	'needs.mix.running': 'Wird gemischt…',
	'needs.mix.from': 'Aus {{n}} geschriebenen Bedürfnissen',
	'needs.mix.again': 'Neu mischen',
	'needs.mix.failed': 'Das Mischen hat nicht geklappt',
	'needs.mix.nobody': 'Niemand hat ein Bedürfnis geschrieben',
	'needs.mix.write_more': 'Mehr Zeit zum Schreiben',
	'needs.mix.by_hand': 'Bedürfnisse von Hand wählen',
	'needs.mix.by_hand_done': 'Das sind die Bedürfnisse der Klasse',
	'needs.mix.ticked': 'Markiert: {{k}}. Höchstens {{n}}',
	'needs.mix.confirm': 'Die Bedürfnisse neu mischen?',
	'needs.mix.confirm_body':
		'Die Klasse bekommt neue Bedürfnisse, und die Auswahl der Lernenden wird gelöscht. Geschriebene Vorschläge bleiben.',
	'needs.review.lead':
		'Erst lesen, dann wählt die Klasse. Ein Druck auf ein Bedürfnis öffnet es zum Ändern.',
	'needs.review.from': 'Geschrieben von: {{n}}',
	'needs.review.look': 'Bitte prüfen',
	'needs.review.unassigned': 'Nicht zugeordnet',
	'needs.review.manual': 'Diese Bedürfnisse wurden von Hand gewählt, in den Worten der Lernenden.',
	'needs.review.need_n': 'Bedürfnis {{n}}',
	'needs.review.sentences': 'Was geschrieben wurde, ohne Namen',
	'needs.review.save': 'Wortlaut speichern',
	'needs.review.split': 'Als eigenes Bedürfnis herausnehmen',
	'needs.review.unchecked':
		'Die Sprachprüfung hat nicht geantwortet. Bitte lesen, bevor die Klasse es sieht.',
	'needs.texts.private': 'Nur für die Lehrkraft',
	'needs.texts.back': 'Zurück zum Spiel',
	'needs.texts.warning':
		'Wird dieser Bildschirm projiziert, sieht die Klasse diese Seite mit den Namen.',
	'needs.texts.none': 'Noch nichts geschrieben',
	'needs.texts.refused': 'Wegen der Sprache nicht angenommen',
	'needs.refusal.language': 'Nicht gespeichert: Einige Wörter könnten verletzen',
	'needs.refusal.too_long': 'Nicht gespeichert: höchstens 12 Wörter',
	'needs.refusal.needs_full': 'Es gibt schon genug Bedürfnisse, mehr passen nicht',
};

export default words;
