import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

import {test} from 'tap';

import {createByokStage, verifyStageIsolation} from './byokStage.ts';

test('a byok stage builds a temporary repository with its own memory, skills and call rc', async t => {
    const stage = await createByokStage();
    t.teardown(() => stage.teardown());
    t.ok(stage.root.startsWith('/tmp'), 'the run owns a temp root');
    t.ok(existsSync(join(stage.repo, 'rush.json')), 'the temp repo is a rush project root');
    t.ok(
        existsSync(join(stage.repo, '.github/memory/todo.md')),
        'the memory scopes are seeded',
    );
    t.ok(existsSync(join(stage.repo, '.github/skills')), 'the real skills are linked for config discovery');
    t.ok(existsSync(join(stage.repo, '.git/HEAD')), 'the repo is initialised');
    t.match(readFileSync(join(stage.repo, '.gitignore'), 'utf8'), /plans\//);
    t.match(stage.database, /^blong_agent_byok_[a-z0-9]+$/, 'the database name is unique');
    t.equal(
        stage.env['blong_byok_srv__db__knex__connection__database'],
        stage.database,
        'the config env convention carries it',
    );
    t.equal(stage.env['blong_byok_srv__db__schema__dbTest'], 'true', 'and enables test seeds');
    const rc = stage.writeCallRc(18080);
    t.match(readFileSync(rc, 'utf8'), /core\.counter\.next: test/, 'the rc routes the counter');
    const isolation = await verifyStageIsolation(stage, 18080);
    t.same(isolation.problems, [], 'no ambient rc is reachable and the counter points at the run');
    t.equal(isolation.counterUrl, 'http://127.0.0.1:18080');
    t.end();
});
