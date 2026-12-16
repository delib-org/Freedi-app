import {
	ArrowUpDown,
	ArrowUpFromLine,
	Award,
	CheckCheck,
	CirclePlus,
	Clock,
	Diff,
	Gauge,
	GripVertical,
	Hand,
	Handshake,
	Hash,
	Heart,
	Layers,
	List,
	ListChecks,
	ListFilter,
	Network,
	RefreshCw,
	Ruler,
	Scale,
	Shuffle,
	SlidersHorizontal,
	Smile,
	StarHalf,
	ThumbsUp,
	TrendingUp,
	UserPlus,
	Users,
	Vote,
	type LucideIcon,
} from 'lucide-react';

/**
 * One glyph per concept, on every surface that shows it (IA spec
 * `docs/ia/main-admin-side-panel.md` §7). A screen that needs the icon for
 * "agreement" or "newest first" takes it from here, so the answer list's sort
 * sheet, the two admin drawers and the settings pages cannot drift apart.
 *
 * The gear is deliberately absent: it belongs to the Host chip and to
 * Menu → Settings only.
 */
export const CONCEPT_ICONS = {
	/** Both drawer handles and titles: adjust what is on this screen. */
	adjustScreen: SlidersHorizontal,

	// Groups of Answer settings
	responding: Hand,
	order: ArrowUpDown,
	topAnswers: Award,

	// Settings
	ratingScale: Gauge,
	ballot: ListChecks,
	addAnswers: CirclePlus,
	metric: Ruler,
	cutoff: ListFilter,

	// How participants respond
	rateAnswers: Layers,
	voteForOne: Vote,
	approve: CheckCheck,
	groupSimilar: Network,

	// Rating scales
	agreeDisagree: Scale,
	emojiReactions: Smile,
	thumbs: ThumbsUp,
	likes: Heart,
	communityVoice: Users,

	// Ballot
	allAnswers: List,
	ratedPositively: TrendingUp,

	// Orders and measures
	agreement: Handshake,
	averageRating: StarHalf,
	random: Shuffle,
	newest: Clock,
	mostUpdated: RefreshCw,
	mostJoined: UserPlus,
	hostsOrder: GripVertical,
	likedMinusDisliked: Diff,

	// Cut-off
	setNumber: Hash,
	aboveScore: ArrowUpFromLine,
} as const satisfies Record<string, LucideIcon>;

export type ConceptIconName = keyof typeof CONCEPT_ICONS;
