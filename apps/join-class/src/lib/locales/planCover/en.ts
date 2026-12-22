// EN words of the AI picture on a plan's cover (menu items and the card's status lines).

const planCover: Record<string, string> = {
	'classPlan.cover.paint': 'AI picture',
	'classPlan.cover.repaint': 'New AI picture',
	'classPlan.cover.remove': 'Remove the picture',
	'classPlan.cover.busy': 'Painting a picture from the question. This takes about half a minute.',
	'classPlan.cover.failed': 'Could not paint the picture',
	'classPlan.cover.limit':
		'{{n}} pictures were already made for this game today. Try again tomorrow.',
	'classPlan.cover.refused': 'A picture cannot be painted for this question.',
	'classPlan.cover.remove_failed': 'Could not remove the picture',
};

export default planCover;
