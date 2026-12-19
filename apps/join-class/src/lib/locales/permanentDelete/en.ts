// EN strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../en.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Delete permanently',
	'teacher.delete.title': 'Delete "{{name}}" permanently?',
	'teacher.delete.body_lesson':
		'The game will be deleted together with everything the students wrote and rated in it: answers, replies, ratings and votes, the tables and the join code.',
	'teacher.delete.body_plan':
		'The game plan will be deleted together with all its activities, their questions and introductions.',
	'teacher.delete.body_game':
		'The activity will be deleted together with its questions and introduction.',
	'teacher.delete.running': 'The game is not over yet. The students will be cut off from it.',
	'teacher.delete.plan_lessons':
		'Games played from it that will be deleted too, with everything the students wrote and rated: {{n}}.',
	'teacher.delete.refused_others':
		'Another teacher has a game from this plan, so it cannot be deleted. You can archive it.',
	'teacher.delete.irreversible': 'This cannot be undone.',
	'teacher.delete.busy': 'Deleting…',
	'teacher.delete.done': '{{name}} was deleted',
	'teacher.delete.blocked': 'Games still in it: {{n}}. Archive and delete them first.',
	'teacher.delete.refused_has_lessons': 'It still has games. Archive and delete them first.',
	'teacher.delete.refused_running': 'A game that is running cannot be deleted.',
	'teacher.delete.refused_not_removed': 'It is no longer in the archive, so it was not deleted.',
	'teacher.delete.refused_denied': 'Only the teacher who made it can delete it for good.',
	'teacher.delete.refused_old':
		'An older game can be archived and restored, but not deleted for good.',
	'teacher.delete.unfinished': 'The delete did not finish. Press delete again.',
};

export default permanentDelete;
