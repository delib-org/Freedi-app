import { FC } from 'react';
import { useNavigate } from 'react-router';
import { Statement } from '@freedi/shared-types';
import BellIcon from '@/assets/icons/bellIcon.svg?react';
import BellSlashIcon from '@/assets/icons/bellSlashIcon.svg?react';
import { useAnswerFollow } from '@/controllers/hooks/useAnswerFollow';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { AnswerFollowReason, isDecidedByQuestion, isFollowing } from '@/helpers/answerFollowState';
import MenuOption from '@/view/components/menu/MenuOption';

// Same icon width the other header menu rows use, so the labels line up.
const HEADER_ICON_STYLE = { width: '24px' };

/** [state, reason] keys for the line under the action; the reason is optional. */
const STATE_LINE: Record<AnswerFollowReason, readonly string[]> = {
	[AnswerFollowReason.questionQuiet]: ['notify.answer.muted', 'notify.answer.whyQuiet'],
	[AnswerFollowReason.muted]: ['notify.answer.muted'],
	[AnswerFollowReason.repliesOff]: ['notify.answer.muted', 'notify.answer.whyRepliesOff'],
	[AnswerFollowReason.author]: ['notify.answer.following', 'notify.answer.whyAuthor'],
	[AnswerFollowReason.tookPart]: ['notify.answer.following', 'notify.answer.whyTookPart'],
	[AnswerFollowReason.everything]: ['notify.answer.following', 'notify.answer.whyEverything'],
	[AnswerFollowReason.none]: ['notify.answer.notFollowing'],
};

function actionKey(reason: AnswerFollowReason): string {
	if (isDecidedByQuestion(reason)) return 'notify.answer.changeOnQuestion';

	return isFollowing(reason) ? 'notify.answer.mute' : 'notify.answer.follow';
}

interface AnswerFollowRowProps {
	answer: Statement;
	/** In a header menu, whose icons are wider than a card menu's. */
	isInHeader?: boolean;
	/** Called when the row leaves for the question, so its menu can close. */
	onLeave?: () => void;
}

/**
 * "Follow this answer" / "Mute this answer": one menu row that is the switch and
 * says why. When the question decides, it opens the question's panel instead.
 */
const AnswerFollowRow: FC<AnswerFollowRowProps> = ({ answer, isInHeader = false, onLeave }) => {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { reason, hasFailed, toggle } = useAnswerFollow(answer);

	const handlePress = (): void => {
		if (reason === undefined) return;
		if (!isDecidedByQuestion(reason)) return toggle();
		onLeave?.();
		navigate(`/statement/${answer.parentId}`, { state: { openNotifications: true } });
	};

	const Icon = reason && isFollowing(reason) ? BellIcon : BellSlashIcon;
	const stateLine = reason ? STATE_LINE[reason].map((key) => t(key)).join(': ') : '';

	return (
		<MenuOption
			label={t(reason ? actionKey(reason) : 'Notifications')}
			hint={hasFailed ? t('Could not save. Please try again.') : stateLine}
			icon={<Icon style={isInHeader ? HEADER_ICON_STYLE : undefined} />}
			onOptionClick={handlePress}
			disabled={reason === undefined}
		/>
	);
};

export default AnswerFollowRow;
