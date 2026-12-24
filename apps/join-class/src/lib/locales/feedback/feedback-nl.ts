import type { FeedbackWords } from '@/lib/feedback/feedbackWords';

const words: FeedbackWords = {
	tab: 'Schrijf ons',
	tabDraft: 'Schrijf ons (een bericht dat je begon)',
	to: 'Dit gaat naar het team dat de app heeft gemaakt',
	messageLabel: 'Wat wil je ons vertellen?',
	messagePlaceholder: 'Werkt er iets niet? Een idee?',
	attached:
		'Wij voegen zelf toe: het scherm waar je bent, het spel en de stap, je naam in het spel en je apparaat',
	attachedTeacher:
		'Wij voegen zelf toe: het scherm waar je bent, het spel en de stap, je account en je apparaat',
	contactLegend: 'Wil je antwoord? (niet verplicht)',
	email: 'E-mail',
	phone: 'Telefoon',
	firstName: 'Voornaam',
	phoneHint: 'Vul bij een telefoonnummer ook een voornaam in',
	send: 'Versturen',
	sending: 'Bezig met versturen…',
	close: 'Sluiten',
	sentTitle: 'Bedankt, het bericht is verstuurd',
	sentContact: 'We schrijven of bellen als we een vraag hebben',
	sentAgain: 'Nog een bericht schrijven',
	problems: {
		empty: 'Schrijf eerst een paar woorden',
		long: 'Het bericht is te lang. Maak het iets korter',
		email: 'Controleer het e-mailadres',
		phone: 'Controleer het telefoonnummer',
		name: 'Voeg een voornaam toe, zodat we weten naar wie we moeten vragen',
		offline: 'Geen verbinding. Je bericht staat er nog. Probeer het zo opnieuw',
		limit: 'Te veel berichten. Probeer het later opnieuw',
		generic: 'Het bericht is niet verstuurd. Probeer het opnieuw',
	},
};

export default words;
