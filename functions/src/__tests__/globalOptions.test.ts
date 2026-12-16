import { describe, it, expect, jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

// The shared setup mocks firebase-functions; this test is about the real options.
jest.unmock('firebase-functions/v2');
jest.unmock('firebase-functions/v2/https');

import { onCall } from 'firebase-functions/v2/https';
import '../globalOptions';

describe('globalOptions', () => {
	it('is the first import of index.ts, so every function gets the default memory', () => {
		const source = readFileSync(join(__dirname, '../index.ts'), 'utf8');
		const firstImport = source.split('\n').find((line) => line.startsWith('import '));

		expect(firstImport).toBe("import './globalOptions';");
	});

	it('applies to a function that sets no memory, and yields to one that does', () => {
		const plain = onCall({ region: 'me-west1' }, () => null);
		const big = onCall({ region: 'me-west1', memory: '1GiB' }, () => null);

		expect(plain.__endpoint.availableMemoryMb).toBe(512);
		expect(big.__endpoint.availableMemoryMb).toBe(1024);
	});
});
