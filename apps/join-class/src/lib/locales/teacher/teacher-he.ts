// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/he';
import consoleUi from '../consoleUi/he';
import planSettings from '../planSettings/he';
import classBar from '../classBar/he';
import permanentDelete from '../permanentDelete/he';
import teacherHome from '../teacherHome/he';
import needsTeacher from '../needsTeacher/he';
import planning from '../planning/he';
import planCover from '../planCover/he';
import needsEditor from '../needsEditor/he';

const teacherHe: Record<string, string> = {
	...consoleUi,
	...teacherBase,
	...planSettings,
	...classBar,
	...permanentDelete,
	...teacherHome,
	...needsTeacher,
	...planning,
	...planCover,
	...needsEditor,
};

export default teacherHe;
