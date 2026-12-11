import { useCallback, useEffect, useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
	RESULTS_LENSES,
	defaultLensOf,
	isResultsLens,
	lensesAgree,
	type ResultsLens,
} from '@freedi/shared-utils';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { EmptyState } from '@/components/atomic/atoms/EmptyState';
import { SegmentedControl } from '@/components/atomic/atoms/SegmentedControl';
import { Skeleton } from '@/components/atomic/atoms/Skeleton';
import { getToolPresentation } from '@/components/atomic/atoms/Tag';
import { activityUrlResolver } from '@/config';
import { useStageIdOfActivity } from '@/db/process';
import { useChildrenOfParents } from '@/db/surveyResults';
import { useOrg } from '@/org/OrgContext';
import { adminHrefOf } from '@/process/activityHrefs';
import StudioPage from '@/pages/_shared/StudioPage';
import QuestionResults from './QuestionResults';
import { useActivityTarget } from './useActivityTarget';
import styles from './ActivityResults.module.scss';

/**
 * ActivityResults: one activity's answers, ranked the way Freedi, Mass
 * Consensus or Join would rank them, live. Read-only; owners and admins can
 * export each question. Counts only, never who answered or rated.
 * Route: /orgs/:orgId/processes/:processId/results/:aId?lens=&q=
 * `:aId` is the activity; the way back leads to the stage that holds it.
 */

/** More than this many questions and a jump list leads to each. */
const JUMP_LIST_MIN_QUESTIONS = 3;

const LENS_PARAM = 'lens';
const QUESTION_PARAM = 'q';

function isPermissionDenied(error: unknown): boolean {
	return (
		typeof error === 'object' &&
		error !== null &&
		'code' in error &&
		String((error as { code: unknown }).code).endsWith('permission-denied')
	);
}

export default function ActivityResults() {
	const { t } = useTranslation();
	const {
		orgId = '',
		processId = '',
		aId = '',
	} = useParams<{ orgId: string; processId: string; aId: string }>();
	const [params, setParams] = useSearchParams();
	const { canManage } = useOrg();
	const { target, loading: targetLoading, notFound } = useActivityTarget(orgId, processId, aId);
	const stageId = useStageIdOfActivity(orgId, processId, aId);
	const questionIds = target?.questionIds ?? [];
	const { data: children, loading, error } = useChildrenOfParents(questionIds);

	const defaultLens = defaultLensOf(target?.tool);
	const lensParam = params.get(LENS_PARAM);
	const lens: ResultsLens = isResultsLens(lensParam) ? lensParam : defaultLens;
	const setLens = useCallback(
		(next: string) => {
			if (!isResultsLens(next)) return;
			const copy = new URLSearchParams(params);
			copy.set(LENS_PARAM, next);
			setParams(copy, { replace: true });
		},
		[params, setParams],
	);

	const byQuestion = useMemo(() => {
		const map = new Map<string, typeof children>();
		for (const child of children) {
			const list = map.get(child.parentId) ?? [];
			list.push(child);
			map.set(child.parentId, list);
		}

		return map;
	}, [children]);

	const sameOrder = useMemo(() => {
		const answered = (target?.questions ?? []).filter(
			(q) => (byQuestion.get(q.statementId) ?? []).length > 1,
		);

		return (
			answered.length > 0 &&
			answered.every((q) =>
				lensesAgree({ question: q, children: byQuestion.get(q.statementId) ?? [] }),
			)
		);
	}, [target, byQuestion]);

	const wantedQuestion = params.get(QUESTION_PARAM);
	useEffect(() => {
		if (!wantedQuestion || loading) return;
		document.getElementById(`q-${wantedQuestion}`)?.scrollIntoView({ block: 'start' });
	}, [wantedQuestion, loading]);

	const orgHome = `/orgs/${orgId}`;
	const stageHref = `${orgHome}/processes/${processId}/stages/${stageId}`;
	const title = target?.title || t('Results');
	const breadcrumb = [
		{ label: t('Processes'), to: orgHome },
		{ label: title, to: stageHref },
		{ label: t('Results') },
	];
	const back = <Link to={stageHref}>{t('Back to the stage')}</Link>;

	if (notFound) {
		return (
			<StudioPage breadcrumb={breadcrumb}>
				<EmptyState
					variant="error"
					icon="🔍"
					title={t('Activity not found')}
					text={t('It may have been archived, or you may not have access to it.')}
					action={<Link to={orgHome}>{t('Back to processes')}</Link>}
				/>
			</StudioPage>
		);
	}

	if (target && !target.hasAnswers) {
		const open = target.ref ? adminHrefOf(target.ref, target.tool, activityUrlResolver) : null;

		return (
			<StudioPage breadcrumb={breadcrumb} title={title}>
				<EmptyState
					icon="📋"
					title={t('This activity has no answers to rank')}
					action={open ? <a href={open}>{t('Open in its app')}</a> : undefined}
					secondary={back}
				/>
			</StudioPage>
		);
	}

	if (isPermissionDenied(error)) {
		return (
			<StudioPage breadcrumb={breadcrumb} title={title}>
				<EmptyState
					variant="error"
					icon="🔒"
					title={t('You do not have access to these results')}
					action={back}
				/>
			</StudioPage>
		);
	}

	const segments = RESULTS_LENSES.map((id) => ({ id, label: getToolPresentation(id).appName }));
	const exportBase = canManage ? { orgId, processId, activityId: aId } : undefined;
	const questions = target?.questions ?? [];
	const ordered = questionIds.map((id) => questions.find((q) => q.statementId === id));

	return (
		<StudioPage breadcrumb={breadcrumb} title={title}>
			<div className={styles.results}>
				<div className={styles.lens}>
					<span className={styles.lensLabel}>{t('Rank as in')}</span>
					<SegmentedControl
						segments={segments}
						activeId={lens}
						onChange={setLens}
						ariaLabel={t('Rank as in')}
					/>
					{lens === defaultLens && (
						<span className={styles.hint}>{t('As participants see it')}</span>
					)}
				</div>
				{sameOrder && (
					<p className={styles.hint}>{t('Same order in Freedi, Mass Consensus and Join')}</p>
				)}
				<p className={styles.hint}>{t('Read only. Nothing here changes the answers.')}</p>
				{questionIds.length > JUMP_LIST_MIN_QUESTIONS && (
					<nav className={styles.jump} aria-label={t('Jump to question')}>
						{ordered.map((q, index) => (
							<a key={questionIds[index]} href={`#q-${questionIds[index]}`}>
								{q?.statement ?? questionIds[index]}
							</a>
						))}
					</nav>
				)}
				{error && (
					<div role="alert" className={styles.error}>
						<span>{t('Could not load the results')}</span>
						<Button
							text={t('Retry')}
							variant="secondary"
							size="small"
							onClick={() => window.location.reload()}
						/>
					</div>
				)}
				{(targetLoading || loading) && <Skeleton />}
				{!targetLoading &&
					questionIds.map((questionId, index) => (
						<QuestionResults
							key={questionId}
							questionId={questionId}
							title={ordered[index]?.statement ?? ''}
							question={ordered[index]}
							lens={lens}
							exportTarget={exportBase}
						>
							{byQuestion.get(questionId) ?? []}
						</QuestionResults>
					))}
				<Link className={styles.back} to={stageHref}>
					{t('Back to the stage')}
				</Link>
			</div>
		</StudioPage>
	);
}
