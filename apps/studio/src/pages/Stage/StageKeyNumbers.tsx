import { useState, type FC, type FormEvent } from 'react';
import {
	STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE,
	STUDIO_PROCESS_MAX_NAME_CHARS,
	type StudioKeyNumber,
	type StudioKeyNumberView,
} from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { KeyNumber } from '@/components/atomic/atoms/KeyNumber';
import { newItemId, withTypedValue } from '@/process/stageModel';
import styles from './StageKeyNumbers.module.scss';

/**
 * "Key numbers" of a stage. Live numbers come from the activities (an app's
 * own counts, never stored here) and show the tool's icon; typed numbers are
 * the manager's, show a pencil and a dotted underline, and are saved on
 * leaving the field. Where a number comes from is always shown (UX §2.3).
 */

export interface StageKeyNumbersProps {
	/** Live totals of the stage's activities, already summed. */
	live: StudioKeyNumberView[];
	liveLoading: boolean;
	typed: StudioKeyNumber[];
	canManage: boolean;
	/** Saves the whole typed list (the server replaces it). */
	onSaveTyped: (next: StudioKeyNumber[]) => void;
}

const StageKeyNumbers: FC<StageKeyNumbersProps> = ({
	live,
	liveLoading,
	typed,
	canManage,
	onSaveTyped,
}) => {
	const { t } = useTranslation();
	const [adding, setAdding] = useState(false);
	const [caption, setCaption] = useState('');
	const [value, setValue] = useState('');
	const canAdd = canManage && typed.length < STUDIO_PROCESS_MAX_KEY_NUMBERS_PER_STAGE;
	const empty = live.length === 0 && typed.length === 0 && !liveLoading;

	if (empty && !canAdd) return null;

	const reset = () => {
		setAdding(false);
		setCaption('');
		setValue('');
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		const text = caption.trim();
		const number = Number(value);
		if (!text || value.trim() === '' || !Number.isFinite(number)) return;
		onSaveTyped([...typed, { id: newItemId('kn'), caption: text, value: number }]);
		reset();
	};

	return (
		<section className={styles.block} aria-labelledby="stage-key-numbers">
			<h2 id="stage-key-numbers" className={styles.heading}>
				{t('Key numbers')}
			</h2>

			<div className={styles.row}>
				{live.map((number) => (
					<KeyNumber
						key={`${number.tool}:${number.caption}`}
						value={number.value}
						caption={number.caption}
						source="live"
						tool={number.tool}
						loading={liveLoading}
					/>
				))}
				{liveLoading && live.length === 0 && (
					<KeyNumber value={0} caption={t('Entered')} source="live" loading />
				)}

				{typed.map((number) => (
					<div key={number.id} className={styles.typed}>
						<KeyNumber
							value={number.value}
							caption={number.caption}
							source="typed"
							editable={canManage}
							onChange={(next) => onSaveTyped(withTypedValue(typed, number.id, next))}
						/>
						{canManage && (
							<button
								type="button"
								className={styles.drop}
								aria-label={`${t('Remove')}: ${number.caption}`}
								onClick={() => onSaveTyped(typed.filter((item) => item.id !== number.id))}
							>
								<span aria-hidden="true">✕</span>
							</button>
						)}
					</div>
				))}
			</div>

			{canAdd && !adding && (
				<div>
					<Button
						text={`+ ${t('Add a number')}`}
						variant="secondary"
						onClick={() => setAdding(true)}
					/>
				</div>
			)}

			{adding && (
				<form className={styles.form} onSubmit={submit}>
					<label className={styles.field}>
						<span>{t('Caption')}</span>
						<input
							className={styles.input}
							type="text"
							value={caption}
							maxLength={STUDIO_PROCESS_MAX_NAME_CHARS}
							dir="auto"
							onChange={(event) => setCaption(event.target.value)}
							autoFocus
						/>
					</label>
					<label className={styles.field}>
						<span>{t('Number')}</span>
						<input
							className={styles.input}
							type="number"
							inputMode="numeric"
							value={value}
							onChange={(event) => setValue(event.target.value)}
						/>
					</label>
					<div className={styles.actions}>
						<Button text={t('Cancel')} variant="secondary" onClick={reset} />
						<Button
							text={t('Add')}
							variant="primary"
							type="submit"
							disabled={!caption.trim() || value.trim() === ''}
						/>
					</div>
				</form>
			)}
		</section>
	);
};

export default StageKeyNumbers;
