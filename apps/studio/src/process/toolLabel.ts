import { PROCESS_TOOL_REGISTRY, type ProcessTool } from '@freedi/shared-types';

/** Every tool a stage may run on, in the order the add-stage step offers them. */
export const PROCESS_TOOLS: readonly ProcessTool[] = [
	'sign',
	'massConsensus',
	'join',
	'class',
	'tables',
	'main',
	'outside',
];

/**
 * The full label of a tool as a popup or a choice reads it: the kind of
 * activity, then the app ("Live session · Join"). A stage outside the apps has
 * no app name.
 */
export function toolFullLabel(translate: (key: string) => string, tool: ProcessTool): string {
	const { labelKey, appName } = PROCESS_TOOL_REGISTRY[tool];
	const kind = translate(labelKey);

	return appName ? `${kind} · ${appName}` : kind;
}
