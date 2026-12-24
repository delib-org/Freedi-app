import { describe, it, expect } from 'vitest';
import { ThemeStyle } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import {
	PROJECTOR_THEME_ATTRIBUTE,
	applyThemeAttribute,
	isProjectorThemeOn,
	resolveThemeAttribute,
	resolveThemeStyle,
} from '../theme';

/** Only `statementSettings` is read by the theme helpers. */
function stmt(settings: { themeStyle?: ThemeStyle; projectorTheme?: boolean }): Statement {
	return { statementSettings: settings } as unknown as Statement;
}

describe('theme resolution', () => {
	it('defaults to no attribute (serious)', () => {
		expect(resolveThemeAttribute(null, null)).toBeNull();
		expect(resolveThemeStyle(null, null)).toBe(ThemeStyle.serious);
	});

	it('projector flag wins over themeStyle', () => {
		const q = stmt({ themeStyle: ThemeStyle.playfulKids, projectorTheme: true });
		expect(resolveThemeAttribute(q, null)).toBe(PROJECTOR_THEME_ATTRIBUTE);
	});

	it('flag false falls back to themeStyle', () => {
		const q = stmt({ themeStyle: ThemeStyle.playfulTeen, projectorTheme: false });
		expect(isProjectorThemeOn(q, null)).toBe(false);
		expect(resolveThemeAttribute(q, null)).toBe('playful-teen');
	});

	it('uses the hub flag when the question has none', () => {
		expect(resolveThemeAttribute(stmt({}), stmt({ projectorTheme: true }))).toBe('projector');
	});

	it('an explicit question false beats a hub true', () => {
		expect(
			isProjectorThemeOn(stmt({ projectorTheme: false }), stmt({ projectorTheme: true })),
		).toBe(false);
	});

	it('falls back to the hub themeStyle', () => {
		expect(resolveThemeAttribute(stmt({}), stmt({ themeStyle: ThemeStyle.playfulKids }))).toBe(
			'playful-kids',
		);
	});
});

describe('applyThemeAttribute', () => {
	/** The vitest environment is node (no DOM): a minimal attribute store. */
	function fakeRoot(): { el: HTMLElement; attrs: Map<string, string> } {
		const attrs = new Map<string, string>();
		const el = {
			setAttribute: (name: string, value: string): void => {
				attrs.set(name, value);
			},
			removeAttribute: (name: string): void => {
				attrs.delete(name);
			},
		} as unknown as HTMLElement;

		return { el, attrs };
	}

	it('sets the attribute', () => {
		const { el, attrs } = fakeRoot();
		applyThemeAttribute(el, PROJECTOR_THEME_ATTRIBUTE);
		expect(attrs.get('data-theme')).toBe('projector');
	});

	it('removes the attribute for null', () => {
		const { el, attrs } = fakeRoot();
		attrs.set('data-theme', 'projector');
		applyThemeAttribute(el, null);
		expect(attrs.has('data-theme')).toBe(false);
	});
});
