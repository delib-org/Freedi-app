import m from 'mithril';
import { getAvailableLanguages, t } from '@/lib/i18n';
import { fieldValue } from './planController';
import { LANGUAGE_KEY, commitLanguage, savedLessonLanguage } from './planDetails';
import { fieldError } from './planFields';
import { lookControl, lookShown } from './planLook';
import { isGameMode } from './planSource';
import { MoreOptions, renderPart } from './planParts';
import { lookSummary } from './planPartSummaries';

/** "4. Language and look": both are rare for a Hebrew class, so the whole part is one
 *  closed group whose summary shows the current language and look. */

export function languageField(): m.Vnode {
	const value = fieldValue(LANGUAGE_KEY, savedLessonLanguage());

	return m('.plan-details__language', [
		m(
			'label.plan-details__label',
			{ for: 'lesson-language' },
			t(isGameMode() ? 'plan.details.language' : 'plan.details.language_lesson'),
		),
		m(
			'select.plan-card__text.plan-details__select',
			{
				id: 'lesson-language',
				value,
				onchange: (e: Event) => commitLanguage((e.target as HTMLSelectElement).value),
			},
			[
				m('option', { value: '' }, t('plan.details.language.device')),
				getAvailableLanguages().map((lang) =>
					m('option', { key: lang.code, value: lang.code, dir: 'auto' }, lang.name),
				),
			],
		),
		fieldError(LANGUAGE_KEY),
	]);
}

export function renderLookPart(): m.Vnode {
	const summary = lookSummary(fieldValue(LANGUAGE_KEY, savedLessonLanguage()), lookShown());

	return renderPart(
		'look',
		'optional',
		m(MoreOptions, { id: 'look', summary }, [languageField(), lookControl()]),
	);
}
