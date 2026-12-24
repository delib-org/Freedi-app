import { FC } from 'react';
import { Statement } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { AdminDrawer } from '@/view/components/atomic/molecules/AdminDrawer';
import RespondingGroup from './RespondingGroup';
import OrderGroup from './OrderGroup';
import TopAnswersGroup from './TopAnswersGroup';
import styles from './TopAnswersPanel.module.scss';

const HANDLE_Y_KEY = 'freedi_top_answers_handle_y';

interface TopAnswersPanelProps {
	statement: Statement;
}

/**
 * Answer settings: the host's drawer on a question screen for how its answers
 * are rated, ordered and marked (IA spec `docs/ia/main-admin-side-panel.md`).
 * Three groups follow the life of an answer: people respond, the list is
 * ordered, the top ones are marked.
 *
 * It writes the same fields as the Join app's FacilitatorPanel and Advanced
 * settings, so a question behaves the same whichever screen the host used.
 */
const TopAnswersPanel: FC<TopAnswersPanelProps> = ({ statement }) => {
	const { t } = useTranslation();

	return (
		<AdminDrawer
			id="answer-settings-drawer"
			title={t('Answer settings')}
			handleStorageKey={HANDLE_Y_KEY}
			handleClassName={styles.handle}
		>
			<RespondingGroup statement={statement} />
			<OrderGroup statement={statement} />
			<TopAnswersGroup statement={statement} />
		</AdminDrawer>
	);
};

export default TopAnswersPanel;
