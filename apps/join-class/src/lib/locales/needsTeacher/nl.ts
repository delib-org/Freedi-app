// The needs game's words that only the teacher's screen draws.
const words: Record<string, string> = {
	'needs.clock.stop': 'Klok stilzetten',
	'needs.clock.run': 'Klok laten lopen',
	'needs.clock.add': '+ minuut',
	'needs.bar.label': 'Het spel leiden',
	'needs.bar.steps': 'Stappen van het spel',
	'needs.bar.back': 'Stap terug',
	'needs.bar.more': 'Meer',
	'needs.bar.start': 'Spel starten',
	'needs.bar.next': 'Volgende stap openen: {{name}}',
	'needs.bar.mix': 'Behoeften mengen',
	'needs.bar.open_pick': 'Keuze openen voor de klas',
	'needs.bar.finish': 'Spel beëindigen',
	'needs.bar.back_to_plan': 'Terug naar {{plan}}',
	'needs.bar.failed': 'Deze stap is niet geladen. Ga een stap terug of ga verder',
	'needs.end.body': 'Leerlingen zien dat het spel klaar is. Alles wat ze schreven, blijft bewaard.',
	'needs.more.qr': 'Grote toegangscode',
	'needs.more.home': 'Startpagina',
	'needs.status.waiting': '{{n}} binnen · {{k}} klaar',
	'needs.status.side': '{{k}} van {{n}} hebben gekozen',
	'needs.status.joined': '{{n}} binnen',
	'needs.late.qr': 'Te laat? Scan en doe mee',
	'needs.stage.own_phone': 'Iedereen op de eigen telefoon',
	'needs.stage.students': 'leerlingen zijn binnen',
	'needs.stage.phones_rest': 'De telefoons hebben pauze. Iedereen kijkt naar het grote scherm.',
	'needs.stage.videos': "Video's",
	'needs.stage.video_n': 'Video {{n}}',
	'needs.stage.chosen': '{{k}} van {{n}} kozen waar ze staan',
	'needs.peek.go': 'Naar deze stap',
	'needs.peek.here': 'De klas is al bij deze stap',
	'needs.peek.close': 'Sluiten',
	'needs.peek.minutes': '{{n}} min',
	'needs.peek.waiting.body': 'Elke leerling op de eigen telefoon, met de spelcode.',
	'needs.peek.opening.body':
		"Eén of twee video's leggen de uitdaging uit, voordat iemand een kant kiest.",
	'needs.peek.side.body':
		'Iedereen geeft alleen aan waar die staat. Uit die keuze ontstaan de groepen.',
	'needs.peek.tables.body':
		'Wie anders denkt, zit bij elkaar. Zo ontstaat het gesprek binnen de groep.',
	'needs.peek.needs.body':
		'Een spreekronde met een eigen klok: ieder een volle minuut. Daarna schrijft iedereen één behoefte in eigen woorden.',
	'needs.peek.needsPick.body':
		'AI voegt alles samen tot 10 behoeften in één stijl. Elke leerling kiest er 3 en zet ze op volgorde.',
	'needs.peek.groupProposal.body':
		'Een ideeënronde met een eigen klok, daarna één voorstel. AI zegt op welke behoeften het antwoord geeft.',
	'needs.peek.compare.body':
		'Geen cijfer en geen like. Iedereen sleept een voorstel naar elk van de drie gekozen behoeften. Eén voorstel kan er meerdere beantwoorden.',
	'needs.peek.results.body':
		'Er is een winnende groep en een kampioen per behoefte. De lastigste behoefte opent het gesprek.',
	'needs.peek.back.side': 'De groepen blijven zoals ze zijn. Van kant wisselen verplaatst niemand.',
	'needs.peek.back.tables': 'De groepen blijven zoals ze zijn.',
	'needs.peek.back.needs': 'Behoeften en keuzes blijven bewaard en het schrijven gaat weer open.',
	'needs.peek.back.needsPick':
		'Keuzes blijven bewaard en zijn te wijzigen. De punten worden opnieuw berekend.',
	'needs.peek.back.groupProposal':
		'Voorstellen blijven bewaard. Stuurt een groep een nieuwe versie, dan begint het vergelijken opnieuw.',
	'needs.peek.back.compare': 'Alles wat is geplaatst, blijft bewaard.',
	'needs.peek.back.other': 'Alles wat tot nu toe is gedaan, blijft bewaard.',
	'needs.refusal.no_groups': 'Er zijn nog geen groepen',
	'needs.refusal.no_class_needs': 'Er zijn nog geen behoeften van de klas',
	'needs.refusal.too_few_proposals':
		'Er zijn minder dan drie voorstellen, dus er valt nog niets te vergelijken',
	'needs.refusal.no_comparison': 'Er is nog niet vergeleken, dus er zijn geen resultaten',
	'needs.refusal.not_live': 'Het spel loopt nu niet',
	'needs.refusal.other': 'Kan nu niet. De klas bleef bij dezelfde stap',
	'needs.status.seated': '{{k}} van {{n}} in groepen',
	'needs.stage.groups_note':
		'In elke groep zitten leerlingen die verschillende kanten kozen. Zoek je naam en ga bij elkaar zitten.',
	'needs.stage.talk_question': 'Wat hebben jullie van de oplossing nodig?',
	'needs.stage.ideas_question': 'Welke oplossing past bij de behoeften?',
	'needs.stage.speaking': 'Ieder {{time}}. De gemarkeerde naam spreekt nu.',
	'needs.sheet.move': 'Naar een andere groep',
	'needs.sheet.add': 'Iemand zonder groep toevoegen',
	'needs.sheet.free_pen': 'Pen vrijgeven',
	'needs.sheet.missing': 'Deze groep bestaat niet meer',
	'needs.more.seat_again': 'Opnieuw verdelen',
	'needs.again.title': 'De klas opnieuw verdelen?',
	'needs.again.body': 'Alle leerlingen gaan naar nieuwe groepen, met nieuwe namen en tafels.',
	'needs.refusal.groups_write':
		'Een groep schrijft haar voorstel al, dus opnieuw verdelen kan niet meer',
};

export default words;
