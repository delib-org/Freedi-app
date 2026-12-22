// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/ar';
import consoleUi from '../consoleUi/ar';
import planSettings from '../planSettings/ar';
import classBar from '../classBar/ar';
import permanentDelete from '../permanentDelete/ar';
import teacherHome from '../teacherHome/ar';
import needsTeacher from '../needsTeacher/ar';
import planning from '../planning/ar';
import planCover from '../planCover/ar';
import needsEditor from '../needsEditor/ar';

const teacherAr: Record<string, string> = {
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

export default teacherAr;
