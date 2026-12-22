// ES words of the AI picture on a plan's cover (menu items and the card's status lines).

const planCover: Record<string, string> = {
	'classPlan.cover.paint': 'Imagen con IA',
	'classPlan.cover.repaint': 'Nueva imagen con IA',
	'classPlan.cover.remove': 'Quitar la imagen',
	'classPlan.cover.busy': 'Pintando una imagen a partir de la pregunta. Tarda unos 30 segundos.',
	'classPlan.cover.failed': 'No se pudo pintar la imagen',
	'classPlan.cover.limit':
		'Hoy ya se hicieron {{n}} imágenes para este juego. Mañana se puede de nuevo.',
	'classPlan.cover.refused': 'No se puede pintar una imagen para esta pregunta.',
	'classPlan.cover.remove_failed': 'No se pudo quitar la imagen',
};

export default planCover;
