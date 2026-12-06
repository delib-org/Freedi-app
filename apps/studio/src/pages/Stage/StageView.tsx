import { Fragment, useRef, useState, type FC, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
	STUDIO_PROCESS_MAX_LEARNED_CHARS,
	STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS,
	STUDIO_PROCESS_MAX_SKIP_REASON_CHARS,
	invalidSourceIds,
	stageTools,
	type StageState,
	type StudioProcess,
	type StudioProcessStage,
} from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { EmptyState } from '@/components/atomic/atoms/EmptyState';
import { Skeleton } from '@/components/atomic/atoms/Skeleton';
import type { PopMenuItem } from '@/components/atomic/molecules/PopMenu';
import { StageSources, type StageSourceLink } from '@/components/atomic/molecules/StageSources';
import { useAuth } from '@/auth/AuthContext';
import { useOrgActivity } from '@/db/orgActivities';
import { useStageActivities } from '@/db/process';
import { useOrg } from '@/org/OrgContext';
import { stageNumber, sumKeyNumbers, usedIn } from '@/process/processView';
import { canCreateInStage, neighbours, primaryAction } from '@/process/stageModel';
import ConfirmDialog from '../_activity/ConfirmDialog';
import { useStatusToast } from '../_activity/StatusToast';
import CreateInStage from './CreateInStage';
import LinkActivityStep from './LinkActivityStep';
import StageActivities from './StageActivities';
import StageFacts from './StageFacts';
import StageHead from './StageHead';
import OutsideMaterial from './OutsideMaterial';
import StageKeyNumbers from './StageKeyNumbers';
import StageFileUpload from './StageFileUpload';
import StageText from './StageText';
import { useStageOps } from './useStageOps';
import { useStageSave } from './useStageSave';
import styles from './StageView.module.scss';

/**
 * The body of the stage screen (no page chrome): what the stage is, what it is
 * based on, what runs in it, what came out. The page (`Stage`) wraps it in the
 * shell and the process head; the wide layout (lane D) can put the same body
 * beside the path, and may hide its pager with `hidePager`.
 *
 * Order follows the state (UX §4.5): planned and open lead with what the stage
 * is based on and what runs; closed leads with what we learned and the numbers;
 * skipped leads with its reason.
 */

export interface StageViewProps {
	orgId: string;
	/** The process holding the stage; null while it loads or when it does not exist. */
	process: StudioProcess | null;
	loading: boolean;
	stageId: string;
	/** Hide the ‹ n of total › pager (the path is beside the stage). */
	hidePager?: boolean;
}

const StageView: FC<StageViewProps> = ({ orgId, process, loading, stageId, hidePager }) => {
	const { t } = useTranslation();
	const processHref = `/orgs/${orgId}/processes/${process?.processId ?? ''}`;
	const stage = process?.stages.find((candidate) => candidate.stageId === stageId) ?? null;

	if (loading) {
		return (
			<div className={styles.stage} aria-busy="true">
				<Skeleton variant="title" width="50%" />
				<Skeleton variant="text" width="70%" />
				<Skeleton variant="text" width="60%" />
				<Skeleton variant="text" width="40%" />
			</div>
		);
	}

	if (!process || !stage) {
		return (
			<EmptyState
				variant="error"
				title={t('Stage not found')}
				action={<Link to={processHref}>{t('Back to the process')}</Link>}
			/>
		);
	}

	return <StageBody orgId={orgId} process={process} stage={stage} hidePager={hidePager} />;
};

interface StageBodyProps {
	orgId: string;
	process: StudioProcess;
	stage: StudioProcessStage;
	hidePager?: boolean;
}

const StageBody: FC<StageBodyProps> = ({ orgId, process, stage: stored, hidePager }) => {
	const { t, tWithParams } = useTranslation();
	const { canManage } = useOrg();
	const navigate = useNavigate();
	const { toast, show: showToast } = useStatusToast();
	const { processId, stages } = process;
	const { view, save, saved, error } = useStageSave(orgId, processId, stored);
	const stage = view ?? stored;
	const latest = useRef(stage);
	latest.current = stage;
	const { items, loading: itemsLoading } = useStageActivities(orgId, stored);
	const [writingLearned, setWritingLearned] = useState(false);
	const [outsideOpen, setOutsideOpen] = useState(false);
	const [opsError, setOpsError] = useState('');
	const [dialog, setDialog] = useState<'create' | 'link' | null>(null);
	const { user } = useAuth();
	const { data: topLinked } = useOrgActivity(orgId, processId);
	const ops = useStageOps(orgId, process, stage, save);

	const processHref = `/orgs/${orgId}/processes/${processId}`;
	const stageHref = (id: string) => `${processHref}/stages/${id}`;
	const editHref = `${processHref}?editStage=${stage.stageId}`;
	const number = stageNumber(stages, stage.stageId);
	const { previous, next } = neighbours(stages, stage.stageId);

	const invalid = invalidSourceIds(process, stage.stageId);
	const toLink = (id: string): StageSourceLink | null => {
		const found = stages.find((candidate) => candidate.stageId === id);

		return found
			? {
					stageId: id,
					number: stageNumber(stages, id),
					name: found.name,
					state: found.state,
					to: stageHref(id),
				}
			: null;
	};
	const sources = stage.sourceStageIds
		.filter((id) => !invalid.includes(id))
		.flatMap((id) => toLink(id) ?? []);
	const later = usedIn(stages, stage.stageId).flatMap((later) => toLink(later.stageId) ?? []);
	// The labels the sources already use: a charter takes its table's label with one press.
	const labelSuggestions = Array.from(
		new Set(
			sources.flatMap((source) =>
				(
					stages.find((candidate) => candidate.stageId === source.stageId)?.activities ?? []
				).flatMap((ref) => (ref.label?.trim() ? [ref.label.trim()] : [])),
			),
		),
	);

	const tools = stageTools(stage);
	const lead = primaryAction({
		state: stage.state,
		tools,
		activityCount: stage.activities.length,
		outsideCount: stage.outsideLinks.length,
		hasLearned: Boolean(stage.learned?.trim()),
		processAlreadyHappened: process.alreadyHappened === true,
	});

	const changeState = (state: StageState) => ops.changeState(state);
	const canCreate = canCreateInStage(tools, topLinked !== null);

	const primary = (() => {
		if (!canManage) return null;
		if (lead === 'openStage') {
			return (
				<Button text={t('Open the stage')} variant="primary" onClick={() => changeState('open')} />
			);
		}
		if (lead === 'closeStage') {
			return (
				<Button
					text={t('Close the stage')}
					variant="primary"
					onClick={() => changeState('closed')}
				/>
			);
		}
		if (lead === 'addActivity' || lead === 'linkActivity') {
			const create = lead === 'addActivity' && canCreate;

			return (
				<Button
					text={create ? t('Add an activity') : t('Link an existing activity')}
					variant="primary"
					onClick={() => setDialog(create ? 'create' : 'link')}
				/>
			);
		}
		if (lead === 'addOutside') {
			return (
				<Button
					text={`+ ${t('Link or file')}`}
					variant="primary"
					onClick={() => setOutsideOpen(true)}
				/>
			);
		}
		if (lead === 'writeLearned') {
			return (
				<Button
					text={t('What we learned')}
					variant="primary"
					onClick={() => setWritingLearned(true)}
				/>
			);
		}

		return null;
	})();

	const menuItems: PopMenuItem[] = [
		{
			id: 'up',
			label: t('Move up'),
			disabled: !previous,
			onSelect: () => ops.move(-1),
		},
		{ id: 'down', label: t('Move down'), disabled: !next, onSelect: () => ops.move(1) },
		{
			id: 'skip',
			label: t('Skip this stage'),
			disabled: stage.state === 'skipped',
			onSelect: () => changeState('skipped'),
		},
		{ id: 'remove', label: t('Remove stage'), onSelect: ops.requestRemove },
	];

	const learned = (
		<section className={styles.block} aria-labelledby="stage-learned" key="learned">
			<h2 id="stage-learned" className={styles.heading}>
				{t('What we learned')}
			</h2>
			<StageText
				value={stage.learned}
				editable={canManage}
				prompt={t('Write what we learned')}
				label={t('What we learned')}
				maxLength={STUDIO_PROCESS_MAX_LEARNED_CHARS}
				prominent={stage.state === 'closed'}
				autoEdit={writingLearned}
				onCommit={(text) => {
					setWritingLearned(false);
					void save({ learned: text || null });
				}}
			/>
		</section>
	);

	const note = (
		<StageText
			value={stage.processingNote}
			editable={canManage && (sources.length > 0 || Boolean(stage.processingNote))}
			prompt={t('What was done with the material')}
			label={t('What was done with the material')}
			maxLength={STUDIO_PROCESS_MAX_PROCESSING_NOTE_CHARS}
			onCommit={(text) => void save({ processingNote: text || null })}
		/>
	);

	const basedOn = (
		<StageSources
			key="sources"
			sources={sources}
			usedIn={later}
			invalidCount={invalid.length}
			isFirst={number === 1}
			note={note}
			readOnly={!canManage}
			onEditStage={() => navigate(editHref)}
		/>
	);

	const outside = (
		<OutsideMaterial
			key={`outside-${outsideOpen}`}
			links={stage.outsideLinks}
			canManage={canManage}
			startOpen={outsideOpen}
			onClosed={() => setOutsideOpen(false)}
			onSave={(next) => void save({ outsideLinks: next })}
			extra={
				<StageFileUpload
					orgId={orgId}
					processId={processId}
					onAdd={(file) => void save({ outsideLinks: [...latest.current.outsideLinks, file] })}
				/>
			}
		/>
	);

	// A stage may use several tools: outside material shows when `outside` is one of them.
	const appTools = tools.filter((tool) => tool !== 'outside');
	const activities: ReactNode =
		appTools.length === 0 ? (
			outside
		) : (
			<Fragment key="activities">
				<StageActivities
					orgId={orgId}
					processId={processId}
					stage={stage}
					items={items}
					itemsLoading={itemsLoading}
					canManage={canManage}
					labelSuggestions={labelSuggestions}
					onChangeState={changeState}
					onToast={showToast}
					onError={setOpsError}
					actions={
						<>
							{canCreate && (
								<Button
									text={t('Add an activity')}
									variant="secondary"
									onClick={() => setDialog('create')}
								/>
							)}
							<Button
								text={t('Link an existing activity')}
								variant="secondary"
								onClick={() => setDialog('link')}
							/>
						</>
					}
				/>
				{tools.includes('outside') && outside}
			</Fragment>
		);

	const numbers = (
		<StageKeyNumbers
			key="numbers"
			live={sumKeyNumbers(items.flatMap((item) => item.numbers))}
			liveLoading={itemsLoading}
			typed={stage.keyNumbers}
			canManage={canManage}
			onSaveTyped={(next) => void save({ keyNumbers: next })}
		/>
	);

	const skipped = (
		<section className={styles.block} aria-labelledby="stage-skip-reason" key="skip">
			<h2 id="stage-skip-reason" className={styles.heading}>
				{t('Why was it skipped?')}
			</h2>
			<StageText
				value={stage.skipReason}
				editable={canManage}
				prompt={t('Why was it skipped?')}
				label={t('Why was it skipped?')}
				maxLength={STUDIO_PROCESS_MAX_SKIP_REASON_CHARS}
				onCommit={(text) => void save({ skipReason: text || null })}
			/>
		</section>
	);

	const showLearned = stage.state === 'open' || stage.state === 'closed' || Boolean(stage.learned);
	const blocks: ReactNode[] =
		stage.state === 'closed'
			? [learned, numbers, basedOn, activities]
			: stage.state === 'skipped'
				? [skipped, showLearned ? learned : null, numbers, basedOn, activities]
				: [basedOn, activities, numbers, showLearned ? learned : null];

	return (
		<div className={styles.stage}>
			<StageHead
				state={stage.state}
				number={number}
				total={stages.length}
				previousHref={previous ? stageHref(previous.stageId) : undefined}
				nextHref={next ? stageHref(next.stageId) : undefined}
				hidePager={hidePager}
				canManage={canManage}
				editHref={editHref}
				menuItems={menuItems}
				onChangeState={changeState}
			/>

			<StageFacts stage={stage} canManage={canManage} editHref={editHref} />

			{primary && <div>{primary}</div>}

			<p className={styles.status} role="status" aria-live="polite">
				{error || opsError || (saved ? t('Saved') : '')}
			</p>

			{blocks}

			{canManage && (
				<ConfirmDialog
					isOpen={ops.confirmingRemove}
					title={t('Remove this stage?')}
					text={t(
						'The activities stay in their apps, and the stages based on this one lose this source.',
					)}
					confirmLabel={t('Remove stage')}
					danger
					operation="Stage.removeStage"
					onConfirm={ops.confirmRemove}
					onCancel={ops.cancelRemove}
				/>
			)}

			{canManage && dialog === 'link' && user && (
				<LinkActivityStep
					orgId={orgId}
					userId={user.uid}
					process={process}
					stage={stage}
					labelSuggestions={labelSuggestions}
					onClose={() => setDialog(null)}
					onLinked={(count) => {
						setDialog(null);
						showToast(tWithParams('Linked {{count}} activities', { count }));
					}}
				/>
			)}
			{canManage && dialog === 'create' && (
				<CreateInStage
					orgId={orgId}
					processId={processId}
					stage={stage}
					onClose={() => setDialog(null)}
					onError={showToast}
					onCreated={() => {
						setDialog(null);
						showToast(t('Activity added to this stage'));
					}}
				/>
			)}

			{toast}
		</div>
	);
};

export default StageView;
