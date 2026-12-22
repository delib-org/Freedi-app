// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/es';
import consoleUi from '../consoleUi/es';
import planSettings from '../planSettings/es';
import classBar from '../classBar/es';
import permanentDelete from '../permanentDelete/es';
import teacherHome from '../teacherHome/es';
import needsTeacher from '../needsTeacher/es';
import planning from '../planning/es';
import planCover from '../planCover/es';
import needsEditor from '../needsEditor/es';

const teacherEs: Record<string, string> = {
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

export default teacherEs;
