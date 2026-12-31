import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import '@/styles/needs/ours.scss';
import { t } from '@/lib/i18n';
import { percent } from '@/lib/needs/proposalView';
import type { CheckView } from '@/lib/needs/proposalView';
import { priorityList } from './priorityList';
import { isNativeHistory, undoButton } from './undoButton';

/** The two cards of the group's writing screen: the text, and which needs it answers. */

const BOX_ID = 'needs-ours-text';
const WORDS_ID = 'needs-ours-words';

export interface ProposalBoxAttrs {
	title: string;
	text: string;
	/** This student holds the pen. */
	writes: boolean;
	maxChars: number;
	words: number;
	maxWords: number;
	/** Who writes now. */
	note: string | null;
	/** How long they still have the pen, "1:05"; null without a limit. */
	penTime: string | null;
	/** An i18n key. */
	problem: string | null;
	/** What the AI kept out, with the words to change. */
	refused?: m.Children;
	onInput: (text: string, isNative: boolean) => void;
	canUndo: boolean;
	onUndo: () => void;
	onGivePen?: () => void;
}

function box({ text, writes, maxChars, onInput }: ProposalBoxAttrs): m.Vnode {
	if (!writes) {
		return m('p.needs-ours__text', { key: 'read', dir: 'auto', 'data-testid': 'ours-live' }, text);
	}

	return m('textarea.needs-ours__area', {
		key: 'write',
		id: BOX_ID,
		dir: 'auto',
		rows: 6,
		maxlength: maxChars,
		'aria-describedby': WORDS_ID,
		'data-testid': 'ours-text',
		value: text,
		// The student just asked to write.
		oncreate: ({ dom }: m.VnodeDOM) => (dom as HTMLElement).focus(),
		oninput: (event: Event) =>
			onInput((event.target as HTMLTextAreaElement).value, isNativeHistory(event)),
	});
}

export function proposalBox(attrs: ProposalBoxAttrs): m.Vnode {
	const { title, writes, words, maxWords, note, penTime, problem, onGivePen } = attrs;
	const { canUndo, onUndo } = attrs;
	const tooLong = words > maxWords;

	return m('section.needs-ours', [
		writes
			? m('label.needs-ours__title', { for: BOX_ID, dir: 'auto' }, title)
			: m('h1.needs-ours__title', { dir: 'auto' }, title),
		// The time is apart from the words, so a screen reader hears who writes and not each second.
		note || penTime
			? m('.needs-ours__pen-line', [
					note
						? m('p.needs-ours__note', { role: 'status', 'data-testid': 'ours-pen' }, note)
						: null,
					penTime
						? m(
								'p.needs-ours__time',
								{
									role: 'timer',
									'data-testid': 'pen-time',
									'aria-label': t('needs.ours.pen_time'),
								},
								m('bdi', { dir: 'ltr' }, penTime),
							)
						: null,
				])
			: null,
		[box(attrs)],
		m('.needs-ours__foot', [
			m(
				'p.needs-ours__words',
				{ id: WORDS_ID, class: tooLong ? 'needs-ours__words--over' : '' },
				t('needs.ours.words', { n: words, max: maxWords }),
			),
			writes
				? m('.needs-ours__tools', [
						undoButton(!canUndo, onUndo),
						m(
							'button.needs-pill',
							{
								type: 'button',
								'data-testid': 'pen-give',
								disabled: !onGivePen,
								onclick: onGivePen,
							},
							t('needs.ours.give_pen'),
						),
					])
				: null,
		]),
		tooLong && writes
			? m('p.needs-ours__problem', { role: 'status' }, t('needs.ours.too_long', { max: maxWords }))
			: null,
		problem ? m('p.needs-ours__problem', { role: 'alert' }, t(problem)) : null,
		attrs.refused,
	]);
}

export interface ProposalCheckAttrs {
	/** Null before the first check. */
	view: CheckView | null;
	needs: readonly ClassNeed[];
	checking: boolean;
	/** Why the last check of this phone brought nothing, as an i18n key. */
	problem: string | null;
	/** Anyone in the group checks. Absent while the text could not be sent: the button waits. */
	onCheck?: () => void;
	/** The time is over: nothing is checked any more. */
	over: boolean;
	/** A game that rates: the class's faces decide, so the AI's percent is not shown. */
	plain?: boolean;
}

/** The answer comes under the button, where a small phone does not show it. */
function showAnswer({ dom }: m.VnodeDOM): void {
	const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
	dom.scrollIntoView?.({ block: 'end', behavior: reduce ? 'auto' : 'smooth' });
}

function checked(view: CheckView, { needs, over, plain }: ProposalCheckAttrs): m.Children {
	const attrs = {
		role: 'status',
		'data-testid': 'ours-coverage',
		oncreate: over ? undefined : showAnswer,
	};
	if (view.isStale) {
		return m('.needs-check__result', attrs, m('p.needs-check__count', t('needs.ours.stale')));
	}

	return m('.needs-check__result', attrs, [
		plain
			? null
			: m(
					'p.needs-check__match',
					{ 'data-testid': 'ours-match' },
					t('needs.ours.match', { p: percent(view.share) }),
				),
		m(
			'p',
			{ class: plain ? 'needs-check__count' : '', 'data-testid': 'ours-answers' },
			t('needs.ours.answers', { n: view.answered.length, total: needs.length }),
		),
	]);
}

export function proposalCheck(attrs: ProposalCheckAttrs): m.Children {
	const { view, needs, checking, problem, onCheck, over } = attrs;

	return m('section.needs-check', [
		over
			? null
			: m(
					'button.btn.btn--secondary',
					{
						type: 'button',
						'data-testid': 'ours-check',
						disabled: checking || !onCheck,
						onclick: onCheck,
					},
					t(checking ? 'needs.ours.checking' : 'needs.ours.check'),
				),
		problem && !over ? m('p.needs-ours__problem', { role: 'alert' }, t(problem)) : null,
		// Made anew by each check, so each answer comes into view.
		view && !checking ? checked(view, attrs) : null,
		priorityList({ needs, answered: view && !view.isStale ? view.answered : undefined }),
	]);
}
