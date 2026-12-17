import { AGORA_CLASSROOM } from '@freedi/shared-types';

/**
 * The same rule the server applies (`cleanClassName` in functions/src/agora):
 * trimmed, not empty, at most MAX_NAME_LENGTH characters. Returns the cleaned
 * name, or null when the server would refuse it.
 */
export function cleanClassNameInput(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed || trimmed.length > AGORA_CLASSROOM.MAX_NAME_LENGTH) return null;

	return trimmed;
}

export const CLASS_NAME_MAX_LENGTH = AGORA_CLASSROOM.MAX_NAME_LENGTH;
