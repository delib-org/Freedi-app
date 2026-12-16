import { FC, useState } from 'react';
import { SortType, Statement } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import {
	RankBy,
	getActiveRankBy,
	setManualOptionOrder,
	setRankBy,
} from '@/controllers/db/statements/setTopAnswersSettings';
import { isVotingQuestion } from '@/helpers/ballot';
import {
	ChoiceGroup,
	DrawerGroup,
	DrawerSetting,
} from '@/view/components/atomic/molecules/AdminDrawer';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import ManualOrderModal from './ManualOrderModal';
import { ORDER_OPTIONS, OTHER_ORDER_KEYS } from './answerSettingsOptions';

interface OrderGroupProps {
	statement: Statement;
}

/** The line under "Answer order": what the order does, or what choosing another costs. */
export function getOrderHelpKey(activeOrder: RankBy, isVoting: boolean): string {
	if (activeOrder === 'manual') return 'answerSettings.orderWillDelete';
	if (isVoting) return 'answerSettings.orderNotInVote';

	return 'Sets the order everyone sees this question’s answers in.';
}

/**
 * Group 2 of Answer settings: the order the answer list opens in. Choosing
 * Host's order opens the reorder window and saves nothing until the host
 * saves an order there.
 */
const OrderGroup: FC<OrderGroupProps> = ({ statement }) => {
	const { t } = useTranslation();
	const [showReorder, setShowReorder] = useState(false);
	const { statementId } = statement;
	const activeOrder = getActiveRankBy(statement);
	const offered = ORDER_OPTIONS.some((option) => option.value === activeOrder);
	const otherOrderKey = offered ? undefined : OTHER_ORDER_KEYS[activeOrder as SortType];

	function handleChange(value: RankBy): void {
		if (value === 'manual') {
			setShowReorder(true);

			return;
		}
		void setRankBy(statementId, value);
	}

	return (
		<DrawerGroup title={t('answerSettings.order')} icon={CONCEPT_ICONS.order}>
			<DrawerSetting label={t('Answer order')}>
				{(labelId) => (
					<>
						<ChoiceGroup
							labelledBy={labelId}
							value={offered ? activeOrder : null}
							onChange={handleChange}
							choices={ORDER_OPTIONS.map((option) => ({
								value: option.value,
								label: t(option.labelKey),
								icon: option.icon,
							}))}
						/>
						{otherOrderKey && (
							<p className="admin-drawer__note">
								{t('answerSettings.now')} <strong>{t(otherOrderKey)}</strong>
							</p>
						)}
						{activeOrder === 'manual' && (
							<button
								type="button"
								className="admin-drawer__link"
								onClick={() => setShowReorder(true)}
							>
								{t('Reorder manually…')}
							</button>
						)}
						<p className="admin-drawer__row-help">
							{t(getOrderHelpKey(activeOrder, isVotingQuestion(statement)))}
						</p>
					</>
				)}
			</DrawerSetting>
			<ManualOrderModal
				statementId={statementId}
				isOpen={showReorder}
				onClose={() => setShowReorder(false)}
				onSave={(optionIds) => setManualOptionOrder(statementId, optionIds)}
			/>
		</DrawerGroup>
	);
};

export default OrderGroup;
