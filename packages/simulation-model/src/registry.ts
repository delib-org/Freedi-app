import { MechanismCard, ModelPack, PackSummary } from './types';
import costOfLivingPack from './packs/cost-of-living/pack.json';
import capCard from './packs/cost-of-living/cards/cap.json';
import exciseCard from './packs/cost-of-living/cards/excise.json';
import housingCard from './packs/cost-of-living/cards/housing.json';
import jobsCard from './packs/cost-of-living/cards/jobs.json';
import onlineCard from './packs/cost-of-living/cards/online.json';
import privateCard from './packs/cost-of-living/cards/private.json';
import ptCard from './packs/cost-of-living/cards/pt.json';
import wageCard from './packs/cost-of-living/cards/wage.json';

/**
 * The packs that ship with the package. The JSON is fixed at build time and
 * `validatePack` checks its shape in the tests, so it is read here as typed data.
 */

interface PackFile extends Omit<ModelPack, 'cards'> {
	cardIds: string[];
}

function assemblePack(file: PackFile, cardFiles: unknown[]): ModelPack {
	const cards = cardFiles as MechanismCard[];
	const { cardIds, ...pack } = file;
	const ordered = cardIds.map((cardId) => {
		const card = cards.find((candidate) => candidate.id === cardId);
		if (!card) throw new Error(`Pack "${file.id}" lists card "${cardId}" but has no file for it`);

		return card;
	});

	return { ...pack, cards: ordered };
}

const PACKS: readonly ModelPack[] = [
	assemblePack(costOfLivingPack, [
		privateCard,
		onlineCard,
		ptCard,
		exciseCard,
		housingCard,
		capCard,
		wageCard,
		jobsCard,
	]),
];

export function listPacks(): PackSummary[] {
	return PACKS.map((pack) => ({
		id: pack.id,
		name: pack.name,
		version: pack.version,
		cardIds: pack.cards.map((card) => card.id),
	}));
}

export function getPack(id: string): ModelPack | undefined {
	return PACKS.find((pack) => pack.id === id);
}

export function getCard(packId: string, cardId: string): MechanismCard | undefined {
	return getPack(packId)?.cards.find((card) => card.id === cardId);
}
