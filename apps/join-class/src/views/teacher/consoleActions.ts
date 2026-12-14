import m from 'mithril';
import type {
	ClassProposalLimit,
	ClassTableAction,
	ClassVoteOrder,
	ImpactEstimateSettings,
	LessonLook,
	LessonStatusAction,
	Statement,
	TableStep,
} from '@freedi/shared-types';
import {
	classAddNoDevice,
	classAllTablesTo,
	classAssignTables,
	classCloseBallot,
	classFreezeBallot,
	classMoveStudent,
	classPauseBallot,
	classRequestRename,
	classResetTurns,
	classResetVote,
	classSetItemHidden,
	classSetLessonStatus,
	classTableStep,
} from '@/lib/classroom/api';
import type { DropTarget } from '@/lib/classroom/dragReducer';
import { Collections, proposalsTurnOf } from '@freedi/shared-types';
import { db, doc, updateDoc } from '@/lib/firebase';
import { getLessonStep, getLessonSteps, setLessonStep } from '@/lib/lesson';
import { isLessonStanding, lessonStatusOfMain } from '@/lib/lessonCore';
import { clearsTableClocksOnEnter, splitsTablesOnEnter } from '@/lib/classroom/consoleHelpers';
import { classState, trackTableChange } from '@/lib/classroom/classState';
import {
	predictAllTablesTo,
	predictMoveStudent,
	predictTableAction,
} from '@/lib/classroom/tableOptimism';
import { serverNow } from '@/lib/classroom/serverClock';
import { getUserState } from '@/lib/user';
import {
	getMainStatement,
	getSubQuestions,
	setMainStatementSetting,
	setQuestionSetting,
} from '@/lib/store';
import { isStartBlockedByMissingChallenge } from '@/lib/challengeGate';
import { t } from '@/lib/i18n';
import {
	refusalKeyOf,
	registrationReasonOf,
	isConnectedLesson,
} from '@/lib/classroom/registrationLogic';
import { act, consoleState } from './consoleState';

/** The machine-readable cause a classroom callable attached to its refusal, if any. */
function refusalReason(error: unknown): string | undefined {
	const details = (error as { details?: { reason?: unknown } } | null)?.details;

	return typeof details?.reason === 'string' ? details.reason : undefined;
}

/**
 * Every teacher action of the console, each through `act` so a failure (the
 * classroom callables may not be deployed yet) becomes an inline error with a
 * retry and never a crash.
 */

/**
 * A teacher action that moves the room. Refused while the lesson is paused or
 * ended (the callables refuse too; this keeps the click from ever leaving).
 */
function guardedAct(
	key: string,
	label: string,
	run: () => Promise<unknown>,
	explain?: (error: unknown) => string | undefined,
): Promise<boolean> {
	if (consoleState.held) {
		// Not a silent no-op: the teacher is told why nothing moved, and the line has a retry for after resume.
		consoleState.failure = {
			label,
			message: t(consoleState.ended ? 'console.held_ended' : 'console.held_paused'),
			retry: () => void guardedAct(key, label, run, explain),
		};
		m.redraw();

		return Promise.resolve(false);
	}

	return act(key, label, run, explain);
}

const PLENUM_PATCH = {
	statementSettings: { roundPhase: 'improve' },
} as Partial<Statement>;

/** Tables already exist: the callable refuses a split without `replace` (a race with another tab). */
function isAlreadySplit(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === 'functions/already-exists';
}

/**
 * Seat the class when a step opens and it has no tables (IA 25.3). The step has
 * moved already; a failure leaves the manual "חלוקה לשולחנות" button to retry
 * and never undoes the move.
 */
async function splitOnEnter(mainId: string): Promise<void> {
	try {
		await classAssignTables({ mainId, replace: false });
	} catch (error) {
		if (isAlreadySplit(error)) return;
		consoleState.failure = {
			label: t('console.split'),
			retry: () => void assignTables(mainId, false),
		};
		console.error('[Console] automatic split failed', { operation: 'goToStep', mainId }, error);
	}
}

export async function goToStep(mainId: string, index: number): Promise<boolean> {
	// A lesson without a Proposals question can be saved but not started.
	if (
		isStartBlockedByMissingChallenge(
			getSubQuestions(),
			getLessonSteps(),
			getLessonStep().index,
			index,
		)
	) {
		consoleState.failure = {
			label: t('console.act_step'),
			message: t('console.challenge.blocked'),
			retry: () => void goToStep(mainId, index),
		};

		return false;
	}
	let splits = false;
	const moved = await guardedAct(`step:${index}`, t('console.act_step'), async () => {
		const from = getLessonStep().index;
		// A connected lesson brings its tables from the registration (classAssignTables is refused there).
		splits =
			!isConnectedLesson(getMainStatement()) &&
			splitsTablesOnEnter(from, index, getLessonSteps(), classState.tables.length > 0);
		await setLessonStep(mainId, index);
		consoleState.stepEnteredAt = serverNow();
		if (!clearsTableClocksOnEnter(from, index, getLessonSteps())) return;
		// The step has moved; a failure here only leaves the old clock on the tables, so it must not undo the move.
		try {
			await trackTableChange(predictAllTablesTo('talk'), () =>
				classAllTablesTo({ mainId, step: 'talk' }),
			);
		} catch (error) {
			console.error(
				'[Console] clearing the table clocks failed',
				{ operation: 'goToStep', mainId },
				error,
			);
		}
	});
	// After `act`, which clears the failure line on success: a failed split shows its own retry.
	if (moved && splits) await splitOnEnter(mainId);

	return moved;
}

/**
 * The Opening step's projector choice: a video id, or null for the introduction
 * text. Cleared by every step move (planStepMove), so the next Opening starts on
 * the text. Refused while the lesson is paused or ended.
 */
async function setProjectorVideo(mainId: string, videoId: string | null): Promise<void> {
	const status = lessonStatusOfMain(getMainStatement());
	if (isLessonStanding(status)) {
		throw new Error(t('console.projector_standing'));
	}
	await updateDoc(doc(db, Collections.statements, mainId), {
		'statementSettings.lessonPlan.projectorVideoId': videoId,
		lastUpdate: Date.now(),
	});
}

/** The Opening step's "on the projector" choice, through `act` so a failure is an inline retry. */
export function pickProjectorVideo(mainId: string, videoId: string | null): Promise<boolean> {
	return guardedAct('projector:pick', t('console.opening.show'), () =>
		setProjectorVideo(mainId, videoId),
	);
}

export function assignTables(mainId: string, replace: boolean): Promise<boolean> {
	return guardedAct('assign', t(replace ? 'console.resplit' : 'console.split'), async () => {
		try {
			await classAssignTables({ mainId, replace });
		} catch (error) {
			// The class is seated already (another tab, or the automatic split): what the teacher asked for.
			if (!replace && isAlreadySplit(error)) return;
			throw error;
		}
	});
}

export function allTablesTo(mainId: string, step: TableStep): Promise<boolean> {
	return guardedAct(`all:${step}`, t('console.all_tables_rate'), () =>
		trackTableChange(predictAllTablesTo(step), () => classAllTablesTo({ mainId, step })),
	);
}

/**
 * Proposals (IA 25.6): "another turn, all tables": the next turn at every table,
 * speakers afresh. Sends the turn the console sees at each table, so a double
 * tap or a second console advances each table once.
 */
export function allTablesNewTurn(mainId: string): Promise<boolean> {
	const fromTurns = Object.fromEntries(
		classState.tables.map((table) => [table.tableId, proposalsTurnOf(table)]),
	);

	return guardedAct('all:newTurn', t('console.another_turn_all'), () =>
		trackTableChange(predictAllTablesTo('talk', { newTurn: true, fromTurns }), () =>
			classAllTablesTo({ mainId, step: 'talk', newTurn: true, fromTurns }),
		),
	);
}

/**
 * One of the lesson's table-talk settings (IA 25), from the settings popover.
 * A setting, not a move of the room, so it works while the lesson is held too.
 */
export type TableSettingsPatch =
	| { allowOwnQuestions: boolean }
	| { speakSeconds: number }
	| { proposalsTurns: number }
	| { proposalLimit: ClassProposalLimit }
	| { tableSize: number };

export function setTableSetting(patch: TableSettingsPatch): Promise<boolean> {
	const field = Object.keys(patch)[0];

	return act(`tableSetting:${field}`, t('console.tables_group'), () =>
		setMainStatementSetting(consoleState.mainId, {
			statementSettings: patch,
		} as Partial<Statement>),
	);
}

/**
 * The lesson's impact-estimate settings (IA impact estimate 8), saved whole on the main
 * statement: the pack and the classmates switch keep their value while the feature is off.
 * A setting, like the table-talk ones, so it works while the lesson is held too.
 */
export function setEstimateSettings(next: ImpactEstimateSettings): Promise<boolean> {
	return act('estimateSetting', t('console.estimate.group'), () =>
		setMainStatementSetting(consoleState.mainId, {
			statementSettings: { impactEstimate: next },
		} as Partial<Statement>),
	);
}

/** The lesson's look (game / solid); students and the projector follow it live. */
export function setLessonLook(look: LessonLook): Promise<boolean> {
	return act('lessonLook', t('console.look.label'), () =>
		setMainStatementSetting(consoleState.mainId, {
			statementSettings: { lessonLook: look },
		} as Partial<Statement>),
	);
}

export function startPlenum(challengeId: string): Promise<boolean> {
	return guardedAct('plenum', t('console.plenum'), () =>
		setQuestionSetting(challengeId, PLENUM_PATCH),
	);
}

export function freezeBallot(mainId: string): Promise<boolean> {
	return guardedAct(
		'freeze',
		t('console.open_vote'),
		() => classFreezeBallot({ mainId }),
		// Re-freezing after votes exist would change the shortlist under them: say what to do first.
		(error) => (refusalReason(error) === 'votes-cast' ? t('console.votes_cast') : undefined),
	);
}

/** Pause the vote (votes locked, kept) or resume it; closing stays the one final end. */
export function pauseBallot(mainId: string, paused: boolean): Promise<boolean> {
	return guardedAct('pauseVote', t(paused ? 'console.pause_vote' : 'console.resume_vote'), () =>
		classPauseBallot({ mainId, paused }),
	);
}

export function closeBallot(mainId: string): Promise<boolean> {
	return guardedAct('close', t('console.close_vote'), () => classCloseBallot({ mainId }));
}

/**
 * One of the lesson's vote switches (what the students' vote screen shows).
 * A display choice, so it works while the lesson is held too.
 */
export function setVoteDisplay(
	challengeId: string,
	field: 'liveResults' | 'supportShown' | 'onlyAboveGate',
	value: boolean,
): Promise<boolean> {
	const patch = { statementSettings: { voteDisplay: { [field]: value } } } as Partial<Statement>;

	return act(`voteDisplay:${field}`, t('console.vote_settings'), () =>
		setQuestionSetting(challengeId, patch),
	);
}

// >>> voteSummary BEGIN
/** The order of the proposals for every phone and the projector (IA 21). */
export function setVoteOrder(challengeId: string, order: ClassVoteOrder): Promise<boolean> {
	const patch = { statementSettings: { voteDisplay: { order } } } as Partial<Statement>;

	return act('voteDisplay:order', t('console.vote_order'), () =>
		setQuestionSetting(challengeId, patch),
	);
}
// >>> voteSummary END

export function moveStudent(mainId: string, uid: string, toTable: DropTarget): Promise<boolean> {
	// Moving works while paused too (Trello 3sq65nGv); only an ended lesson refuses.
	if (consoleState.ended) return Promise.resolve(false);

	return act(`move:${uid}`, t('console.move'), async () => {
		// The chip moves at once; a refusal puts it back (the failure line comes from `act`).
		await trackTableChange(predictMoveStudent(uid, toTable), () =>
			classMoveStudent({ mainId, uid, toTable }),
		);
		consoleState.announce =
			toTable === null
				? t('console.moved_out')
				: t('console.moved', { table: t('console.table_n', { n: toTable }) });
	});
}

/**
 * Ask one student for a new name. Works at every step and while the lesson is
 * paused (not `guardedAct`): it is also the teacher's way to get a name that was
 * never given. The server refuses once the lesson has ended.
 */
export function requestNewName(mainId: string, uid: string, name: string): Promise<boolean> {
	return act(`rename:${uid}`, t('console.rename'), async () => {
		await classRequestRename({ mainId, uid });
		consoleState.announce = t('console.rename_asked', { name });
	});
}

/**
 * A student without a device at table `n`: by a typed name, or (`seatId`) by
 * turning one of the table's reserved names into that person (the registered
 * person is here, without a phone).
 */
export function addNoDevice(
	mainId: string,
	n: number,
	name: string,
	seatId?: string,
): Promise<boolean> {
	if (consoleState.held) return Promise.resolve(false);

	return act(
		`nodevice:${n}`,
		t('console.add_no_device'),
		() => classAddNoDevice(seatId ? { mainId, n, seatId } : { mainId, n, name: name.trim() }),
		(error) => {
			const key = refusalKeyOf(registrationReasonOf(error));

			return key ? t(key) : undefined;
		},
	);
}

export function tableAction(tableId: string, action: ClassTableAction): Promise<boolean> {
	const actor = {
		uid: getUserState().user?.uid ?? '',
		isAdmin: true,
		now: serverNow(),
		lessonStep: getLessonStep().key,
	};

	return guardedAct(`table:${tableId}:${action.action}`, t('console.table_action'), () =>
		trackTableChange(predictTableAction(tableId, action, actor), () =>
			classTableStep({ tableId, ...action }),
		),
	);
}

/**
 * Hide or restore one result ("מה כתבו"). Server-side, so a proposal on an
 * open ballot leaves the ballot with it. Works while the lesson is paused.
 */
export function setHidden(statementId: string, hidden: boolean): Promise<boolean> {
	return act(
		`hide:${statementId}`,
		t(hidden ? 'console.hide' : 'console.restore'),
		() => classSetItemHidden({ mainId: consoleState.mainId, statementId, hidden }),
		(error) => (refusalReason(error) === 'vote-closed' ? t('console.hide_vote_closed') : undefined),
	);
}

/**
 * Give the turns back at Table talk: one table (`n`) or all. Works while the
 * lesson is paused; the server refuses an ended lesson.
 */
export function resetTurns(mainId: string, n?: number): Promise<boolean> {
	return act(
		`reset:turns:${n ?? 'all'}`,
		t(n === undefined ? 'console.reset_turns_all' : 'console.reset_turns_table'),
		() => classResetTurns({ mainId, ...(n === undefined ? {} : { n }) }),
	);
}

/** Delete every vote and the decision; the class votes again on the same proposals. */
export function resetVote(mainId: string): Promise<boolean> {
	return act('reset:vote', t('console.reset_vote'), () => classResetVote({ mainId }));
}

/**
 * Pause, resume, end, keep open or reopen the lesson (IA 13.6). The one family
 * of actions that works while the lesson is held, so it goes straight through
 * `act` and not through the guard above.
 */
export function changeLessonStatus(mainId: string, action: LessonStatusAction): Promise<boolean> {
	return act(`status:${action}`, t(STATUS_LABEL_KEY[action]), () =>
		classSetLessonStatus({ mainId, action }),
	);
}

const STATUS_LABEL_KEY: Record<LessonStatusAction, string> = {
	pause: 'console.pause',
	resume: 'console.resume',
	end: 'console.end_now',
	keepOpen: 'console.keep_open',
	reopen: 'teacher.row.reopen',
};
