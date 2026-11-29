import m from 'mithril';
import { TABLE_ASSIGNMENT_TITLE_MAX_LENGTH } from '@freedi/shared-types';
import type { TableAssignment, TableAssignmentTopic } from '@freedi/shared-types';
import { logError } from '@freedi/shared-utils';
import { t } from '@/lib/i18n';
import { Action } from '@/lib/action';
import { LiveValue } from '@/lib/live';
import { subscribeSession } from '@/lib/tableAssignment/data';
import { goTo, rewriteAddress } from '@/lib/navigate';
import { safeStorage } from '@/lib/safeStorage';
import { tablesApi } from '@/lib/tableAssignment/client';
import { Autosaver } from '@/logic/autosave';
import type { SaveOutcome } from '@/logic/autosave';
import { clearSetupBackup, readSetupBackup, writeSetupBackup } from '@/logic/setupBackup';
import type { BackupScope } from '@/logic/setupBackup';
import {
	effectiveMode,
	emptySetupDraft,
	filledTopics,
	isOneTopicDraft,
	openProblem,
	settingsProblem,
	settingsRequest,
	setupDraftFromSession,
	topicInputs,
	withTopicCount,
} from '@/logic/setupDraft';
import type { SetupDraft } from '@/logic/setupDraft';
import type { TopicDraft } from '@/logic/topics';
import { HostGate } from '@/components/HostGate';
import { Shell } from '@/components/Shell';
import { SetupEvent } from '@/views/host/SetupEvent';
import { SetupExplanation } from '@/views/host/SetupExplanation';
import { SetupPosition } from '@/views/host/SetupPosition';
import { SetupSummary } from '@/views/host/SetupSummary';
import { SetupTopics } from '@/views/host/SetupTopics';
import { hostHomePath, hostListPath } from '@/paths';

export interface SetupBodyAttrs {
	/** The signed-in host: a saved copy of the page belongs to one host. */
	uid: string;
	/** Null on `/host/new`, until the name is first saved. */
	sessionId: string | null;
	session?: TableAssignment;
	topics?: readonly TableAssignmentTopic[];
}

type SaveKind = 'title' | 'settings' | 'topics';

const SAVE_KINDS: readonly SaveKind[] = ['title', 'settings', 'topics'];
const MODES = ['ranked', 'direct'] as const;
const TOPIC_COUNTS = ['one', 'several'] as const;
const OPERATION = 'tables.host.setup';

function initialDraft(attrs: SetupBodyAttrs): SetupDraft {
	return (
		readSetupBackup(
			safeStorage,
			{ uid: attrs.uid, sessionId: attrs.sessionId },
			attrs.session?.lastUpdate ?? null,
		) ??
		(attrs.session ? setupDraftFromSession(attrs.session, attrs.topics ?? []) : emptySetupDraft())
	);
}

/** The whole gathering on one page, saved as it is typed. */
export const SetupBody: m.ClosureComponent<SetupBodyAttrs> = ({ attrs: first }) => {
	const { uid } = first;
	let sessionId = first.sessionId;
	// The lastUpdate this page last received from the server's session: what the saved copy sits on.
	let serverUpdate: number | null = first.session?.lastUpdate ?? null;
	const draft = initialDraft(first);
	const hadBackup = readSetupBackup(safeStorage, { uid, sessionId }, serverUpdate) !== null;
	/** Set in onremove: a save that finishes after the page is gone must not touch the address. */
	let removed = false;
	let creating: Promise<string> | null = null;
	const open = new Action('tables.host.openRegistration', 'tableAssignment.error.statusRefused');
	let openErrorKey: string | null = null;

	/**
	 * A page that created the session itself gets no session from its parent: read it here,
	 * so the recorded lastUpdate keeps following our own saves.
	 */
	let ownSession: LiveValue<TableAssignment | null> | null = null;

	function followSession(id: string): void {
		if (removed || first.session || ownSession) return;
		ownSession = new LiveValue('setupSession', subscribeSession(id));
		ownSession.start();
	}

	function backupScope(): BackupScope {
		return { uid, sessionId };
	}

	function saveBackup(): void {
		writeSetupBackup(safeStorage, backupScope(), draft, serverUpdate);
	}

	function createSession(title: string): Promise<string> {
		creating ??= tablesApi
			.createSession({ title, mode: effectiveMode(draft) })
			.then((result) => {
				const id = result.session.tableAssignmentId;

				clearSetupBackup(safeStorage, backupScope());
				sessionId = id;
				serverUpdate = result.session.lastUpdate;
				followSession(id);
				if (!removed) rewriteAddress(hostHomePath(id));
				saveBackup();
				// Whatever was typed before the name existed goes up now.
				saver.touch('settings');
				saver.touch('topics');

				return id;
			})
			.finally(() => {
				creating = null;
			});

		return creating;
	}

	/** The session's id, creating it the first time; null while it has no name to be created with. */
	async function ensureSession(): Promise<string | null> {
		if (sessionId) return sessionId;
		const title = draft.title.trim();

		return title === '' ? null : createSession(title);
	}

	async function saveTitle(): Promise<SaveOutcome> {
		const title = draft.title.trim();

		if (title === '') return 'blocked';
		const existed = sessionId !== null;
		const id = await ensureSession();

		if (id === null) return 'blocked';
		if (existed) await tablesApi.saveSettings({ sessionId: id, title });

		return 'saved';
	}

	async function saveSettings(): Promise<SaveOutcome> {
		const id = await ensureSession();
		const request = id === null ? null : settingsRequest(id, draft);

		if (request === null) return 'blocked';
		await tablesApi.saveSettings(request);

		return 'saved';
	}

	/** New rows learn their ids from the answer; a row left out lost its id on the server. */
	function adoptTopicIds(sent: readonly TopicDraft[], topicIds: readonly string[]): void {
		const stillKept = new Set(sent);

		for (const topic of draft.topics) {
			if (!stillKept.has(topic)) delete topic.topicId;
		}
		sent.forEach((topic, index) => {
			topic.topicId = topicIds[index];
		});
	}

	async function saveTopics(): Promise<SaveOutcome> {
		const id = await ensureSession();

		if (id === null) return 'blocked';
		// One topic: the server keeps it, named after the event, and refuses a topic list.
		if (isOneTopicDraft(draft)) return 'saved';
		const sent = filledTopics(draft);
		const result = await tablesApi.saveTopics({ sessionId: id, topics: topicInputs(draft) });

		adoptTopicIds(sent, result.topicIds);

		return 'saved';
	}

	function afterSaveChange(): void {
		if (saver.state === 'saved' && !saver.hasUnsaved) clearSetupBackup(safeStorage, backupScope());
		m.redraw();
	}

	const saver: Autosaver<SaveKind> = new Autosaver<SaveKind>(
		{ title: saveTitle, settings: saveSettings, topics: saveTopics },
		afterSaveChange,
		(kind, error) => logError(error, { operation: OPERATION, metadata: { kind, sessionId } }),
	);

	function changed(kind: SaveKind): void {
		saveBackup();
		openErrorKey = null;
		saver.touch(kind);
	}

	function changeSettings(patch: Partial<SetupDraft>): void {
		Object.assign(draft, patch);
		changed('settings');
	}

	function chooseTopicCount(topicCount: (typeof TOPIC_COUNTS)[number]): void {
		if (isOneTopicDraft(draft) === (topicCount === 'one')) return;
		const wasOne = isOneTopicDraft(draft);

		Object.assign(draft, withTopicCount(draft, topicCount));
		changed('settings');
		if (wasOne) changed('topics');
	}

	function changeTopics(topics: TopicDraft[]): void {
		draft.topics = topics;
		changed('topics');
	}

	async function openRegistration(): Promise<void> {
		openErrorKey = null;
		const allSaved = await saver.flush();

		if (!allSaved || !sessionId || openProblem(draft) !== null) {
			openErrorKey = 'tableAssignment.autosave.failed';
			m.redraw();

			return;
		}
		const id = sessionId;
		const opened = await open.run(
			() => tablesApi.setStatus({ sessionId: id, status: 'registrationOpen' }),
			{
				sessionId: id,
			},
		);

		if (opened) {
			clearSetupBackup(safeStorage, { uid, sessionId: id });
			goTo(hostHomePath(id));
		}
	}

	function warnIfUnsaved(event: BeforeUnloadEvent): void {
		if (saver.hasUnsaved) event.preventDefault();
	}

	function flushWhenHidden(): void {
		if (document.visibilityState === 'hidden') void saver.flush();
	}

	function saveMark(): m.Vnode {
		const { state } = saver;
		const problem = settingsProblem(draft) ?? (draft.title.trim() === '' ? 'name' : null);

		if (state === 'failed') {
			return m('p.autosave.autosave--failed', { role: 'alert' }, [
				t('tableAssignment.autosave.failed'),
				' ',
				m(
					'button.autosave__retry',
					{ type: 'button', onclick: () => saver.retry() },
					t('tableAssignment.retry'),
				),
			]);
		}
		if (state === 'blocked' && problem) {
			return m(
				'p.autosave.autosave--blocked',
				{ role: 'status' },
				t(`tableAssignment.setup.problem.${problem}`),
			);
		}
		if (state === 'saving') {
			return m('p.autosave', { role: 'status' }, t('tableAssignment.saving'));
		}

		return m('p.autosave.autosave--saved', { role: 'status' }, [
			state === 'saved' ? m('span.autosave__tick', { 'aria-hidden': 'true' }) : null,
			state === 'saved' ? t('tableAssignment.autosave.saved') : '',
		]);
	}

	function modeCard(mode: (typeof MODES)[number]): m.Vnode {
		return m(
			'button.setup__mode',
			{
				key: mode,
				type: 'button',
				'aria-pressed': String(draft.mode === mode),
				onclick: () => changeSettings({ mode }),
			},
			[
				m('span.setup__mode-title', t(`tableAssignment.mode.${mode}`)),
				m('span.setup__mode-text', t(`tableAssignment.mode.${mode}.hint`)),
			],
		);
	}

	function topicCountCard(topicCount: (typeof TOPIC_COUNTS)[number]): m.Vnode {
		return m(
			'button.setup__mode',
			{
				key: topicCount,
				type: 'button',
				'aria-pressed': String((isOneTopicDraft(draft) ? 'one' : 'several') === topicCount),
				onclick: () => chooseTopicCount(topicCount),
			},
			[
				m('span.setup__mode-title', t(`tableAssignment.setup.topicCount.${topicCount}`)),
				topicCount === 'one'
					? m('span.setup__mode-text', t('tableAssignment.setup.topicCount.one.hint'))
					: null,
			],
		);
	}

	function returnByName(): m.Vnode {
		return m('section.setup__card', [
			m('h2.setup__heading', t('tableAssignment.setup.return.title')),
			m('label.setup__check', [
				m('input', {
					type: 'checkbox',
					checked: draft.allowReturn,
					onchange: (event: Event) =>
						changeSettings({ allowReturn: (event.target as HTMLInputElement).checked }),
				}),
				t('tableAssignment.returnByName'),
			]),
			m('p.setup__text', t('tableAssignment.setup.return.body')),
			m('p.setup__warning', t('tableAssignment.setup.return.warning')),
		]);
	}

	return {
		oninit() {
			if (hadBackup) SAVE_KINDS.forEach((kind) => saver.touch(kind));
		},
		oncreate() {
			window.addEventListener('beforeunload', warnIfUnsaved);
			document.addEventListener('visibilitychange', flushWhenHidden);
		},
		onupdate({ attrs }) {
			const latest = attrs.session?.lastUpdate ?? ownSession?.data?.lastUpdate;

			if (latest === undefined || latest === serverUpdate) return;
			serverUpdate = latest;
			// Never drop a copy here: with a save in flight or edits not yet saved, the copy is
			// rewritten on top of the server data just received, or a reload would discard it.
			if (saver.hasUnsaved && sessionId) saveBackup();
		},
		onremove() {
			removed = true;
			ownSession?.stop();
			window.removeEventListener('beforeunload', warnIfUnsaved);
			document.removeEventListener('visibilitychange', flushWhenHidden);
			void saver.flush();
		},
		view() {
			const oneTopic = isOneTopicDraft(draft);

			return m('.setup', [
				m('h1.setup__title', t('tableAssignment.setup.title')),
				m('.setup__mark', saveMark()),
				m('.setup__columns', [
					m('.setup__main', [
						m('section.setup__card', [
							m('label.setup__heading', { for: 'setup-name' }, t('tableAssignment.setup.name')),
							m('input.field__input.field__input--large', {
								id: 'setup-name',
								type: 'text',
								dir: 'auto',
								value: draft.title,
								maxlength: TABLE_ASSIGNMENT_TITLE_MAX_LENGTH,
								oninput: (event: Event) => {
									draft.title = (event.target as HTMLInputElement).value;
									changed('title');
								},
							}),
						]),
						m(SetupEvent, { draft, onChange: changeSettings }),
						m(SetupExplanation, { draft, onChange: changeSettings, sessionId }),
						m('section.setup__card', [
							m('h2.setup__heading', t('tableAssignment.setup.topicCount')),
							m('.setup__modes', TOPIC_COUNTS.map(topicCountCard)),
						]),
						oneTopic
							? null
							: m('section.setup__card', [
									m('h2.setup__heading', t('tableAssignment.setup.mode')),
									m('.setup__modes', MODES.map(modeCard)),
								]),
						oneTopic ? null : m(SetupTopics, { topics: draft.topics, onChange: changeTopics }),
						effectiveMode(draft) === 'ranked'
							? m(SetupPosition, { draft, onChange: changeSettings })
							: null,
						returnByName(),
					]),
					m(SetupSummary, {
						draft,
						opening: open.busy,
						errorKey: open.errorKey ?? openErrorKey,
						onChange: changeSettings,
						onOpen: () => void openRegistration(),
					}),
				]),
			]);
		},
	};
};

/** `/host/new`: Setup before anything exists. */
export const HostNew: m.Component = {
	view() {
		const backHref = hostListPath();
		const backLabel = t('tableAssignment.back.toList');

		return m(HostGate, {
			title: t('tableAssignment.setup.title'),
			backHref,
			wide: true,
			render: (uid: string) =>
				m(Shell, { backHref, backLabel, wide: true }, m(SetupBody, { uid, sessionId: null })),
		});
	},
};
