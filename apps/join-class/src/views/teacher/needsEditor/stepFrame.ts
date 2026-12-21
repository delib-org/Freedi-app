import m from 'mithril';
import { STEP_TITLE_ID } from './editorState';

/** One question per screen: the step's question, one line on what it is for, and what to fill in. */
export function stepFrame(title: string, lead: string, content: m.Children): m.Children {
	return [
		m('h2.needs-editor__title', { id: STEP_TITLE_ID, tabindex: -1 }, title),
		m('p.needs-editor__lead', lead),
		content,
	];
}
