/**
 * How often each AI and email endpoint may run.
 *
 * Anonymous sign-in is open, so a uid budget alone stops nothing: a script mints
 * a new uid per call. The global daily ceiling is what bounds the bill, and the
 * per-IP budget keeps one address from spending that ceiling for everyone.
 *
 * `perIpPerHour` is deliberately absent on endpoints reached through the MC and
 * Sign server routes. Those calls arrive from Vercel, so all of their users share
 * a handful of addresses and an IP budget would count them as one person.
 */
export interface RateBudget {
	/** Namespace of the counter documents */
	name: string;
	perUidPerHour: number;
	perIpPerHour?: number;
	/** Absent: no global counter (see the classroom budgets below for why). */
	globalPerDay?: number;
	/**
	 * Refuse the call when the limiter itself errors. Email, and classResolveCode
	 * (it guards the class-code space): a burst of mail cannot be taken back, while a
	 * burst of AI calls is a bill the global ceiling still bounds, and refusing it
	 * would lock a classroom out on contention.
	 */
	failClosed?: boolean;
}

const budget = (
	name: string,
	perUidPerHour: number,
	globalPerDay: number,
	perIpPerHour?: number,
): RateBudget => ({ name, perUidPerHour, globalPerDay, perIpPerHour });

const emailBudget = (
	name: string,
	perUidPerHour: number,
	globalPerDay: number,
	perIpPerHour?: number,
): RateBudget => ({ ...budget(name, perUidPerHour, globalPerDay, perIpPerHour), failClosed: true });

/**
 * A classroom callable, counted per uid AND lesson (the callable passes the
 * lesson or table as the scope). Only members of the lesson get past the first
 * read, so the uid counter is the abuse bound. No IP budget: a whole school sits
 * behind one address. No global ceiling: one script joining a lesson with fresh
 * anonymous uids could otherwise spend it and stop every class in the country,
 * and a busy morning would make its shards a write hot spot.
 */
const classBudget = (name: string, perUidPerHour: number): RateBudget => ({ name, perUidPerHour });

/** Roomy enough that a whole school behind one address is not throttled together. */
const SCHOOL_IP_HOUR = 3000;
/**
 * Per-address ceilings for the join-class entry points (class pentest H-3). A school
 * shares one address: about 40 students, several classes in a row. Arrival is a few
 * calls per student (name, answer, pick), so 1500 an hour covers five full classes;
 * walk-ins are the rarer branch. Teachers starting lessons are few.
 */
const ARRIVE_IP_HOUR = 1500;
const WALK_IN_IP_HOUR = 600;
const START_LESSON_IP_HOUR = 120;
/** Subscribing happens once per person, so this stays tighter: it limits mailing-list stuffing. */
const EMAIL_IP_HOUR = 600;

export const RATE_BUDGETS = {
	findSimilarStatements: budget('findSimilarStatements', 60, 30000),
	prepareSuggestion: budget('prepareSuggestion', 60, 30000),
	detectMultipleSuggestions: budget('detectMultipleSuggestions', 60, 30000),
	mergeStatements: budget('mergeStatements', 30, 5000),
	processVersionAI: budget('processVersionAI', 20, 500),
	generateDocumentReportAI: budget('generateDocumentReportAI', 20, 200),
	processRefinementAI: budget('processRefinementAI', 30, 1000),
	rescoreStatement: budget('rescoreStatement', 30, 500),

	// No IP budget: these run on every keystroke-sized action, so a class behind
	// one address would turn a single IP document into a write hot spot.
	detectStatementType: budget('detectStatementType', 120, 30000),
	checkProfanity: budget('checkProfanity', 120, 30000),

	// A person asks once per few answers rated, plus a call when they reopen the tab.
	// No IP budget: a whole school rates at once from one address.
	getAnswerBatch: budget('getAnswerBatch', 300, 500000),

	// Also carries phrasing help (mode 'phrasing') for the main app and, through its
	// server route, Mass Consensus: a participant,
	// anonymous included, asks on a tap, a few times per answer at most.
	improveSuggestion: budget('improveSuggestion', 30, 10000, SCHOOL_IP_HOUR),
	analyzeFalsifiability: budget('analyzeFalsifiability', 30, 5000, SCHOOL_IP_HOUR),
	refineIdea: budget('refineIdea', 60, 5000, SCHOOL_IP_HOUR),
	summarizeLink: budget('summarizeLink', 30, 2000, SCHOOL_IP_HOUR),
	generateDialecticalRevision: budget('generateDialecticalRevision', 30, 3000, SCHOOL_IP_HOUR),
	getCluster: budget('getCluster', 10, 200, SCHOOL_IP_HOUR),

	// join-class arrival and lesson start (audit S3, R9, S9). The uid counter of
	// the arrival budgets is keyed per uid AND lesson (the callable passes
	// `uid--mainId`), so one student moving between lessons is never throttled.
	// Arrival and start charge only after the cheap refusals (anonymous, bad input,
	// unknown lesson), so a script cannot spend the global counters on calls that
	// could never succeed. Each has a per-address ceiling sized for a school (see
	// above): one address cannot spend the global counter for every other school.
	classArriveByName: budget('classArriveByName', 20, 100000, ARRIVE_IP_HOUR),
	classWalkIn: budget('classWalkIn', 5, 50000, WALK_IN_IP_HOUR),
	// Fail closed (class pentest M-3): this budget is what slows walking the code space,
	// so a limiter error must not let the lookup through. A miss is charged twice.
	// No per-address counter (entry speed, T3): a whole class types its code in the same few
	// seconds from one school address, and one shared document for all of them is the one place
	// they queue behind each other. The walk is still bounded per uid and by the global ceiling;
	// a script that mints a fresh anonymous uid per call spends the global ceiling, as it did before.
	classResolveCode: { ...budget('classResolveCode', 30, 100000), failClosed: true },
	classStartLesson: budget('classStartLesson', 30, 20000, START_LESSON_IP_HOUR),
	// Read once when a teacher opens the home or the planning screen.
	classPlanLibrary: budget('classPlanLibrary', 120, 50000),
	// Old-client copy of a lesson; every clone takes a class code (class pentest M-2).
	classCloneLesson: budget('classCloneLesson', 20, 5000, START_LESSON_IP_HOUR),

	addEmailSubscriber: emailBudget('addEmailSubscriber', 10, 5000, EMAIL_IP_HOUR),
	addFeedback: emailBudget('addFeedback', 5, 200, EMAIL_IP_HOUR),
	// A whole class may send at once from one address; the daily ceiling guards the mail account.
	submitAppFeedback: emailBudget('submitAppFeedback', 5, 300, EMAIL_IP_HOUR),
	sendEmailToSubscribers: emailBudget('sendEmailToSubscribers', 5, 100),

	// Class (apps/join-class), per uid + lesson. Each post/edit/reply is an AI language
	// check; a teacher entering proposals for students without a device spends their own.
	classPostProposal: classBudget('classPostProposal', 120),
	classEditProposal: classBudget('classEditProposal', 120),
	classPostReply: classBudget('classPostReply', 240),
	// A name or two per student, plus a few tries while it is taken.
	classSaveName: classBudget('classSaveName', 60),
	// Support by side reads every subscription of the lesson. A screen refreshes it every
	// 10 s (SUPPORT_REFRESH_MS in join-class), 360 an hour; a teacher's console and
	// projector share one uid, hence room for two screens and retries.
	classSupportBySide: classBudget('classSupportBySide', 1200),
	classRegistrationSupport: classBudget('classRegistrationSupport', 1200),
	// Permanent delete of a removed plan, game or lesson, per uid + item. A teacher clears a
	// handful at a time; each call can read and delete thousands of documents.
	classDeleteRemoved: classBudget('classDeleteRemoved', 60),
	// Taps at a table (pen, speaker, step), per uid + table.
	classTableStep: classBudget('classTableStep', 600),
	// The needs game: the teacher's presses, and one nudge per part that ends.
	classNeedsTeacher: classBudget('classNeedsTeacher', 600),
	classNeedsStudent: classBudget('classNeedsStudent', 600),
	// Tries at a group's four digits, per uid + game. Fail closed: it is what slows a walk of them.
	classNeedsJoinGroup: { ...classBudget('classNeedsJoinGroup', 30), failClosed: true },
	// The teacher's screen asks every few seconds while the class picks.
	classNeedsStage: classBudget('classNeedsStage', 1200),
} as const;

/** Addressees across every admin send in a day. One Gmail account carries them all. */
export const EMAIL_RECIPIENTS_GLOBAL_PER_DAY = 2000;
