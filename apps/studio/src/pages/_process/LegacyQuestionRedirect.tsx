import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { legacyStageId } from '@freedi/shared-types';
import { useOrgProcessDocs } from '@/db/process';
import { stageOfActivity } from '@/process/processView';

/**
 * `/orgs/:orgId/questions/:qId/*` is where bookmarks, emails and the links
 * other apps hold still point. Each old path lands on its new home:
 *
 *   (bare)           → processes/:qId
 *   ?activity=:aId   → processes/:qId/stages/:stageId?activity=:aId
 *                      (the stage that holds it, `legacyStageId(aId)` when
 *                      there is no stored document yet)
 *   results          → processes/:qId/results/:qId
 *   run/:aId         → processes/:qId/run/:aId
 *   plan             → processes/:qId/plan
 *
 * Every other query parameter (`rate`, `surveyId`…) travels along.
 */
const KEPT_SECTIONS = ['results', 'run', 'plan'];

export default function LegacyQuestionRedirect() {
	const { t } = useTranslation();
	const { orgId = '', qId = '', '*': splat = '' } = useParams();
	const { search, hash } = useLocation();
	const activityId = new URLSearchParams(search).get('activity');
	const section = splat.split('/').filter(Boolean);
	const isProcessHome = section.length === 0 || !KEPT_SECTIONS.includes(section[0]);

	// Only a bare path with ?activity= needs the stored document, to find the stage.
	const needsStage = isProcessHome && Boolean(activityId);
	const docs = useOrgProcessDocs(needsStage ? orgId : null);

	if (needsStage && docs.loading) {
		return <div className="studio-loading">{t('Loading…')}</div>;
	}

	const base = `/orgs/${orgId}/processes/${qId}`;
	let path = base;

	if (needsStage && activityId) {
		const stored = docs.data.find((process) => process.processId === qId);
		const stage = stored ? stageOfActivity(stored.stages, activityId) : undefined;
		path = `${base}/stages/${stage?.stageId ?? legacyStageId(activityId)}`;
	} else if (section[0] === 'results') {
		path = `${base}/results/${qId}`;
	} else if (section[0] === 'run' && section[1]) {
		path = `${base}/run/${section[1]}`;
	} else if (section[0] === 'plan') {
		path = `${base}/plan`;
	}

	return <Navigate to={`${path}${search}${hash}`} replace />;
}
