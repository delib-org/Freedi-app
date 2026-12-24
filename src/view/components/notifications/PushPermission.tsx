import { FC } from 'react';
import Button from '@/view/components/atomic/atoms/Button/Button';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { PushState } from './answerNotifyPrompt/pushState';
import styles from './notificationPreferences.module.scss';

interface PushPermissionProps {
	pushState: PushState;
	onAllow: () => void;
}

/** What stands between this device and push, shown next to the push switch. */
const PushPermission: FC<PushPermissionProps> = ({ pushState, onAllow }) => {
	const { t } = useTranslation();

	switch (pushState) {
		case 'granted':
			return null;
		case 'default':
			return (
				<Button text={t('Grant Permission')} variant="secondary" size="small" onClick={onAllow} />
			);
		case 'ios-install':
			return (
				<div className={styles.permission}>
					<p className={styles.caption}>
						{t('Install the app to your home screen to get push notifications.')}
					</p>
					<Button
						text={t('Install app')}
						variant="secondary"
						size="small"
						onClick={() => window.dispatchEvent(new Event('freedi:open-install-prompt'))}
					/>
				</div>
			);
		case 'denied':
			return (
				<div className={styles.permission}>
					<p className={styles.caption}>{t('You have blocked notifications. To enable them:')}</p>
					<ol className={styles.caption}>
						<li>{t('Click the lock icon in your browser address bar')}</li>
						<li>{t('Find "Notifications" and change to "Allow"')}</li>
						<li>{t('Reload the page')}</li>
					</ol>
				</div>
			);
		case 'unsupported':
			return (
				<p className={styles.caption}>
					{t("This device can't show push notifications. You can still see them in the app.")}
				</p>
			);
	}
};

export default PushPermission;
