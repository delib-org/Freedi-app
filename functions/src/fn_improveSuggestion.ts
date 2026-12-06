import { Request, Response } from 'firebase-functions/v1';
import { logger } from 'firebase-functions';
import { improveSuggestion } from './services/ai-service';
import { PHRASING_MAX_INPUT_LENGTH, suggestPhrasing } from './services/phrasing-help';

interface ImproveSuggestionRequest {
	title: string;
	description?: string;
	instructions?: string;
	parentTitle?: string;
	parentDescription?: string;
	comments?: { content: string }[];
	/**
	 * Absent: the existing modes (comments, instructions, automatic). 'phrasing':
	 * a clear, neutral wording of the participant's own answer, nothing added
	 * (services/phrasing-help.ts); `instructions` and `comments` are ignored.
	 */
	mode?: string;
}

const PHRASING_MODE = 'phrasing';

const MAX_COMMENTS = 50;
const MAX_COMMENT_LENGTH = 2000;

/** Drop non-string/empty entries, cap count and per-comment length. */
function normalizeComments(comments: ImproveSuggestionRequest['comments']): string[] {
	if (!Array.isArray(comments)) return [];

	return comments
		.map((c) => (typeof c?.content === 'string' ? c.content.trim() : ''))
		.filter((content) => content.length > 0)
		.slice(0, MAX_COMMENTS)
		.map((content) => content.slice(0, MAX_COMMENT_LENGTH));
}

interface ImproveSuggestionResponse {
	improvedTitle: string;
	improvedDescription?: string;
	detectedLanguage: string;
}

type PhrasingBody = Pick<ImproveSuggestionRequest, 'title' | 'description' | 'parentTitle'>;

/** Phrasing help. The caller has already checked that `title` is a non-empty string. */
async function handlePhrasing(res: Response, body: PhrasingBody): Promise<void> {
	const description = typeof body.description === 'string' ? body.description : undefined;
	const parentTitle = typeof body.parentTitle === 'string' ? body.parentTitle : undefined;
	const inputLength = body.title.length + (description?.length ?? 0);
	if (inputLength > PHRASING_MAX_INPUT_LENGTH) {
		res.status(400).json({ error: 'Text is too long for phrasing help' });

		return;
	}

	logger.info('Suggesting a phrasing', { inputLength, hasDescription: !!description });
	const proposal = await suggestPhrasing({
		title: body.title,
		description,
		parentTitle: parentTitle?.slice(0, PHRASING_MAX_INPUT_LENGTH),
	});
	res.status(200).json(proposal);
}

/**
 * HTTP function to improve a suggestion using AI
 * @param req - Request containing the original text and optional instructions
 * @param res - Response with the improved text
 */
export async function handleImproveSuggestion(req: Request, res: Response): Promise<void> {
	try {
		// Validate request method
		if (req.method !== 'POST') {
			res.status(405).json({ error: 'Method not allowed' });

			return;
		}

		// Extract and validate request body
		const { title, description, instructions, parentTitle, parentDescription, comments, mode } =
			req.body as ImproveSuggestionRequest;

		if (!title || typeof title !== 'string' || title.trim().length === 0) {
			res.status(400).json({ error: 'Title is required and must be a non-empty string' });

			return;
		}

		if (comments !== undefined && !Array.isArray(comments)) {
			res.status(400).json({ error: 'comments must be an array of { content } objects' });

			return;
		}

		if (mode !== undefined && mode !== PHRASING_MODE) {
			res.status(400).json({ error: 'Unknown mode' });

			return;
		}

		if (mode === PHRASING_MODE) {
			await handlePhrasing(res, { title, description, parentTitle });

			return;
		}

		const normalizedComments = normalizeComments(comments);

		// Log the request for monitoring
		logger.info('Improving suggestion', {
			titleLength: title.length,
			hasDescription: !!description,
			hasInstructions: !!instructions,
			hasParentContext: !!parentTitle,
			commentsCount: normalizedComments.length,
		});

		// Call the AI service to improve the suggestion - language will be detected by AI
		const result = await improveSuggestion(
			title,
			description,
			instructions,
			parentTitle,
			parentDescription,
			normalizedComments.length > 0 ? normalizedComments : undefined,
		);

		// Send successful response
		const response: ImproveSuggestionResponse = {
			improvedTitle: result.improvedTitle,
			improvedDescription: result.improvedDescription,
			detectedLanguage: result.detectedLanguage,
		};

		res.status(200).json(response);
	} catch (error) {
		logger.error('Error improving suggestion', error);

		// Send error response
		res.status(500).json({
			error: 'Failed to improve suggestion',
			message: error instanceof Error ? error.message : 'Unknown error',
		});
	}
}
