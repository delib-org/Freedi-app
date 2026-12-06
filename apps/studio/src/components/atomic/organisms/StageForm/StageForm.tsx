import React, { useEffect, useId, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
	heldTools,
	invalidSourceIds,
	type ProcessTool,
	type StagePurpose,
	type StudioProcess,
	type StudioProcessRefKind,
	type StudioProcessStage,
} from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import {
	Button,
	Checkbox,
	ChipCheckGroup,
	ChoiceGroup,
	FactIcon,
	Input,
	Skeleton,
} from '@/components/atomic/atoms';
import { defaultSources, sourceCandidates } from '@/process/processView';
import {
	buildStagePatch,
	checkLinks,
	draftFromStage,
	emptyDraft,
	isDraftSavable,
	refusalKey,
	type StageDraft,
} from '@/process/stageDraft';
import { PROCESS_TOOL_GLYPHS } from '@/process/toolGlyphs';
import { PROCESS_TOOLS, toolFullLabel } from '@/process/toolLabel';
import { useResolvedLinks } from './useResolvedLinks';

/**
 * StageForm organism — the body of the Add / Edit stage step, over
 * `.stage-form` (styles/organisms/_stage-form.scss). One screen: a box that
 * takes one or SEVERAL pasted links on top, the form under it.
 *
 * A stage may use several tools: they are ticked, any number. A recognised
 * link ticks its tool by itself and cannot be unticked while the link (or an
 * activity already in the stage) is there; an empty name is filled from a single
 * link (never dates, never text that was typed). Ticking is for planning.
 * Sources list the earlier stages, the previous one ticked in advance; a source
 * that is no longer valid stays listed, flagged, until it is cleared.
 *
 * The form owns what is typed; the parent owns saving (it knows the callables)
 * and tells the form when it is busy, what went wrong, and whether an activity
 * sits in another stage (offering to move it).
 */

const PURPOSES: readonly StagePurpose[] = [
	'collect',
	'register',
	'draft',
	'comment',
	'converge',
	'decide',
];

export interface StageFormSubmit {
	draft: StageDraft;
	/** The patch the draft means (name, tool, sources …), ready for the callable. */
	patch: ReturnType<typeof buildStagePatch>;
	/** Pasted activities to link after the stage is saved (create only), with the tool their link named. */
	refs: { kind: StudioProcessRefKind; id: string; tool?: ProcessTool }[];
}

export interface StageFormProps {
	mode: 'create' | 'edit';
	organizationId: string;
	process: StudioProcess;
	/** The stage being edited. */
	stage?: StudioProcessStage;
	busy?: boolean;
	/** A sentence about what went wrong with the last save. */
	error?: string;
	/** An activity sits in another stage; "Move to this stage" re-submits with `move`. */
	moveOffer?: { stageNumber: number; stageName: string } | null;
	onSubmit: (submit: StageFormSubmit, options: { move: boolean }) => void;
	onCancel: () => void;
	className?: string;
}

const StageForm: React.FC<StageFormProps> = ({
	mode,
	organizationId,
	process,
	stage,
	busy = false,
	error,
	moveOffer = null,
	onSubmit,
	onCancel,
	className,
}) => {
	const { t, tWithParams } = useTranslation();
	const ids = { purpose: useId(), audience: useId(), tool: useId(), sources: useId() };
	const editing = mode === 'edit' && stage !== undefined;
	const position = editing
		? process.stages.findIndex((s) => s.stageId === stage.stageId)
		: undefined;

	const [draft, setDraft] = useState<StageDraft>(() =>
		editing ? draftFromStage(stage) : emptyDraft(defaultSources(process.stages)),
	);
	const [linksText, setLinksText] = useState('');
	const lookup = useResolvedLinks(organizationId, mode === 'create' ? linksText : '');
	const checked = useMemo(() => checkLinks(lookup.items), [lookup.items]);

	const patchDraft = (changes: Partial<StageDraft>) =>
		setDraft((prev) => ({ ...prev, ...changes }));

	// A recognised link names the stage when it has no name yet.
	const singleTitle =
		checked.refused.length === 0 && checked.linkable.length === 1
			? checked.linkable[0].title.trim()
			: '';
	useEffect(() => {
		if (!singleTitle) return;
		setDraft((prev) => (prev.name.trim() ? prev : { ...prev, name: singleTitle }));
	}, [singleTitle]);

	// Tools that cannot be unticked: a pasted link runs on them, or an activity of the stage does.
	const linkedTools = checked.refused.length === 0 ? checked.tools : [];
	const held = editing ? heldTools(stage) : [];
	const lockedReasons = new Map<ProcessTool, string>([
		...held.map((tool): [ProcessTool, string] => [
			tool,
			t('An activity of this stage uses this tool'),
		]),
		...linkedTools.map((tool): [ProcessTool, string] => [tool, t('A pasted link uses this tool')]),
	]);
	const effective: StageDraft = {
		...draft,
		tools: Array.from(new Set([...draft.tools, ...lockedReasons.keys()])),
	};

	const candidates = useMemo(
		() => sourceCandidates(process.stages, position),
		[process.stages, position],
	);
	const invalidIds = useMemo(
		() => (editing ? invalidSourceIds(process, stage.stageId) : []),
		[editing, process, stage],
	);
	const flagged = useMemo(
		() =>
			invalidIds
				.filter((id) => draft.sourceStageIds.includes(id))
				.map((id) => process.stages.find((s) => s.stageId === id))
				.filter((s): s is StudioProcessStage => s !== undefined),
		[invalidIds, draft.sourceStageIds, process.stages],
	);

	const toggleSource = (stageId: string, on: boolean) =>
		patchDraft({
			sourceStageIds: on
				? [...draft.sourceStageIds, stageId]
				: draft.sourceStageIds.filter((id) => id !== stageId),
		});

	const linkProblem = checked.refused.length > 0;
	const lookingUp = lookup.status === 'loading';
	const canSave = isDraftSavable(effective) && !busy && !lookingUp && !linkProblem;

	const submit = (move: boolean) => {
		if (!canSave) return;
		onSubmit(
			{
				draft: effective,
				patch: buildStagePatch(effective, mode),
				// The server answers one item per pasted ref, in order. A survey is linked by
				// the id that was pasted (its survey id), not by `activityId` (its head question).
				refs: lookup.items.flatMap((item, index) =>
					checked.linkable.includes(item)
						? [
								{
									kind: item.kind,
									id: lookup.refs[index]?.id ?? item.activityId,
									tool: lookup.refs[index]?.tool,
								},
							]
						: [],
				),
			},
			{ move },
		);
	};

	const toolOptions = PROCESS_TOOLS.map((tool) => ({
		id: tool,
		label: toolFullLabel(t, tool),
		glyph: PROCESS_TOOL_GLYPHS[tool],
		lockedReason: lockedReasons.get(tool),
	}));
	const purposeOptions = PURPOSES.map((purpose) => ({
		id: purpose,
		label: t(`process.purpose.${purpose}`),
	}));
	const hasLinks = lookup.refs.length > 0;
	const showLinkBox =
		mode === 'create' && !(effective.tools.length === 1 && effective.tools[0] === 'outside');
	const focusLinkBox = process.alreadyHappened === true;

	return (
		<form
			className={clsx('stage-form', className)}
			onSubmit={(event) => {
				event.preventDefault();
				submit(false);
			}}
		>
			<div className="stage-form__main">
				{showLinkBox && (
					<div className="stage-form__links">
						<Input
							as="textarea"
							rows={2}
							label={t('Paste links of existing activities')}
							placeholder={t('Search, or paste a link from any Freedi app')}
							value={linksText}
							onChange={setLinksText}
							autoFocus={focusLinkBox}
							fullWidth
							disabled={busy}
						/>
						{lookingUp && <Skeleton variant="text" />}
						{lookup.unrecognised && lookup.status === 'idle' && (
							<p className="stage-form__line" role="status">
								{t('This link is not recognised. Check it and try again.')}
							</p>
						)}
						{lookup.status === 'failed' && (
							<p className="stage-form__line" role="alert">
								{t('This link is not recognised. Check it and try again.')}
							</p>
						)}
						{lookup.items.length > 0 && (
							<ul className="stage-form__found" aria-label={t('Pasted reference')}>
								{lookup.items.map((item) => (
									<li
										key={`${item.kind}:${item.activityId}`}
										className={clsx(
											'stage-form__found-row',
											!item.allowed && 'stage-form__found-row--refused',
										)}
									>
										<FactIcon
											glyph={PROCESS_TOOL_GLYPHS[item.tool]}
											label={toolFullLabel(t, item.tool)}
										/>
										<span className="stage-form__found-title" dir="auto">
											{item.allowed
												? item.title.trim() || t('Untitled')
												: t(refusalKey(item.reason))}
										</span>
									</li>
								))}
							</ul>
						)}
					</div>
				)}

				<Input
					label={t('Stage name')}
					value={draft.name}
					onChange={(name) => patchDraft({ name })}
					required
					fullWidth
					autoFocus={!focusLinkBox || !showLinkBox}
					disabled={busy}
				/>

				<div className="stage-form__field" role="group" aria-labelledby={ids.purpose}>
					<span id={ids.purpose} className="stage-form__label">
						{t('Purpose')}
					</span>
					<ChoiceGroup<StagePurpose>
						options={purposeOptions}
						value={draft.purpose}
						onChange={(purpose) => patchDraft({ purpose })}
						ariaLabelledBy={ids.purpose}
						disabled={busy}
					/>
				</div>

				<Input
					label={t('Who is invited to this stage?')}
					value={draft.audience}
					onChange={(audience) => patchDraft({ audience })}
					fullWidth
					disabled={busy}
				/>

				<div className="stage-form__field">
					<span id={ids.tool} className="stage-form__label">
						{t('Tools')}
					</span>
					<ChipCheckGroup<ProcessTool>
						options={toolOptions}
						value={effective.tools}
						onChange={(tool, on) =>
							patchDraft({
								tools: on ? [...draft.tools, tool] : draft.tools.filter((id) => id !== tool),
							})
						}
						ariaLabelledBy={ids.tool}
						disabled={busy}
					/>
				</div>

				<div className="stage-form__field">
					<span className="stage-form__label">{t('Dates')}</span>
					<div className="stage-form__dates">
						<label className="stage-form__date">
							<span>{t('From')}</span>
							<input
								type="date"
								value={draft.startsAt}
								onChange={(event) => patchDraft({ startsAt: event.target.value })}
								disabled={busy}
							/>
						</label>
						<label className="stage-form__date">
							<span>{t('Until')}</span>
							<input
								type="date"
								value={draft.endsAt}
								min={draft.startsAt || undefined}
								onChange={(event) => patchDraft({ endsAt: event.target.value })}
								disabled={busy}
							/>
						</label>
					</div>
				</div>
			</div>

			<div className="stage-form__side">
				<div className="stage-form__field" role="group" aria-labelledby={ids.sources}>
					<span id={ids.sources} className="stage-form__label">
						{t('Based on')}
					</span>
					{candidates.length === 0 && flagged.length === 0 ? (
						<p className="stage-form__fact">{t('This is the first stage')}</p>
					) : (
						<ul className="stage-form__sources">
							{candidates.map((candidate) => (
								<li key={candidate.stageId}>
									<Checkbox
										label={`${process.stages.indexOf(candidate) + 1} ${candidate.name}`}
										checked={draft.sourceStageIds.includes(candidate.stageId)}
										onChange={(on) => toggleSource(candidate.stageId, on)}
										disabled={busy}
									/>
								</li>
							))}
							{flagged.map((bad) => (
								<li key={bad.stageId}>
									<Checkbox
										label={`${process.stages.indexOf(bad) + 1} ${bad.name}`}
										hint={t('A source of this stage is no longer valid')}
										error
										checked
										onChange={(on) => toggleSource(bad.stageId, on)}
										disabled={busy}
									/>
								</li>
							))}
						</ul>
					)}
				</div>

				{draft.sourceStageIds.length > 0 && (
					<Input
						as="textarea"
						rows={3}
						label={t('What was done with the material')}
						value={draft.processingNote}
						onChange={(processingNote) => patchDraft({ processingNote })}
						fullWidth
						disabled={busy}
					/>
				)}
			</div>

			<div className="stage-form__footer">
				{error && (
					<p className="stage-form__line" role="alert">
						{error}
					</p>
				)}
				{moveOffer && (
					<p className="stage-form__line" role="status">
						{tWithParams('Already in stage {{n}}: {{name}}', {
							n: moveOffer.stageNumber,
							name: moveOffer.stageName,
						})}
					</p>
				)}
				{hasLinks && lookup.items.length > 0 && !linkProblem && (
					<p className="stage-form__summary" role="status">
						{tWithParams('{{count}} activities', { count: checked.linkable.length })}
					</p>
				)}
				<div className="stage-form__actions">
					<Button text={t('Cancel')} variant="secondary" disabled={busy} onClick={onCancel} />
					{moveOffer && (
						<Button
							text={t('Move to this stage')}
							variant="secondary"
							disabled={!canSave}
							onClick={() => submit(true)}
						/>
					)}
					<Button
						text={t('Save')}
						variant="primary"
						type="submit"
						disabled={!canSave}
						loading={busy}
					/>
				</div>
			</div>
		</form>
	);
};

export default StageForm;
