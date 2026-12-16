import {
	CSSProperties,
	DragEvent,
	FC,
	Fragment,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import { arrayRemove, arrayUnion, updateDoc } from 'firebase/firestore';
import { ResultsBy, type Results, type Statement } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { useAuthentication } from '@/controllers/hooks/useAuthentication';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { isAdmin as isAdminRole } from '@/controllers/general/helpers';
import { setStatement, statementSubscriptionSelector } from '@/redux/statements/statementsSlice';
import { store } from '@/redux/store';
import { createMindMapChild, updateMindMapNodeText } from '../mapHelpers/mindMapStatements';
import { saveStatementToDB } from '@/controllers/db/statements/setStatements';
import { deleteStatementFromDB } from '@/controllers/db/statements/deleteStatements';
import { listenToEvaluations } from '@/controllers/db/evaluation/getEvaluation';
import {
	createEmptyCluster,
	setGroupOverride,
	ungroupCluster,
	STANDALONE_OVERRIDE,
} from '@/controllers/db/statements/condensationCuration';
import { createStatementRef, getCurrentTimestamp } from '@/utils/firebaseUtils';
import { logError } from '@/utils/errorHandling';
import { TIME } from '@/constants/common';
import { computeOtherIdeas, OTHER_IDEAS_ID } from '@/helpers/otherIdeas';
import {
	CLUSTER_PALETTE,
	UNGROUPED_PALETTE,
	assignClusterColors,
	withFrame,
	type ClusterColor,
} from '../mapHelpers/clusterColors';
import { usePanZoom } from '../hooks/usePanZoom';
import PanZoomControls from '../components/PanZoomControls';
import ClusterCard, { detectTextDir } from './ClusterCard';
import NoteFocusOverlay from './NoteFocusOverlay';
import ClusterStack from './ClusterStack';
import stackStyles from './ClusterStack.module.scss';
import type { LocalMapFilter } from './mapLocalFilter';
import { passesMapFilter, resolveMapFilter, selectTopAnswerIds } from './mapFilter';
import {
	applyDetailLevel,
	buildMembershipMap,
	countsFor,
	isRatable,
	type DetailResults,
	type MinePath,
	type NodeCounts,
} from '../mapHelpers/detailLevel';
import type { MapDetailState } from '../mapHelpers/useMapDetailLevel';
import styles from './ClusterBoard.module.scss';
import { useQuestionScoreAccess } from '../../questionScreen/useAnswerScoreGate';
import { areResultsOffForEveryone } from '../../questionScreen/resultsLogic';

interface Props {
	/** Results tree from useMindMap: top = subject, sub = clusters, cluster.sub = members. */
	results: Results;
	/**
	 * Per-viewer local filter override (localStorage-backed, owned by ClusterMap).
	 * When set it takes precedence over the shared statementSettings.map filter, so
	 * a viewer's — or an admin's "only me" — filter affects only their own view.
	 */
	localFilter?: LocalMapFilter | null;
	/** The shared altitude (themes / ideas / everything) + hand-expanded nodes. */
	detail: MapDetailState;
	/** Where the viewer's own statements sit in the tree (for markers). */
	mine?: MinePath | null;
	/** A note to ring and centre on (set by "My ideas"); token forces a re-centre. */
	highlightId?: string | null;
	highlightToken?: number;
}

// Card + layout geometry (px).
const CARD = 120;
const GAP = 12;
const COLS = 3;
const HUB = 120;
// A cluster is a frame: a bordered panel with its title pill straddling the top
// edge and its notes in a grid inside. These size the frame around the grid.
const FRAME_PAD = 12;
// Height the header adds to the frame's footprint: the pill (a two-line title
// plus its "made from N responses" line, ~60px) straddling the top border, plus
// its gap to the grid. Overestimating only spaces frames a little further apart.
const FRAME_HEADER = 72;
// Breathing room kept between neighbouring frames.
const FRAME_MARGIN = 24;
// A folded cluster is just its pill; this is the pill's footprint for spacing.
const PILL_W = 180;
const PILL_H = 60;
// Frames start this far from the hub centre — clear of the hub and of the
// "+ Add cluster" button hanging under it.
const FRAME_BASE_RADIUS = HUB / 2 + 64;
// Sources fanned out under a merged idea are drawn at this scale (see
// --cluster-source-scale) inside a full-width tray row.
const SOURCE_SCALE = 0.85;
const SOURCE = Math.round(CARD * SOURCE_SCALE);
const SOURCE_GAP = 10;
// Tray chrome: padding (14 + 10) + margin-top (4) + border (3) + label row (24).
const TRAY_PAD_Y = 55;
// A stack's sheets peek out below the card (2 × --cluster-stack-offset).
const STACK_EXTRA = 8;

const OTHER_IDEAS_COLOR: ClusterColor = withFrame(UNGROUPED_PALETTE);

/** Every distinct statement in a results tree, root excluded. */
function flattenStatements(results: Results): Statement[] {
	const byId = new Map<string, Statement>();
	const walk = (node: Results): void => {
		for (const child of node.sub) {
			byId.set(child.top.statementId, child.top);
			walk(child);
		}
	};
	walk(results);

	return [...byId.values()];
}
const DRAG_MIME = 'application/x-freedi-statement-id';

// Default map typography (rem). Admins override these per question via
// statementSettings.map; the SCSS reads them as CSS custom properties so the
// defaults here and the SCSS fallbacks stay in lock-step.
const MAP_FONT_CARD_DEFAULT = 0.9; // sticky-note text
const MAP_FONT_CLUSTER_DEFAULT = 1; // cluster pill + hub title
// Sensible bounds so a stray setting can't make the board unreadable.
const MAP_FONT_MIN = 0.6;
const MAP_FONT_MAX = 2.2;

// A freshly-added option starts at 0 consensus/evaluation, so an active filter
// would hide it the instant it's created — including the card the add-flow just
// dropped into edit mode. We keep the author's new options visible for this long,
// then ask whether to keep showing them or let the filter hide them.
const KEEP_VISIBLE_GRACE_MS = 2 * TIME.MINUTE;

function clampFont(value: number | undefined, fallback: number): number {
	if (typeof value !== 'number' || Number.isNaN(value)) return fallback;

	return Math.min(MAP_FONT_MAX, Math.max(MAP_FONT_MIN, value));
}

/**
 * A normalized cluster ready to render. Clusters and their members all live
 * FLAT under the question; membership is the cluster's `integratedOptions[]`
 * (resolved into `members` by resultsByParentId), so notes stay visible in the
 * main app's option list. The synthetic "Other ideas" group holds options not in
 * any cluster.
 */
interface BoardCluster {
	id: string;
	label: string;
	color: ClusterColor;
	/** Members to draw — empty while the container is folded at this detail level. */
	members: DetailResults[];
	/** What the container holds, folded or not — for its count pill. */
	counts: NodeCounts;
	/** Folded at the current detail level (members hidden behind the count). */
	collapsed: boolean;
	/** The container itself is a merged idea (its members are the originals). */
	isSynth: boolean;
	/** The cluster statement (isCluster option) — null for the synthetic "Other ideas" group. */
	clusterStatement: Statement | null;
	/**
	 * Member count BEFORE the map filter hides any — so the "made from N
	 * responses" provenance line reflects how the cluster was formed, not how
	 * many members happen to pass the current filter.
	 */
	sourceCount: number;
}

interface PlacedCluster extends BoardCluster {
	/** Centre of the cluster's frame, relative to the hub. */
	frame: { x: number; y: number };
	cols: number;
	/** Half of the frame's diagonal — used to size the canvas. */
	half: number;
}

/**
 * Custom radial cluster board: a central "Subject" hub with colored cluster
 * pills around it, each cluster's member statements packed as a grid of
 * sticky-note cards. Clusters are isCluster options under the question and
 * notes are options under the question — the same model as the app's grouped
 * suggestions — so everything stays consistent with the main app. Admins manage
 * every card; authors manage their own; anyone with access can add and
 * evaluate. Real-time updates flow in via ClusterMap's mind-map listener.
 */
const ClusterBoard: FC<Props> = ({
	results,
	localFilter,
	detail,
	mine,
	highlightId,
	highlightToken,
}) => {
	const { t } = useTranslation();
	const { user, creator } = useAuthentication();
	const subject = results.top;
	const { level, expandedIds, foldedIds, toggleExpanded, allowExpand } = detail;
	// The tree folded to the viewer's altitude; the board reads `collapsed` off
	// each node instead of pruning, so folded containers still know their counts.
	const leveled = useMemo(
		() => applyDetailLevel(results, level, expandedIds, foldedIds),
		[results, level, expandedIds, foldedIds],
	);
	const children = leveled.sub;
	const membership = useMemo(() => buildMembershipMap(results), [results]);

	const subscription = useAppSelector(
		statementSubscriptionSelector(subject.topParentId ?? subject.statementId),
	);
	// The board owner (subject creator) is always an admin of the board, even
	// before their subscription role loads — mirrors StatementTopNav.
	const isAdmin = isAdminRole(subscription?.role) || (!!user && subject.creatorId === user.uid);
	const { facts } = useQuestionScoreAccess(subject);
	const scoreViewer = { ...facts, isHost: facts.isHost || isAdmin };
	// How participants rate options on this board — inherited from the question
	// so the sticky notes match every other surface (reactions vs agree/disagree).
	const ratingMode = subject.statementSettings?.ratingMode;
	const canContribute = !!user;

	// Admin-controlled map display (font sizes, provenance).
	const mapSettings = subject.statementSettings?.map;
	const showProvenance = mapSettings?.showProvenance ?? true;

	// Answer filter. Hides notes below a score, or outside the question's N top
	// answers; clusters left with no visible members drop off the board. The
	// shared filter is persisted on the question (everyone sees it); a per-viewer
	// `localFilter` (this user's own, or an admin's "only me") overrides it for
	// this device only. With results off the filter rests: which notes clear a
	// score is itself a result. See mapFilter.ts.
	const resolvedFilter = resolveMapFilter(localFilter, mapSettings);
	const filterMetric = areResultsOffForEveryone(facts) ? 'none' : resolvedFilter.choice;
	const { minConsensus, minAverageEvaluation, topAnswersLimit } = resolvedFilter;
	const resultsBy = subject.resultsSettings?.resultsBy ?? ResultsBy.consensus;
	const topAnswerIds = useMemo(
		() =>
			filterMetric === 'top'
				? selectTopAnswerIds(flattenStatements(results), resultsBy, topAnswersLimit)
				: null,
		[filterMetric, results, resultsBy, topAnswersLimit],
	);

	// Options this user just added that are kept visible past an active filter for
	// a grace period (see KEEP_VISIBLE_GRACE_MS) — session-only and local to this
	// user, so the shared, persisted filter view everyone else sees is untouched.
	// `filterPrompts` queues the "keep visible or hide?" question raised once an
	// exempt option's grace period ends while it's still below the threshold.
	const [exemptIds, setExemptIds] = useState<Set<string>>(() => new Set());
	const [filterPrompts, setFilterPrompts] = useState<{ id: string; text: string }[]>([]);
	const graceTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
	const membersByIdRef = useRef<Map<string, Statement>>(new Map());

	// The filter exactly as configured (ignores the local exemption) — used when a
	// grace period ends to check whether the option now clears the filter on its own.
	const passesRawFilter = useCallback(
		(statement: Statement): boolean =>
			passesMapFilter(
				statement,
				{ choice: filterMetric, minConsensus, minAverageEvaluation },
				topAnswerIds,
			),
		[filterMetric, minConsensus, minAverageEvaluation, topAnswerIds],
	);
	const passesRawFilterRef = useRef(passesRawFilter);
	passesRawFilterRef.current = passesRawFilter;

	const passesFilter = useCallback(
		(statement: Statement): boolean =>
			exemptIds.has(statement.statementId) || passesRawFilter(statement),
		[exemptIds, passesRawFilter],
	);
	// Drive the SCSS typography off CSS custom properties so admin font sizes
	// apply live to every card/pill/hub without re-styling each node inline.
	const boardFontVars = useMemo<CSSProperties>(
		() =>
			({
				'--map-card-font': `${clampFont(mapSettings?.cardFontRem, MAP_FONT_CARD_DEFAULT)}rem`,
				'--map-cluster-font': `${clampFont(
					mapSettings?.clusterFontRem,
					MAP_FONT_CLUSTER_DEFAULT,
				)}rem`,
			}) as CSSProperties,
		[mapSettings?.cardFontRem, mapSettings?.clusterFontRem],
	);

	const [editingId, setEditingId] = useState<string | null>(null);
	const [colorPickerId, setColorPickerId] = useState<string | null>(null);
	// Hovering (or tapping, on touch) a cluster's title fades the other frames
	// and thickens its hub connector so one cluster can be isolated by eye.
	const [focusedId, setFocusedId] = useState<string | null>(null);
	// A pressed cluster title opens the same focus box as a note: the full
	// title, readable from afar, and (with rights) the place to edit it.
	const [pillFocus, setPillFocus] = useState<{ id: string; rect: DOMRect } | null>(null);

	useEffect(() => {
		if (focusedId === null) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') setFocusedId(null);
		};
		window.addEventListener('keydown', onKey);

		return () => window.removeEventListener('keydown', onKey);
	}, [focusedId]);

	const [busy, setBusy] = useState(false);
	const canvasRef = useRef<HTMLDivElement>(null);
	const prevRectsRef = useRef<Map<string, { x: number; y: number; cluster: string }>>(new Map());

	const canManage = useCallback(
		(statement: Statement) => isAdmin || (!!user && statement.creatorId === user.uid),
		[isAdmin, user],
	);

	// Split the question's children into containers (themes and top-level merged
	// ideas → a pill + grid each) and loose originals (the "Other ideas" block).
	// resultsByParentId already nested each cluster's members under it via
	// integratedOptions; applyDetailLevel folded whatever the altitude hides.
	const boardClusters = useMemo(() => {
		const containers: BoardCluster[] = [];
		const loose: DetailResults[] = [];
		// Other ideas only exists beside a theme. A top-level merged idea no
		// theme holds is one of its atoms (the shared rule decides which).
		const hasTheme = children.some((child) => child.kind === 'topic' && !child.top.hide);
		const otherAtomIds = hasTheme
			? new Set(computeOtherIdeas(flattenStatements(results)).otherAtoms.map((s) => s.statementId))
			: new Set<string>();

		children.forEach((child) => {
			if (child.kind === 'synth' && otherAtomIds.has(child.top.statementId)) {
				if (passesFilter(child.top)) loose.push(child);
			} else if (child.kind !== 'raw') {
				const allMembers = child.sub;
				const visibleMembers = allMembers.filter((member) => passesFilter(member.top));
				// Drop a cluster only when the filter hid ALL of its members. A
				// genuinely empty cluster (e.g. one just created via "Add cluster",
				// or awaiting its first note) must still render so it can be filled.
				if (allMembers.length > 0 && visibleMembers.length === 0) return;
				containers.push({
					id: child.top.statementId,
					label: child.top.statement,
					color: OTHER_IDEAS_COLOR, // assigned below, once all clusters are known
					members: child.collapsed ? [] : visibleMembers,
					counts: countsFor(child),
					collapsed: child.collapsed,
					isSynth: child.kind === 'synth',
					clusterStatement: child.top,
					sourceCount: allMembers.length,
				});
			} else if (passesFilter(child.top)) {
				loose.push(child);
			}
		});

		// Other ideas fold with the themes: at "themes" they are a count. With no
		// theme on the board the group has no heading — its cards just sit there.
		if (loose.length > 0) {
			// With no theme there is nothing to fold into: show the cards.
			const collapsed = hasTheme && level === 'themes';
			containers.push({
				id: OTHER_IDEAS_ID,
				label: hasTheme ? t('Other ideas') : '',
				color: OTHER_IDEAS_COLOR,
				members: collapsed ? [] : loose,
				counts: countsFor({ top: subject, sub: loose }),
				collapsed,
				isSynth: false,
				clusterStatement: null,
				sourceCount: loose.length,
			});
		}

		// Colour the real clusters together so no two share a palette slot while
		// slots remain; "Other ideas" keeps its own grey outside the palette.
		const colors = assignClusterColors(
			containers
				.filter((c) => c.clusterStatement)
				.map((c) => ({ id: c.id, color: c.clusterStatement?.color })),
		);

		return containers.map((c) => {
			const color = colors.get(c.id);

			return color ? { ...c, color } : c;
		});
	}, [children, results, subject, t, level, passesFilter]);

	// Drop the focus if that cluster leaves the board (deleted, filtered out).
	useEffect(() => {
		if (focusedId !== null && !boardClusters.some((c) => c.id === focusedId)) {
			setFocusedId(null);
		}
	}, [focusedId, boardClusters]);

	// A merged idea inside a container fans its originals out in a tray that
	// takes the next full-width grid row. The grid's height therefore depends on
	// which stacks are open — this walks the auto-placement to measure it.
	const isOpenStack = useCallback(
		(member: DetailResults) =>
			member.kind === 'synth' && !member.singleSource && !member.collapsed && member.sub.length > 0,
		[],
	);

	// Place clusters on a ring around the hub. Each cluster is one FRAME (title
	// pill + note grid) that sits at a radius set by its own size, so small/empty
	// clusters stay close instead of being flung out to match the biggest one.
	// Only neighbours that would actually overlap get pushed apart, using their
	// real sizes (law of cosines on their frame centres).
	const layout = useMemo(() => {
		const n = Math.max(boardClusters.length, 1);
		const angleStep = (2 * Math.PI) / n;

		const blocks = boardClusters.map((cluster) => {
			// A folded cluster is just its pill.
			if (cluster.collapsed) {
				return { cols: 1, w: PILL_W, h: PILL_H, half: Math.hypot(PILL_W, PILL_H) / 2 };
			}
			const canAdd = canContribute && !cluster.isSynth;
			const memberCount = cluster.members.length + (canAdd ? 1 : 0);
			const cols = Math.max(1, Math.min(COLS, memberCount || 1));
			const gridW = cols * CARD + (cols - 1) * GAP;
			const perTrayRow = Math.max(1, Math.floor((gridW + SOURCE_GAP) / (SOURCE + SOURCE_GAP)));

			// Walk the grid's auto-placement: cards fill a row; an open stack's
			// tray spans the full width on the row after it.
			let gridH = 0;
			let col = 0;
			let rowOpen = false;
			let rowHasStack = false;
			const closeRow = () => {
				if (!rowOpen) return;
				gridH += (gridH > 0 ? GAP : 0) + CARD + (rowHasStack ? STACK_EXTRA : 0);
				rowOpen = false;
				rowHasStack = false;
				col = 0;
			};
			const slots: (DetailResults | null)[] = [...cluster.members, ...(canAdd ? [null] : [])];
			for (const slot of slots) {
				if (col === cols) closeRow();
				col += 1;
				rowOpen = true;
				if (slot && slot.kind === 'synth' && !slot.singleSource) rowHasStack = true;
				if (slot && isOpenStack(slot)) {
					closeRow();
					const trayRows = Math.ceil(slot.sub.length / perTrayRow);
					gridH += GAP + TRAY_PAD_Y + trayRows * SOURCE + (trayRows - 1) * SOURCE_GAP;
				}
			}
			closeRow();

			// The frame wraps the grid (or at least the pill, when the grid is empty).
			const w = Math.max(gridW, PILL_W) + 2 * FRAME_PAD;
			const h = gridH + FRAME_HEADER + 2 * FRAME_PAD;

			// Bounding-circle radius of the frame, for collision checks.
			return { cols, w, h, half: Math.hypot(w, h) / 2 };
		});

		const angles = boardClusters.map((_, i) => -Math.PI / 2 + i * angleStep);

		// Start each frame just past the hub. The frame is axis-aligned, so how far
		// it juts back toward the hub depends on its angle: |w/2·cosθ| + |h/2·sinθ|.
		// Using that (instead of the diagonal) keeps short/wide clusters close.
		const radii = blocks.map((b, i) => {
			const a = angles[i];
			const radialReach = Math.abs((b.w / 2) * Math.cos(a)) + Math.abs((b.h / 2) * Math.sin(a));

			return FRAME_BASE_RADIUS + radialReach;
		});

		// Tangential (sideways-along-the-ring) extent of each axis-aligned frame at
		// its angle — this is the room a neighbour actually needs, far less than the
		// frame's bounding circle, so we don't over-space radially-placed frames.
		const tang = blocks.map((b, i) => {
			const a = angles[i];

			return Math.abs((b.w / 2) * Math.sin(a)) + Math.abs((b.h / 2) * Math.cos(a));
		});

		// Push apart only neighbouring frames that genuinely overlap.
		if (n > 1) {
			const cos = Math.cos(angleStep);
			for (let pass = 0; pass < 6; pass++) {
				for (let i = 0; i < n; i++) {
					const j = (i + 1) % n;
					const needed = tang[i] + tang[j] + FRAME_MARGIN;
					const d = Math.sqrt(radii[i] ** 2 + radii[j] ** 2 - 2 * radii[i] * radii[j] * cos);
					if (d < needed) {
						const bump = (needed - d) / 2 + 1;
						radii[i] += bump;
						radii[j] += bump;
					}
				}
			}

			// Safety net over EVERY pair on their real axis-aligned boxes: a tall
			// frame can still reach past a small neighbour into the one beyond it.
			// Moving both outward along their rays widens the chord between them.
			for (let pass = 0; pass < 12; pass++) {
				let moved = false;
				for (let i = 0; i < n; i++) {
					for (let j = i + 1; j < n; j++) {
						const dx = Math.abs(Math.cos(angles[i]) * radii[i] - Math.cos(angles[j]) * radii[j]);
						const dy = Math.abs(Math.sin(angles[i]) * radii[i] - Math.sin(angles[j]) * radii[j]);
						const ox = (blocks[i].w + blocks[j].w) / 2 + FRAME_MARGIN - dx;
						const oy = (blocks[i].h + blocks[j].h) / 2 + FRAME_MARGIN - dy;
						if (ox <= 0 || oy <= 0) continue;
						// The chord grows by 2·sin(Δθ/2) per unit of radius on both sides.
						const spread = Math.max(Math.sin(Math.abs(angles[i] - angles[j]) / 2), 0.05);
						const bump = Math.min(ox, oy) / (4 * spread) + 1;
						radii[i] += bump;
						radii[j] += bump;
						moved = true;
					}
				}
				if (!moved) break;
			}
		}

		return boardClusters.map((cluster, i): PlacedCluster => {
			const angle = angles[i];

			return {
				...cluster,
				frame: { x: Math.cos(angle) * radii[i], y: Math.sin(angle) * radii[i] },
				cols: blocks[i].cols,
				half: blocks[i].half,
			};
		});
	}, [boardClusters, canContribute, isOpenStack]);

	// Canvas big enough to hold the outermost frames; hub is centered.
	const reach = useMemo(() => {
		let max = FRAME_BASE_RADIUS + 240;
		for (const l of layout) {
			max = Math.max(max, Math.hypot(l.frame.x, l.frame.y) + l.half + 60);
		}

		return max;
	}, [layout]);

	const size = reach * 2;
	const cx = reach;
	const cy = reach;

	// Pan & zoom navigation: wheel/pinch to zoom, drag (or Space+drag) to pan,
	// buttons to zoom and fit the whole board into view.
	const {
		viewportRef,
		transform,
		scaleRef,
		spaceHeld,
		isPanning,
		zoomIn,
		zoomOut,
		fit,
		centerOn,
		onPointerDown,
	} = usePanZoom({ contentWidth: size, contentHeight: size });

	// memberId → the cluster statement it currently belongs to (for moves). An
	// original inside an open merged idea belongs to that merged idea.
	const sourceClusterByMember = useMemo(() => {
		const map = new Map<string, Statement>();
		for (const cluster of boardClusters) {
			for (const member of cluster.members) {
				if (cluster.clusterStatement) map.set(member.top.statementId, cluster.clusterStatement);
				if (isOpenStack(member)) {
					for (const source of member.sub) map.set(source.top.statementId, member.top);
				}
			}
		}

		return map;
	}, [boardClusters, isOpenStack]);

	const membersById = useMemo(() => {
		const map = new Map<string, Statement>();
		for (const cluster of boardClusters) {
			for (const member of cluster.members) {
				map.set(member.top.statementId, member.top);
				if (isOpenStack(member)) {
					for (const source of member.sub) map.set(source.top.statementId, source.top);
				}
			}
		}

		return map;
	}, [boardClusters, isOpenStack]);
	// Keep the grace-timer callback reading the latest member statements (fresh
	// consensus/evaluation) without re-arming the timer on every board update.
	membersByIdRef.current = membersById;

	// Drop targets: every container, plus each open merged idea (its tray).
	const clusterById = useMemo(() => {
		const map = new Map<string, Statement | null>();
		for (const cluster of boardClusters) {
			map.set(cluster.id, cluster.clusterStatement);
			for (const member of cluster.members) {
				if (isOpenStack(member)) map.set(member.top.statementId, member.top);
			}
		}

		return map;
	}, [boardClusters, isOpenStack]);

	// "My ideas": bring the located note to the centre and ring it briefly.
	const [ringedId, setRingedId] = useState<string | null>(null);
	useEffect(() => {
		if (!highlightToken || !highlightId) return;
		const canvas = canvasRef.current;
		const el = canvas?.querySelector<HTMLElement>(`[data-flip-id="${highlightId}"]`);
		if (!canvas || !el) return;
		const canvasRect = canvas.getBoundingClientRect();
		const rect = el.getBoundingClientRect();
		const zoom = scaleRef.current || 1;
		centerOn(
			(rect.left - canvasRect.left + rect.width / 2) / zoom,
			(rect.top - canvasRect.top + rect.height / 2) / zoom,
		);
		setRingedId(highlightId);
		const timer = setTimeout(() => setRingedId(null), 2500);

		return () => clearTimeout(timer);
		// `layout` is a dependency so a locate that had to expand the path first
		// re-runs once the expanded tray has been drawn.
	}, [highlightToken, highlightId, layout, centerOn, scaleRef]);

	// Keep a freshly-added option visible past an active filter, then — once the
	// grace period ends — either stop exempting it silently (it has since cleared
	// the filter, or was deleted) or ask the author whether to keep showing it.
	const keepVisibleDuringGrace = useCallback((statementId: string) => {
		setExemptIds((prev) => {
			if (prev.has(statementId)) return prev;
			const next = new Set(prev);
			next.add(statementId);

			return next;
		});
		const existing = graceTimers.current.get(statementId);
		if (existing) clearTimeout(existing);
		const timer = setTimeout(() => {
			graceTimers.current.delete(statementId);
			const statement = membersByIdRef.current.get(statementId);
			if (!statement || passesRawFilterRef.current(statement)) {
				setExemptIds((prev) => {
					if (!prev.has(statementId)) return prev;
					const next = new Set(prev);
					next.delete(statementId);

					return next;
				});

				return;
			}
			setFilterPrompts((prev) =>
				prev.some((p) => p.id === statementId)
					? prev
					: [...prev, { id: statementId, text: statement.statement }],
			);
		}, KEEP_VISIBLE_GRACE_MS);
		graceTimers.current.set(statementId, timer);
	}, []);

	// Answer the "keep visible or hide?" prompt: keep leaves the option exempt for
	// the rest of the session; hide drops the exemption so the filter hides it.
	const resolveFilterPrompt = useCallback((statementId: string, keep: boolean) => {
		setFilterPrompts((prev) => prev.filter((p) => p.id !== statementId));
		if (keep) return;
		setExemptIds((prev) => {
			if (!prev.has(statementId)) return prev;
			const next = new Set(prev);
			next.delete(statementId);

			return next;
		});
	}, []);

	// When the filter is switched off there's nothing to exempt or ask about —
	// drop any pending timers, exemptions and prompts.
	useEffect(() => {
		if (filterMetric !== 'none') return;
		graceTimers.current.forEach((timer) => clearTimeout(timer));
		graceTimers.current.clear();
		setExemptIds((prev) => (prev.size ? new Set() : prev));
		setFilterPrompts((prev) => (prev.length ? [] : prev));
	}, [filterMetric]);

	// Clear any outstanding grace timers on unmount.
	useEffect(() => {
		const timers = graceTimers.current;

		return () => timers.forEach((timer) => clearTimeout(timer));
	}, []);

	// FLIP: animate a card gliding to its new spot ONLY when it actually changes
	// cluster (a real move, local or from another participant). Cards that merely
	// shift because the board reflowed (an add/remove elsewhere, canvas resize)
	// jump instantly — otherwise the whole board "bumps" on every update.
	useLayoutEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		const canvasRect = canvas.getBoundingClientRect();
		const cards = canvas.querySelectorAll<HTMLElement>('[data-flip-id]');
		const nextRects = new Map<string, { x: number; y: number; cluster: string }>();

		cards.forEach((el) => {
			const id = el.getAttribute('data-flip-id');
			if (!id) return;
			const cluster = el.getAttribute('data-cluster-id') ?? '';
			const rect = el.getBoundingClientRect();
			const pos = { x: rect.left - canvasRect.left, y: rect.top - canvasRect.top, cluster };
			nextRects.set(id, pos);

			if (reduceMotion) return;
			const prev = prevRectsRef.current.get(id);
			// Only animate a genuine cluster change.
			if (!prev || prev.cluster === cluster) return;
			// Rects are measured in (scaled) screen space; the card's own transform
			// is applied in its local space, so divide out the canvas zoom.
			const zoom = scaleRef.current || 1;
			const dx = (prev.x - pos.x) / zoom;
			const dy = (prev.y - pos.y) / zoom;
			if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

			// Invert: jump back to the old position with no transition…
			el.style.transition = 'none';
			el.style.transform = `translate(${dx}px, ${dy}px)`;
			// …then play: animate to the natural new position on the next frame.
			requestAnimationFrame(() => {
				el.style.transition = 'transform 600ms cubic-bezier(0.2, 0.8, 0.2, 1)';
				el.style.transform = '';
				const onEnd = () => {
					el.style.transition = '';
					el.removeEventListener('transitionend', onEnd);
				};
				el.addEventListener('transitionend', onEnd);
			});
		});

		prevRectsRef.current = nextRects;
		// Re-measure only when the board structure changes — NOT on every pan/zoom
		// re-render, which would query every card's rect on each pointer move.
	}, [layout]);

	// Listen to the current user's evaluations under the subject and each cluster
	// so cast votes show their selected state.
	useEffect(() => {
		if (!user) return;
		const parentIds = [subject.statementId, ...children.map((c) => c.top.statementId)];
		const unsubscribers = parentIds.map((id) => listenToEvaluations(id, undefined, user.uid));

		return () => unsubscribers.forEach((unsubscribe) => unsubscribe?.());
	}, [user, subject.statementId, children]);

	const saveText = async (statement: Statement, value: string) => {
		setEditingId(null);
		const trimmed = value.trim();
		if (!trimmed || trimmed === statement.statement) return;
		await updateMindMapNodeText({ statement, newText: trimmed });
	};

	const setClusterColor = async (clusterStatement: Statement, hex: string) => {
		setColorPickerId(null);
		if (clusterStatement.color === hex) return;
		try {
			await updateDoc(createStatementRef(clusterStatement.statementId), {
				color: hex,
				lastUpdate: getCurrentTimestamp(),
			});
		} catch (error) {
			logError(error, {
				operation: 'ClusterBoard.setClusterColor',
				statementId: clusterStatement.statementId,
			});
		}
	};

	// Update membership: members and clusters all stay parented to the question;
	// only the clusters' integratedOptions and the parent's override map change.
	const assignMember = async (memberId: string, from: Statement | null, to: Statement | null) => {
		const ts = getCurrentTimestamp();
		const ops: Promise<void>[] = [];
		if (from) {
			ops.push(
				updateDoc(createStatementRef(from.statementId), {
					integratedOptions: arrayRemove(memberId),
					lastUpdate: ts,
				}),
			);
		}
		if (to) {
			ops.push(
				updateDoc(createStatementRef(to.statementId), {
					integratedOptions: arrayUnion(memberId),
					lastUpdate: ts,
				}),
			);
		}
		await Promise.all(ops);
		// Mirror the change into the parent's creator overrides so the
		// condensation pipeline and the grouped view stay consistent.
		await setGroupOverride({
			parentStatementId: subject.statementId,
			originalId: memberId,
			targetClusterId: to ? to.statementId : STANDALONE_OVERRIDE,
			currentAssignments: subject.creatorOverrides?.assignments ?? {},
		}).catch(() => {
			// best-effort; integratedOptions is the source of truth for display
		});
	};

	// New notes are options under the question; if added to a cluster, also join
	// that cluster's integratedOptions.
	const addMember = async (cluster: BoardCluster) => {
		if (busy) return;
		setBusy(true);
		try {
			const created = await createMindMapChild({ parentStatement: subject });
			if (created) {
				setEditingId(created.statementId);
				// A new option starts below any active filter; keep it visible to the
				// author for a grace period instead of letting it vanish instantly.
				if (filterMetric !== 'none') keepVisibleDuringGrace(created.statementId);
				// Assign to the cluster in the background so a slow write never
				// leaves the add button stuck disabled.
				if (cluster.clusterStatement) {
					assignMember(created.statementId, null, cluster.clusterStatement).catch((error) =>
						logError(error, {
							operation: 'ClusterBoard.addMember.assign',
							statementId: created.statementId,
						}),
					);
				}
			}
		} catch (error) {
			logError(error, { operation: 'ClusterBoard.addMember', statementId: subject.statementId });
		} finally {
			setBusy(false);
		}
	};

	// A cluster is an isCluster option under the question (same as the app's
	// grouped suggestions), so it stays consistent with the main app.
	const addCluster = async () => {
		if (busy || !creator) return;
		setBusy(true);
		try {
			await createEmptyCluster({ parentStatement: subject, title: t('New cluster'), creator });
		} catch (error) {
			logError(error, { operation: 'ClusterBoard.addCluster', statementId: subject.statementId });
		} finally {
			setBusy(false);
		}
	};

	// Delete a cluster: the cluster statement is removed and any overrides that
	// pointed at it are cleared. Its notes are plain options under the question,
	// so they survive and reappear in the "Other ideas" block.
	const removeCluster = async (cluster: BoardCluster) => {
		if (!cluster.clusterStatement || busy) return;
		const confirmed = window.confirm(t('Delete this cluster? Its notes will move to Other ideas.'));
		if (!confirmed) return;
		setBusy(true);
		try {
			await ungroupCluster({
				parentStatementId: subject.statementId,
				clusterId: cluster.clusterStatement.statementId,
				currentAssignments: subject.creatorOverrides?.assignments ?? {},
			});
		} catch (error) {
			logError(error, {
				operation: 'ClusterBoard.removeCluster',
				statementId: cluster.clusterStatement.statementId,
			});
		} finally {
			setBusy(false);
		}
	};

	const duplicate = async (member: Statement, cluster: BoardCluster) => {
		if (busy) return;
		setBusy(true);
		try {
			const created = await saveStatementToDB({
				text: member.statement,
				parentStatement: subject,
				statementType: member.statementType,
			});
			if (created) {
				store.dispatch(setStatement(created));
				// Like a new option, a duplicate starts below any active filter — keep
				// it visible to the author for a grace period rather than vanishing.
				if (filterMetric !== 'none') keepVisibleDuringGrace(created.statementId);
				if (cluster.clusterStatement) {
					await assignMember(created.statementId, null, cluster.clusterStatement);
				}
			}
		} catch (error) {
			logError(error, { operation: 'ClusterBoard.duplicate', statementId: member.statementId });
		} finally {
			setBusy(false);
		}
	};

	const remove = async (member: Statement) => {
		await deleteStatementFromDB(member, canManage(member), t);
	};

	const moveMember = async (member: Statement, targetClusterId: string) => {
		if (!canManage(member)) return;
		const from = sourceClusterByMember.get(member.statementId) ?? null;
		const to = clusterById.get(targetClusterId) ?? null;
		if (from?.statementId === to?.statementId) return;
		try {
			await assignMember(member.statementId, from, to);
		} catch (error) {
			logError(error, {
				operation: 'ClusterBoard.moveMember',
				statementId: member.statementId,
				metadata: { targetClusterId },
			});
		}
	};

	const handleDrop = (e: DragEvent, targetClusterId: string) => {
		e.preventDefault();
		const draggedId = e.dataTransfer.getData(DRAG_MIME);
		const dragged = draggedId ? membersById.get(draggedId) : undefined;
		if (dragged) moveMember(dragged, targetClusterId);
	};

	const handleDragStart = (e: DragEvent, member: Statement) => {
		e.dataTransfer.setData(DRAG_MIME, member.statementId);
		e.dataTransfer.effectAllowed = 'move';
	};

	return (
		<div
			className={`${styles.scroll} ${spaceHeld ? styles.spaceReady : ''} ${
				isPanning ? styles.panning : ''
			}`}
			ref={viewportRef}
			onPointerDown={onPointerDown}
			style={boardFontVars}
		>
			<div
				className={styles.pan}
				style={{
					transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
				}}
			>
				<div className={styles.canvas} ref={canvasRef} style={{ width: size, height: size }}>
					{colorPickerId && (
						<div
							className={styles.pickerBackdrop}
							// data-no-pan so the press isn't swallowed by canvas panning.
							data-no-pan
							onPointerDown={() => setColorPickerId(null)}
							aria-hidden
						/>
					)}
					<svg className={styles.connectors} width={size} height={size} aria-hidden>
						{layout.map((l) => {
							// The path runs to the frame's CENTRE and the opaque frame sits on
							// top of it, so the visible line ends exactly at the frame's edge
							// whatever its real (content-sized) height turns out to be.
							const x2 = cx + l.frame.x;
							const y2 = cy + l.frame.y;
							const c1y = cy + l.frame.y * 0.25;
							const c2x = cx + l.frame.x * 0.75;
							const focused = focusedId === l.id;
							const dimmed = focusedId !== null && !focused;

							return (
								<path
									key={l.id}
									d={`M ${cx} ${cy} C ${cx} ${c1y}, ${c2x} ${y2}, ${x2} ${y2}`}
									fill="none"
									stroke={l.color.line}
									strokeWidth={focused ? 3.5 : 2}
									opacity={dimmed ? 0.25 : focused ? 1 : 0.7}
								/>
							);
						})}
					</svg>

					<div
						className={styles.hub}
						style={{ left: cx, top: cy, width: HUB, height: HUB }}
						title={subject.statement}
					>
						<span className={styles.hubText}>{subject.statement}</span>
					</div>

					{canContribute && (
						<button
							type="button"
							className={styles.addCluster}
							style={{ left: cx, top: cy + HUB / 2 + 18 }}
							onClick={addCluster}
							disabled={busy || !creator}
							title={!creator ? t('Signing you in…') : undefined}
						>
							+ {t('Add cluster')}
						</button>
					)}

					{layout.map((l) => {
						const canEditPill = !!l.clusterStatement && canManage(l.clusterStatement);
						const moveTargets = boardClusters
							.filter((c) => c.id !== l.id)
							.map((c) => ({ id: c.id, label: c.label }));

						return (
							<div
								key={l.id}
								className={`${styles.frame} ${l.collapsed ? styles.frameCollapsed : ''} ${
									focusedId === l.id ? styles.frameFocused : ''
								} ${focusedId !== null && focusedId !== l.id ? styles.frameDimmed : ''}`}
								style={
									{
										left: cx + l.frame.x,
										top: cy + l.frame.y,
										zIndex: colorPickerId === l.id ? 12 : undefined,
										'--cluster-line': l.color.line,
										'--frame-bg': l.color.frame,
									} as CSSProperties
								}
								onDragOver={(e) => e.preventDefault()}
								onDrop={(e) => handleDrop(e, l.id)}
							>
								{(l.clusterStatement || l.label) && (
									<div
										className={`${styles.pill} ${l.isSynth ? styles.pillSynth : styles.pillTopic} ${
											l.collapsed ? styles.pillCollapsed : ''
										}`}
										style={{ background: l.color.line }}
										// Keep the pill clickable (open/color/delete) — don't let a press
										// on it start a canvas pan, which would swallow the click.
										data-no-pan
										onClick={(e) => {
											if (!l.clusterStatement) return;
											if ((e.target as HTMLElement).closest('button, input, textarea')) return;
											setPillFocus({ id: l.id, rect: e.currentTarget.getBoundingClientRect() });
										}}
										onPointerEnter={(e) => {
											if (e.pointerType !== 'touch') setFocusedId(l.id);
										}}
										onPointerLeave={(e) => {
											if (e.pointerType !== 'touch') {
												setFocusedId((id) => (id === l.id ? null : id));
											}
										}}
										onPointerUp={(e) => {
											// Touch has no hover: a tap on the title toggles the focus
											// (but not a tap on one of its buttons).
											if (e.pointerType !== 'touch') return;
											if ((e.target as HTMLElement).closest('button')) return;
											setFocusedId((id) => (id === l.id ? null : l.id));
										}}
									>
										{l.clusterStatement && (
											<span className={styles.pillGlyph} aria-hidden>
												{l.isSynth ? '⧉' : '#'}
											</span>
										)}
										{l.label}

										{editingId !== l.id && (l.collapsed || l.isSynth) && (
											<span className={styles.pillCount}>
												{l.isSynth
													? t('{n} voices').replace('{n}', String(l.counts.voices))
													: [
															l.counts.ideas > 0 &&
																t('{n} ideas').replace('{n}', String(l.counts.ideas)),
															l.counts.merged > 0 &&
																t('{n} merged').replace('{n}', String(l.counts.merged)),
														]
															.filter(Boolean)
															.join(' · ')}
											</span>
										)}

										{editingId !== l.id &&
											(l.clusterStatement
												? mine?.synthsContainingMine.has(l.clusterStatement.statementId)
												: l.id === OTHER_IDEAS_ID &&
													l.members.some((m) =>
														mine?.synthsContainingMine.has(m.top.statementId),
													)) && (
												<span className={styles.pillMine} title={t('includes yours')}>
													<span className={styles.pillMineDot} aria-hidden />
													{t('includes yours')}
												</span>
											)}

										{l.collapsed && allowExpand && l.clusterStatement && editingId !== l.id && (
											<button
												type="button"
												className={styles.pillExpand}
												aria-expanded={false}
												aria-label={t('Show sources')}
												title={t('Show sources')}
												onClick={(e) => {
													e.stopPropagation();
													toggleExpanded((l.clusterStatement as Statement).statementId, true);
												}}
											>
												▾
											</button>
										)}

										{/* Any open container folds back down to its count — whether the
									    level or a hand-expand opened it. */}
										{!l.collapsed &&
											allowExpand &&
											l.clusterStatement &&
											editingId !== l.id &&
											l.sourceCount > 0 && (
												<button
													type="button"
													className={styles.pillExpand}
													aria-expanded
													aria-label={t('Hide sources')}
													title={t('Hide sources')}
													onClick={(e) => {
														e.stopPropagation();
														toggleExpanded((l.clusterStatement as Statement).statementId, false);
													}}
												>
													▴
												</button>
											)}

										{showProvenance &&
											l.clusterStatement &&
											editingId !== l.id &&
											l.sourceCount > 0 && (
												<span
													className={styles.provenance}
													title={t('This cluster was made from these responses')}
												>
													{t('made from {count} responses').replace(
														'{count}',
														String(l.sourceCount),
													)}
												</span>
											)}

										{canEditPill && editingId !== l.id && (
											<button
												type="button"
												className={styles.colorDot}
												aria-label={t('Change color')}
												title={t('Change color')}
												onClick={(e) => {
													e.stopPropagation();
													setColorPickerId((id) => (id === l.id ? null : l.id));
												}}
											/>
										)}

										{canEditPill && editingId !== l.id && (
											<button
												type="button"
												className={styles.deleteDot}
												aria-label={t('Delete cluster')}
												title={t('Delete cluster')}
												disabled={busy}
												onClick={(e) => {
													e.stopPropagation();
													removeCluster(l);
												}}
											>
												×
											</button>
										)}

										{colorPickerId === l.id && l.clusterStatement && (
											<div className={styles.colorPopover}>
												{CLUSTER_PALETTE.map((entry) => (
													<button
														key={entry.line}
														type="button"
														className={styles.swatch}
														style={{ background: entry.line }}
														aria-label={entry.line}
														onClick={() =>
															setClusterColor(l.clusterStatement as Statement, entry.line)
														}
													/>
												))}
												<input
													type="color"
													className={styles.colorInput}
													defaultValue={l.color.line}
													aria-label={t('Custom color')}
													onChange={(e) =>
														setClusterColor(l.clusterStatement as Statement, e.target.value)
													}
												/>
											</div>
										)}
									</div>
								)}

								{!l.collapsed && (
									<div
										className={styles.grid}
										style={{
											gridTemplateColumns: `repeat(${l.cols}, ${CARD}px)`,
											gap: GAP,
										}}
									>
										{l.members.map((member, index) => {
											const card = (
												<ClusterCard
													key={member.top.statementId}
													statement={member.top}
													color={l.color}
													canManage={canManage(member.top)}
													scoreViewer={scoreViewer}
													ratingMode={ratingMode}
													isEditing={editingId === member.top.statementId}
													onRequestEdit={() => setEditingId(member.top.statementId)}
													onSaveText={(value) => saveText(member.top, value)}
													onCancelEdit={() => setEditingId(null)}
													onDuplicate={() => duplicate(member.top, l)}
													onDelete={() => remove(member.top)}
													onDragStart={(e) => handleDragStart(e, member.top)}
													clusterId={l.id}
													moveTargets={moveTargets}
													onMove={(targetId) => moveMember(member.top, targetId)}
													ratable={isRatable(member.top, membership)}
													isMine={mine?.mineIds.has(member.top.statementId)}
													highlighted={ringedId === member.top.statementId}
													aiTitled={member.singleSource}
												/>
											);
											if (member.kind !== 'synth' || member.singleSource) return card;

											const open = isOpenStack(member);
											const columnCenter = (index % l.cols) * (CARD + GAP) + CARD / 2;

											return (
												<Fragment key={member.top.statementId}>
													<ClusterStack
														color={l.color}
														voices={member.sub.length}
														expanded={open}
														canExpand={allowExpand && member.sub.length > 0}
														onToggle={() =>
															toggleExpanded(member.top.statementId, member.collapsed)
														}
														includesMine={mine?.synthsContainingMine.has(member.top.statementId)}
													>
														{card}
													</ClusterStack>
													{open && (
														<div
															className={stackStyles.tray}
															style={
																{
																	'--tray-line': l.color.line,
																	'--tray-card': l.color.card,
																	'--stem-x': `${columnCenter}px`,
																} as CSSProperties
															}
															onDragOver={(e) => e.preventDefault()}
															onDrop={(e) => {
																e.stopPropagation();
																handleDrop(e, member.top.statementId);
															}}
														>
															<span className={stackStyles.stem} aria-hidden />
															<span
																className={stackStyles.trayLabel}
																style={{ color: l.color.text }}
															>
																{t('Original ideas')}
															</span>
															{member.sub.map((source) => (
																<ClusterCard
																	key={source.top.statementId}
																	statement={source.top}
																	color={l.color}
																	canManage={canManage(source.top)}
																	scoreViewer={scoreViewer}
																	ratingMode={ratingMode}
																	isEditing={editingId === source.top.statementId}
																	onRequestEdit={() => setEditingId(source.top.statementId)}
																	onSaveText={(value) => saveText(source.top, value)}
																	onCancelEdit={() => setEditingId(null)}
																	onDuplicate={() => duplicate(source.top, l)}
																	onDelete={() => remove(source.top)}
																	onDragStart={(e) => handleDragStart(e, source.top)}
																	clusterId={member.top.statementId}
																	moveTargets={moveTargets}
																	onMove={(targetId) => moveMember(source.top, targetId)}
																	ratable={isRatable(source.top, membership)}
																	compact
																	isMine={mine?.mineIds.has(source.top.statementId)}
																	highlighted={ringedId === source.top.statementId}
																/>
															))}
														</div>
													)}
												</Fragment>
											);
										})}
										{canContribute && !l.isSynth && (
											<button
												type="button"
												className={styles.addCard}
												style={{ color: l.color.text }}
												onClick={() => addMember(l)}
												disabled={busy}
												aria-label={t('Add statement')}
											>
												+
											</button>
										)}
									</div>
								)}
							</div>
						);
					})}
				</div>
			</div>

			{pillFocus &&
				(() => {
					const focused = layout.find((l) => l.id === pillFocus.id);
					const statementToShow = focused?.clusterStatement;
					if (!focused || !statementToShow) return null;

					return (
						<NoteFocusOverlay
							text={statementToShow.statement}
							dir={detectTextDir(statementToShow.statement)}
							color={focused.color}
							sourceRect={pillFocus.rect}
							canEdit={canManage(statementToShow)}
							editing={editingId === focused.id}
							onRequestEdit={() => setEditingId(focused.id)}
							onSave={(value) => saveText(statementToShow, value)}
							onClose={() => {
								if (editingId === focused.id) setEditingId(null);
								setPillFocus(null);
							}}
						/>
					);
				})()}

			<PanZoomControls
				fixed
				scale={transform.scale}
				onZoomIn={zoomIn}
				onZoomOut={zoomOut}
				onFit={fit}
			/>

			{filterPrompts.length > 0 && (
				<div className={styles.filterPrompt} role="alertdialog" aria-live="polite" data-no-pan>
					<div className={styles.filterPromptBody}>
						<span className={styles.filterPromptTitle}>
							{t('Your new option does not meet the current filter yet.')}
						</span>
						<span className={styles.filterPromptText} dir="auto">
							{filterPrompts[0].text || t('Untitled option')}
						</span>
					</div>
					<div className={styles.filterPromptActions}>
						<button
							type="button"
							className={styles.filterPromptKeep}
							onClick={() => resolveFilterPrompt(filterPrompts[0].id, true)}
						>
							{t('Keep visible')}
						</button>
						<button
							type="button"
							className={styles.filterPromptHide}
							onClick={() => resolveFilterPrompt(filterPrompts[0].id, false)}
						>
							{t('Hide')}
						</button>
					</div>
				</div>
			)}
		</div>
	);
};

export default ClusterBoard;
