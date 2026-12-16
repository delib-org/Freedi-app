// AR strings of the class name on the teacher bar (Trello y6tTA2X2).
// Spread LAST into ../ar.ts.

const classBar: Record<string, string> = {
	// The class a lesson is held with, on every teacher screen of one lesson.
	'teacher.back.class': 'الصف: {{name}}',
	// The plan screen of a lesson names its game only: the class is on the bar above.
	'plan.lesson_game': 'اللعبة: «{{game}}»',
};

export default classBar;
