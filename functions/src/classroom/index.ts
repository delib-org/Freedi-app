/**
 * join-class (hybrid classroom lesson) engine — lane C1.
 *
 * Callables (region me-west1, signed-in only), contracts in
 * @freedi/shared-types (models/classroom/classroomCallables.ts).
 * functions/src/index.ts re-exports everything here with
 * `export * from './classroom'`.
 *
 * The auto +1 on options written at a table is not a separate trigger: it
 * runs inside the consolidated `onStatementCreated` (see autoEvaluations.ts).
 */
export { classAssignTables } from './fn_classAssignTables';
export { classMoveStudent } from './fn_classMoveStudent';
export { classAddNoDevice } from './fn_classAddNoDevice';
export { classRequestRename } from './fn_classRequestRename';
export { classSaveName } from './fn_classSaveName';
export { classTableStep } from './fn_classTableStep';
export { classAllTablesTo } from './fn_classAllTablesTo';
export { classFreezeBallot, classCloseBallot, classPauseBallot } from './fn_classBallot';
export { classResetTurns } from './fn_classResetTurns';
export { classEnterTableTalk } from './fn_classEnterTableTalk';
export { classResetVote } from './fn_classResetVote';
export { classSupportBySide } from './fn_classSupportBySide';
export { classSetItemHidden } from './fn_classSetItemHidden';
export { classPostReply } from './fn_classPostReply';
export { classPostProposal } from './fn_classPostProposal';
export { classEditProposal } from './fn_classEditProposal';
export { classCastVoteFor } from './fn_classCastVoteFor';
export { classSetLessonStatus } from './fn_classSetLessonStatus';
export { classSetLessonRemoved } from './fn_classSetLessonRemoved';
export { classPlanCover } from './fn_classPlanCover';
export { classPlanLibrary } from './fn_classPlanLibrary';
export { classDeleteRemoved } from './fn_classDeleteRemoved';
export { classCloneLesson } from './fn_classCloneLesson';
export { classStartLesson } from './fn_classStartLesson';
export { classResolveCode } from './fn_classResolveCode';
export { classSnapshotGame } from './fn_classSnapshotGame';
// Tables-Class bridge (IA tables-class-bridge): a lesson that seats a Tables registration.
export {
	classConnectRegistration,
	classDisconnectRegistration,
} from './registration/fn_classRegistrationConnection';
export { classCopySeating } from './registration/fn_classCopySeating';
export { classCloseRegistration } from './registration/fn_classCloseRegistration';
export { classSeatByCode } from './registration/fn_classSeatByCode';
export { classArriveByName } from './registration/fn_classArriveByName';
export { classResolveSeatClaim } from './registration/fn_classResolveSeatClaim';
export { classRegistrationSupport } from './registration/fn_classRegistrationSupport';
// The needs game: a class on a server-owned clock (docs/architecture/join-class-needs-game-architecture.md).
export { classNeedsTeacher } from './needs/fn_classNeedsTeacher';
export { classNeedsStudent } from './needs/fn_classNeedsStudent';
export { classNeedsStage } from './needs/fn_classNeedsStage';
export { classNeedsSweep } from './needs/fn_classNeedsSweep';
