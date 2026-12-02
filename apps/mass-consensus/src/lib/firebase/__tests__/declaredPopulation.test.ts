import { getDeclaredPopulation } from '../declaredPopulation';
import { getFirestoreAdmin } from '../admin';
import { logError } from '@/lib/utils/errorHandling';

jest.mock('../admin', () => ({ getFirestoreAdmin: jest.fn() }));
jest.mock('@/lib/utils/errorHandling', () => ({ logError: jest.fn() }));

const get = jest.fn();
const doc = jest.fn(() => ({ get }));

function declares(targetPopulation: number) {
  return { evaluationSettings: { targetPopulation } };
}

describe('getDeclaredPopulation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getFirestoreAdmin as jest.Mock).mockReturnValue({ collection: () => ({ doc }) });
  });

  it('answers from the question without a read when it declares N', async () => {
    const population = await getDeclaredPopulation({
      statementId: 'q1',
      topParentId: 'top1',
      ...declares(40),
    } as Parameters<typeof getDeclaredPopulation>[0]);

    expect(population).toBe(40);
    expect(doc).not.toHaveBeenCalled();
  });

  it('reads the top group once when the question declares nothing', async () => {
    get.mockResolvedValue({ data: () => declares(300) });

    const population = await getDeclaredPopulation({ statementId: 'q1', topParentId: 'top1' });

    expect(population).toBe(300);
    expect(doc).toHaveBeenCalledTimes(1);
    expect(doc).toHaveBeenCalledWith('top1');
  });

  it('is undefined when neither declares N', async () => {
    get.mockResolvedValue({ data: () => ({}) });

    expect(await getDeclaredPopulation({ statementId: 'q1', topParentId: 'top1' })).toBeUndefined();
  });

  it('does not read when the question is its own top', async () => {
    expect(await getDeclaredPopulation({ statementId: 'q1', topParentId: 'q1' })).toBeUndefined();
    expect(await getDeclaredPopulation({ statementId: 'q1' })).toBeUndefined();
    expect(doc).not.toHaveBeenCalled();
  });

  it('logs a failed lookup and answers undefined', async () => {
    get.mockRejectedValue(new Error('unavailable'));

    expect(await getDeclaredPopulation({ statementId: 'q1', topParentId: 'top1' })).toBeUndefined();
    expect(logError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ operation: 'declaredPopulation.getDeclaredPopulation', questionId: 'q1' })
    );
  });
});
