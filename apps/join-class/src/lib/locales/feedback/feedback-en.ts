import type { FeedbackWords } from '@/lib/feedback/feedbackWords';

const words: FeedbackWords = {
	tab: 'Write to us',
	tabDraft: 'Write to us (a message you started)',
	to: 'This goes to the team that built the app',
	messageLabel: 'What would you like to tell us?',
	messagePlaceholder: 'Something not working? An idea?',
	attached:
		'We add by ourselves: the screen you are on, the game and step, your name in the game, and your device',
	attachedTeacher:
		'We add by ourselves: the screen you are on, the game and step, your account, and your device',
	contactLegend: 'Want an answer? (optional)',
	email: 'Email',
	phone: 'Phone',
	firstName: 'First name',
	phoneHint: 'With a phone number, write a first name too',
	send: 'Send',
	sending: 'Sending…',
	close: 'Close',
	sentTitle: 'Thank you, the message was sent',
	sentContact: 'We will write or call if we have a question',
	sentAgain: 'Write another message',
	problems: {
		empty: 'Write a few words first',
		long: 'The message is too long. Shorten it a little',
		email: 'Check the email address',
		phone: 'Check the phone number',
		name: 'Add a first name, so we know who to ask for',
		offline: 'No connection. Your message is still here. Try again in a moment',
		limit: 'Too many messages for now. Try again later',
		generic: 'The message was not sent. Try again',
	},
};

export default words;
