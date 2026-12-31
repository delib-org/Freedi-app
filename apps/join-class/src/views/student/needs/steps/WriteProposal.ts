import m from 'mithril';
import {
	ENTRY_BY,
	NEEDS_PART,
	NEEDS_PROPOSAL_MAX_CHARS,
	countWords,
	flattenWhitespace,
	isReturned,
	penLeftMs,
	remaining,
	usesRating,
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
import { createCheckWait } from '@/lib/needs/checkWait';
import type { CheckWait } from '@/lib/needs/checkWait';
import { partAt } from '@/lib/needs/gameState';
import { myGroupGame } from '@/lib/needs/groupPace';
import { digitsOf } from '@/lib/needs/clockView';
import { groupName, membersOf } from '@/lib/needs/groups';
import { createLatestSaver } from '@/lib/needs/latestSaver';
import type { LatestSaver } from '@/lib/needs/latestSaver';
import { watchGroupProposal } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import {
	checkProposal,
	claimPen,
	passPen,
	releasePen,
	saveDraft,
	sendProposal,
} from '@/lib/needs/proposalStore';
import type { GroupKey } from '@/lib/needs/proposalStore';
import {
	LATEST_TEXT_MS,
	leftTooLong,
	noteKeys,
	proposalNotes,
	sentNewText,
} from '@/lib/needs/proposalNotes';
import {
	checkView,
	isSameText,
	maxWordsOf,
	penOf,
	savedText,
	sentText,
} from '@/lib/needs/proposalView';
import type { Pen } from '@/lib/needs/proposalView';
import { createTextSender } from '@/lib/needs/textSender';
import type { TextSender } from '@/lib/needs/textSender';
import { canUndo, noteEdit, undo, undoLogOf } from '@/lib/needs/undoHistory';
import type { UndoLog } from '@/lib/needs/undoHistory';
import { captureException } from '@/lib/sentry';
import { newVersionWaits } from '@/lib/needs/teacherCheck';
import { getUserState } from '@/lib/user';
import { watchTableRoster } from '../../c2/rosterWatch';
import type { TableRosterWatch } from '../../c2/rosterWatch';
import { NeedsFrame } from '../NeedsFrame';
import { improveLead, proposalNoteLines } from '../improveParts';
import { RATE_IMPROVE_RATE, partMarker } from '../partMarker';
import { proposalBox, proposalCheck } from '../proposalParts';
import { refusedText } from '../refusedText';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * The writing part of step 7 (S7b): one text for the group. Whoever holds the pen writes; the
 * others read it as it is written. After the time the teacher set, the pen moves to the next one
 * by itself. Anyone checks the text as often as they like, it is sent by a button, and open to
 * improve until the time ends. A draft that was never sent is taken by the server.
 *
 * In a game that rates the same screen is the improve part of step 8 (S8i): the group reads what
 * the class misses in its text and may rewrite it. There the latest text counts when time ends.
 */

const SAVE_PAUSE_MS = 1_000;
const SAVE_MAX_WAIT_MS = 3_000;
/** Close to the end every change is saved at once: the server takes what is saved. */
const LAST_MS = 2_000;
/** The writer's own phone passes the pen, with the last words; the others only when it did not. */
const PASS_GRACE_MS = 2_500;
const PASS_AGAIN_MS = 3_000;
const MS_PER_SECOND = 1_000;

export interface WriteProposalAttrs extends NeedsStepAttrs {
	table: ClassTable;
	/** The improve part of the rating step, not the writing of step 7. */
	improves?: boolean;
}

/** What the holder of the pen made of the saved text. */
interface Draft {
	text: string;
	log: UndoLog;
}

interface WriteState {
	group: GroupKey;
	/** What this student wrote since they took the pen, or null while the saved text shows. */
	draft: Draft | null;
	/** A press on the pen that waits for its answer. A check waits apart and never blocks it. */
	penPressed: boolean;
	checking: CheckWait;
	/** What did not work, as an i18n key. */
	problem: string | null;
	proposal: Mine<ClassGroupProposal>;
	saver: LatestSaver<Draft>;
	/** The last save failed and is tried again: the group reads an older text meanwhile. */
	unsaved: boolean;
	sender: TextSender;
	roster: TableRosterWatch;
	stopTicking: () => void;
	/** When this phone last asked to pass the pen on (server ms). */
	passedAt: number;
	/** Since when this phone sees that the holder's time is over. */
	penOverSince: number | null;
}

const myUid = (): string | undefined => getUserState().user?.uid;

const penNow = (state: WriteState, table: ClassTable): Pen =>
	penOf(table, state.proposal.value, myUid(), serverNow());

const textOf = (state: WriteState): string => state.draft?.text ?? savedText(state.proposal.value);

/** The earlier versions: this phone's once it wrote, else the ones saved with the draft. */
const logOf = (state: WriteState): UndoLog =>
	state.draft?.log ?? undoLogOf(state.proposal.value?.history);

const leftOf = (game: ClassNeedsGame): number =>
	isUntimed(game) ? Infinity : remaining(game.clock, serverNow());

/** What the holder of the pen has left, or null without a limit. */
const penLeft = (game: ClassNeedsGame, table: ClassTable): number | null =>
	isUntimed(game) ? null : penLeftMs(table, game, serverNow());

const WRITING_PARTS: readonly string[] = ['write', 'improve', 'teacherRead'];
/** The teacher sent the proposal back and the class waits: no time runs. */
const isUntimed = (game: ClassNeedsGame): boolean => partAt(game)?.key === NEEDS_PART.teacherRead;

/** By the group's part: in an 'ownPace' game a group writes before the class does. */
function isWriting(): boolean {
	const game = myGroupGame();

	return game !== null && WRITING_PARTS.includes(partAt(game)?.key ?? '');
}

const saveNow = (state: WriteState, { text, log }: Draft): Promise<void> =>
	saveDraft(state.group, text, log.past);

/**
 * What the pen's holder wrote. After the pen or the step moved on, nobody may save it, and what
 * was left from an earlier turn with the pen never lands on a later one.
 */
async function save(state: WriteState, draft: Draft): Promise<void> {
	const { table } = classState;
	if (table?.tableId !== state.group.tableId || table.writerUid !== myUid() || !isWriting()) return;
	if (draft !== state.draft) return;
	await saveNow(state, draft);
}

/** One press at a time; a refusal or an error leaves the text and says what to do. */
async function pressPen(
	state: WriteState,
	call: () => Promise<ClassNeedsResponse>,
	problem: string,
): Promise<void> {
	if (state.penPressed) return;
	state.penPressed = true;
	state.problem = null;
	try {
		if (!(await call()).ok) state.problem = problem;
	} catch (error) {
		captureException(error, { operation: 'needsProposal.pen', mainId: state.group.mainId });
		state.problem = problem;
	}
	state.penPressed = false;
	m.redraw();
}

const takePen = (state: WriteState): Promise<void> => {
	state.draft = null;

	return pressPen(state, () => claimPen(state.group), 'needs.ours.pen_taken');
};

const givePen = (state: WriteState): Promise<void> =>
	pressPen(
		state,
		async () => {
			if (state.draft) await saveNow(state, state.draft);

			return releasePen(state.group);
		},
		'needs.write.failed',
	);

async function pass(state: WriteState, isMine: boolean): Promise<void> {
	try {
		if (isMine && state.draft) await saveNow(state, state.draft);
	} catch {
		// `saveDraft` reports it. The group goes on with what was saved a moment before.
	}
	try {
		await passPen(state.group);
	} catch (error) {
		captureException(error, { operation: 'needsProposal.pass', mainId: state.group.mainId });
	}
}

/** Called with every tick: moves the pen on once its holder's time is over. */
function passWhenDue(state: WriteState, game: ClassNeedsGame, table: ClassTable): void {
	const now = serverNow();
	if (penLeft(game, table) !== 0 || leftOf(game) <= 0) {
		state.penOverSince = null;

		return;
	}
	state.penOverSince ??= now;
	const isMine = table.writerUid === myUid();
	if (!isMine && now - state.penOverSince < PASS_GRACE_MS) return;
	if (now - state.passedAt < PASS_AGAIN_MS) return;
	state.passedAt = now;
	void pass(state, isMine);
}

function check(state: WriteState): void {
	const text = textOf(state);
	state.checking.press(
		() => checkProposal(state.group, text),
		state.proposal.value?.check?.checkedAt,
	);
}

function keep(state: WriteState, game: ClassNeedsGame, draft: Draft): void {
	state.draft = draft;
	state.problem = null;
	state.checking.changed();
	state.sender.changed();
	state.saver.change(draft);
	const { table } = classState;
	const left = table ? penLeft(game, table) : null;
	if (Math.min(leftOf(game), left ?? Infinity) <= LAST_MS) state.saver.flush();
}

function type(state: WriteState, game: ClassNeedsGame, text: string, isNative: boolean): void {
	const edit = { before: textOf(state), after: text, now: Date.now(), isNative };
	keep(state, game, { text, log: noteEdit(logOf(state), edit) });
}

/** One step back, seen by the group like typed text. */
function stepBack(state: WriteState, game: ClassNeedsGame): void {
	const back = undo(logOf(state), textOf(state));
	if (!back) return;
	keep(state, game, back);
	state.saver.flush();
}

/** "1:05", or null without a limit. */
const penClock = (left: number | null): string | null =>
	left === null ? null : digitsOf(Math.ceil(left / MS_PER_SECOND));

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

/** After the time: which text the class got. */
function overKey(state: WriteState, game: ClassNeedsGame, improves: boolean): string {
	const proposal = state.proposal.value;
	if (leftTooLong(proposal)) return 'needs.ours.latest_too_long';
	if (newVersionWaits(proposal, game)) return 'needs.check.new_waits';
	if (improves) return sentNewText(proposal, game) ? 'needs.improve.sent' : 'needs.improve.kept';

	return isSent(state) ? 'needs.ours.sent' : 'needs.clock.over';
}

/** The text is sent and nothing was changed since: what the group reads in place of a button. */
function sentLine(state: WriteState, game: ClassNeedsGame, improves: boolean): m.Children {
	const proposal = state.proposal.value;
	// "Not a proposal yet" is said beside the text, where the group fixes it.
	if (notesOf(state, game).notYet) return null;
	if (!improves) return doneLine('needs.ours.sent_more');
	if (newVersionWaits(proposal, game)) return doneLine('needs.check.new_waits');

	return sentNewText(proposal, game) ? doneLine('needs.improve.sent') : null;
}

const notesOf = (state: WriteState, game: ClassNeedsGame) =>
	proposalNotes({
		proposal: state.proposal.value,
		text: textOf(state),
		game,
		leftMs: leftOf(game),
	});

interface ActionInput {
	pen: Pen;
	over: boolean;
	improves: boolean;
}

function action(state: WriteState, game: ClassNeedsGame, input: ActionInput): m.Children {
	const { pen, over, improves } = input;
	if (state.proposal.value === undefined) return null;
	const sent = isSent(state);
	if (over) return doneLine(overKey(state, game, improves));
	if (pen === 'free' || pen === 'left') {
		return primary('needs.ours.take_pen', 'pen-take', () => void takePen(state), state.penPressed);
	}
	if (sent) return sentLine(state, game, improves);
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
	return sender.status === 'failed' ? 'needs.write.failed' : problem;
}

/** Who writes now, for the ones who read; for the writer, that the text did not go through yet. */
function penLine(state: WriteState, table: ClassTable, pen: Pen, hasLimit: boolean): string | null {
	if (pen === 'mine') {
		if (state.unsaved) return t('needs.ours.retrying');

		return hasLimit ? t('needs.ours.pen_yours') : null;
	}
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
			draft: null,
			penPressed: false,
			checking: createCheckWait(group.mainId),
			problem: null,
			unsaved: false,
			passedAt: 0,
			penOverSince: null,
			proposal: watchGroupProposal(group.tableId),
			roster: watchTableRoster(group.mainId),
			saver: createLatestSaver<Draft>({
				save: (draft) => save(state, draft),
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
			const game = myGroupGame();
			if (!game || !classState.table) return '';
			const left = penLeft(game, classState.table);
			if (Math.min(leftOf(game), left ?? Infinity) <= LAST_MS) state.saver.flush();
			passWhenDue(state, game, classState.table);

			const closing = leftOf(game) <= LATEST_TEXT_MS;

			return `${penNow(state, classState.table)}${leftOf(game) <= 0}${closing}${penClock(left)}`;
		}, m.redraw);
	},
	onremove({ state }) {
		state.stopTicking();
		state.checking.close();
		state.saver.close();
		state.sender.close();
		state.proposal.stop();
		state.roster.stop();
	},
	view({ attrs: { game, table, improves = false }, state }) {
		state.roster.sync(table.tableId);
		const pen = penNow(state, table);
		if (pen !== 'mine') {
			state.draft = null;
			// What this phone sent in an earlier turn may not be what the group has now.
			state.sender.sent = null;
		}
		const over = leftOf(game) <= 0;
		const proposal = state.proposal.value;
		const loading = proposal === undefined;
		const rates = usesRating(game.plan);
		// After the time a game that rates shows the text that counted.
		const text = over && rates && proposal?.sent ? sentText(proposal) : textOf(state);
		const left = pen === 'mine' || pen === 'held' ? penLeft(game, table) : null;
		// What she sent back is not "missing a step": her own line says why it is here.
		const isReturnedByHer =
			Boolean(proposal && isReturned(proposal)) && proposal?.entry?.by === ENTRY_BY.teacher;
		const allNotes = rates && !loading && !over ? noteKeys(notesOf(state, game)) : [];
		const notes = isReturnedByHer
			? allNotes.filter((key) => key !== 'needs.ours.not_proposal')
			: allNotes;
		const view = checkView(proposal?.check, text, game);
		state.checking.settle(view && !view.isStale ? proposal?.check?.checkedAt : undefined);

		const instruction = improves
			? t('needs.improve.lead', { time: digitsOf(partAt(game)?.seconds ?? 0) })
			: undefined;
		const footer = action(state, game, { pen, over, improves });

		return m(NeedsFrame, { game, instruction, action: footer }, [
			isUntimed(game)
				? null
				: improves
					? partMarker(NEEDS_PART.improve, RATE_IMPROVE_RATE)
					: partMarker(NEEDS_PART.write),
			isReturnedByHer
				? m('p.needs-panel', { 'data-testid': 'check-returned' }, t('needs.check.returned'))
				: null,
			improves && !loading ? improveLead(proposal, game) : null,
			proposalBox({
				title: t('needs.ours.title', { group: groupName(table.nameIndex ?? 0) }),
				text: loading ? t('needs.ours.loading') : text,
				writes: pen === 'mine' && !over && !loading && left !== 0,
				maxChars: NEEDS_PROPOSAL_MAX_CHARS,
				words: countWords(text),
				maxWords: maxWordsOf(game),
				note: loading || over ? null : penLine(state, table, pen, left !== null),
				penTime: over ? null : penClock(left),
				problem: problemOf(state),
				refused:
					state.sender.status === 'refused' && state.sender.refusal
						? refusedText(text, state.sender.refusal)
						: null,
				onInput: (next, isNative) => type(state, game, next, isNative),
				canUndo: canUndo(logOf(state), text),
				onUndo: () => stepBack(state, game),
				onGivePen: state.penPressed ? undefined : () => void givePen(state),
			}),
			proposalNoteLines(notes),
			proposalCheck({
				view,
				needs: game.needs,
				checking: state.checking.isPending(),
				problem: state.checking.problem(),
				onCheck: !loading && isSendable(text, game) ? () => check(state) : undefined,
				over,
				plain: rates,
			}),
		]);
	},
};
