import { useState, type FC, type FormEvent, type ReactNode } from 'react';
import {
	STUDIO_PROCESS_MAX_NAME_CHARS,
	STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE,
	type StudioOutsideLink,
} from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { newItemId, normalizeWebUrl } from '@/process/stageModel';
import styles from './OutsideMaterial.module.scss';

/**
 * "Link or file" of a stage that ran outside the apps: the results of a ballot,
 * a draft as a file, a folder of comments. Links are plain addresses (http or
 * https only, the server checks too); the list is saved as a whole when it
 * changes. Someone who may only read sees the links and nothing else.
 */

export interface OutsideMaterialProps {
	links: StudioOutsideLink[];
	canManage: boolean;
	/** Saves the whole list (the server replaces it). */
	onSave: (next: StudioOutsideLink[]) => void;
	/** Opens the form at once (the main action of an empty stage). */
	startOpen?: boolean;
	/** The form closed (saved or cancelled). */
	onClosed?: () => void;
	/** Extra controls beside "add a link" (the file upload). */
	extra?: ReactNode;
}

const OutsideMaterial: FC<OutsideMaterialProps> = ({
	links,
	canManage,
	onSave,
	startOpen = false,
	onClosed,
	extra,
}) => {
	const { t } = useTranslation();
	const [adding, setAdding] = useState(startOpen);
	const [label, setLabel] = useState('');
	const [address, setAddress] = useState('');
	const [invalid, setInvalid] = useState(false);
	const canAdd = canManage && links.length < STUDIO_PROCESS_MAX_OUTSIDE_LINKS_PER_STAGE;

	if (links.length === 0 && !canAdd) return null;

	const reset = () => {
		onClosed?.();
		setAdding(false);
		setLabel('');
		setAddress('');
		setInvalid(false);
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		const url = normalizeWebUrl(address);
		const name = label.trim() || address.trim();
		if (!url) {
			setInvalid(true);

			return;
		}
		onSave([
			...links,
			{ id: newItemId('ol'), kind: 'link', label: name, url, addedBy: '', addedAt: 0 },
		]);
		reset();
	};

	return (
		<section className={styles.block} aria-labelledby="stage-outside">
			<h2 id="stage-outside" className={styles.heading}>
				{t('Link or file')}
			</h2>

			{links.length > 0 && (
				<ul className={styles.list}>
					{links.map((link) => (
						<li key={link.id} className={styles.item}>
							<a
								className={styles.link}
								href={link.url}
								target="_blank"
								rel="noopener noreferrer"
								dir="auto"
							>
								<span aria-hidden="true">{link.kind === 'file' ? '📎' : '↗'}</span>
								<bdi>{link.label}</bdi>
							</a>
							{canManage && (
								<button
									type="button"
									className={styles.drop}
									aria-label={`${t('Remove')}: ${link.label}`}
									onClick={() => onSave(links.filter((item) => item.id !== link.id))}
								>
									<span aria-hidden="true">✕</span>
								</button>
							)}
						</li>
					))}
				</ul>
			)}

			{canAdd && !adding && (
				<div className={styles.actions}>
					<Button
						text={`+ ${t('Add a link')}`}
						variant="secondary"
						onClick={() => setAdding(true)}
					/>
					{extra}
				</div>
			)}

			{adding && (
				<form className={styles.form} onSubmit={submit}>
					<label className={styles.field}>
						<span>{t('Link address')}</span>
						<input
							className={styles.input}
							type="text"
							inputMode="url"
							dir="ltr"
							value={address}
							placeholder="https://"
							onChange={(event) => {
								setAddress(event.target.value);
								setInvalid(false);
							}}
							autoFocus
						/>
					</label>
					<label className={styles.field}>
						<span>{t('Label')}</span>
						<input
							className={styles.input}
							type="text"
							dir="auto"
							value={label}
							maxLength={STUDIO_PROCESS_MAX_NAME_CHARS}
							onChange={(event) => setLabel(event.target.value)}
						/>
					</label>
					{invalid && (
						<p className={styles.error} role="alert">
							{t('That is not a web address. Start it with https://')}
						</p>
					)}
					<div className={styles.actions}>
						<Button text={t('Cancel')} variant="secondary" onClick={reset} />
						<Button text={t('Add')} variant="primary" type="submit" disabled={!address.trim()} />
					</div>
				</form>
			)}
		</section>
	);
};

export default OutsideMaterial;
