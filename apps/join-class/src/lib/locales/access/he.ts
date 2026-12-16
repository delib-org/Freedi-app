// Hebrew strings of teacher sign-up (`/teach/request`). Spread into ../he.ts.

const access: Record<string, string> = {
	'access.title': 'בקשת גישה כמורה',
	'access.to_school': 'הבקשה תגיע לרכזים של בית הספר שבקישור.',
	'access.to_admin': 'הבקשה תגיע למנהלי המערכת, והם יבחרו או יפתחו את בית הספר.',
	'access.full_name': 'שם מלא',
	'access.school_name': 'שם בית הספר',
	'access.city': 'ישוב',
	'access.note': 'הערה (לא חובה)',
	'access.submit': 'שליחת הבקשה',
	'access.submitting': 'שולחים…',
	'access.err_name': 'נא למלא שם מלא.',
	'access.err_school': 'נא למלא את שם בית הספר.',
	'access.err_city': 'נא למלא את הישוב.',
	'access.err_too_long': 'הטקסט ארוך מדי.',
	'access.err_unknown_school': 'בית הספר בקישור לא נמצא או שנסגר. בקשו קישור חדש מהרכז/ת.',
	'access.err_limit': 'נשלחו יותר מדי בקשות השבוע. נסו שוב מאוחר יותר.',
	'access.err_generic': 'לא הצלחנו לשלוח את הבקשה. נסו שוב.',
	'access.pending': 'ממתינה לאישור',
	'access.for_school': 'בית ספר: {{school}}',
	'access.declined': 'לא אושרה',
	'access.declined_text': 'הבקשה לא אושרה. אפשר לשלוח בקשה חדשה.',
	'access.declined_reason': 'הסיבה: {{reason}}',
	'access.withdraw': 'ביטול הבקשה',
	'access.withdraw_confirm': 'לבטל את הבקשה?',
	'access.withdraw_yes': 'כן, לבטל',
	'access.withdraw_no': 'לא, להשאיר',
	'access.withdraw_error': 'לא הצלחנו לבטל. נסו שוב.',
	'access.status_error': 'לא הצלחנו לבדוק את מצב הבקשה.',
	'access.login_line': 'התחברו עם Google כדי לבקש גישה כמורה.',
	'access.another_school': 'אתם כבר מאושרים כמורים. הבקשה הזו היא לבית הספר הזה.',
	'access.without_link': 'בקשה בלי קישור',
	'access.pending_text':
		'הבקשה נשלחה. אפשר לחזור לעמוד הזה כדי לראות את התשובה. בינתיים אפשר להכין מערכי שיעור ולהתחיל שיעור בלי כיתה.',
};

export default access;
