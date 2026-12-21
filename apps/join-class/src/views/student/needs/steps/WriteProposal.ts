import m from 'mithril';
import {
	NEEDS_PART,
	NEEDS_PROPOSAL_MAX_CHARS,
	countWords,
	flattenWhitespace,
	remaining,
} from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassTable,
} from '@freedi/shared-types';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { needsStore } from '@/lib/needs/gameListeners';
import { partAt } from '@/lib/needs/gameState';
import { groupName, membersOf } from '@/lib/needs/groups';
import { createLatestSaver } from '@/lib/needs/latestSaver';
import type { LatestSaver } from '@/lib/needs/latestSaver';
import { watchGroupProposal } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import {
	checkProposal,
	claimPen,
	releasePen,
	saveDraft,
	sendProposal,
} from '@/lib/needs/proposalStore';
import type { GroupKey } from '@/lib/needs/proposalStore';
import { checkView, isSameText, maxWordsOf, penOf, savedText } from '@/lib/needs/proposalView';
import type { Pen } from '@/lib/needs/proposalView';
import { createTextSender } from '@/lib/needs/textSender';
import type { TextSender } from '@/lib/needs/textSender';
import { captureException } from '@/lib/sentry';
import { getUserState } from '@/lib/user';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';
import { partMarker } from '../partMarker';
import { proposalBox, proposalCheck } from '../proposalParts';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * The writing part of step 7 (S7b): one text for the group. Whoever holds the pen writes; the
 * others read it as it is written. It is checked as often as they like, sent by a button, and
 * open to improve until the time ends. A draft that was never sent is taken by the server.
 */

const SAVE_PAUSE_MS = 1_000;
const SAVE_MAX_WAIT_MS = 3_000;
/** Close to the end every change is saved at once: the server takes what is saved. */
const LAST_MS = 2_000;

/** What the student pressed and waits for. */
type Pressed = 'pen' | 'check' | null;

export interface WriteProposalAttrs extends NeedsStepAttrs {
	table: ClassTable;
}

interface WriteState {
	group: GroupKey;
	/** What this student typed since they took the pen, or null while the saved text shows. */
	text: string | null;
	pressed: Pressed;
	/** What did not work, as an i18n key. */
	problem: string | null;
	proposal: Mine<ClassGroupProposal>;
	saver: LatestSaver<string>;
	/** The last save failed and is tried again: the group reads an older text meanwhile. */
	unsaved: boolean;
	sender: TextSender;
	roster: TableRosterWatch;
	stopTicking: () => void;
}

const myUid = (): string | undefined => getUserState().user?.uid;

const penNow = (state: WriteState, table: ClassTable): Pen =>
	penOf(table, state.proposal.value, myUid(), serverNow());

const textOf = (state: WriteState): string => state.text ?? savedText(state.proposal.value);

const leftOf = (game: ClassNeedsGame): number => remaining(game.clock, serverNow());

const isWriting = (): boolean =>
	needsStore.game !== null && partAt(needsStore.game)?.key === NEEDS_PART.write;

/** What the pen's holder typed. After the pen or the step moved on, nobody may save it. */
async function save(state: WriteState, text: string): Promise<void> {
	const { table } = classState;
	if (table?.tableId !== state.group.tableId || table.writerUid !== myUid() || !isWriting()) return;
	await saveDraft(state.group, text);
}

/** One press at a time; a refusal or an error leaves the text and says what to do. */
async function press(
	state: WriteState,
	pressed: Exclude<Pressed, null>,
	call: () => Promise<ClassNeedsResponse>,
	problem: string,
): Promise<void> {
	if (state.pressed) return;
	state.pressed = pressed;
	state.problem = null;
	try {
		if (!(await call()).ok) state.problem = problem;
	} catch (error) {
		captureException(error, { operation: `needsProposal.${pressed}`, mainId: state.group.mainId });
		state.problem = problem;
	}
	state.pressed = null;
	m.redraw();
}

const takePen = (state: WriteState): Promise<void> => {
	state.text = null;

	return press(state, 'pen', () => claimPen(state.group), 'needs.ours.pen_taken');
};

const givePen = (state: WriteState): Promise<void> =>
	press(
		state,
		'pen',
		async () => {
			if (state.text !== null) await saveDraft(state.group, state.text);

			return releasePen(state.group);
		},
		'needs.write.failed',
	);

const check = (state: WriteState): Promise<void> =>
	press(state, 'check', () => checkProposal(state.group, textOf(state)), 'needs.ours.check_failed');

function change(state: WriteState, game: ClassNeedsGame, text: string): void {
	state.text = text;
	state.problem = null;
	state.sender.changed();
	state.saver.change(text);
	if (leftOf(game) <= LAST_MS) state.saver.flush();
}

const doneLine = (key: string): m.Vnode =>
	m('p.needs-done', { role: 'status', 'data-testid': 'ours-state' }, t(key));

const primary = (
	labelKey: string,
	testId: string,
	onclick: () => void,
	disabled: boolean,
): m.Vnode =>
	m(
		'button.btn.btn--primary',
		{ type: 'button', 'data-testid': testId, disabled, onclick },
		t(labelKey),
	);

/** The words are too many, or there are none. */
function isSendable(text: string, game: ClassNeedsGame): boolean {
	const words = countWords(text);

	return words > 0 && words <= maxWordsOf(game);
}

function isSent(state: WriteState): boolean {
	const text = textOf(state);
	const { sent } = state.proposal.value ?? {};

	return isSameText(text, sent?.body) || state.sender.sent === flattenWhitespace(text);
}

function action(state: WriteState, game: ClassNeedsGame, pen: Pen, over: boolean): m.Children {
	if (state.proposal.value === undefined) return null;
	const sent = isSent(state);
	if (over) return doneLine(sent ? 'needs.ours.sent' : 'needs.clock.over');
	if (pen === 'free' || pen === 'left') {
		return primary(
			'needs.ours.take_pen',
			'pen-take',
			() => void takePen(state),
			state.pressed !== null,
		);
	}
	if (sent) return doneLine('needs.ours.sent_more');
	if (pen === 'held') return null;
	if (state.sender.status === 'retrying') return doneLine('needs.ours.retrying');
	const sending = state.sender.status === 'sending';

	return primary(
		sending ? 'needs.write.sending' : 'needs.ours.send',
		'ours-send',
		() => void state.sender.send(),
		sending || !isSendable(textOf(state), game),
	);
}

function problemOf({ sender, problem }: WriteState): string | null {
	if (sender.status === 'refused') return 'needs.ours.refused';

	return sender.status === 'failed' ? 'needs.write.failed' : problem;
}

/** Who writes now, for the ones who read; for the writer, that the text did not go through yet. */
function penLine(state: WriteState, table: ClassTable, pen: Pen): string | null {
	if (pen === 'mine') return state.unsaved ? t('needs.ours.retrying') : null;
	if (pen !== 'held') {
		return t(savedText(state.proposal.value) ? 'needs.ours.pen_free' : 'needs.ours.who_first');
	}
	const holder = membersOf(table, state.roster.subs).find(({ uid }) => uid === table.writerUid);

	return t('needs.ours.pen_with', { name: holder?.name ?? t('table.unnamed') });
}

export const WriteProposal: m.Component<WriteProposalAttrs, WriteState> = {
	oninit({ attrs: { main, table }, state }) {
		const group = { mainId: main.statementId, tableId: table.tableId };
		Object.assign(state, {
			group,
			text: null,
			pressed: null,
			problem: null,
			unsaved: false,
			proposal: watchGroupProposal(group.tableId),
			roster: watchTableRoster(group.mainId),
			saver: createLatestSaver<string>({
				save: (text) => save(state, text),
				pauseMs: SAVE_PAUSE_MS,
				maxWaitMs: SAVE_MAX_WAIT_MS,
				onStatus: (status) => {
					// What is typed meanwhile is not saved either.
					if (status === 'idle' || status === 'saving') return;
					const unsaved = status === 'retrying';
					if (state.unsaved === unsaved) return;
					state.unsaved = unsaved;
					m.redraw();
				},
			}),
			sender: createTextSender({
				textOf: () => textOf(state),
				send: (text) => sendProposal(group, text),
				operation: 'needs.sendProposal',
				mainId: group.mainId,
			}),
		});
	},
	oncreate({ state }) {
		// The pen of someone who stopped writing becomes free with time alone.
		state.stopTicking = everyChange(() => {
			const { game } = needsStore;
			if (!game || !classState.table) return '';
			if (leftOf(game) <= LAST_MS) state.saver.flush();

			return `${penNow(state, classState.table)}${leftOf(game) <= 0}`;
		}, m.redraw);
	},
	onremove({ state }) {
		state.stopTicking();
		state.saver.close();
		state.sender.close();
		state.proposal.stop();
		state.roster.stop();
	},
	view({ attrs: { game, table }, state }) {
		state.roster.sync(table.tableId);
		const pen = penNow(state, table);
		if (pen !== 'mine') state.text = null;
		const over = leftOf(game) <= 0;
		const loading = state.proposal.value === undefined;
		const text = textOf(state);

		return m(NeedsFrame, { game, action: action(state, game, pen, over) }, [
			partMarker(NEEDS_PART.write),
			proposalBox({
				title: t('needs.ours.title', { group: groupName(table.nameIndex ?? 0) }),
				text: loading ? t('needs.ours.loading') : text,
				writes: pen === 'mine' && !over && !loading,
				maxChars: NEEDS_PROPOSAL_MAX_CHARS,
				words: countWords(text),
				maxWords: maxWordsOf(game),
				note: loading || over ? null : penLine(state, table, pen),
				problem: problemOf(state),
				onInput: (next) => change(state, game, next),
				onGivePen: state.pressed ? undefined : () => void givePen(state),
			}),
			proposalCheck({
				view: checkView(state.proposal.value?.check, text, game),
				total: game.needs.length,
				needs: game.needs,
				checking: state.pressed === 'check',
				onCheck:
					pen === 'mine' && !over && isSendable(text, game) ? () => void check(state) : undefined,
			}),
		]);
	},
};
