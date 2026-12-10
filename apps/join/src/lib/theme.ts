import { ThemeStyle } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';

/** Value written to `<html data-theme>` for the projector presentation theme. */
export const PROJECTOR_THEME_ATTRIBUTE = 'projector';

/** The projector theme is a flag, not a `ThemeStyle` value, so older deployed
 *  builds that parse `statementSettings` with a closed enum keep working. The
 *  question's own flag wins over the hub's, like `themeStyle`. */
export function isProjectorThemeOn(question: Statement | null, main: Statement | null): boolean {
	const fromQuestion = question?.statementSettings?.projectorTheme;
	if (fromQuestion !== undefined) return fromQuestion;

	return main?.statementSettings?.projectorTheme === true;
}

/** Resolve the `ThemeStyle` family — question first, then hub, then serious. */
export function resolveThemeStyle(question: Statement | null, main: Statement | null): ThemeStyle {
	return (
		question?.statementSettings?.themeStyle ??
		main?.statementSettings?.themeStyle ??
		ThemeStyle.serious
	);
}

/** The `data-theme` attribute for the resolved theme, or null for the default
 *  (serious) palette, which needs no attribute. Projector wins over the style. */
export function resolveThemeAttribute(
	question: Statement | null,
	main: Statement | null,
): string | null {
	if (isProjectorThemeOn(question, main)) return PROJECTOR_THEME_ATTRIBUTE;

	const style = resolveThemeStyle(question, main);
	if (style === ThemeStyle.playfulKids) return 'playful-kids';
	if (style === ThemeStyle.playfulTeen) return 'playful-teen';

	return null;
}

/** Set or remove `data-theme` on the given root element. */
export function applyThemeAttribute(root: HTMLElement, attribute: string | null): void {
	if (attribute === null) {
		root.removeAttribute('data-theme');
	} else {
		root.setAttribute('data-theme', attribute);
	}
}

// A screen (the presentation wall) can pin the theme regardless of what the
// question or hub says. The store re-applies the theme on every snapshot, so
// the pin has to live where it does.
let themeOverride: string | null = null;

export function setThemeOverride(attribute: string | null): void {
	themeOverride = attribute;
}

export function getThemeOverride(): string | null {
	return themeOverride;
}
