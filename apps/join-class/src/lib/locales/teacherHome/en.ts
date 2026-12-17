// EN strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../en.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'My lessons',
	'teacher.home.current': 'Continue from here',
	'teacher.row.continue': 'Back to the lesson',
	'teacher.home.recent': 'Recent lessons',
	'teacher.home.classes': 'Classes',
	'teacher.summary.lessons': 'Lessons: {{n}} · last: {{when}}',
	'teacher.summary.none': 'No lessons yet',
	'classPlan.games': 'Games: {{list}}',
	'teacher.when.today': 'today',
	'teacher.when.yesterday': 'yesterday',
	'teacher.class.empty': 'No lessons with this class yet.',
	'teacher.class.not_found':
		"We couldn't find this class. It may have been deleted, or the link is wrong.",
	'teacher.class.from': 'From: {{plan}}',
	'teacher.archive.action': 'Archive',
	'teacher.archive.running': "A lesson that is still open can't be archived. End it first.",
	'teacher.archive.done': '"{{name}}" was archived',
	'teacher.archive.restored': '"{{name}}" was restored',
	'teacher.archive.title': 'Archive ({{n}})',
	'teacher.archive.help':
		'Kept here with everything students wrote. "Restore" puts it back on your lists.',
	'teacher.archive.plans': 'Lesson plans',
	'teacher.archive.games': 'Games',
	'teacher.archive.lessons': 'Lessons',
	'classPlan.archived': 'This lesson plan is archived',
	'game.archived': 'This game is archived',
	'teacher.actions.more': 'More actions',
	'teacher.actions.pause': 'Pause',
	'teacher.actions.resume': 'Resume',
	'teacher.actions.restart': 'Start again',
	'teacher.actions.restart_title': 'Start the lesson again?',
	'teacher.actions.restart_body':
		'The lesson goes back to the first step. What the students wrote, rated and chose is kept.',
	'teacher.actions.restart_yes': 'Start again',
	'teacher.actions.archive_title': 'Move the lesson to the archive?',
	'teacher.actions.archive_body': 'You can bring it back from the archive at any time.',
	'teacher.actions.paused_done': 'Lesson paused: {{name}}',
	'teacher.actions.resumed_done': 'Lesson resumed: {{name}}',
	'teacher.actions.restarted_done': 'Lesson back at the start: {{name}}',
	'classPlan.single_game': 'Game: {{name}}',
};

export default teacherHome;
