import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button, EmptyState, Input } from '@/components/atomic/atoms';
import { ProcessCard, ProcessCardGrid } from '@/components/atomic/molecules/ProcessCard';
import { Skeleton } from '@/components/atomic/atoms/Skeleton';
import { useProcessList, type ProcessListItem } from '@/db/process';
import { useOrg } from '@/org/OrgContext';
import ProcessStep from '../_process/ProcessStep';
import StudioPage from '../_shared/StudioPage';
import ProcessExplainer, { ProcessExplanation } from './ProcessExplainer';
import styles from './Processes.module.scss';

/** The search box appears once an organization has more processes than this. */
const SEARCH_THRESHOLD = 8;
const SKELETON_COUNT = 3;

const ENDED_STATUSES = ['goalReached', 'goalNotReached'];

function matches(item: ProcessListItem, needle: string): boolean {
	const { name, goal } = item.process;

	return `${name} ${goal ?? ''}`.toLowerCase().includes(needle);
}

/**
 * `/orgs/:orgId` — Processes: choose a process, or start one.
 *
 * Two groups, in this order: processes in planning or running (most recently
 * active first), then "Ended processes (n)", folded. Search above about eight.
 * Every state of IA §7 has its place: empty (a first-run card for a manager,
 * one line for a viewer), loading (card placeholders), error (with retry).
 * What a process is: open when the list is empty, on request when it is not
 * (docs/ia/studio-first-screen.md).
 */
function ProcessesScreen({ onRetry }: { onRetry: () => void }) {
	const { t, tWithParams } = useTranslation();
	const { orgId = '' } = useParams<{ orgId: string }>();
	const navigate = useNavigate();
	const { canManage } = useOrg();
	const { data, loading, error } = useProcessList(orgId);
	const [search, setSearch] = useState('');
	const [showEnded, setShowEnded] = useState(false);
	const [creating, setCreating] = useState(false);

	const needle = search.trim().toLowerCase();
	const visible = useMemo(
		() => (needle ? data.filter((item) => matches(item, needle)) : data),
		[data, needle],
	);
	const active = visible.filter((item) => !ENDED_STATUSES.includes(item.process.status));
	const ended = visible.filter((item) => ENDED_STATUSES.includes(item.process.status));
	const isEmpty = !loading && !error && data.length === 0;
	const processHref = (processId: string) => `/orgs/${orgId}/processes/${processId}`;
	const startWithAI = () => navigate(`/orgs/${orgId}/plan/new`);

	return (
		<StudioPage
			breadcrumb={[{ label: t('Processes') }]}
			title={t('Processes')}
			actions={
				canManage && !isEmpty ? (
					<>
						<Button text={`✨ ${t('Start with AI')}`} variant="secondary" onClick={startWithAI} />
						<Button
							text={`+ ${t('New process')}`}
							variant="primary"
							onClick={() => setCreating(true)}
						/>
					</>
				) : undefined
			}
		>
			{loading && (
				<div className={styles.placeholders} aria-busy="true">
					<ProcessCardGrid>
						{Array.from({ length: SKELETON_COUNT }, (_, index) => (
							<Skeleton key={index} variant="card" />
						))}
					</ProcessCardGrid>
				</div>
			)}

			{error && (
				<EmptyState
					variant="error"
					title={t('Could not load the processes.')}
					action={<Button text={t('Try again')} variant="secondary" onClick={onRetry} />}
					compact
				/>
			)}

			{!loading && !error && data.length > 0 && <ProcessExplainer />}

			{isEmpty && (
				<div className={styles.explanation}>
					<ProcessExplanation />
				</div>
			)}

			{isEmpty && canManage && (
				<EmptyState
					className={styles.firstStep}
					title={t('No processes yet')}
					text={t('Give the process a name and a goal, then add its stages.')}
					action={
						<Button
							text={`+ ${t('New process')}`}
							variant="primary"
							onClick={() => setCreating(true)}
						/>
					}
					secondary={
						<div className={styles.withAI}>
							<Button text={`✨ ${t('Start with AI')}`} variant="secondary" onClick={startWithAI} />
							<span>{t('AI suggests the stages, and you decide.')}</span>
						</div>
					}
				/>
			)}

			{isEmpty && !canManage && (
				<EmptyState
					className={styles.firstStep}
					title={t('No processes yet')}
					text={t('Processes will appear here once an admin creates them.')}
				/>
			)}

			{data.length > SEARCH_THRESHOLD && (
				<div className={styles.search}>
					<Input
						type="search"
						label={t('Search processes')}
						value={search}
						onChange={setSearch}
						fullWidth
					/>
				</div>
			)}

			{needle && visible.length === 0 && (
				<EmptyState variant="search" title={t('No processes match that search.')} compact />
			)}

			{active.length > 0 && (
				<ProcessCardGrid>
					{active.map(({ process }) => (
						<ProcessCard
							key={process.processId}
							process={process}
							to={processHref(process.processId)}
						/>
					))}
				</ProcessCardGrid>
			)}

			{ended.length > 0 && (
				<section className={styles.ended}>
					<button
						type="button"
						className="button button--secondary button--small"
						aria-expanded={showEnded}
						onClick={() => setShowEnded((value) => !value)}
					>
						<span className="button__text">
							<span aria-hidden="true">{showEnded ? '▾' : '▸'}</span>{' '}
							{tWithParams('Ended processes ({{count}})', { count: ended.length })}
						</span>
					</button>
					{showEnded && (
						<ProcessCardGrid>
							{ended.map(({ process }) => (
								<ProcessCard
									key={process.processId}
									process={process}
									to={processHref(process.processId)}
								/>
							))}
						</ProcessCardGrid>
					)}
				</section>
			)}

			{creating && orgId && (
				<ProcessStep
					mode="create"
					organizationId={orgId}
					onClose={() => setCreating(false)}
					onDone={(processId) => {
						setCreating(false);
						navigate(processHref(processId));
					}}
				/>
			)}
		</StudioPage>
	);
}

export default function Processes() {
	// A new key remounts the screen, which re-subscribes: that is "try again".
	const [attempt, setAttempt] = useState(0);

	return <ProcessesScreen key={attempt} onRetry={() => setAttempt((count) => count + 1)} />;
}
