import { useRef, useState, type ChangeEvent, type FC } from 'react';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import type { StudioOutsideLink } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { storage } from '@/firebase';
import { newItemId } from '@/process/stageModel';
import { logError } from '@/utils/logError';
import styles from './OutsideMaterial.module.scss';

/**
 * "Add a file" for a stage's outside material. The file goes to
 * studioProcesses/{organizationId}/{processId}/{uniqueName} (the Storage rules:
 * create-only, organization admins, under 20 MB, no html/svg), then the stage
 * keeps a `file` entry with that path and the download address.
 */

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const REFUSED_EXTENSIONS = /\.(html?|xhtml|svg)$/i;

/** A name that cannot collide: the rules refuse overwriting an existing file. */
export function uniqueFileName(name: string, now: number, random: string): string {
	const safe = name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-80) || 'file';

	return `${now}-${random}-${safe}`;
}

export type FileProblem = 'tooBig' | 'refusedType' | null;

export function fileProblem(file: Pick<File, 'name' | 'size'>): FileProblem {
	if (file.size >= MAX_FILE_BYTES) return 'tooBig';
	if (REFUSED_EXTENSIONS.test(file.name)) return 'refusedType';

	return null;
}

export interface StageFileUploadProps {
	orgId: string;
	processId: string;
	/** Appends to the links as they are when the upload finishes, not when it began. */
	onAdd: (link: StudioOutsideLink) => void;
}

const StageFileUpload: FC<StageFileUploadProps> = ({ orgId, processId, onAdd }) => {
	const { t } = useTranslation();
	const inputRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = '';
		if (!file) return;
		const problem = fileProblem(file);
		if (problem) {
			setError(
				problem === 'tooBig'
					? t('That file is too big. The limit is 20 MB.')
					: t('That kind of file is not allowed.'),
			);

			return;
		}
		setBusy(true);
		setError('');
		const storagePath = `studioProcesses/${orgId}/${processId}/${uniqueFileName(
			file.name,
			Date.now(),
			Math.random().toString(36).slice(2, 8),
		)}`;
		try {
			const reference = storageRef(storage, storagePath);
			await uploadBytes(reference, file, { contentType: file.type || undefined });
			const url = await getDownloadURL(reference);
			onAdd({
				id: newItemId('ol'),
				kind: 'file',
				label: file.name,
				url,
				storagePath,
				addedBy: '',
				addedAt: 0,
			});
		} catch (err) {
			logError(err, {
				operation: 'StageFileUpload.upload',
				organizationId: orgId,
				metadata: { processId, storagePath },
			});
			setError(t('The file was not uploaded. Try again.'));
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<input
				ref={inputRef}
				type="file"
				hidden
				aria-label={t('Add a file')}
				onChange={(event) => void onPick(event)}
			/>
			<Button
				text={`+ ${t('Add a file')}`}
				variant="secondary"
				loading={busy}
				disabled={busy}
				onClick={() => inputRef.current?.click()}
			/>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
		</>
	);
};

export default StageFileUpload;
