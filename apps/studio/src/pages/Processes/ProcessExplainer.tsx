import { useId, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/react';
import { ProcessPicture } from '@/components/atomic/molecules/ProcessPicture';
import styles from './ProcessExplainer.module.scss';

/** What a process is: two short sentences and an example (docs/ia/studio-first-screen.md §2). */
export function ProcessExplanation() {
	const { t } = useTranslation();

	return (
		<div className={styles.explanation}>
			<p className={styles.sentence}>
				{t(
					'A process has one goal, and stages that lead to it. Each stage has activities, like a survey or a live session.',
				)}
			</p>
			<ProcessPicture />
		</div>
	);
}

/**
 * Above a list that has processes: one line on what to do, and the explanation
 * for whoever asks. Closed at rest, so it is not in a regular user's way.
 */
export default function ProcessExplainer() {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const panelId = useId();

	return (
		<div>
			<div className={styles.lead}>
				<p className={styles.line}>{t('Choose a process to see its stages.')}</p>
				<button
					type="button"
					className="button button--secondary button--small button--touch"
					aria-expanded={open}
					aria-controls={panelId}
					onClick={() => setOpen((value) => !value)}
				>
					<span className="button__text">{t('What is a process?')}</span>
				</button>
			</div>
			{/* Hidden by `visibility`, not removed: it closes as calmly as it opens. */}
			<div id={panelId} className={clsx(styles.panel, open && styles.open)} aria-hidden={!open}>
				<div className={styles.clip}>
					<ProcessExplanation />
				</div>
			</div>
		</div>
	);
}
