// English strings of teacher sign-up (`/teach/request`). Spread into ../en.ts.

const access: Record<string, string> = {
	'access.title': 'Request teacher access',
	'access.to_school': 'Your request goes to the regional coordinators of the school in this link.',
	'access.to_admin':
		'Your request goes to the system administrators, who will choose or open the school.',
	'access.full_name': 'Full name',
	'access.school_name': 'School name',
	'access.city': 'Locality',
	'access.note': 'Note (optional)',
	'access.submit': 'Send request',
	'access.submitting': 'Sending…',
	'access.err_name': 'Please enter your full name.',
	'access.err_school': 'Please enter the school name.',
	'access.err_city': 'Please enter the locality.',
	'access.err_too_long': 'This text is too long.',
	'access.err_unknown_school':
		'The school in this link was not found or is closed. Ask your coordinator for a new link.',
	'access.err_limit': 'Too many requests this week. Please try again later.',
	'access.err_generic': 'We could not send the request. Please try again.',
	'access.pending': 'Waiting for approval',
	'access.for_school': 'School: {{school}}',
	'access.declined': 'Declined',
	'access.declined_text': 'Your request was not approved. You may send a new request.',
	'access.declined_reason': 'Reason: {{reason}}',
	'access.withdraw': 'Withdraw my request',
	'access.withdraw_confirm': 'Withdraw this request?',
	'access.withdraw_yes': 'Yes, withdraw',
	'access.withdraw_no': 'No, keep it',
	'access.withdraw_error': 'We could not withdraw it. Please try again.',
	'access.status_error': 'We could not check the status of your request.',
	'access.login_line': 'Sign in with Google to request teacher access.',
	'access.another_school': 'You are already an approved teacher. This request is for this school.',
	'access.without_link': 'Request without a link',
	'access.pending_text':
		'Your request was sent. Come back to this page to see the answer. Meanwhile you can prepare lesson plans and start lessons without a class.',
};

export default access;
