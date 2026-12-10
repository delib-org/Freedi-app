const create = jest.fn();
jest.mock('openai', () => ({
  __esModule: true,
  default: jest.fn(() => ({ chat: { completions: { create: (...args: unknown[]) => create(...args) } } })),
}));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));

import { moderationMessageKey, MEANINGLESS_MESSAGE_KEY } from '@/lib/utils/moderationMessage';
import { isMeaningless } from '../meaningCheck';

const answer = (content: string) => ({ choices: [{ message: { content } }] });
const savedKey = process.env.OPENAI_API_KEY;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.OPENAI_API_KEY = 'test-key';
});
afterAll(() => {
  if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = savedKey;
});

describe('isMeaningless', () => {
  it.each([true, false])('returns the verdict %p', async (meaningless) => {
    create.mockResolvedValue(answer(JSON.stringify({ meaningless })));

    expect(await isMeaningless('text', 'u1')).toBe(meaningless);
  });

  it('lets the text through when the model fails or answers something else', async () => {
    create.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(answer('maybe'));

    expect(await isMeaningless('text', 'u1')).toBe(false);
    expect(await isMeaningless('text', 'u1')).toBe(false);
  });

  it('lets the text through without calling anyone when there is no key', async () => {
    delete process.env.OPENAI_API_KEY;

    expect(await isMeaningless('text', 'u1')).toBe(false);
    expect(create).not.toHaveBeenCalled();
  });
});

it('gives gibberish its own message', () => {
  expect(moderationMessageKey('meaningless')).toBe(MEANINGLESS_MESSAGE_KEY);
});
