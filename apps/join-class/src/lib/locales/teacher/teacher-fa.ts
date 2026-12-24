// Words only teacher screens draw, fetched with the first teacher screen (lib/i18n.ts)
// so a student never downloads them. Laid over the base dictionary.

import teacherBase from '../teacherBase/fa';
import consoleUi from '../consoleUi/fa';
import planSettings from '../planSettings/fa';
import classBar from '../classBar/fa';
import permanentDelete from '../permanentDelete/fa';
import teacherHome from '../teacherHome/fa';
import needsTeacher from '../needsTeacher/fa';
import planning from '../planning/fa';
import planCover from '../planCover/fa';
import needsEditor from '../needsEditor/fa';

const teacherFa: Record<string, string> = {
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

export default teacherFa;
