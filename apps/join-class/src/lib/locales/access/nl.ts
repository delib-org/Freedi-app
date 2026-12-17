// Dutch strings of teacher sign-up (`/teach/request`). Spread into ../nl.ts.

const access: Record<string, string> = {
	'access.title': 'Toegang als docent aanvragen',
	'access.to_school':
		'Je aanvraag gaat naar de regionale coördinatoren van de school in deze link.',
	'access.to_admin': 'Je aanvraag gaat naar de systeembeheerders, die de school kiezen of openen.',
	'access.full_name': 'Volledige naam',
	'access.school_name': 'Naam van de school',
	'access.city': 'Woonplaats',
	'access.note': 'Opmerking (optioneel)',
	'access.submit': 'Aanvraag versturen',
	'access.submitting': 'Versturen…',
	'access.err_name': 'Vul je volledige naam in.',
	'access.err_school': 'Vul de naam van de school in.',
	'access.err_city': 'Vul de woonplaats in.',
	'access.err_too_long': 'Deze tekst is te lang.',
	'access.err_unknown_school':
		'De school in deze link is niet gevonden of gesloten. Vraag de coördinator om een nieuwe link.',
	'access.err_limit': 'Te veel aanvragen deze week. Probeer het later opnieuw.',
	'access.err_generic': 'De aanvraag kon niet worden verstuurd. Probeer het opnieuw.',
	'access.pending': 'Wacht op goedkeuring',
	'access.for_school': 'School: {{school}}',
	'access.declined': 'Afgewezen',
	'access.declined_text': 'Je aanvraag is niet goedgekeurd. Je kunt een nieuwe sturen.',
	'access.declined_reason': 'Reden: {{reason}}',
	'access.withdraw': 'Mijn aanvraag intrekken',
	'access.withdraw_confirm': 'Deze aanvraag intrekken?',
	'access.withdraw_yes': 'Ja, intrekken',
	'access.withdraw_no': 'Nee, laten staan',
	'access.withdraw_error': 'Intrekken is mislukt. Probeer het opnieuw.',
	'access.status_error': 'De status van je aanvraag kon niet worden gecontroleerd.',
	'access.login_line': 'Log in met Google om toegang als docent aan te vragen.',
	'access.another_school': 'Je bent al goedgekeurd als docent. Deze aanvraag is voor deze school.',
	'access.without_link': 'Aanvragen zonder link',
	'access.pending_text':
		'Je aanvraag is verstuurd. Kom terug naar deze pagina om het antwoord te zien. Intussen kun je spelplannen voorbereiden en spellen zonder klas starten.',
};

export default access;
