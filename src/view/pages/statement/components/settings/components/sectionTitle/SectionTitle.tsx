import { FC } from 'react';
import type { LucideIcon } from 'lucide-react';
import LightCogIcon from '@/assets/icons/lightCogIcon.svg?react';
import styles from './SectionTitle.module.scss';

interface SectionTitleProps {
	title: string;
	/** The section's own concept icon; without one the section shows the settings cog. */
	icon?: LucideIcon;
}

const SectionTitle: FC<SectionTitleProps> = ({ title, icon: Icon }) => {
	return (
		<h3 className={styles.sectionTitle}>
			{Icon ? <Icon aria-hidden /> : <LightCogIcon />}
			{title}
		</h3>
	);
};

export default SectionTitle;
