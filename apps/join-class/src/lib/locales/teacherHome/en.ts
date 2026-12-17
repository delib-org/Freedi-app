// EN strings of the teacher's home, classes and archive (docs/ia/join-class-teacher-home.md 3).
// Spread LAST into ../en.ts.

const teacherHome: Record<string, string> = {
	'teacher.home.title': 'My games',
	'teacher.home.current': 'Continue from here',
	'teacher.row.continue': 'Back to the game',
	'teacher.home.recent': 'Recent games',
	'teacher.home.classes': 'Classes',
	'teacher.summary.lessons': 'Games: {{n}} · last: {{when}}',
	'teacher.summary.none': 'No games yet',
	'classPlan.games': 'Activities: {{list}}',
	'teacher.when.today': 'today',
	'teacher.when.yesterday': 'yesterday',
	'teacher.class.empty': 'No games with this class yet.',
	'teacher.class.not_found':
		"We couldn't find this class. It may have been deleted, or the link is wrong.",
	'teacher.class.from': 'From: {{plan}}',
	'teacher.archive.action': 'Archive',
	'teacher.archive.running': "A game that is still open can't be archived. End it first.",
	'teacher.archive.done': '"{{name}}" was archived',
	'teacher.archive.restored': '"{{name}}" was restored',
	'teacher.archive.title': 'Archive ({{n}})',
	'teacher.archive.help':
		'Kept here with everything students wrote. "Restore" puts it back on your lists.',
	'teacher.archive.plans': 'Lesson plans',
	'teacher.archive.games': 'Activities',
	'teacher.archive.lessons': 'Games',
	'classPlan.archived': 'This lesson plan is archived',
	'game.archived': 'This activity is archived',
	'teacher.actions.more': 'More actions',
	'teacher.actions.pause': 'Pause',
	'teacher.actions.resume': 'Resume',
	'teacher.actions.restart': 'Start again',
	'teacher.actions.restart_title': 'Start the game again?',
	'teacher.actions.restart_body':
		'The game goes back to the first step. What the students wrote, rated and chose is kept.',
	'teacher.actions.restart_yes': 'Start again',
	'teacher.actions.archive_title': 'Move the game to the archive?',
	'teacher.actions.archive_body': 'You can bring it back from the archive at any time.',
	'teacher.actions.paused_done': 'Game paused: {{name}}',
	'teacher.actions.resumed_done': 'Game resumed: {{name}}',
	'teacher.actions.restarted_done': 'Game back at the start: {{name}}',
	'classPlan.single_game': 'Activity: {{name}}',
};

export default teacherHome;
