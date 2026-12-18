import type {IModelDetailResolved} from '@feasibleone/blong';
import {describe, expect, it} from 'vitest';
import {
    applyAggregateResponse,
    buildSaveRequest,
    diffDetailChanges,
    diffRelatedChanges,
} from './multi.js';

const details: IModelDetailResolved[] = [
    {
        object: 'participation',
        subject: 'sport',
        relatedObject: 'participation',
        modelKey: 'sport.participation',
        keyField: 'participationId',
        foreignKey: 'athleteId',
        presentation: 'page',
        modelFound: true,
        modelReference: true,
    },
];
const model = {object: 'athlete', details};

describe('multi-crud diff helpers', () => {
    it('adds rows without a primary key and keeps keyed unchanged rows out of the envelope', () => {
        const baseline = {
            athlete: {athleteId: 'a1'},
            participation: [
                {participationId: 'p1', participationStatus: 'confirmed', __key: 1},
                {participationId: 'p2', participationStatus: 'planned', __key: 2},
            ],
        };
        const current = {
            athlete: {athleteId: 'a1'},
            participation: [
                {participationId: 'p1', participationStatus: 'confirmed'},
                {editionId: 'e1', participationStatus: 'planned'},
            ],
        };
        const request = buildSaveRequest(model, baseline, current, 'edit');
        expect(request).toEqual({
            athlete: {athleteId: 'a1'},
            participation: {
                added: [{editionId: 'e1', participationStatus: 'planned'}],
                edited: [],
                deleted: ['p2'],
            },
        });
    });

    it('edits a changed keyed row and strips the synthetic __key', () => {
        const baseline = {
            athlete: {athleteId: 'a1'},
            participation: [{participationId: 'p1', participationStatus: 'planned'}],
        };
        const current = {
            athlete: {athleteId: 'a1'},
            participation: [
                {participationId: 'p1', participationStatus: 'withdrawn', __key: 7},
            ],
        };
        expect(buildSaveRequest(model, baseline, current, 'edit')).toEqual({
            athlete: {athleteId: 'a1'},
            participation: {
                added: [],
                edited: [{participationId: 'p1', participationStatus: 'withdrawn'}],
                deleted: [],
            },
        });
    });

    it('omits unchanged related tables entirely', () => {
        const same = {
            athlete: {athleteId: 'a1'},
            participation: [{participationId: 'p1', participationStatus: 'planned'}],
        };
        expect(buildSaveRequest(model, same, same, 'edit')).toEqual({
            athlete: {athleteId: 'a1'},
        });
    });

    it('treats empty-string keys as new rows and does not mutate inputs', () => {
        const row = {participationId: '', editionId: 'e1', __key: 1};
        const current = {athlete: {athleteId: 'a1'}, participation: [row]};
        const request = buildSaveRequest(model, {athlete: {athleteId: 'a1'}, participation: []}, current, 'edit');
        expect(request.participation).toEqual({
            added: [{participationId: '', editionId: 'e1'}],
            edited: [],
            deleted: [],
        });
        expect(row.__key).toBe(1);
    });

    it('new mode adds every related row with no baseline', () => {
        const current = {
            athlete: {firstName: 'Nera'},
            participation: [
                {participationId: 'p1', participationStatus: 'confirmed'},
                {editionId: 'e1'},
            ],
        };
        expect(buildSaveRequest(model, undefined, current, 'new')).toEqual({
            athlete: {firstName: 'Nera'},
            participation: {
                added: [
                    {participationId: 'p1', participationStatus: 'confirmed'},
                    {editionId: 'e1'},
                ],
                edited: [],
                deleted: [],
            },
        });
    });

    it('applies an aggregate response and fills missing related keys with empty arrays', () => {
        const response = {athlete: {athleteId: 'a1'}, participation: [{participationId: 'p1'}]};
        expect(applyAggregateResponse(model, response)).toEqual({
            athlete: {athleteId: 'a1'},
            participation: [{participationId: 'p1'}],
        });
        expect(applyAggregateResponse(model, {athlete: {athleteId: 'a1'}, participation: []})).toEqual({
            athlete: {athleteId: 'a1'},
            participation: [],
        });
    });

    it('diffs a detail directly', () => {
        const change = diffDetailChanges(
            details[0],
            [{participationId: 'p1', participationStatus: 'planned'}],
            [{participationId: 'p1', participationStatus: 'planned'}, {editionId: 'e2'}],
            'edit',
        );
        expect(change).toEqual({added: [{editionId: 'e2'}], edited: [], deleted: []});
        expect(diffRelatedChanges(details, {}, {participant: []}, 'new')).toEqual({});
    });
});
