import {test} from 'tap';

import Metrics, {resolveTags} from './Metrics.ts';

test('process tags resolve outside a pod and vanish inside one', async t => {
    const tag = {
        environment: 'dev',
        suite: 'blong-suite',
        deployment: 'monolith',
        node: 'dev-01',
    };
    t.same(
        resolveTags({tag}, {}),
        {s: 'blong-suite', p: 'monolith', n: 'dev-01', v: 'dev'},
        'outside a pod the configured set is emitted as one-letter labels',
    );
    t.same(
        resolveTags({tag}, {KUBERNETES_SERVICE_HOST: '10.0.0.1'}),
        {},
        'KUBERNETES_SERVICE_HOST suppresses the tags',
    );
    t.same(
        resolveTags({tag}, {BLONG_NAMESPACE: 'blong'}),
        {},
        'so does BLONG_NAMESPACE',
    );
    t.end();
});

test('a disabled component registers nothing', async t => {
    const metrics = new Metrics({enabled: false});
    await metrics.init();
    t.equal(metrics.enabled, false);
    t.equal(metrics.registry, undefined, 'no registry is created');
    t.equal(
        metrics.forAdapter({realm: 'demo', adapter: 'demo.http', type: 'http'}),
        undefined,
        'adapters receive no facade',
    );
    t.equal(metrics.scrape().text, '', 'a scrape is empty');
    t.same(metrics.history().series, [], 'and there is no history');
    t.end();
});

test('two adapters registering calls share one family', async t => {
    const metrics = new Metrics({enabled: true, prefix: 'blong', maxSeries: 0});
    await metrics.init();
    const one = metrics.forAdapter({realm: 'demo', adapter: 'demo.http', type: 'http'})!;
    const two = metrics.forAdapter({realm: 'demo', adapter: 'demo.tcp', type: 'tcp'})!;
    one.calls.inc(1, {m: 'demo.find'});
    two.calls.inc(2, {m: 'demo.send'});
    const series = metrics.registry!.series().filter(item => item.name === 'calls');
    t.equal(series.length, 2, 'two series in one family, told apart by labels');
    const text = metrics.scrape().text;
    t.equal(
        (text.match(/# TYPE blong_calls_total /g) ?? []).length,
        1,
        'the family metadata is written once',
    );
    t.match(text, /blong_calls_total\{r="demo",a="demo.http",t="http",m="demo\.find"\} 1/);
    t.match(text, /blong_calls_total\{r="demo",a="demo.tcp",t="tcp",m="demo\.send"\} 2/);
});

test('the node process metrics appear in the rendered output as numbers', async t => {
    const metrics = new Metrics({enabled: true, prefix: 'blong'});
    await metrics.init();
    const text = metrics.scrape().text;
    for (const family of [
        'blong_node_uptime_seconds',
        'blong_node_memory_bytes',
        'blong_node_cpu_seconds_total',
        'blong_node_event_loop_lag_seconds',
        'blong_node_handles',
    ]) {
        t.match(
            text,
            new RegExp(`^${family}(\\{[^}]*\\})? \\d+(\\.\\d+)?$`, 'm'),
            `${family} is rendered with a numeric value`,
        );
    }
    await metrics.stop();
    t.end();
});
