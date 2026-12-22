import m from 'mithril';
import { SIDE_CLAIM_MAX_LENGTH, SIDE_QUESTION_MAX_LENGTH } from '@/lib/classroom/classSettings';
import { t } from '@/lib/i18n';
import { fieldValue } from '../planController';
import {
	CLAIM_A_KEY,
	CLAIM_B_KEY,
	SIDE_QUESTION_KEY,
	commitSideClaim,
	commitSideQuestion,
	onDetailInput,
	savedSideClaim,
	savedSideQuestion,
} from '../planDetails';
import { field, fieldError } from '../planFields';
import { stepFrame } from './stepFrame';

/** Step 2, "הצדדים": the question the students choose a side on, and what each side says. */

const CLAIM_ROWS = 3;

const SIDES = [
	{ side: 'a', key: CLAIM_A_KEY },
	{ side: 'b', key: CLAIM_B_KEY },
] as const;

function questionField(): m.Vnode {
	const label = t('plan.details.side_question');

	return m('.needs-field', [
		m('label.needs-field__label', { for: 'needs-side-question' }, label),
		field({
			key: SIDE_QUESTION_KEY,
			id: 'needs-side-question',
			label,
			value: fieldValue(SIDE_QUESTION_KEY, savedSideQuestion()),
			placeholder: t('needsEditor.sides.question_placeholder'),
			max: SIDE_QUESTION_MAX_LENGTH,
			className: 'plan-card__text',
			onValue: (v) => onDetailInput(SIDE_QUESTION_KEY, v, SIDE_QUESTION_MAX_LENGTH),
			onCommit: commitSideQuestion,
		}),
		fieldError(SIDE_QUESTION_KEY),
	]);
}

function claimBox({ side, key }: (typeof SIDES)[number]): m.Vnode {
	const id = `needs-claim-${side}`;
	const label = t(`plan.details.claim_${side}`);

	return m(`.needs-side.needs-side--${side}`, { key: side }, [
		m('label.needs-side__label', { for: id }, [
			m('span.needs-side__mark', { 'aria-hidden': 'true' }),
			label,
		]),
		field({
			key,
			id,
			label,
			value: fieldValue(key, savedSideClaim(key)),
			placeholder: t(`plan.details.claim_${side}.placeholder`),
			max: SIDE_CLAIM_MAX_LENGTH,
			rows: CLAIM_ROWS,
			className: 'plan-card__text plan-details__claim',
			onValue: (v) => onDetailInput(key, v, SIDE_CLAIM_MAX_LENGTH),
			onCommit: () => commitSideClaim(key),
		}),
		fieldError(key),
	]);
}

export function renderSidesStep(): m.Children {
	return stepFrame(t('needsEditor.sides.title'), t('needsEditor.sides.lead'), [
		questionField(),
		m('.needs-sides', SIDES.map(claimBox)),
	]);
}
