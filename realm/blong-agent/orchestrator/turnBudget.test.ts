/**
 * A session's turn budget, and the gate that asks before another turn (`@@D-1134`).
 *
 * Two faults are what this pins. The ceiling was read from the session row's `turnCount`, which is
 * written once at insert and never moves, so the gate could never fire however low the limit was set;
 * the spend is the feed's projection, so the arithmetic is what decides whether a deployment's
 * `maxTurns` reaches anybody. And the ceiling was the deployment's alone, so a ticket that carried a
 * budget of its own — the way a scenario reaches its limit without a redeploy — was ignored.
 */

import {test} from 'tap';

import {continuedCeiling, turnBudgetOf, turnGateOf} from '../source/turnBudget.ts';

test('the deployment’s limit is the ceiling when the ticket named none', t => {
    const budget = turnBudgetOf({deploymentMax: 100, rowCount: 0, projectedCount: 0});
    t.equal(budget.ceiling, 100, 'a hundred turns');
    t.equal(budget.spent, 0, 'and nothing spent yet');
    t.end();
});

test('a ticket’s own budget wins over the deployment’s', t => {
    const budget = turnBudgetOf({sessionCeiling: 3, deploymentMax: 100});
    t.equal(budget.ceiling, 3, 'the ticket said three, so the run gets three');
    t.end();
});

test('the spend is the projection, not the row written once at insert', t => {
    // The row holds what the claim wrote; the projection is what moves while the run goes.
    const budget = turnBudgetOf({deploymentMax: 5, rowCount: 0, projectedCount: 5});
    t.equal(budget.spent, 5, 'the feed’s count is the one that reached the ceiling');
    t.ok(
        turnGateOf(budget, {mode: 'native', kind: 'copilot'}),
        'so the gate fires where it could not before',
    );
    t.end();
});

test('a spend recorded in both places is taken once, as the larger', t => {
    const budget = turnBudgetOf({rowCount: 7, projectedCount: 4});
    t.equal(budget.spent, 7, 'the larger of the two is the honest answer');
    t.end();
});

test('a deployment limit of zero is a deployment with no limit', t => {
    const budget = turnBudgetOf({deploymentMax: 0, projectedCount: 900});
    t.equal(budget.ceiling, 0, 'no ceiling');
    t.notOk(turnGateOf(budget, {mode: 'native', kind: 'copilot'}), 'and nothing is gated');
    t.end();
});

test('a negative limit is read as none rather than as a ceiling below zero', t => {
    t.equal(turnBudgetOf({deploymentMax: -5}).ceiling, 0);
    t.end();
});

test('only a native copilot run is gated', t => {
    const spent = turnBudgetOf({deploymentMax: 2, projectedCount: 2});
    t.ok(turnGateOf(spent, {mode: 'native', kind: 'copilot'}), 'the kind with long runs');
    t.notOk(turnGateOf(spent, {mode: 'step', kind: 'copilot'}), 'a step loop accounts for itself');
    t.notOk(turnGateOf(spent, {mode: 'native', kind: 'sim'}), 'and another native kind is not this one');
    t.notOk(
        turnGateOf(spent, {mode: 'native', kind: 'copilot', skip: true}),
        'a caller that decided already is not asked again',
    );
    t.end();
});

test('a session below its ceiling runs on unquestioned', t => {
    const budget = turnBudgetOf({deploymentMax: 100, projectedCount: 99});
    t.notOk(turnGateOf(budget, {mode: 'native', kind: 'copilot'}), 'one turn of room is enough');
    t.end();
});

test('a "carry on" answer moves the ceiling by another budget, not to the spend', t => {
    const budget = turnBudgetOf({deploymentMax: 100, projectedCount: 100});
    t.equal(
        continuedCeiling(budget),
        200,
        'the spend does not become the limit: another hundred is granted',
    );
    t.ok(
        turnGateOf({...budget, ceiling: continuedCeiling(budget)}, {mode: 'native', kind: 'copilot'})
            === false,
        'so the session runs again',
    );
    t.end();
});
