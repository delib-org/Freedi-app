// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/de';
import consoleUi from '../consoleUi/de';
import planSettings from '../planSettings/de';
import classBar from '../classBar/de';
import permanentDelete from '../permanentDelete/de';
import teacherHome from '../teacherHome/de';
import needsTeacher from '../needsTeacher/de';
import planning from '../planning/de';
import planCover from '../planCover/de';
import needsEditor from '../needsEditor/de';

const teacherDe: Record<string, string> = {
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

export default teacherDe;
