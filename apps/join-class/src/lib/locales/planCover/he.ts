// HE words of the AI picture on a plan's cover (menu items and the card's status lines).

const planCover: Record<string, string> = {
	'classPlan.cover.paint': 'תמונה ב-AI',
	'classPlan.cover.repaint': 'תמונה חדשה ב-AI',
	'classPlan.cover.remove': 'הסרת התמונה',
	'classPlan.cover.busy': 'מציירים תמונה לפי השאלה. זה לוקח כחצי דקה.',
	'classPlan.cover.failed': 'לא הצלחנו לצייר את התמונה',
	'classPlan.cover.limit': 'היום כבר נעשו {{n}} תמונות למשחק הזה. מחר אפשר שוב.',
	'classPlan.cover.refused': 'אי אפשר לצייר תמונה לשאלה הזאת.',
	'classPlan.cover.remove_failed': 'לא הצלחנו להסיר את התמונה',
};

export default planCover;
