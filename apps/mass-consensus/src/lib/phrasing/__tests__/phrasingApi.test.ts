import { requestPhrasingHelp } from '../phrasingApi';

const mockParticipantFetch = jest.fn();
const mockLogError = jest.fn();

jest.mock('@/lib/firebase/participantFetch', () => ({
  participantFetch: (...args: unknown[]) => mockParticipantFetch(...args),
}));
jest.mock('@/lib/utils/errorHandling', () => ({
  ...jest.requireActual('@/lib/utils/errorHandling'),
  logError: (...args: unknown[]) => mockLogError(...args),
}));

const reply = (status: number, body: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('requestPhrasingHelp', () => {
  beforeEach(() => jest.clearAllMocks());

  it('posts the text and the question with the participant token, and returns the wording', async () => {
    mockParticipantFetch.mockResolvedValue(reply(200, { improvedTitle: ' Close Main Street to cars. ' }));

    const result = await requestPhrasingHelp({ text: 'close main st NOW', questionText: 'Traffic?' });

    expect(result).toEqual({ status: 'ok', text: 'Close Main Street to cars.' });
    const [url, init] = mockParticipantFetch.mock.calls[0];
    expect(url).toBe('/api/ai/phrase-answer');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ title: 'close main st NOW', parentTitle: 'Traffic?' });
  });

  it.each([401, 429, 503])('status %i means the help is unavailable, with nothing logged', async (status) => {
    mockParticipantFetch.mockResolvedValue(reply(status));

    expect(await requestPhrasingHelp({ text: 'close main street' })).toEqual({ status: 'unavailable' });
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it('another failure, or a reply with no wording, is an error and is logged', async () => {
    mockParticipantFetch.mockResolvedValueOnce(reply(500));
    expect(await requestPhrasingHelp({ text: 'close main street' })).toEqual({ status: 'error' });

    mockParticipantFetch.mockResolvedValueOnce(reply(200, { improvedTitle: '  ' }));
    expect(await requestPhrasingHelp({ text: 'close main street' })).toEqual({ status: 'error' });

    expect(mockLogError).toHaveBeenCalledTimes(2);
    expect(mockLogError.mock.calls[0][1].operation).toBe('phrasingApi.requestPhrasingHelp');
  });

  it('a request the participant cancelled is not logged', async () => {
    const controller = new AbortController();
    mockParticipantFetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );

    const waiting = requestPhrasingHelp({ text: 'close main street' }, controller.signal);
    controller.abort();

    expect(await waiting).toEqual({ status: 'error' });
    expect(mockLogError).not.toHaveBeenCalled();
  });
});
