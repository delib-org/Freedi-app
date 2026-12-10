import { FC, useId } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { fillPlaceholders } from '@/helpers/fillPlaceholders';
import type { InheritedStakeholders } from '@/helpers/stakeholderInheritance';
import InheritanceSwitch from '@/view/components/atomic/molecules/InheritanceSwitch';
import type { StakeholdersBlockModel } from './useStakeholdersBlock';
import styles from './StakeholdersBlock.module.scss';

interface StakeholdersBlockProps {
	model: StakeholdersBlockModel;
	/** While the sheet is writing. */
	isDisabled?: boolean;
}

type Translate = (key: string) => string;

function inheritedCaption(inherited: InheritedStakeholders, t: Translate): string {
	const value = (inherited.count ?? 0).toLocaleString();

	return inherited.isFromGroup
		? fillPlaceholders(t('people.groupIs'), { value })
		: `${value} (${t('people.stakeholders.fromParent')})`;
}

/**
 * "How many people does this decision concern?" in the two sheets that create a
 * question (IA spec docs/ia/main-group-size-and-phrasing-help.md, part A).
 * Optional by design: it never blocks the submit and shows no error.
 */
const StakeholdersBlock: FC<StakeholdersBlockProps> = ({ model, isDisabled = false }) => {
	const { t } = useTranslation();
	const fieldId = useId();
	const hintId = useId();
	const { inherited, draft } = model;
	if (!model.canSet) return null;

	const hasInherited = inherited.count !== undefined;
	const isTyping = hasInherited ? draft.isOverride : draft.choice === 'known';

	const field = isTyping && (
		<div className={styles.stakeholders__field}>
			<label htmlFor={fieldId} className={styles.stakeholders__label}>
				{t('Number of stakeholders')}
			</label>
			<input
				id={fieldId}
				className={styles.stakeholders__input}
				type="number"
				min="1"
				step="1"
				inputMode="numeric"
				value={draft.countText}
				onChange={(event) => model.setCountText(event.target.value)}
				aria-describedby={hintId}
				data-testid="stakeholders-count"
			/>
			<p id={hintId} className={styles.stakeholders__hint}>
				{t('ask.stakeholders.knownHint')}
			</p>
		</div>
	);

	const choice = (id: 'known' | 'open', label: string) => (
		<button
			type="button"
			aria-pressed={draft.choice === id}
			className={clsx(
				styles.stakeholders__choice,
				draft.choice === id && styles['stakeholders__choice--active'],
			)}
			onClick={() => model.toggleChoice(id)}
			data-testid={`stakeholders-${id}`}
		>
			{label}
		</button>
	);

	return (
		<fieldset
			className={styles.stakeholders}
			disabled={isDisabled}
			data-testid="stakeholders-block"
		>
			<legend className={styles.stakeholders__lead}>
				{t('ask.stakeholders.lead')}{' '}
				<span className={styles.stakeholders__optional}>{t('Optional')}</span>
			</legend>
			{hasInherited ? (
				<InheritanceSwitch
					isInherited={!draft.isOverride}
					onChange={(isInherited) => model.setOverride(!isInherited)}
					inheritLabel={t('people.sameAsGroup')}
					overrideLabel={t('people.changeHere')}
					groupLabel={t('Number of stakeholders')}
					caption={inheritedCaption(inherited, t)}
				>
					{field}
				</InheritanceSwitch>
			) : (
				<>
					<div className={styles.stakeholders__choices}>
						{choice('known', t('ask.stakeholders.known'))}
						{choice('open', t('ask.stakeholders.open'))}
					</div>
					{field}
					{draft.choice === 'open' && (
						<p className={styles.stakeholders__hint} data-testid="stakeholders-open-hint">
							{t('ask.stakeholders.openHint')}
						</p>
					)}
				</>
			)}
		</fieldset>
	);
};

export default StakeholdersBlock;
