import m from 'mithril';
import { getAvailableLanguages, t } from '@/lib/i18n';
import { setStatementLanguage } from '@/lib/store';
import { act, isBusy } from '../consoleState';

/**
 * The language of the class, changed in the middle of a game: every phone follows it, but for a
 * student who chose a language of their own with the globe.
 */

const LANGUAGE_KEY = 'needs:language';
const FIELD_ID = 'needs-class-language';

export interface ClassLanguageAttrs {
	mainId: string;
	/** The lesson's language; none lets each student choose. */
	language: string | undefined;
}

export const ClassLanguage: m.Component<ClassLanguageAttrs> = {
	view({ attrs: { mainId, language = '' } }) {
		return m('.needs-more__field', [
			m('label', { for: FIELD_ID }, t('needs.more.language')),
			m(
				'select.needs-sheet__select',
				{
					id: FIELD_ID,
					'data-testid': 'needs-class-language',
					value: language,
					disabled: isBusy(LANGUAGE_KEY),
					onchange: (event: Event) => {
						const { value } = event.target as HTMLSelectElement;
						void act(LANGUAGE_KEY, 'needs.language', () =>
							setStatementLanguage(mainId, value || null),
						);
					},
				},
				[
					m('option', { value: '' }, t('needs.more.language_own')),
					getAvailableLanguages().map(({ code, name }) =>
						m('option', { key: code, value: code, dir: 'auto' }, name),
					),
				],
			),
		]);
	},
};
