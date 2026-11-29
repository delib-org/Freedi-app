import m from 'mithril';
import { DEFAULT_ROUTE, ROUTES } from '@/routes';
import { placeholderView } from '@/views/Placeholder';
import { HostAssignment } from '@/views/host/HostAssignment';
import { HostHome, LegacyHostRedirect } from '@/views/host/HostHome';
import { HostList } from '@/views/host/HostList';
import { HostParticipants } from '@/views/host/HostParticipants';
import { HostPreview } from '@/views/host/HostPreview';
import { HostNew } from '@/views/host/HostSetup';
import { ParticipantExplanation } from '@/views/participant/ParticipantExplanation';
import { ParticipantHome, LegacyTopicsRedirect } from '@/views/participant/ParticipantHome';
import { ParticipantMyTable } from '@/views/participant/ParticipantMyTable';
import { ParticipantName } from '@/views/participant/ParticipantName';
import { ParticipantPosition } from '@/views/participant/ParticipantPosition';
import { ParticipantPreferences } from '@/views/participant/ParticipantPreferences';
import { RoomScreen } from '@/views/room/RoomScreen';

/** Route params arrive as attrs; a screen declares the ones it reads, the router hands them over. */
function routeView<Attrs>(component: m.Component<Attrs>): m.Component {
	return component as unknown as m.Component;
}

/** The real screen of each route; a route without an entry shows the placeholder. */
const VIEWS: Record<string, m.Component> = {
	'/host': routeView(HostList),
	'/host/sessions/:id': routeView(HostHome),
	'/host/new': routeView(HostNew),
	'/host/sessions/:id/screen': routeView(RoomScreen),
	'/host/sessions/:id/topics': routeView(LegacyHostRedirect),
	'/host/sessions/:id/settings': routeView(LegacyHostRedirect),
	'/host/sessions/:id/participants': routeView(HostParticipants),
	'/host/sessions/:id/preview': routeView(HostPreview),
	'/host/sessions/:id/assignment': routeView(HostAssignment),
	'/sessions/:id': routeView(ParticipantHome),
	'/sessions/:id/name': routeView(ParticipantName),
	'/sessions/:id/explanation': routeView(ParticipantExplanation),
	'/sessions/:id/preferences': routeView(ParticipantPreferences),
	'/sessions/:id/position': routeView(ParticipantPosition),
	'/sessions/:id/topics': routeView(LegacyTopicsRedirect),
	'/sessions/:id/topics/:topicId': routeView(LegacyTopicsRedirect),
	'/sessions/:id/my-table': routeView(ParticipantMyTable),
};

/** Mithril route table: every route in ROUTES resolves to its view. */
export function buildRouteTable(): Record<string, m.Component> {
	const table: Record<string, m.Component> = {};

	for (const route of ROUTES) {
		table[route.path] = VIEWS[route.path] ?? placeholderView(route);
	}

	return table;
}

/** Mount the router on `root`; a path no screen owns falls back to the host list. */
export function mountRouter(root: HTMLElement): void {
	m.route.prefix = '';
	m.route(root, DEFAULT_ROUTE, buildRouteTable());
}
