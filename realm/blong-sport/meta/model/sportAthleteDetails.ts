import type {IModelDetail} from '@feasibleone/blong';

/**
 * The athlete's related detail declarations, shared by the model and the db handlers so the list of
 * related tables lives in one place (`@@D-1337`). Campaign rides as a card in the Olympic tab and
 * qualification gets the generated detail page/tab (`@@D-1353` `@@D-1354`).
 */
export const sportAthleteDetails: IModelDetail[] = [
    {object: 'participation', keyField: 'participationId', foreignKey: 'athleteId'},
    {
        object: 'campaign',
        keyField: 'campaignId',
        foreignKey: 'athleteId',
        presentation: 'card',
        tab: 'olympic',
    },
    {object: 'qualification', keyField: 'qualificationId', foreignKey: 'athleteId'},
];
