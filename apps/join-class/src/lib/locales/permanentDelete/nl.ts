// NL strings of "Delete permanently" on the archive (Trello c48VeDmc,
// docs/ia/join-class-remove-lessons.md 11). Spread LAST into ../nl.ts.

const permanentDelete: Record<string, string> = {
	'teacher.delete.action': 'Definitief verwijderen',
	'teacher.delete.title': '"{{name}}" definitief verwijderen?',
	'teacher.delete.body_lesson':
		'Het spel wordt verwijderd, samen met alles wat de leerlingen erin schreven en beoordeelden: antwoorden, reacties, beoordelingen en stemmen, de tafels en de deelnamecode.',
	'teacher.delete.body_plan':
		'Het spelplan wordt verwijderd, samen met al zijn activiteiten, hun vragen en inleidingen.',
	'teacher.delete.body_game': 'De activiteit wordt verwijderd, samen met haar vragen en inleiding.',
	'teacher.delete.running':
		'Het spel is nog niet afgelopen. De leerlingen raken de verbinding ermee kwijt.',
	'teacher.delete.plan_lessons':
		'Spellen uit dit plan die ook worden verwijderd, met alles wat de leerlingen schreven en beoordeelden: {{n}}.',
	'teacher.delete.refused_others':
		'Een andere leraar heeft een spel uit dit plan, dus het kan niet worden verwijderd. Je kunt het archiveren.',
	'teacher.delete.irreversible': 'Dit kan niet ongedaan worden gemaakt.',
	'teacher.delete.busy': 'Verwijderen…',
	'teacher.delete.done': '{{name}} is verwijderd',
	'teacher.delete.blocked': 'Spellen die er nog in zitten: {{n}}. Archiveer en verwijder ze eerst.',
	'teacher.delete.refused_has_lessons':
		'Er zitten nog spellen in. Archiveer en verwijder ze eerst.',
	'teacher.delete.refused_running': 'Een spel dat bezig is kan niet worden verwijderd.',
	'teacher.delete.refused_not_removed':
		'Het staat niet meer in het archief, dus het is niet verwijderd.',
	'teacher.delete.refused_denied':
		'Alleen de leraar die het maakte kan het definitief verwijderen.',
	'teacher.delete.refused_old':
		'Een ouder spel kan worden gearchiveerd en teruggezet, maar niet definitief verwijderd.',
	'teacher.delete.unfinished': 'Het verwijderen is niet afgerond. Druk nogmaals op verwijderen.',
};

export default permanentDelete;
