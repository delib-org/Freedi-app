import { httpsCallable } from 'firebase/functions';
import type { Functions } from 'firebase/functions';
import type {
	TablesCancelRegistrationRequest,
	TablesCancelRegistrationResponse,
	TablesComputePreviewRequest,
	TablesComputePreviewResponse,
	TablesCreateSessionRequest,
	TablesCreateSessionResponse,
	TablesDeleteSessionRequest,
	TablesDeleteSessionResponse,
	TablesFixDetailsRequest,
	TablesFixDetailsResponse,
	TablesOpenArrivalRequest,
	TablesOpenArrivalResponse,
	TablesArriveRequest,
	TablesArriveResponse,
	TablesMarkArrivalRequest,
	TablesMarkArrivalResponse,
	TablesMarkLeadRequest,
	TablesMarkLeadResponse,
	TablesJoinTableRequest,
	TablesJoinTableResponse,
	TablesPublishRunRequest,
	TablesPublishRunResponse,
	TablesRegisterRequest,
	TablesRegisterResponse,
	TablesRemoveParticipantRequest,
	TablesRemoveParticipantResponse,
	TablesRemoveParticipantsRequest,
	TablesRemoveParticipantsResponse,
	TablesSavePreferencesRequest,
	TablesSavePreferencesResponse,
	TablesSaveSettingsRequest,
	TablesSaveSettingsResponse,
	TablesSaveTopicsRequest,
	TablesSaveTopicsResponse,
	TablesChoicesRequest,
	TablesChoicesResponse,
	TablesSeatLinkRequest,
	TablesSeatLinkResponse,
	TablesSetStatusRequest,
	TablesSetStatusResponse,
} from '@freedi/shared-types';

/** Callable names, exactly as deployed (region me-west1, App Check). */
export const TABLES_CALLABLES = {
	createSession: 'tablesCreateSession',
	saveTopics: 'tablesSaveTopics',
	saveSettings: 'tablesSaveSettings',
	setStatus: 'tablesSetStatus',
	register: 'tablesRegister',
	savePreferences: 'tablesSavePreferences',
	joinTable: 'tablesJoinTable',
	computePreview: 'tablesComputePreview',
	publishRun: 'tablesPublishRun',
	cancelRegistration: 'tablesCancelRegistration',
	removeParticipant: 'tablesRemoveParticipant',
	removeParticipants: 'tablesRemoveParticipants',
	fixDetails: 'tablesFixDetails',
	deleteSession: 'tablesDeleteSession',
	seatLink: 'tablesSeatLink',
	choices: 'tablesChoices',
	markLead: 'tablesMarkLead',
	openArrival: 'tablesOpenArrival',
	arrive: 'tablesArrive',
	markArrival: 'tablesMarkArrival',
} as const;

export interface TablesClient {
	createSession(request: TablesCreateSessionRequest): Promise<TablesCreateSessionResponse>;
	saveTopics(request: TablesSaveTopicsRequest): Promise<TablesSaveTopicsResponse>;
	saveSettings(request: TablesSaveSettingsRequest): Promise<TablesSaveSettingsResponse>;
	setStatus(request: TablesSetStatusRequest): Promise<TablesSetStatusResponse>;
	register(request: TablesRegisterRequest): Promise<TablesRegisterResponse>;
	savePreferences(request: TablesSavePreferencesRequest): Promise<TablesSavePreferencesResponse>;
	joinTable(request: TablesJoinTableRequest): Promise<TablesJoinTableResponse>;
	computePreview(request: TablesComputePreviewRequest): Promise<TablesComputePreviewResponse>;
	publishRun(request: TablesPublishRunRequest): Promise<TablesPublishRunResponse>;
	cancelRegistration(
		request: TablesCancelRegistrationRequest,
	): Promise<TablesCancelRegistrationResponse>;
	removeParticipant(
		request: TablesRemoveParticipantRequest,
	): Promise<TablesRemoveParticipantResponse>;
	removeParticipants(
		request: TablesRemoveParticipantsRequest,
	): Promise<TablesRemoveParticipantsResponse>;
	fixDetails(request: TablesFixDetailsRequest): Promise<TablesFixDetailsResponse>;
	deleteSession(request: TablesDeleteSessionRequest): Promise<TablesDeleteSessionResponse>;
	seatLink(request: TablesSeatLinkRequest): Promise<TablesSeatLinkResponse>;
	choices(request: TablesChoicesRequest): Promise<TablesChoicesResponse>;
	markLead(request: TablesMarkLeadRequest): Promise<TablesMarkLeadResponse>;
	openArrival(request: TablesOpenArrivalRequest): Promise<TablesOpenArrivalResponse>;
	arrive(request: TablesArriveRequest): Promise<TablesArriveResponse>;
	markArrival(request: TablesMarkArrivalRequest): Promise<TablesMarkArrivalResponse>;
}

/**
 * Typed wrappers over the Tables callables. Pass a `Functions` instance
 * already pinned to me-west1 (`getFunctions(app, 'me-west1')`); errors are
 * rethrown untouched so the caller's UI decides how to show them.
 */
export function createTablesClient(functions: Functions): TablesClient {
	async function call<Req, Res>(name: string, request: Req): Promise<Res> {
		const result = await httpsCallable<Req, Res>(functions, name)(request);

		return result.data;
	}

	return {
		createSession: (request) => call(TABLES_CALLABLES.createSession, request),
		saveTopics: (request) => call(TABLES_CALLABLES.saveTopics, request),
		saveSettings: (request) => call(TABLES_CALLABLES.saveSettings, request),
		setStatus: (request) => call(TABLES_CALLABLES.setStatus, request),
		register: (request) => call(TABLES_CALLABLES.register, request),
		savePreferences: (request) => call(TABLES_CALLABLES.savePreferences, request),
		joinTable: (request) => call(TABLES_CALLABLES.joinTable, request),
		computePreview: (request) => call(TABLES_CALLABLES.computePreview, request),
		publishRun: (request) => call(TABLES_CALLABLES.publishRun, request),
		cancelRegistration: (request) => call(TABLES_CALLABLES.cancelRegistration, request),
		removeParticipant: (request) => call(TABLES_CALLABLES.removeParticipant, request),
		removeParticipants: (request) => call(TABLES_CALLABLES.removeParticipants, request),
		fixDetails: (request) => call(TABLES_CALLABLES.fixDetails, request),
		deleteSession: (request) => call(TABLES_CALLABLES.deleteSession, request),
		seatLink: (request) => call(TABLES_CALLABLES.seatLink, request),
		choices: (request) => call(TABLES_CALLABLES.choices, request),
		markLead: (request) => call(TABLES_CALLABLES.markLead, request),
		openArrival: (request) => call(TABLES_CALLABLES.openArrival, request),
		arrive: (request) => call(TABLES_CALLABLES.arrive, request),
		markArrival: (request) => call(TABLES_CALLABLES.markArrival, request),
	};
}
