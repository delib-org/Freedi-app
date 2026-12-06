import type { FC } from 'react';
import { useTranslation } from '@freedi/shared-i18n/react';
import SendUpdateModal from '../_activity/SendUpdateModal';
import ShareModal from '../_activity/ShareModal';
import { useProcessShareData } from './useProcessShareData';

/**
 * "Share" and "Send update" from the process head's menu (IA §11 rule 6).
 * Mounted only while one of them is open, so the activities and the counts
 * they need are read only then.
 */

export interface ProcessShareModalsProps {
	which: 'share' | 'update';
	processId: string;
	processName: string;
	onClose: () => void;
	onSent: (count: number) => void;
}

const ProcessShareModals: FC<ProcessShareModalsProps> = ({
	which,
	processId,
	processName,
	onClose,
	onSent,
}) => {
	const { t } = useTranslation();
	const data = useProcessShareData(processId, true);

	if (which === 'share') {
		return (
			<ShareModal
				isOpen
				qId={processId}
				questionTitle={processName || t('Untitled')}
				activities={data.activities}
				rollupState={data.rollupState}
				hasJoin={data.hasJoin}
				onClose={onClose}
				onShared={() => undefined}
			/>
		);
	}

	return (
		<SendUpdateModal
			isOpen
			qId={processId}
			totals={data.totals}
			lastNudgeAt={data.progressById[processId]?.lastNudgeAt}
			onClose={onClose}
			onSent={onSent}
		/>
	);
};

export default ProcessShareModals;
