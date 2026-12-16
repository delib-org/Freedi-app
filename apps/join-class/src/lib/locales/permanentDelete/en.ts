// EN strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../en.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Delete permanently',
	'teacher.delete.title': 'Delete "{{name}}" permanently?',
	'teacher.delete.body_lesson':
		'The lesson will be deleted together with everything the students wrote and rated in it: answers, replies, ratings and votes, the tables and the join code.',
	'teacher.delete.body_plan':
		'The lesson plan will be deleted together with all its games, their questions and introductions.',
	'teacher.delete.body_game':
		'The game will be deleted together with its questions and introduction.',
	'teacher.delete.irreversible': 'This cannot be undone.',
	'teacher.delete.busy': 'Deleting…',
	'teacher.delete.done': '{{name}} was deleted',
	'teacher.delete.blocked': 'Lessons still in it: {{n}}. Archive and delete them first.',
	'teacher.delete.refused_has_lessons': 'It still has lessons. Archive and delete them first.',
	'teacher.delete.refused_running': 'A lesson that is running cannot be deleted.',
	'teacher.delete.refused_not_removed': 'It is no longer in the archive, so it was not deleted.',
	'teacher.delete.refused_denied': 'Only the teacher who made it can delete it for good.',
	'teacher.delete.refused_old':
		'An older lesson can be archived and restored, but not deleted for good.',
	'teacher.delete.unfinished': 'The delete did not finish. Press delete again.',
};

export default permanentDelete;
