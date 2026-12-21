// The needs game's words that only the teacher's screen draws.
const words: Record<string, string> = {
	'needs.clock.stop': 'Stop the clock',
	'needs.clock.run': 'Run the clock',
	'needs.clock.add': '+ minute',
	'needs.bar.label': 'Running the game',
	'needs.bar.steps': 'Steps of the game',
	'needs.bar.back': 'Step back',
	'needs.bar.more': 'More',
	'needs.bar.start': 'Start the game',
	'needs.bar.next': 'Open the next step: {{name}}',
	'needs.bar.mix': 'Mix the needs',
	'needs.bar.open_pick': 'Open the choice to the class',
	'needs.bar.finish': 'End the game',
	'needs.bar.back_to_plan': 'Back to {{plan}}',
	'needs.bar.failed': 'This step did not load. Go back a step or go on',
	'needs.end.body': 'Students will see that the game has ended. Everything they wrote is kept.',
	'needs.more.qr': 'Large join code',
	'needs.more.home': 'Home',
	'needs.status.waiting': '{{n}} joined · {{k}} ready',
	'needs.status.side': '{{k}} of {{n}} have chosen',
	'needs.status.joined': '{{n}} joined',
	'needs.late.qr': 'Late? Scan and join',
	'needs.stage.own_phone': 'Everyone on their own phone',
	'needs.stage.students': 'students are in',
	'needs.stage.phones_rest': 'Phones rest. Everyone looks at the big screen.',
	'needs.stage.videos': 'Videos',
	'needs.stage.video_n': 'Video {{n}}',
	'needs.stage.chosen': '{{k}} of {{n}} chose where they stand',
	'needs.peek.go': 'Go to this step',
	'needs.peek.here': 'The class is already at this step',
	'needs.peek.close': 'Close',
	'needs.peek.minutes': '{{n}} min',
	'needs.peek.waiting.body': 'Every student on their own phone, with the game code.',
	'needs.peek.opening.body':
		'Show one or two videos that explain the challenge, before anyone chooses a side.',
	'needs.peek.side.body':
		'Everyone marks alone where they stand. The groups are built from this choice.',
	'needs.peek.tables.body':
		'Those who think differently sit together, so the debate happens inside the group.',
	'needs.peek.needs.body':
		'A speaking round with a personal clock: a full minute each. Then everyone writes one need in their own words.',
	'needs.peek.needsPick.body':
		'AI blends everything written into 10 needs in one wording. Each student picks 3 and ranks them.',
	'needs.peek.groupProposal.body':
		'A round of ideas with a personal clock, then one written proposal. AI says which needs it answers.',
	'needs.peek.compare.body':
		'Not a grade and not a like. Everyone drags a proposal to each of their three needs. One proposal can answer several needs.',
	'needs.peek.results.body':
		'There is a winning group and a champion for each need, and the need that was hardest to answer opens the talk.',
	'needs.peek.back.side': 'The groups stay as they are. Changing a side moves no one.',
	'needs.peek.back.tables': 'The groups stay as they are.',
	'needs.peek.back.needs': 'Needs and choices are kept, and writing opens again.',
	'needs.peek.back.needsPick': 'Choices are kept and open for change. Points are counted again.',
	'needs.peek.back.groupProposal':
		'Proposals are kept. If a group sends a new version, the comparison starts again.',
	'needs.peek.back.compare': 'Everything placed so far is kept.',
	'needs.peek.back.other': 'Everything done so far is kept.',
	'needs.refusal.no_groups': 'There are no groups yet',
	'needs.refusal.no_class_needs': 'There are no class needs yet',
	'needs.refusal.too_few_proposals':
		'There are fewer than three proposals, so there is nothing to compare yet',
	'needs.refusal.no_comparison': 'There was no comparison yet, so there are no results to show',
	'needs.refusal.not_live': 'The game is not running now',
	'needs.refusal.other': "Can't move now. The class stayed at the same step",
	'needs.status.seated': '{{k}} of {{n}} in groups',
	'needs.stage.groups_note':
		'Each group has students who chose different sides. Find your name and sit together.',
	'needs.stage.talk_question': 'What do you need from the solution?',
	'needs.stage.ideas_question': 'What solution would answer the needs?',
	'needs.stage.speaking': '{{time}} each. The highlighted name is speaking now.',
	'needs.sheet.move': 'Move to another group',
	'needs.sheet.add': 'Add someone without a group',
	'needs.sheet.free_pen': 'Free the pen',
	'needs.sheet.missing': 'This group no longer exists',
	'needs.more.seat_again': 'Divide again',
	'needs.again.title': 'Divide the class again?',
	'needs.again.body': 'All students will move to new groups, with new names and tables.',
	'needs.refusal.groups_write':
		'A group is already writing its proposal, so the class cannot be divided again',
};

export default words;
