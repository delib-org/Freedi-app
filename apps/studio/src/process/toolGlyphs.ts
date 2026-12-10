import { PROCESS_TOOL_REGISTRY, type ProcessTool } from '@freedi/shared-types';

/**
 * A glyph per tool, for the small icons that say which app something runs on.
 * The popup of such an icon reads the full label ("Live session · Join"); the
 * glyph alone is never the only carrier of the meaning.
 */
export const PROCESS_TOOL_GLYPHS: Record<ProcessTool, string> = {
	sign: '✍',
	massConsensus: '⚡',
	join: '🤝',
	class: '🎓',
	tables: '▦',
	main: '❓',
	outside: '↗',
};

/** The i18n key and the app's own name of a tool, e.g. `{ labelKey: 'Document', appName: 'Sign' }`. */
export function processToolLabel(tool: ProcessTool): { labelKey: string; appName: string } {
	const { labelKey, appName } = PROCESS_TOOL_REGISTRY[tool];

	return { labelKey, appName };
}
