// NL words of the AI picture on a plan's cover (menu items and the card's status lines).

const planCover: Record<string, string> = {
	'classPlan.cover.paint': 'AI-afbeelding',
	'classPlan.cover.repaint': 'Nieuwe AI-afbeelding',
	'classPlan.cover.remove': 'Afbeelding verwijderen',
	'classPlan.cover.busy':
		'Er wordt een afbeelding bij de vraag geschilderd. Dit duurt ongeveer een halve minuut.',
	'classPlan.cover.failed': 'De afbeelding kon niet worden geschilderd',
	'classPlan.cover.limit':
		'Vandaag zijn er al {{n}} afbeeldingen voor dit spel gemaakt. Morgen kan het weer.',
	'classPlan.cover.refused': 'Bij deze vraag kan geen afbeelding worden geschilderd.',
	'classPlan.cover.remove_failed': 'De afbeelding kon niet worden verwijderd',
};

export default planCover;
