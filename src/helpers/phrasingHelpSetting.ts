interface PhrasingHelpSettings {
	enableAIImprovement?: boolean | null;
}

/**
 * Phrasing help is ON unless the host turned it off: only an explicit `false`
 * on the question disables it. "Never set" means on, so every existing question
 * has it. Read the setting through this helper, never through `Boolean(...)`.
 */
export function isPhrasingHelpEnabled(settings: PhrasingHelpSettings | null | undefined): boolean {
	return settings?.enableAIImprovement !== false;
}
