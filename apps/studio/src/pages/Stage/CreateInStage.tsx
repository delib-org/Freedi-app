import { type FC } from 'react';
import { ActivityType, type ProcessTool, type StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { activityUrlResolver } from '@/config';
import { studioProcessLinkActivity } from '@/db/processFunctions';
import { logError } from '@/utils/logError';
import AddActivityModal from '../_activity/AddActivityModal';

/**
 * "Add an activity" inside a stage: the same modal as the process page, started
 * on the stage's own tool, then the new activity is linked to the stage. Where
 * the activity continues in another app (a survey in Crowd survey, a document in
 * Sign) the person is sent there and comes back to this stage.
 */

export interface CreateInStageProps {
	orgId: string;
	processId: string;
	stage: StudioProcessStage;
	onClose: () => void;
	/** The activity exists and is linked to the stage. */
	onCreated: (statementId: string) => void;
	onError: (message: string) => void;
}

const TYPE_OF_TOOL: Partial<Record<ProcessTool, ActivityType>> = {
	sign: ActivityType.signDocument,
	massConsensus: ActivityType.massConsensus,
	join: ActivityType.join,
	main: ActivityType.question,
};

const CreateInStage: FC<CreateInStageProps> = ({
	orgId,
	processId,
	stage,
	onClose,
	onCreated,
	onError,
}) => {
	const { t } = useTranslation();
	const stageUrl = `${window.location.origin}/orgs/${orgId}/processes/${processId}/stages/${stage.stageId}`;

	const handleCreated = async (statementId: string, type: ActivityType) => {
		try {
			await studioProcessLinkActivity({
				organizationId: orgId,
				processId,
				stageId: stage.stageId,
				refs: [{ kind: 'statement', id: statementId }],
			});
		} catch (err) {
			logError(err, {
				operation: 'CreateInStage.link',
				organizationId: orgId,
				statementId,
				metadata: { processId, stageId: stage.stageId },
			});
			onError(
				t('The activity was created but could not be added to this stage. Link it from the list.'),
			);
			onClose();

			return;
		}
		if (type === ActivityType.signDocument) {
			const editor = activityUrlResolver.getAdminLink(ActivityType.signDocument, statementId);
			if (editor) {
				window.location.assign(editor.href);

				return;
			}
		}
		if (type === ActivityType.massConsensus) {
			window.location.assign(
				activityUrlResolver.getNewSurveyLink({
					questionId: statementId,
					parentStatementId: processId,
					returnTo: `${stageUrl}?activity=${statementId}`,
				}).href,
			);

			return;
		}
		onCreated(statementId);
	};

	return (
		<AddActivityModal
			isOpen
			orgId={orgId}
			qId={processId}
			initialType={TYPE_OF_TOOL[stage.tool]}
			onClose={onClose}
			onCreated={(statementId, type) => void handleCreated(statementId, type)}
		/>
	);
};

export default CreateInStage;
