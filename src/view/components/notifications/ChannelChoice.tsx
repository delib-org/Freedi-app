import { FC, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Creator, NotificationSettings, StatementSubscription } from '@freedi/shared-types';
import Toggle from '@/view/components/atomic/atoms/Toggle/Toggle';
import { getNotificationSettings } from '@/controllers/db/notificationSettings/db_notificationSettings';
import { NotifyChannel } from '@/controllers/db/subscriptions/followAndMute';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { notificationService } from '@/services/notificationService';
import { logError } from '@/utils/errorHandling';
import { detectPushState } from './answerNotifyPrompt/pushState';
import PushPermission from './PushPermission';
import styles from './notificationPreferences.module.scss';

type GeneralChannels = NotificationSettings['defaultChannels'];

interface ChannelRow {
	channel: NotifyChannel;
	general: keyof GeneralChannels;
	label: string;
}

const CHANNELS: readonly ChannelRow[] = [
	{ channel: 'getInAppNotification', general: 'inApp', label: 'In-App Notifications' },
	{ channel: 'getPushNotification', general: 'push', label: 'Push Notifications' },
	{ channel: 'getEmailNotification', general: 'email', label: 'Email Notifications' },
];

interface ChannelChoiceProps {
	creator: Creator;
	record: StatementSubscription | null;
	/** A question with no level chosen: there is nothing to send yet. */
	isOff: boolean;
	/** Whether "nothing will arrive" is worth saying: pointless on Quiet or with no choice. */
	warnWhenAllOff: boolean;
	onChannel: (channel: NotifyChannel, on: boolean) => void;
}

/** "How to notify me": in the app, push, email, each capped by the general settings. */
const ChannelChoice: FC<ChannelChoiceProps> = ({
	creator,
	record,
	isOff,
	warnWhenAllOff,
	onChannel,
}) => {
	const { t } = useTranslation();
	const [general, setGeneral] = useState<GeneralChannels>();
	const [pushState, setPushState] = useState(detectPushState);

	useEffect(() => {
		let cancelled = false;
		// Never rejects: a failed read is logged there and gives the defaults.
		void getNotificationSettings(creator.uid).then((settings) => {
			if (!cancelled) setGeneral(settings.defaultChannels);
		});

		return () => {
			cancelled = true;
		};
	}, [creator.uid]);

	const allowPush = async (): Promise<void> => {
		try {
			const granted = await notificationService.requestPermission();
			setPushState(detectPushState());
			if (granted) await notificationService.initialize(creator.uid);
		} catch (error) {
			logError(error, {
				operation: 'notifications.ChannelChoice.allowPush',
				userId: creator.uid,
			});
		}
	};

	const isAllowed = ({ channel, general: key }: ChannelRow): boolean =>
		general?.[key] !== false && (channel !== 'getPushNotification' || pushState === 'granted');
	const isOn = (row: ChannelRow): boolean => !isOff && record?.[row.channel] === true;
	const nothingArrives = warnWhenAllOff && !CHANNELS.some((row) => isOn(row) && isAllowed(row));

	return (
		<section className={styles.section}>
			<h4 className={styles.sectionTitle}>{t('How to notify me')}</h4>
			{CHANNELS.map((row) => (
				<div key={row.channel} className={styles.channel}>
					<Toggle
						className={styles.channelToggle}
						label={t(row.label)}
						checked={isOn(row) && isAllowed(row)}
						disabled={isOff || !isAllowed(row)}
						onChange={(on) => onChannel(row.channel, on)}
					/>
					{general?.[row.general] === false ? (
						<Link to="/my/check-notifications" className={styles.generalLink}>
							{t('notify.channel.offGenerally')}
						</Link>
					) : (
						row.channel === 'getPushNotification' && (
							<PushPermission pushState={pushState} onAllow={() => void allowPush()} />
						)
					)}
				</div>
			))}
			{nothingArrives && <p className={styles.notChosen}>{t('notify.channel.allOff')}</p>}
		</section>
	);
};

export default ChannelChoice;
