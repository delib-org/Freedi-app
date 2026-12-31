export enum Collections {
    statements = 'statements',
    statementDeletions = 'statementDeletions', // tombstones for deleted statements (delta-listener delete sync)
    statementEmbeddings = 'statementEmbeddings', // server-only vectors per statement, kept off the statement doc so listeners don't download them
    questionEmbeddings = 'questionEmbeddings', // server-only vectors per QUESTION (one fixed model) for admin "search by meaning"
    statementSnapShots = 'statementSnapshots',
    statementHistory = 'statementHistory', // subcollection on statements/{id}/statementHistory
    termsOfUseAcceptance = 'termsOfUseAcceptance',
    statementsSettings = 'statementsSettings',
    statementsMetaData = 'statementsMeta',
    statementsPasswords = 'statementsPasswords',
    statementsSubscribe = 'statementsSubscribe',
    accessScopeJobs = 'accessScopeJobs',
    userFeed = 'userFeed', // server-written per-user home feed: one doc per (user, top-level discussion), ordered by lastActivity
    userFeedThrottle = 'userFeedThrottle', // server-only: last activity fan-out per discussion (coalesces userFeed writes)
    readMarks = 'readMarks', // what one person has read in one space: one owner-only doc per (user, top-level statement)
    massConsensus = 'massConsensus',
    massConsensusMembers = 'massConsensusMembers',
    massConsensusProcesses = 'massConsensusProcesses',
    choseBy = 'choseBy',
    participants = 'participants',
    rooms = 'rooms',
    roomParticipants = 'roomParticipants',
    roomsSettings = 'roomsSettings',
    evaluations = 'evaluations',
    evaluationParticipants = 'evaluationParticipants', // server-only: one doc per (question,user) already counted in the question's evaluator total
    votes = 'votes',
    users = 'usersV2',
    usersData = 'usersData',
    userDemographicQuestions = 'userDemographicQuestions',
    usersSettings = 'usersSettings',
    resultsTriggers = 'resultsTriggers',
    results = 'results',
    maps = 'maps',
    agreements = 'agreements',
    timers = 'timers-settings',
    timersRooms = 'timers-rooms',
    invitations = 'invitations',
    evaluators = 'evaluators',
    documents = 'documents',
    importance = 'importance',
    approval = 'approval',
    awaitingUsers = 'awaitingUsers',
    agrees = 'agrees',
    documentsSigns = 'documentsSigns',
    signatures = 'signatures',
    stages = 'stages',
    steps = 'steps',
    signUsers = 'signUsers',
    statementViews = 'statementViews',
    statementSegments = 'statementSegments',
    inAppNotifications = 'inAppNotifications',
    pushNotifications = 'pushNotifications',
    emailNotifications = 'emailNotifications',
    notificationSettings = 'notificationSettings',
    askedToBeNotified = 'askedToBeNotified',
    polarizationIndex = 'polarizationIndex',
    userDemographicEvaluations = 'userDemographicEvaluations',
    online = 'online',
    questionnaires = 'questionnaires',
    questionnaireQuestions = 'questionnaireQuestions',
    fairDivision = 'fairDivision',
    feedback = 'feedback',
    refinementSessions = 'refinementSessions',
    evidencePosts = 'evidencePosts',
    evidenceVotes = 'evidenceVotes',
    userEvaluations = 'userEvaluations',
    commentVerdicts = 'commentVerdicts',
    helperPoints = 'helperPoints',
    surveys = 'surveys',
    surveyProgress = 'surveyProgress',
    surveyAdmins = 'surveyAdmins',
    surveyAdminInvitations = 'surveyAdminInvitations',
    adminInvitations = 'adminInvitations',
    viewerLinks = 'viewerLinks',
    documentCollaborators = 'documentCollaborators',
    joinDelegateInvitations = 'joinDelegateInvitations',
    joinDelegates = 'joinDelegates',
    clusterEvaluationLinks = 'clusterEvaluationLinks',
    suggestions = 'suggestions',
    documentVersions = 'documentVersions',
    versionChanges = 'versionChanges',
    versioningSettings = 'versioningSettings',
    paragraphReplacementQueue = 'paragraphReplacementQueue',
    versionControlAudit = 'versionControlAudit',
    coherenceRecords = 'coherenceRecords',
    documentActionHistory = 'documentActionHistory',
    documentReports = 'documentReports',

    // Admin analytics
    adminStats = 'adminStats',
    appOpens = 'appOpens', // server-only: openings of Timer and QR per hour, nothing about who

    // Content moderation
    moderationLogs = 'moderationLogs',

    // Engagement system
    notificationQueue = 'notificationQueue',
    answerNoticeState = 'answerNoticeState', // server-only: per-answer baseline and counters for answer notices
    noticeCapSlots = 'noticeCapSlots', // server-only: deterministic slots enforcing notice caps
    creditLedger = 'creditLedger',
    userEngagement = 'userEngagement',
    engagementEvents = 'engagementEvents',
    creditRules = 'creditRules',

    // Research logging
    researchLogs = 'researchLogs',
    researchConsent = 'researchConsent',

    // Topic-cluster pipeline caches
    clusteringTaxonomies = 'clusteringTaxonomies',
    clusteringNormalizations = 'clusteringNormalizations',

    // Agora classroom deliberative game
    agoraTopicPackages = 'agoraTopicPackages',
    agoraSessions = 'agoraSessions',
    agoraParticipants = 'agoraParticipants',
    agoraScores = 'agoraScores',
    agoraHands = 'agoraHands',
    agoraSceneMaterials = 'agoraSceneMaterials',
    agoraMaterialChats = 'agoraMaterialChats',
    agoraRemovals = 'agoraRemovals',
    agoraValueAnswers = 'agoraValueAnswers',
    agoraCharacterReviews = 'agoraCharacterReviews',
    agoraSchools = 'agoraSchools',
    agoraClasses = 'agoraClasses',
    agoraClassMembers = 'agoraClassMembers',
    agoraStudentAggregates = 'agoraStudentAggregates',
    agoraClassAggregates = 'agoraClassAggregates',
    agoraStats = 'agoraStats',
    agoraTeacherAggregates = 'agoraTeacherAggregates',
    agoraTeacherUsage = 'agoraTeacherUsage',
    agoraIdentities = 'agoraIdentities',
    agoraTeacherMessages = 'agoraTeacherMessages',
    agoraTeacherPrompts = 'agoraTeacherPrompts',
    agoraTeacherBannedWords = 'agoraTeacherBannedWords',
    // The teachers' scenario library (tags, ratings, cached translations, approval markers)
    agoraLibraryTags = 'agoraLibraryTags',
    agoraScenarioRatings = 'agoraScenarioRatings',
    agoraScenarioPosts = 'agoraScenarioPosts',
    agoraLibraryReports = 'agoraLibraryReports',
    agoraScenarioTranslations = 'agoraScenarioTranslations',
    agoraApprovedTeachers = 'agoraApprovedTeachers',
    // Requests to become an Agora teacher / regional coordinator (server-written)
    agoraAccessRequests = 'agoraAccessRequests',
    // Pending email invitations for a school's teachers (server-written, sys-admin read)
    agoraTeacherInvites = 'agoraTeacherInvites',
    // Server-written markers: who may read a private scenario (players of a game built on it)
    agoraTopicReaders = 'agoraTopicReaders',
    // One-time codes a linked station redeems in another app (server only; doc id = sha256(code))
    appHandoffs = 'appHandoffs',

    // Israeli Odyssey pre-election civic-voice game
    odysseyGames = 'odysseyGames',
    odysseyJourneys = 'odysseyJourneys',
    // Letters to the developers, and the throttle counters that guard them.
    // Both are written only by odysseyFeedbackSubmit — server-only, see
    // firestore.rules. The feedback docs hold reply-to addresses players
    // volunteered, so no client may read them.
    odysseyFeedback = 'odysseyFeedback',
    odysseyRateLimits = 'odysseyRateLimits',

    // Feedback tab (submitAppFeedback). Server only: holds phone numbers and addresses.
    appFeedback = 'appFeedback',

    // WizCol Studio — consultant organizations (Cloud-Function-only writes)
    organizations = 'organizations',
    organizationMembers = 'organizationMembers',
    organizationInvitations = 'organizationInvitations',
    organizationActivities = 'organizationActivities',

    // Per-question participation funnel (server-maintained counters + markers)
    questionProgress = 'questionProgress',
    questionParticipation = 'questionParticipation',

    // WizCol Studio — "Start a question with AI" (Cloud-Function-only writes)
    studioPlanSessions = 'studioPlanSessions',
    scheduledActions = 'scheduledActions',
    studioProcesses = 'studioProcesses',
    studioRateLimits = 'studioRateLimits',

    odysseyDigestState = 'odysseyDigestState',

    // Tables (shared table assignment)
    tableAssignments = 'tableAssignments',
    tableAssignmentTopics = 'tableAssignmentTopics',
    tableAssignmentParticipants = 'tableAssignmentParticipants',
    tableAssignmentRuns = 'tableAssignmentRuns',
    tableAssignmentRoster = 'tableAssignmentRoster',
    tableAssignmentCounters = 'tableAssignmentCounters',
    tableAssignmentSeats = 'tableAssignmentSeats',

    // Sign Research Mode: score updates to run (server-only)
    researchModeJobs = 'researchModeJobs',
    // Sign Research Mode: who endorsed or rejected an argument (server-only)
    researchExaminations = 'researchExaminations',
    // Sign Research Mode: how close a paragraph is to a new text (server-only)
    researchReplacements = 'researchReplacements',
    // Sign Research Mode: how often a person wants email about a document (server-only)
    researchFollowers = 'researchFollowers',
    // Sign Research Mode: texts the AI drafts for a person to edit (server-only)
    researchDrafts = 'researchDrafts',
}
