import {type IAssert, handler} from '@feasibleone/blong';

import {STATE_STATUS, issueStateOf, stateIdOf, statusNameOf} from '../../../stateStatus.ts';

/**
 * server/test/test/testStatus.ts — the state/status table, both ways (`@@D-1106`).
 *
 * The mirror writes a status from a state and reads a state from a status, so the property that
 * matters is not that each pair is right but that the two directions agree: a state whose name maps
 * back to another state would move a ticket every time it round tripped. The table is pure, so this
 * group needs no database and no fake — it asserts the contract the push and the pull both rest on.
 */
export default handler(({lib: {group}}) => ({
    testStatus: ({name = 'state status table'}: {name?: string} = {}) =>
        group(name)([
            async function everyStateMapsToItsOwnStatus(assert: IAssert) {
                for (const row of STATE_STATUS) {
                    assert.equal(
                        statusNameOf(row.stateId),
                        row.statusName,
                        `${row.stateId} pushes ${row.statusName}`,
                    );
                }
            },

            async function everyStatusMapsBackToItsState(assert: IAssert) {
                for (const row of STATE_STATUS) {
                    assert.equal(
                        stateIdOf(row.statusName),
                        row.stateId,
                        `${row.statusName} reads back as ${row.stateId}`,
                    );
                    // A round trip is the property a push followed by a pull depends on.
                    assert.equal(
                        statusNameOf(stateIdOf(row.statusName)),
                        row.statusName,
                        `${row.stateId} survives a round trip`,
                    );
                }
            },

            async function theTableIsOneStatePerStatus(assert: IAssert) {
                const states = STATE_STATUS.map(row => row.stateId);
                const names = STATE_STATUS.map(row => row.statusName);
                assert.equal(new Set(states).size, states.length, 'each state appears once');
                assert.equal(new Set(names).size, names.length, 'each status appears once');
            },

            async function aStatusObjectIsReadByItsName(assert: IAssert) {
                assert.equal(
                    stateIdOf({id: 4, name: 'In progress', category: 'started'}),
                    'inProgress',
                    'the whole object is accepted',
                );
                assert.equal(stateIdOf('  in REVIEW '), 'review', 'the name is folded');
                assert.equal(stateIdOf({name: ''}), undefined, 'an empty name says nothing');
                assert.equal(stateIdOf(null), undefined, 'a missing status says nothing');
                assert.equal(
                    stateIdOf({name: 'Blocked'}),
                    undefined,
                    'an unknown name is no guess',
                );
            },

            async function duplicateReadsAsFailedAndIsNeverWritten(assert: IAssert) {
                assert.equal(stateIdOf('Duplicate'), 'failed', 'a duplicate is a failed ticket');
                assert.equal(
                    STATE_STATUS.some(
                        row => row.stateId === 'failed' && row.category === 'duplicate',
                    ),
                    false,
                    'and no state writes the duplicate category',
                );
            },

            async function theIssueStateFollowsTheCategory(assert: IAssert) {
                for (const row of STATE_STATUS) {
                    assert.equal(issueStateOf(row.stateId), row.issueState, `${row.stateId}`);
                }
                assert.equal(
                    issueStateOf('unknown'),
                    undefined,
                    'an unknown state implies nothing',
                );
            },
        ]),
}));
