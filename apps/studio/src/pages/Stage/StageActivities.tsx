import { useCallback, useEffect, useMemo, useState, type FC, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { StageState, StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { StageActivityBoard } from '@/components/atomic/molecules/ActivityBoard';
import type { PopMenuItem } from '@/components/atomic/molecules/PopMenu';
import { StageNote } from '@/components/atomic/molecules/StageNote';
import { useToastUndo } from '@/components/atomic/molecules/ToastUndo';
import { activityUrlResolver } from '@/config';
import type { StageActivityView } from '@/db/processActivities';
import { studioProcessLinkActivity, studioProcessUnlinkActivity } from '@/db/processFunctions';
import { adminHrefOf, studioHrefsOf } from '@/process/activityHrefs';
import { stageMismatch, type StageMismatchKind } from '@/process/processView';
import { labelUpdates, linkInputOf } from '@/process/stageModel';
import { logError } from '@/utils/logError';
import StageDrawer from './StageDrawer';
import styles from './StageActivities.module.scss';

/**
 * The "Activities" block of a stage: the quiet mismatch line, the rows, the
 * panel that opens at `?activity=`, and the labels pass. What runs is read live
 * from each app; Studio changes nothing by itself when a stage and its
 * activities disagree, it only says so.
 */

const MISMATCH_KEYS: Record<StageMismatchKind, string> = {
	closedWithOpenActivity: 'The stage is closed and an activity is still open',
	openWithAllActivitiesClosed: 'The stage is open and all its activities are closed',
	plannedWithOpenActivity: 'The stage is planned and an activity is already open',
};

export interface StageActivitiesProps {
	orgId: string;
	processId: string;
	stage: StudioProcessStage;
	items: StageActivityView[];
	itemsLoading: boolean;
	canManage: boolean;
	/** Labels the earlier stages already use ("שולחן 3 · חינוך"), offered while labelling. */
	labelSuggestions: string[];
	onChangeState: (next: StageState) => void;
	onToast: (message: string) => void;
	/** A failure the person must see in the stage's status line. */
	onError: (message: string) => void;
	/** The buttons under the list: add, link (the screen decides which lead). */
	actions?: ReactNode;
}

const StageActivities: FC<StageActivitiesProps> = ({
	orgId,
	processId,
	stage,
	items,
	itemsLoading,
	canManage,
	labelSuggestions,
	onChangeState,
	onToast,
	onError,
	actions,
}) => {
	const { t, tWithParams } = useTranslation();
	const navigate = useNavigate();
	const [params, setParams] = useSearchParams();
	const { showUndo } = useToastUndo();
	const [labelDraft, setLabelDraft] = useState<Record<string, string> | undefined>(undefined);
	const [labelError, setLabelError] = useState('');
	const processHref = `/orgs/${orgId}/processes/${processId}`;
	const stageHref = `${processHref}/stages/${stage.stageId}`;
	const selectedId = params.get('activity') ?? undefined;

	const select = useCallback(
		(id: string | null) => {
			setParams(
				(previous) => {
					const next = new URLSearchParams(previous);
					if (id) next.set('activity', id);
					else next.delete('activity');

					return next;
				},
				{ replace: true },
			);
		},
		[setParams],
	);

	// `?labels=1`: the stage was just made from several links; open the labels pass once.
	const wantsLabels = canManage && params.get('labels') === '1' && items.length > 1;
	useEffect(() => {
		if (!wantsLabels) return;
		setLabelDraft({});
		setParams(
			(previous) => {
				const next = new URLSearchParams(previous);
				next.delete('labels');

				return next;
			},
			{ replace: true },
		);
	}, [wantsLabels, setParams]);

	const mismatch = useMemo(
		() =>
			stageMismatch(
				stage,
				items.map((item) => ({ activityId: item.activityId, runState: item.runState })),
			),
		[stage, items],
	);

	const openItem = (item: StageActivityView) => {
		// A statement has a panel here; a Tables registration lives in its own app.
		if (item.statement) {
			select(item.activityId);

			return;
		}
		const href = adminHrefOf(item.ref, item.tool, activityUrlResolver);
		if (href) window.open(href, '_blank', 'noopener,noreferrer');
	};

	const unlink = async (item: StageActivityView) => {
		try {
			await studioProcessUnlinkActivity({
				organizationId: orgId,
				processId,
				stageId: stage.stageId,
				activityId: item.activityId,
			});
			showUndo({
				message: t('Removed from this stage'),
				onUndo: () => {
					void studioProcessLinkActivity({
						organizationId: orgId,
						processId,
						stageId: stage.stageId,
						refs: [linkInputOf(item.ref)],
					}).catch((error: unknown) => {
						logError(error, { operation: 'Stage.relink', organizationId: orgId });
						onError(t('Could not save. Try again.'));
					});
				},
			});
		} catch (error) {
			logError(error, {
				operation: 'Stage.unlink',
				organizationId: orgId,
				metadata: { processId, stageId: stage.stageId, activityId: item.activityId },
			});
			onToast(t('Could not remove it. Try again.'));
		}
	};

	// Results and the live run are what a manager comes here for: buttons on the row.
	const quickActionsFor = (item: StageActivityView): PopMenuItem[] => {
		const studio = studioHrefsOf(item.ref, item.tool, processHref);
		const quick: PopMenuItem[] = [];
		if (studio.run) {
			quick.push({ id: 'run', label: t('Run'), onSelect: () => navigate(studio.run ?? '') });
		}
		if (studio.results) {
			quick.push({
				id: 'results',
				label: t('Results'),
				onSelect: () => navigate(studio.results ?? ''),
			});
		}

		return quick;
	};

	const actionsFor = (item: StageActivityView): PopMenuItem[] => {
		const admin = adminHrefOf(item.ref, item.tool, activityUrlResolver);
		const menu: PopMenuItem[] = [];
		if (admin) {
			menu.push({
				id: 'open',
				label: t('Open in its app'),
				onSelect: () => {
					window.open(admin, '_blank', 'noopener,noreferrer');
				},
			});
		}
		if (canManage) {
			menu.push({
				id: 'remove',
				label: t('Remove from this stage'),
				onSelect: () => void unlink(item),
			});
		}

		return menu;
	};

	const saveLabels = async () => {
		if (!labelDraft) return;
		const refs = labelUpdates(stage.activities, labelDraft);
		if (refs.length === 0) {
			setLabelDraft(undefined);

			return;
		}
		try {
			await studioProcessLinkActivity({
				organizationId: orgId,
				processId,
				stageId: stage.stageId,
				refs,
			});
			setLabelDraft(undefined);
			setLabelError('');
			onToast(t('Saved'));
		} catch (error) {
			logError(error, {
				operation: 'Stage.saveLabels',
				organizationId: orgId,
				metadata: { processId, stageId: stage.stageId, count: refs.length },
			});
			setLabelError(t('Could not save. Try again.'));
		}
	};

	const mismatchAction = (): { label: string; run: () => void } | null => {
		if (!mismatch || !canManage) return null;
		if (mismatch.kind === 'closedWithOpenActivity') {
			const first = items.find((item) => item.activityId === mismatch.activityIds[0]);
			if (!first) return null;

			return { label: `${first.label?.trim() || first.title} ›`, run: () => openItem(first) };
		}
		if (mismatch.kind === 'openWithAllActivitiesClosed') {
			return { label: t('Close the stage'), run: () => onChangeState('closed') };
		}

		return { label: t('Open the stage'), run: () => onChangeState('open') };
	};

	const action = mismatchAction();
	const count = items.length;

	return (
		<section className={styles.block} aria-labelledby="stage-activities">
			<div className={styles.heading}>
				<h2 id="stage-activities" className={styles.title}>
					{count > 1 ? tWithParams('Activities ({{count}})', { count }) : t('Activities')}
				</h2>
				{canManage && count > 1 && !labelDraft && (
					<Button text={t('Edit labels')} variant="secondary" onClick={() => setLabelDraft({})} />
				)}
			</div>

			{mismatch && (
				<StageNote
					kind="mismatch"
					actionLabel={action?.label}
					onAction={action?.run}
					readOnly={!canManage}
				>
					{t(MISMATCH_KEYS[mismatch.kind])}
				</StageNote>
			)}

			{count > 0 && (
				<StageActivityBoard
					items={items}
					selectedId={selectedId}
					loading={itemsLoading}
					readOnly={!canManage}
					actionsFor={actionsFor}
					quickActionsFor={quickActionsFor}
					onSelect={(id) => {
						const item = items.find((candidate) => candidate.activityId === id);
						if (item) openItem(item);
					}}
					onRemove={(id) => {
						const item = items.find((candidate) => candidate.activityId === id);
						if (item) void unlink(item);
					}}
					labelDraft={labelDraft}
					onLabelChange={(id, label) => setLabelDraft((current) => ({ ...current, [id]: label }))}
					labelSuggestions={labelSuggestions}
				/>
			)}

			{labelDraft && (
				<div className={styles.labelActions}>
					{labelError && (
						<p role="alert" className={styles.labelError}>
							{labelError}
						</p>
					)}
					<Button text={t('Cancel')} variant="secondary" onClick={() => setLabelDraft(undefined)} />
					<Button text={t('Save labels')} variant="primary" onClick={() => void saveLabels()} />
				</div>
			)}

			{canManage && !labelDraft && actions && <div className={styles.actions}>{actions}</div>}

			<StageDrawer
				orgId={orgId}
				processId={processId}
				stageHref={stageHref}
				items={items}
				selectedId={selectedId}
				canManage={canManage}
				onClose={() => select(null)}
				onToast={onToast}
			/>
		</section>
	);
};

export default StageActivities;
