// DE words of the AI picture on a plan's cover (menu items and the card's status lines).

const planCover: Record<string, string> = {
	'classPlan.cover.paint': 'KI-Bild',
	'classPlan.cover.repaint': 'Neues KI-Bild',
	'classPlan.cover.remove': 'Bild entfernen',
	'classPlan.cover.busy': 'Ein Bild zur Frage wird gemalt. Das dauert etwa eine halbe Minute.',
	'classPlan.cover.failed': 'Das Bild konnte nicht gemalt werden',
	'classPlan.cover.limit':
		'Heute wurden schon {{n}} Bilder für dieses Spiel gemacht. Morgen geht es wieder.',
	'classPlan.cover.refused': 'Zu dieser Frage kann kein Bild gemalt werden.',
	'classPlan.cover.remove_failed': 'Das Bild konnte nicht entfernt werden',
};

export default planCover;
