import m from 'mithril';
import type { ClassNeed } from '@freedi/shared-types';
import '@/styles/needs/ours.scss';
import { t } from '@/lib/i18n';
import type { CheckView } from '@/lib/needs/proposalView';
import { needNumber } from './pickList';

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
	/** An i18n key. */
	problem: string | null;
	onInput: (text: string) => void;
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
		oninput: (event: Event) => onInput((event.target as HTMLTextAreaElement).value),
	});
}

export function proposalBox(attrs: ProposalBoxAttrs): m.Vnode {
	const { title, writes, words, maxWords, note, problem, onGivePen } = attrs;
	const tooLong = words > maxWords;

	return m('section.needs-ours', [
		writes
			? m('label.needs-ours__title', { for: BOX_ID, dir: 'auto' }, title)
			: m('h1.needs-ours__title', { dir: 'auto' }, title),
		note ? m('p.needs-ours__note', { role: 'status', 'data-testid': 'ours-pen' }, note) : null,
		[box(attrs)],
		m('.needs-ours__foot', [
			m(
				'p.needs-ours__words',
				{ id: WORDS_ID, class: tooLong ? 'needs-ours__words--over' : '' },
				t('needs.ours.words', { n: words, max: maxWords }),
			),
			writes
				? m(
						'button.needs-ours__pen',
						{
							type: 'button',
							'data-testid': 'pen-give',
							disabled: !onGivePen,
							onclick: onGivePen,
						},
						t('needs.ours.give_pen'),
					)
				: null,
		]),
		tooLong && writes
			? m('p.needs-ours__problem', { role: 'status' }, t('needs.ours.too_long', { max: maxWords }))
			: null,
		problem ? m('p.needs-ours__problem', { role: 'alert' }, t(problem)) : null,
	]);
}

export interface ProposalCheckAttrs {
	/** Null before the first check. */
	view: CheckView | null;
	total: number;
	needs: readonly ClassNeed[];
	checking: boolean;
	/** Only the one who writes checks, and only a text that could be sent. */
	onCheck?: () => void;
}

function circle(need: ClassNeed, { answered, isStale }: CheckView): m.Vnode {
	const yes = answered.includes(need);

	return m(
		'li.needs-circles__one',
		{ key: need.needId, class: yes && !isStale ? 'needs-circles__one--yes' : '' },
		needNumber(need.needId),
	);
}

/** The answer comes under the button, where a small phone does not show it. */
function showAnswer({ dom }: m.VnodeDOM): void {
	const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
	dom.scrollIntoView?.({ block: 'end', behavior: reduce ? 'auto' : 'smooth' });
}

function checked(view: CheckView, { needs, total, onCheck }: ProposalCheckAttrs): m.Children {
	const attrs = {
		role: 'status',
		'data-testid': 'ours-coverage',
		oncreate: onCheck ? showAnswer : undefined,
	};

	return m('.needs-check__result', attrs, [
		m(
			'p.needs-check__count',
			view.isStale
				? t('needs.ours.stale')
				: t('needs.ours.answers', { n: view.answered.length, total }),
		),
		// The sentence under the circles says the same in words.
		m(
			'ul.needs-circles',
			{ 'aria-hidden': 'true' },
			needs.map((need) => circle(need, view)),
		),
		view.isStale || view.missing.length === 0
			? null
			: m('.needs-check__missing', [
					m('p', t('needs.ours.missing')),
					m(
						'ul',
						view.missing.map(({ needId, text }) =>
							m('li', { key: needId, dir: 'auto' }, `${needNumber(needId)}. ${text}`),
						),
					),
				]),
	]);
}

export function proposalCheck(attrs: ProposalCheckAttrs): m.Children {
	const { view, checking, onCheck } = attrs;
	if (!view && !checking && !onCheck) return null;

	return m('section.needs-check', [
		onCheck || checking
			? m(
					'button.btn.btn--secondary',
					{
						type: 'button',
						'data-testid': 'ours-check',
						disabled: checking || !onCheck,
						onclick: onCheck,
					},
					t(checking ? 'needs.ours.checking' : 'needs.ours.check'),
				)
			: null,
		// Made anew by each check, so each answer comes into view.
		view && !checking ? checked(view, attrs) : null,
	]);
}
