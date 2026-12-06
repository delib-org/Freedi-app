import { FC } from 'react';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import type { FlowDraft } from './createStatementFlow';
import type { PhrasingHelpModel } from './usePhrasingHelp';
import styles from './PhrasingHelp.module.scss';

/** 'use' leaves the wording ready to add; 'edit' puts the cursor in it. */
export type PhrasingApplyMode = 'use' | 'edit';

interface PhrasingHelpProps {
	model: PhrasingHelpModel;
	/** Put the proposal in the sheet's text field. Nothing here publishes. */
	onApply: (wording: FlowDraft, mode: PhrasingApplyMode) => void;
}

interface WordingProps {
	label: string;
	wording: FlowDraft;
	isSuggested?: boolean;
}

const Wording: FC<WordingProps> = ({ label, wording, isSuggested = false }) => (
	<div className={isSuggested ? styles['phrasing__wording--suggested'] : styles.phrasing__wording}>
		<span className={styles.phrasing__label}>{label}</span>
		<p className={styles.phrasing__text} dir="auto">
			{wording.title}
		</p>
		{wording.description && (
			<p className={styles.phrasing__text} dir="auto">
				{wording.description}
			</p>
		)}
	</div>
);

/**
 * "Make it clear and neutral" (IA spec docs/ia/main-group-size-and-phrasing-help.md,
 * part B): the entry point, the wait, the before/after proposal and the notes.
 * Shared by the two sheets that add an answer; the sheet owns the text.
 */
const PhrasingHelp: FC<PhrasingHelpProps> = ({ model, onApply }) => {
	const { t } = useTranslation();
	const { status, original, proposal } = model;
	if (!model.isVisible) return null;

	if (status === 'loading') {
		return (
			<div className={styles.phrasing} role="status" data-testid="phrasing-loading">
				<span className={styles.phrasing__note}>{t('phrasing.loading')}</span>
				<button type="button" className={styles.phrasing__link} onClick={model.cancel}>
					{t('Cancel')}
				</button>
			</div>
		);
	}

	if (status === 'proposal' && original && proposal) {
		const apply = (mode: PhrasingApplyMode) => {
			onApply(proposal, mode);
			model.closeProposal();
		};

		return (
			<section
				className={styles.phrasing}
				aria-label={t('phrasing.name')}
				data-testid="phrasing-proposal"
			>
				<p className={styles.phrasing__intro}>{t('phrasing.intro')}</p>
				<Wording label={t('phrasing.yours')} wording={original} />
				<Wording label={t('phrasing.suggested')} wording={proposal} isSuggested />
				<div className={styles.phrasing__actions}>
					<button
						type="button"
						className={styles.phrasing__primary}
						onClick={() => apply('use')}
						data-testid="phrasing-use"
					>
						{t('phrasing.use')}
					</button>
					<button
						type="button"
						className={styles.phrasing__secondary}
						onClick={() => apply('edit')}
						data-testid="phrasing-edit"
					>
						{t('phrasing.edit')}
					</button>
					<button
						type="button"
						className={styles.phrasing__link}
						onClick={model.closeProposal}
						data-testid="phrasing-keep"
					>
						{t('phrasing.keep')}
					</button>
				</div>
			</section>
		);
	}

	if (status === 'unavailable') {
		return (
			<p className={styles.phrasing__note} role="status" data-testid="phrasing-unavailable">
				{t('phrasing.unavailable')}
			</p>
		);
	}

	if (status === 'error') {
		return (
			<div className={styles.phrasing} role="alert" data-testid="phrasing-error">
				<span className={styles.phrasing__note}>{t('phrasing.error')}</span>
				<button type="button" className={styles.phrasing__link} onClick={model.ask}>
					{t('question.sheet.retry')}
				</button>
			</div>
		);
	}

	return (
		<div className={styles.phrasing}>
			{status === 'same' && (
				<p className={styles.phrasing__note} role="status" data-testid="phrasing-same">
					{t('phrasing.same')}
				</p>
			)}
			<button
				type="button"
				className={styles.phrasing__ask}
				onClick={model.ask}
				disabled={!model.canAsk}
				data-testid="phrasing-ask"
			>
				<span aria-hidden="true">✨</span> {t('phrasing.ask')}
			</button>
		</div>
	);
};

export default PhrasingHelp;
