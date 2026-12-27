import { useTranslation } from '@freedi/shared-i18n/react';
import { classHomeUrl } from '@/utils/activityLinks';
import styles from '../AdminDetail.module.scss';

/** The way from Studio to where teaching happens: the teacher's home in WizCol Class. */
export default function OpenInClass() {
	const { t } = useTranslation();

	return (
		<a
			href={classHomeUrl()}
			target="_blank"
			rel="noopener noreferrer"
			className={`button button--primary ${styles.openInClass}`}
		>
			{t('Open in Class')}
		</a>
	);
}
