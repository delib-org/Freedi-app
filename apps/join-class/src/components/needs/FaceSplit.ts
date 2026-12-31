import m from 'mithril';
import '@/styles/needs/faces.scss';
import { evaluationThumbs } from '@/components/Evaluation';
import { t } from '@/lib/i18n';

/**
 * How the five faces split for one proposal: a column per face, as tall as its share, the face
 * and how many gave it. Information, nothing to press. From "disliked" to "liked", the same
 * order as the faces a student taps.
 */
export function faceSplit(faces: readonly number[]): m.Vnode {
	const most = Math.max(1, ...faces);

	return m(
		'ul.needs-faces',
		{ 'aria-label': t('needs.results.faces'), 'data-testid': 'face-split' },
		evaluationThumbs.map(({ id, svg, colorVar, altKey }, index) => {
			const count = faces[index] ?? 0;

			return m(
				'li.needs-faces__face',
				{ key: id, style: { '--share': String(count / most), '--face': `var(${colorVar})` } },
				[
					m('span.needs-faces__bar', { 'aria-hidden': 'true' }, m('span')),
					m('img.needs-faces__img', { src: svg, alt: t(altKey) }),
					m('bdi.needs-faces__count', String(count)),
				],
			);
		}),
	);
}
