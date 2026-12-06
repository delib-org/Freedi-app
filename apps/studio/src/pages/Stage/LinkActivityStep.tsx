import { useEffect, useId, useMemo, useRef, useState, type FC, type KeyboardEvent } from 'react';
import {
	PROCESS_TOOL_REGISTRY,
	type StudioProcess,
	type StudioProcessResolvedRef,
	type StudioProcessStage,
} from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import {
	ActivityFinder,
	choiceKey,
	type FinderChoice,
} from '@/components/atomic/molecules/ActivityFinder';
import { studioProcessLinkActivity, studioProcessResolveRef } from '@/db/processFunctions';
import { checkLinkSet, linkFailureOf, type LinkProblem } from '@/process/linkCheck';
import { logError } from '@/utils/logError';
import ModalFrame from '../_activity/ModalFrame';
import styles from './LinkActivityStep.module.scss';

/**
 * "Link an existing activity" (IA §6 flow 3, UX §4.6): find what already
 * exists, name each one in the same pass, and add all of it or none.
 *
 * The finder takes a search word or several pasted links (twelve tables in one
 * paste). Each chosen row is checked with the server's read-only dry run, then
 * the whole set is checked together: one tool per set, and the stage's own tool.
 */

export interface LinkActivityStepProps {
	orgId: string;
	userId: string;
	process: StudioProcess;
	stage: StudioProcessStage;
	/** Labels the earlier stages already use, offered while naming. */
	labelSuggestions: string[];
	onClose: () => void;
	/** The set was linked (or moved). */
	onLinked: (count: number) => void;
	/** Saves the stage's tool before linking into an empty stage of another tool. */
	onSetTool: (tool: StudioProcessStage['tool']) => Promise<void>;
}

const keyOf = (choice: FinderChoice): string => choiceKey(choice);

const LinkActivityStep: FC<LinkActivityStepProps> = ({
	orgId,
	userId,
	process,
	stage,
	labelSuggestions,
	onClose,
	onLinked,
	onSetTool,
}) => {
	const { t, tWithParams } = useTranslation();
	const listId = useId();
	const searchRef = useRef<HTMLDivElement>(null);
	const labelRefs = useRef<Record<string, HTMLInputElement | null>>({});
	const [choices, setChoices] = useState<FinderChoice[]>([]);
	const [resolved, setResolved] = useState<Record<string, StudioProcessResolvedRef>>({});
	const [labels, setLabels] = useState<Record<string, string>>({});
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState('');
	const [moving, setMoving] = useState(false);

	const refKinds = PROCESS_TOOL_REGISTRY[stage.tool].refKinds;
	const kinds = useMemo<FinderChoice['kind'][]>(
		() => (refKinds.length ? [...refKinds] : ['statement', 'survey', 'tableAssignment']),
		[refKinds],
	);
	const hiddenIds = useMemo(() => new Set(stage.activities.map((ref) => ref.activityId)), [stage]);
	const pinnedIds = useMemo(() => new Set(process.detachedActivityIds ?? []), [process]);
	const selectedKeys = useMemo(() => new Set(choices.map(keyOf)), [choices]);

	// A dry run for whatever has no answer yet.
	useEffect(() => {
		const missing = choices.filter((choice) => !resolved[keyOf(choice)]);
		if (missing.length === 0) return;
		let active = true;
		studioProcessResolveRef({
			organizationId: orgId,
			refs: missing.map((choice) => ({ kind: choice.kind, id: keyOf(choice) })),
		})
			.then(({ items }) => {
				if (!active) return;
				setResolved((previous) => {
					const next = { ...previous };
					missing.forEach((choice, index) => {
						const item = items[index];
						if (item) next[keyOf(choice)] = item;
					});

					return next;
				});
			})
			.catch((err: unknown) => {
				logError(err, { operation: 'LinkActivityStep.resolve', organizationId: orgId });
				if (active) setError(t('We could not check that activity. Try again.'));
			});

		return () => {
			active = false;
		};
	}, [choices, resolved, orgId, t]);

	const answers = choices.map((choice) => resolved[keyOf(choice)]);
	const check = checkLinkSet(stage, process.stages, answers);
	const allResolved = choices.length > 0 && answers.every(Boolean);
	const resolving = choices.length > 0 && !allResolved;

	const toggle = (choice: FinderChoice) => {
		setError('');
		setChoices((previous) => {
			const key = keyOf(choice);

			return previous.some((c) => keyOf(c) === key)
				? previous.filter((c) => keyOf(c) !== key)
				: [...previous, choice];
		});
	};

	const nameOf = (choice: FinderChoice): string => {
		const item = resolved[keyOf(choice)];
		if (item?.title) return item.title;

		return choice.kind === 'statement' ? choice.title : t('Looking it up…');
	};

	const problemText = (problem: LinkProblem): string => {
		const name = nameOf(choices[problem.index]);
		switch (problem.kind) {
			case 'refused':
				return tWithParams('{{name}}: {{reason}}', { name, reason: t(problem.reasonKey) });
			case 'mixed':
				return tWithParams('{{name}} is a different kind of activity. Link them separately.', {
					name,
				});
			case 'wrongTool':
				return tWithParams('{{name}} does not match this stage’s tool.', { name });
			default:
				return tWithParams('{{name}} is in “{{stage}}”.', {
					name,
					stage: problem.stageName,
				});
		}
	};

	const send = async (move: boolean) => {
		setSubmitting(true);
		setError('');
		try {
			if (check.toolToSet) await onSetTool(check.toolToSet);
			await studioProcessLinkActivity({
				organizationId: orgId,
				processId: process.processId,
				stageId: stage.stageId,
				refs: choices.map((choice) => ({
					kind: choice.kind,
					id: keyOf(choice),
					label: labels[keyOf(choice)]?.trim() || undefined,
				})),
				move: move || undefined,
			});
			onLinked(choices.length);
		} catch (err) {
			const failure = linkFailureOf(err);
			if (failure.kind === 'move') {
				setMoving(true);
			} else if (failure.kind === 'refused') {
				setError(t(failure.reasonKey));
			} else if (failure.kind === 'wrongTool') {
				setError(t('That activity does not match this stage’s tool.'));
			} else {
				logError(err, {
					operation: 'LinkActivityStep.link',
					organizationId: orgId,
					metadata: { processId: process.processId, stageId: stage.stageId },
				});
				setError(t('Could not link. Try again.'));
			}
			setSubmitting(false);
		}
	};

	const submit = () => {
		if (!allResolved || !check.ok || submitting) return;
		// Something sits in another stage: say so, and move it only when asked.
		if (check.needsMove.length > 0 && !moving) {
			setMoving(true);

			return;
		}
		void send(moving || check.needsMove.length > 0);
	};

	const onLabelKey = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		const next = choices[index + 1];
		if (next) labelRefs.current[keyOf(next)]?.focus();
		else submit();
	};

	const blocking = check.problems.filter((problem) => problem.kind !== 'inOtherStage');
	const moves = check.problems.filter((problem) => problem.kind === 'inOtherStage');

	const footer = (
		<>
			<Button text={t('Cancel')} variant="secondary" disabled={submitting} onClick={onClose} />
			<Button
				text={
					moving
						? t('Move to this stage')
						: choices.length > 1
							? tWithParams('Link {{count}} activities', { count: choices.length })
							: t('Link activity')
				}
				variant="primary"
				disabled={!allResolved || !check.ok || submitting || resolving}
				loading={submitting}
				onClick={submit}
			/>
		</>
	);

	return (
		<ModalFrame
			isOpen
			onClose={submitting ? () => undefined : onClose}
			title={t('Link an existing activity')}
			size="large"
			initialFocusRef={searchRef}
			footer={footer}
		>
			<div className={styles.step}>
				<div ref={searchRef} tabIndex={-1}>
					<ActivityFinder
						userId={userId}
						hiddenIds={hiddenIds}
						selectedKeys={selectedKeys}
						onToggle={toggle}
						disabled={submitting}
						kinds={kinds}
						acceptsStatement={() => true}
						includeDocuments
						pinnedIds={pinnedIds}
					/>
				</div>

				{choices.length > 0 && (
					<ul className={styles.chosen} aria-label={t('Chosen activities')}>
						{choices.map((choice, index) => (
							<li key={keyOf(choice)} className={styles.chosenRow}>
								<span className={styles.chosenName}>{nameOf(choice)}</span>
								<label className={styles.field}>
									<span className={styles.fieldLabel}>{t('Label')}</span>
									<input
										className={styles.input}
										type="text"
										value={labels[keyOf(choice)] ?? ''}
										list={labelSuggestions.length ? listId : undefined}
										disabled={submitting}
										ref={(element) => {
											labelRefs.current[keyOf(choice)] = element;
										}}
										onChange={(event) =>
											setLabels((previous) => ({
												...previous,
												[keyOf(choice)]: event.target.value,
											}))
										}
										onKeyDown={(event) => onLabelKey(event, index)}
									/>
								</label>
								<button
									type="button"
									className={styles.remove}
									aria-label={`${t('Remove')}: ${nameOf(choice)}`}
									onClick={() => toggle(choice)}
								>
									×
								</button>
							</li>
						))}
					</ul>
				)}

				{labelSuggestions.length > 0 && (
					<datalist id={listId}>
						{labelSuggestions.map((label) => (
							<option key={label} value={label} />
						))}
					</datalist>
				)}

				{blocking.length > 0 && (
					<ul className={styles.problems} role="alert">
						{blocking.map((problem) => (
							<li key={`${problem.kind}-${problem.index}`}>{problemText(problem)}</li>
						))}
					</ul>
				)}

				{blocking.length === 0 && (moves.length > 0 || moving) && (
					<ul className={styles.moves} role="status">
						{moves.map((problem) => (
							<li key={`move-${problem.index}`}>{problemText(problem)}</li>
						))}
						{moving && <li>{t('Move it to this stage? It leaves the other stage.')}</li>}
					</ul>
				)}

				{error && (
					<p className={styles.error} role="alert">
						{error}
					</p>
				)}
			</div>
		</ModalFrame>
	);
};

export default LinkActivityStep;
