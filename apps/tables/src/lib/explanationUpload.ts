import type { FirebaseStorage } from 'firebase/storage';
import { app, emulatorPort, isLocalhost } from '@/lib/firebase';
import {
	explanationImagePath,
	explanationImageProblem,
	isExplanationImageType,
} from '@/logic/explanationImage';
import type { ExplanationImageProblem } from '@/logic/explanationImage';

const DEFAULT_STORAGE_EMULATOR_PORT = 9199;

/** The file was refused before leaving the browser: wrong type or too large. */
export class ExplanationImageRefused extends Error {
	constructor(readonly problem: ExplanationImageProblem) {
		super(`Explanation picture refused: ${problem}`);
		this.name = 'ExplanationImageRefused';
	}
}

let storage: FirebaseStorage | null = null;

/** Storage loads only when a host drops a picture: guests never download its code. */
async function storageInstance(): Promise<FirebaseStorage> {
	if (storage) return storage;
	const { getStorage, connectStorageEmulator } = await import('firebase/storage');
	const instance = getStorage(app);

	if (isLocalhost()) {
		connectStorageEmulator(
			instance,
			'localhost',
			emulatorPort(import.meta.env.VITE_EMULATOR_STORAGE_PORT, DEFAULT_STORAGE_EMULATOR_PORT),
		);
	}
	storage = instance;

	return instance;
}

/**
 * Upload one picture of the session's explanation page and return its https download address.
 * storage.rules lets only the session's host write there.
 */
export async function uploadExplanationImage(sessionId: string, file: File): Promise<string> {
	const problem = explanationImageProblem(file);

	if (problem !== null || !isExplanationImageType(file.type)) {
		throw new ExplanationImageRefused(problem ?? 'type');
	}
	const { ref, uploadBytes, getDownloadURL } = await import('firebase/storage');
	const target = ref(
		await storageInstance(),
		explanationImagePath(sessionId, file.type, Date.now()),
	);

	await uploadBytes(target, file, { contentType: file.type });

	return getDownloadURL(target);
}
