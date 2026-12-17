import { FC, useState } from 'react';
import {
	isAnswerMuted,
	questionNotifyLevelOf,
	Statement,
	StatementType,
} from '@freedi/shared-types';
import BellIcon from '@/assets/icons/bellIcon.svg?react';
import BellSlashIcon from '@/assets/icons/bellSlashIcon.svg?react';
import { useOwnSubscription } from '@/controllers/hooks/useOwnSubscription';
import { usePendingRecord } from '@/controllers/hooks/usePendingRecord';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import MenuOption from '@/view/components/menu/MenuOption';
import NotificationPreferences from './NotificationPreferences';
import styles from './NotificationSettingsButton.module.scss';

// Same icon width the other menu rows use, so the labels line up.
const MENU_ICON_STYLE = { width: '24px' };

interface NotificationSettingsButtonProps {
	statement: Statement;
	/** Open the panel from the start, for someone sent here to change the choice. */
	startsOpen?: boolean;
}

/**
 * The "Notifications" row of a question's or a space's header menu. A question's
 * row shows its level; the panel opens in place under the row.
 */
const NotificationSettingsButton: FC<NotificationSettingsButtonProps> = ({
	statement,
	startsOpen = false,
}) => {
	const { t } = useTranslation();
	const { shown, hasFailed, save } = usePendingRecord(useOwnSubscription(statement.statementId));
	const [isOpen, setIsOpen] = useState(startsOpen);

	const isQuestion = statement.statementType === StatementType.question;
	const level = questionNotifyLevelOf(shown);
	// Silenced by choice or with every channel off: the same test as for an answer.
	const Icon = isAnswerMuted(shown) ? BellSlashIcon : BellIcon;

	return (
		<>
			<MenuOption
				label={t('Notifications')}
				icon={<Icon style={MENU_ICON_STYLE} />}
				onOptionClick={() => setIsOpen((open) => !open)}
				aria-expanded={isOpen}
			>
				{isQuestion && level && (
					<span className={styles.currentLevel}>{t(`notify.level.${level}`)}</span>
				)}
			</MenuOption>
			{isOpen && (
				<div className={styles.inlinePanel}>
					<NotificationPreferences
						statement={statement}
						record={shown}
						hasFailed={hasFailed}
						save={save}
					/>
				</div>
			)}
		</>
	);
};

export default NotificationSettingsButton;
