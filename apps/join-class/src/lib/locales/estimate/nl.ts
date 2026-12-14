// Dutch strings of the impact estimate on proposals
// (docs/ia/join-class-impact-estimate.md 13): the line, the explanation page,
// the model page and the teacher's settings group. Spread into
// ../nl.ts, so they ship in the same locale chunk. Estimate text, pack names,
// card names and block titles are content, never keys.

const estimate: Record<string, string> = {
	'estimate.label': 'Inschatting',
	'estimate.kind.model': 'Volgens het model',
	'estimate.kind.hypothesis': 'Hypothese',
	'estimate.why': 'Waarom?',
	'estimate.why_aria': 'Waarom? De inschatting uitgelegd',
	'estimate.arrived': 'Er is een inschatting bij jullie voorstel gekomen',
	'estimate.back_lesson': 'Terug naar de les',
	'estimate.page.name': 'De inschatting uitgelegd',
	'estimate.page.intro_model':
		'Dit is een eerste inschatting, geen definitief antwoord. Jullie kunnen haar controleren en ertegenin gaan.',
	'estimate.page.intro_hypothesis':
		'Dit is een hypothese van een AI. Er zit nog geen model achter. Jullie kunnen haar controleren en ertegenin gaan.',
	'estimate.page.understood_mine': 'Ik begreep jouw voorstel zo:',
	'estimate.page.understood': 'Ik begreep het voorstel zo:',
	'estimate.page.block.personal': 'Wat het verandert voor wie het doet',
	'estimate.page.block.collective': 'Als veel mensen het doen',
	'estimate.page.block.collective_law': 'Als de staat het doet',
	'estimate.page.block.who_pays': 'Wie betaalt',
	'estimate.page.disputed': 'Hierover is onenigheid',
	'estimate.page.assumption': 'De belangrijkste aanname',
	'estimate.page.gaps': 'Wat de inschatting niet meerekent',
	'estimate.page.to_model': 'Naar het hele model',
	'estimate.page.loading': 'De uitleg wordt geladen',
	'estimate.page.gone': 'Er is nu geen inschatting voor dit voorstel.',
	'estimate.model.title': 'Het hele model',
	'estimate.model.back': 'Terug naar de uitleg',
	'estimate.model.pack_line': 'Model: {{pack}} · versie {{version}}',
	'estimate.model.claim': 'De bewering',
	'estimate.model.plain': 'In gewone woorden',
	'estimate.model.formulas': 'Hoe het wordt berekend',
	'estimate.model.parameters': 'De getallen die het model gebruikt',
	'estimate.model.param.value': 'Waarde',
	'estimate.model.param.range': 'Bereik: {{low}} tot {{high}}',
	'estimate.model.param.source': 'Bron',
	'estimate.model.status.sourced': 'Met bron',
	'estimate.model.status.partial': 'Deels onderbouwd',
	'estimate.model.status.assumption': 'Onze aanname',
	'estimate.model.status.disputed': 'Omstreden',
	'estimate.model.confidence': 'Hoe ver je hierop kunt vertrouwen',
	'estimate.model.gaps': 'Wat het model niet weet',
	'estimate.model.tests': 'Gevallen uit het verleden',
	'estimate.model.flag.law': 'Alleen de staat kan dit doen.',
	'estimate.model.flag.paper': 'De besparing bestaat hier alleen op papier.',
	'estimate.model.flag.late': 'Vandaag verandert er niets. Het effect komt pas na jaren.',
	'estimate.model.gone': 'We konden dit model niet vinden.',
	'console.estimate.group': 'Effectinschatting',
	'console.estimate.on': 'Bij elk voorstel een inschatting tonen',
	'console.estimate.help':
		'Een korte AI-inschatting: wat er zou gebeuren als het voorstel wordt uitgevoerd. Alleen wie het voorstel schreef ziet haar, en jullie.',
	'console.estimate.help_from_now':
		'Geldt voor voorstellen die vanaf nu worden verstuurd of bewerkt.',
	'console.estimate.pack': 'Volgens welk model',
	'console.estimate.pack_none': 'Geen model, alleen hypothese',
	'console.estimate.pack_help': 'Een voorstel dat niet bij het model past krijgt een hypothese.',
	'console.estimate.classmates': 'De hele klas ziet de inschattingen tijdens het beoordelen',
	'console.estimate.classmates_help':
		'Uit: alleen wie een voorstel schreef ziet de inschatting ervan.',
	'console.estimate.status': 'Effectinschatting staat aan · {{pack}}',
	'console.estimate.failed':
		'Geen inschatting voor dit voorstel. De berekening is mislukt en leerlingen zien niets.',
};

export default estimate;
