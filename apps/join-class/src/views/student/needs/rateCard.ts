import m from 'mithril';
import { MISSING_NOTHING, textToModerate } from '@freedi/shared-types';
import type { ClassNeed, RatingCard } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { RateFaces } from '../c3/RateFaces';
import { commentPart } from './rateComment';
import type { CommentAttrs } from './rateComment';

/** One proposal to rate: the text, five faces, and in the first part which need it misses. */

export interface RateCardAttrs {
	card: RatingCard;
	/** The face this student gave; undefined before one. */
	face: number | undefined;
	/** The time is over: the faces are read, not pressed. */
	over: boolean;
	/** The proposal was not on screen long enough yet: its faces wait. */
	reading: boolean;
	/** How much of the reading time passed, 0..1; null on a card that shows no bar. */
	readShare: number | null;
	/** "This proposal was improved": only on a text that replaced another, before its face. */
	improved: boolean;
	onRate: (value: number) => void;
	/** Absent when no missing need is asked (the second rating, or after the time). */
	missing?: MissingAttrs;
	/** Absent when no comment is asked, as with `missing`. */
	comment?: CommentAttrs;
}

export interface MissingAttrs {
	/** A need id, "none", or undefined before an answer. */
	picked: string | undefined;
	/** The picker of this card is open. */
	open: boolean;
	/** The class's needs, this student's own first. */
	choices: readonly ClassNeed[];
	onToggle: () => void;
	onPick: (needId: string) => void;
}

function pickedLabel({ picked, choices }: MissingAttrs): string {
	if (picked === undefined) return t('needs.rate.missing_ask');
	if (picked === MISSING_NOTHING) return t('needs.rate.missing_none');
	const need = choices.find(({ needId }) => needId === picked);

	return need ? t('needs.rate.missing_picked', { need: need.text }) : t('needs.rate.missing_ask');
}

function choice(missing: MissingAttrs, needId: string, text: string): m.Vnode {
	return m(
		'li',
		{ key: needId },
		m(
			'button.needs-missing__choice',
			{
				type: 'button',
				'aria-pressed': String(missing.picked === needId),
				'data-testid': 'missing-choice',
				'data-need': needId,
				onclick: () => missing.onPick(needId),
			},
			m('span', { dir: 'auto' }, text),
		),
	);
}

function missingPart(missing: MissingAttrs, cardKey: string): m.Vnode {
	const listId = `needs-missing-${cardKey}`;

	return m('.needs-missing', [
		m(
			'button.needs-missing__ask',
			{
				type: 'button',
				class: missing.picked === undefined ? '' : 'needs-missing__ask--picked',
				'aria-expanded': String(missing.open),
				'aria-controls': listId,
				'data-testid': 'missing-ask',
				onclick: missing.onToggle,
			},
			m('span', { dir: 'auto' }, pickedLabel(missing)),
		),
		missing.open
			? m('ul.needs-missing__choices', { id: listId }, [
					...missing.choices.map(({ needId, text }) => choice(missing, needId, text)),
					choice(missing, MISSING_NOTHING, t('needs.rate.missing_none')),
				])
			: null,
	]);
}

/** Why the faces do not answer yet, with a bar that fills until they do. */
function readingLine(share: number): m.Vnode {
	return m('p.needs-rate-card__read', { 'data-testid': 'rate-reading' }, [
		m(
			'span.needs-rate-card__read-bar',
			{ 'aria-hidden': 'true', style: { '--share': String(share) } },
			m('span'),
		),
		t('needs.rate.read_first'),
	]);
}

export function rateCard(attrs: RateCardAttrs): m.Vnode {
	const { card, face, over, reading, improved, missing } = attrs;
	const waits = reading && face === undefined && !over;

	return m(
		'li.text-card.needs-rate-card',
		{
			key: card.key,
			class: waits ? 'needs-rate-card--reading' : '',
			'data-testid': 'rate-card',
			'data-key': card.key,
			'data-rated': String(face !== undefined),
		},
		[
			improved ? m('p.needs-rate-card__changed', t('needs.rate.changed')) : null,
			m('p.text-card__body', { dir: 'auto' }, textToModerate(card.body)),
			m('.text-card__faces', [
				m(RateFaces, {
					value: face,
					disabled: over || waits,
					label: t('needs.rate.question'),
					onRate: attrs.onRate,
				}),
				waits && attrs.readShare !== null ? readingLine(attrs.readShare) : null,
			]),
			missing && face !== undefined ? missingPart(missing, card.key) : null,
			attrs.comment && face !== undefined ? commentPart(attrs.comment, card.key) : null,
		],
	);
}
