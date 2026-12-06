import type { FC } from 'react';
import { Link } from 'react-router-dom';
import { stageTools, type StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { getToolPresentation } from '@/components/atomic/atoms/Tag';
import { formatStageDates } from '@/process/stageModel';
import styles from './StageFacts.module.scss';

/**
 * What the stage is, in words: its name (the page's `h1`), one quiet line of
 * purpose · audience · dates, and the tool it runs on ("Live session · Join").
 * A legacy stage has no purpose: the line shows none, and a manager gets
 * "Purpose" as a button that opens the edit step (IA §11 rule 5).
 */

export interface StageFactsProps {
	stage: StudioProcessStage;
	canManage: boolean;
	editHref: string;
}

const StageFacts: FC<StageFactsProps> = ({ stage, canManage, editHref }) => {
	const { t, currentLanguage } = useTranslation();
	const tools = stageTools(stage).map(getToolPresentation);
	const dates = formatStageDates(stage.startsAt, stage.endsAt, currentLanguage);
	const facts = [
		stage.purpose ? t(`process.purpose.${stage.purpose}`) : '',
		stage.audience?.trim() ?? '',
		dates,
	].filter(Boolean);

	return (
		<div className={styles.facts}>
			<h1 className={styles.name} dir="auto">
				{stage.name}
			</h1>

			{facts.length > 0 && (
				<p className={styles.line} dir="auto">
					{facts.join(' · ')}
				</p>
			)}

			{!stage.purpose && canManage && (
				<Link to={editHref} className={styles.flat}>
					{t('Purpose')}
				</Link>
			)}

			<ul className={styles.tools} aria-label={t('Tools')}>
				{tools.map((tool) => (
					<li key={tool.appName || tool.label} className={styles.tool}>
						<span aria-hidden="true">{tool.glyph}</span>
						<span>
							{t(tool.label)}
							{tool.appName ? ` · ${tool.appName}` : ''}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
};

export default StageFacts;
