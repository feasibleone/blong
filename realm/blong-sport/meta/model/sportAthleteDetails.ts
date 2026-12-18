import type {IModelDetail} from '@feasibleone/blong';

/**
 * The athlete's related detail declaration, shared by the model and the db handlers so the list of
 * related tables lives in one place (`@@D-1337`).
 */
export const sportAthleteDetails: IModelDetail[] = [
    {object: 'participation', keyField: 'participationId', foreignKey: 'athleteId'},
];
