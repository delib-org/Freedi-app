import m from 'mithril';
import { NEEDS_REFUSAL, NOT_A_NEED } from '@freedi/shared-types';
import type { ClassNeedsRefused } from '@freedi/shared-types';
import '@/styles/needs/refused.scss';
import { t } from '@/lib/i18n';
import { markedPieces } from '@/lib/needs/markedWords';

/** What the AI said of a student's own text: the words to change, in red, or that it is no need yet. */

/** On a phone the answer opens below the edge of the screen: the student must not miss it. */
const bringIntoView = ({ dom }: m.VnodeDOM): void =>
	dom.scrollIntoView?.({ block: 'center', behavior: 'smooth' });

/** Nobody else sees this text. The words are underlined too: red alone is not seen by everyone. */
export function refusedText(text: string, { reason, words = [] }: ClassNeedsRefused): m.Vnode {
	const isJoke = reason === NEEDS_REFUSAL.joke;

	return m(
		'.needs-refused',
		{ role: 'alert', 'data-testid': 'refused-text', oncreate: bringIntoView },
		[
			m('p.needs-refused__title', t(isJoke ? 'needs.blocked.joke' : 'needs.blocked.language')),
			words.length > 0
				? m(
						'p.needs-refused__text',
						{ dir: 'auto' },
						markedPieces(text, words).map((piece) =>
							piece.marked ? m('mark.needs-refused__word', piece.text) : m('span', piece.text),
						),
					)
				: null,
			m(
				'p.needs-refused__how',
				t(words.length > 0 ? 'needs.blocked.how' : 'needs.blocked.how_all'),
			),
		],
	);
}

/** Why it is not a need, how to find the need, and one to start from. */
export function needAdvice(refusal: ClassNeedsRefused, onTake: (need: string) => void): m.Vnode {
	const { kind, suggestion } = refusal;
	const name = kind === NOT_A_NEED.solution ? 'solution' : 'unclear';

	return m(
		'.needs-advice',
		{ role: 'status', 'data-testid': 'need-advice', 'data-kind': name, oncreate: bringIntoView },
		[
			m('p.needs-advice__title', t(`needs.advice.${name}_title`)),
			m('p.needs-advice__how', t(`needs.advice.${name}_how`)),
			suggestion
				? m('.needs-advice__suggestion', [
						m('p.needs-advice__label', t('needs.advice.maybe')),
						m(
							'p.needs-advice__need',
							{ dir: 'auto', 'data-testid': 'need-suggestion' },
							suggestion,
						),
						m(
							'button.btn.btn--secondary',
							{
								type: 'button',
								'data-testid': 'need-take',
								onclick: () => onTake(suggestion),
							},
							t('needs.advice.take'),
						),
					])
				: null,
			m('p.needs-advice__how', t('needs.advice.again')),
		],
	);
}
