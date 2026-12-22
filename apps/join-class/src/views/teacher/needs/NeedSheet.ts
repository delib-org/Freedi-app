import m from 'mithril';
import { NEEDS_CLASS_NEED_MAX_CHARS } from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { sentencesOf, unassignedOf } from '@/lib/needs/rawNeeds';
import type { RawNeed } from '@/lib/needs/rawNeeds';
import { Sheet, sheetClose, sheetTitle } from './Sheet';
import { moveRefusal } from './gameActions';
import { editNeed, isChangingNeeds, splitNeed } from './needsActions';

/**
 * One class need for the teacher, before the class picks: its wording, and the sentences that
 * joined it. Without names: the card opens over the stage. A sentence that does not belong can
 * be taken out as a need of its own.
 */

/** The need that is open, `UNASSIGNED` for the sentences that joined none, or null. */
export const UNASSIGNED = 'unassigned';

const TITLE_ID = 'need-sheet-title';

export interface NeedSheetAttrs {
	game: ClassNeedsGame;
	openId: string | null;
	onClose: () => void;
}

interface NeedSheetState {
	/** The wording as typed, for the need `typedFor`. */
	text: string;
	typedFor: string | null;
}

function sentence(game: ClassNeedsGame, { id, need }: RawNeed, canSplit: boolean): m.Vnode {
	return m('li.need-sheet__sentence', { key: id }, [
		m('span.need-sheet__words', { dir: 'auto' }, need.text),
		canSplit
			? m(
					'button.needs-button',
					{
						type: 'button',
						'data-testid': 'need-split',
						disabled: isChangingNeeds(),
						onclick: () => void splitNeed(game.mainId, id),
					},
					t('needs.review.split'),
				)
			: null,
	]);
}

function wording({ game }: NeedSheetAttrs, need: ClassNeed, state: NeedSheetState): m.Children {
	if (state.typedFor !== need.needId)
		Object.assign(state, { typedFor: need.needId, text: need.text });
	const changed = state.text.trim() !== need.text;

	return m(
		'form.need-sheet__form',
		{
			onsubmit: (event: Event) => {
				event.preventDefault();
				void editNeed(game.mainId, need.needId, state.text);
			},
		},
		[
			m('textarea.need-sheet__text', {
				rows: 2,
				dir: 'auto',
				maxlength: NEEDS_CLASS_NEED_MAX_CHARS,
				'aria-labelledby': TITLE_ID,
				'data-testid': 'need-wording',
				value: state.text,
				oninput: (event: Event) => (state.text = (event.target as HTMLTextAreaElement).value),
			}),
			m(
				'button.needs-button.needs-button--primary',
				{
					type: 'submit',
					'data-testid': 'need-save',
					disabled: !changed || !state.text.trim() || isChangingNeeds(),
				},
				t('needs.review.save'),
			),
		],
	);
}

function contents(attrs: NeedSheetAttrs, state: NeedSheetState): m.Children {
	const { game, openId, onClose } = attrs;
	const need = game.needs.find(({ needId }) => needId === openId);
	const sentences = need ? sentencesOf(game, need.needId) : unassignedOf(game);
	const refused = moveRefusal(game);
	const title = need
		? t('needs.review.need_n', { n: need.needId.slice(1) })
		: t('needs.review.unassigned');

	return [
		sheetTitle(TITLE_ID, title),
		need?.uncheckedAt ? m('p.needs-sheet__note', t('needs.review.unchecked')) : null,
		need ? wording(attrs, need, state) : null,
		refused ? m('p.needs-sheet__note', { role: 'alert' }, refused) : null,
		m('h3.need-sheet__heading', t('needs.review.sentences')),
		m(
			'ul.need-sheet__sentences',
			// The only sentence of a need is that need already.
			sentences.map((raw) => sentence(game, raw, !need || sentences.length > 1)),
		),
		sheetClose(onClose),
	];
}

export const NeedSheet: m.Component<NeedSheetAttrs, NeedSheetState> = {
	oninit({ state }) {
		Object.assign(state, { text: '', typedFor: null });
	},
	view({ attrs, state }) {
		const { openId, onClose } = attrs;
		if (openId === null) state.typedFor = null;

		return m(
			Sheet,
			{ open: openId !== null, titleId: TITLE_ID, testId: 'need-sheet', onClose },
			openId === null ? null : contents(attrs, state),
		);
	},
};
