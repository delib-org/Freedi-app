// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/nl';
import consoleUi from '../consoleUi/nl';
import planSettings from '../planSettings/nl';
import classBar from '../classBar/nl';
import permanentDelete from '../permanentDelete/nl';
import teacherHome from '../teacherHome/nl';
import needsTeacher from '../needsTeacher/nl';
import planning from '../planning/nl';
import planCover from '../planCover/nl';
import needsEditor from '../needsEditor/nl';

const teacherNl: Record<string, string> = {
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

export default teacherNl;
