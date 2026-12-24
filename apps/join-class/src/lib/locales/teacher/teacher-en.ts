// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/en';
import consoleUi from '../consoleUi/en';
import planSettings from '../planSettings/en';
import classBar from '../classBar/en';
import permanentDelete from '../permanentDelete/en';
import teacherHome from '../teacherHome/en';
import needsTeacher from '../needsTeacher/en';
import planning from '../planning/en';
import planCover from '../planCover/en';
import needsEditor from '../needsEditor/en';

const teacherEn: Record<string, string> = {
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

export default teacherEn;
