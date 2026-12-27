import {test} from 'tap';

import {createRegistry, render, type IMetricScheduler} from './metrics.ts';

function fakeClock() {
    let now = 0;
    let tick: (() => void) | undefined;
    let intervals = 0;
    let cleared = 0;
    let unrefs = 0;
    const scheduler: IMetricScheduler = {
        setInterval(fn) {
            tick = fn;
            intervals += 1;
            return {
                unref() {
                    unrefs += 1;
                },
            };
        },
        clearInterval() {
            cleared += 1;
        },
    };
    return {
        scheduler,
        at: (value: number) => {
            now = value;
        },
        now: () => now,
        tick: () => tick?.(),
        intervals: () => intervals,
        cleared: () => cleared,
        unrefs: () => unrefs,
    };
}

test('a metric kind keeps its accumulated and window readings and registers once by name', async t => {
    const registry = createRegistry({prefix: 'blong'});
    const calls = registry.counter('calls');
    t.equal(registry.counter('calls'), calls, 'the second registration is the same instance');

    calls.inc(2, {m: 'a'});
    calls.inc(3, {m: 'a'});
    t.same(
        calls.read({m: 'a'}),
        {value: 5, count: 2, min: 2, max: 3, sum: 5, delta: 5},
        'the accumulated value and the window agree',
    );

    const gauge = registry.gauge('in_flight');
    gauge.set(4, {m: 'a'});
    gauge.dec(1, {m: 'a'});
    t.equal(gauge.read({m: 'a'}).value, 3, 'a gauge moves by set and dec');

    const latency = registry.latency('latency');
    latency.observe(10, {m: 'a'});
    latency.observe(30, {m: 'a'});
    t.same(
        latency.read({m: 'a'}),
        {value: 40, count: 2, min: 10, max: 30, sum: 40, delta: 40},
        'latency keeps its sum and window',
    );

    const series = registry.series();
    t.same(
        series.map(item => item.name),
        ['calls', 'in_flight', 'latency'],
        'the snapshot is ordered',
    );

    registry.resetWindow();
    t.equal(calls.read({m: 'a'}).delta, 0, 'resetWindow clears the delta baseline');
    t.equal(calls.read({m: 'a'}).count, 0, 'resetWindow clears the window');
    t.end();
});

test('a ring derives counter rate, latency avg/count and gauge avg from captures', async t => {
    const clock = fakeClock();
    const registry = createRegistry({
        now: clock.now,
        scheduler: clock.scheduler,
        capture: {intervalMs: 1000},
        ring: {
            short: {every: 2, points: 3},
        },
    });
    t.equal(clock.intervals(), 1, 'one timer starts with a ring');
    t.equal(clock.unrefs(), 1, 'the timer is unrefed');

    const calls = registry.counter('calls');
    const latency = registry.latency('latency');
    const gauge = registry.gauge('in_flight');

    calls.inc(1, {m: '*'});
    latency.observe(100, {m: '*'});
    gauge.set(2, {m: '*'});
    registry.capture();

    clock.at(1000);
    calls.inc(3, {m: '*'});
    latency.observe(300, {m: '*'});
    gauge.set(4, {m: '*'});
    registry.capture();

    const history = registry.history();
    const byName = (name: string) =>
        history.series.find(item => item.name === name)?.rings.short[0];
    const counterPoint = byName('calls');
    t.equal(counterPoint?.samples, 2, 'two captures closed the slot');
    t.equal(counterPoint?.rate, 2, 'the counter rate is delta over the slot seconds');
    t.equal(counterPoint?.count, 2, 'the counter counts its deltas');

    const latencyPoint = byName('latency');
    t.equal(latencyPoint?.count, 2, 'the latency ring counts observations');
    t.equal(latencyPoint?.avg, 200, 'the latency ring averages the delta sum by delta count');

    const gaugePoint = byName('in_flight');
    t.equal(gaugePoint?.avg, 3, 'the gauge ring averages its captures');
    t.equal(gaugePoint?.min, 2);
    t.equal(gaugePoint?.max, 4);

    t.equal(history.capture.intervalMs, 1000);
    t.same(history.rings, [{name: 'short', every: 2, points: 3, intervalMs: 2000}]);
    registry.stop();
    t.equal(clock.cleared(), 1, 'stop clears the timer');
    t.end();
});

test('a short slot records samples below every without extrapolating', async t => {
    const clock = fakeClock();
    const registry = createRegistry({
        now: clock.now,
        scheduler: clock.scheduler,
        capture: {intervalMs: 1000},
        ring: {short: {every: 4, points: 3}},
    });
    const calls = registry.counter('calls');
    calls.inc(1, {m: '*'});
    registry.capture();
    clock.at(1000);
    calls.inc(2, {m: '*'});
    registry.capture();
    clock.at(10_000);
    calls.inc(1, {m: '*'});
    registry.capture();

    const history = registry.history();
    const points = history.series.find(item => item.name === 'calls')!.rings.short;
    t.equal(points[0]?.samples, 2, 'the slot kept only the captures it received');
    t.ok(points[0]!.samples < 4, 'samples is less than every');
    t.equal(points[0]?.rate, 0.75, 'the rate divides by the whole slot, not the samples');
    t.equal(points[1]?.samples, 0, 'a slot with nothing is present with zero samples');
    t.equal(points[1]?.rate, 0, 'and no invented rate');
    registry.stop();
    t.end();
});

test('a fractional every is refused and no ring starts no timer', async t => {
    const clock = fakeClock();
    t.throws(
        () =>
            createRegistry({
                scheduler: clock.scheduler,
                capture: {intervalMs: 1000},
                ring: {bad: {every: 1.5, points: 2}},
            }),
        /whole number/,
    );
    const registry = createRegistry({scheduler: clock.scheduler});
    t.equal(clock.intervals(), 0, 'no ring means no timer');
    registry.stop();
    t.end();
});

test('render writes the Prometheus format and delta repeats only changed series', async t => {
    const registry = createRegistry({prefix: 'blong'});
    registry.counter('calls').inc(2, {r: 'demo', a: 'demo.http', t: 'http', m: '*'});
    registry.gauge('in_flight').set(3, {r: 'demo', a: 'demo.http', t: 'http', m: '*'});
    registry.latency('latency').observe(250, {r: 'demo', a: 'demo.http', t: 'http', m: '*'});

    const full = render(registry, {tags: {v: 'dev'}});
    t.equal(
        full,
        [
            '# HELP blong_calls_total Calls answered by adapters.',
            '# TYPE blong_calls_total counter',
            'blong_calls_total{r="demo",a="demo.http",t="http",m="*",v="dev"} 2',
            '# HELP blong_in_flight Calls currently in flight.',
            '# TYPE blong_in_flight gauge',
            'blong_in_flight{r="demo",a="demo.http",t="http",m="*",v="dev"} 3',
            'blong_in_flight_min{r="demo",a="demo.http",t="http",m="*",v="dev"} 3',
            'blong_in_flight_max{r="demo",a="demo.http",t="http",m="*",v="dev"} 3',
            '# HELP blong_latency_seconds Call latency in seconds.',
            '# TYPE blong_latency_seconds summary',
            'blong_latency_seconds_sum{r="demo",a="demo.http",t="http",m="*",v="dev"} 0.25',
            'blong_latency_seconds_count{r="demo",a="demo.http",t="http",m="*",v="dev"} 1',
            'blong_latency_seconds_min{r="demo",a="demo.http",t="http",m="*",v="dev"} 0.25',
            'blong_latency_seconds_max{r="demo",a="demo.http",t="http",m="*",v="dev"} 0.25',
            '',
        ].join('\n'),
        'golden snapshot with one-letter labels and process tags',
    );

    registry.counter('calls').inc(1, {r: 'demo', a: 'demo.http', t: 'http', m: '*'});
    const delta = render(registry, {delta: true, tags: {v: 'dev'}});
    t.equal(
        delta,
        [
            '# HELP blong_calls_total Calls answered by adapters.',
            '# TYPE blong_calls_total counter',
            'blong_calls_total{r="demo",a="demo.http",t="http",m="*",v="dev"} 3',
            '',
        ].join('\n'),
        'delta repeats only what changed, with its metadata',
    );
    t.end();
});

test('label values containing quotes, backslashes and newlines are escaped', async t => {
    const registry = createRegistry({prefix: 'blong'});
    registry.counter('calls').inc(1, {m: 'a"b\\c\nd'});
    const text = render(registry);
    t.match(text, /m="a\\"b\\\\c\\nd"/, 'the label value is escaped');
    t.end();
});

test('metricKind names each family and the registry reads an aggregate or one tagged series', async t => {
    const registry = createRegistry({prefix: 'blong'});
    registry.counter('calls');
    registry.gauge('in_flight');
    registry.latency('latency');
    t.equal(registry.metricKind('calls'), 'counter');
    t.equal(registry.metricKind('in_flight'), 'gauge');
    t.equal(registry.metricKind('latency'), 'latency');
    t.equal(registry.metricKind('missing'), undefined, 'an unregistered name has no kind');

    registry.gauge('in_flight').set(2, {m: 'a'});
    registry.gauge('in_flight').set(5, {m: 'b'});
    t.equal(registry.read('gauge', 'in_flight').value, 7, 'no tags reads the family aggregate');
    t.equal(registry.read('gauge', 'in_flight', {m: 'b'}).value, 5, 'tags read one series');
    t.equal(
        registry.read('gauge', 'in_flight', {m: 'c'}).value,
        0,
        'an unknown tag reads zero without creating a series',
    );
    t.equal(registry.series().length, 2, 'reading does not create series');
    t.end();
});

test('the series cap collapses overflow into m="other" and reports dropped', async t => {
    const registry = createRegistry({prefix: 'blong', maxSeries: 1});
    const calls = registry.counter('calls');
    calls.inc(1, {m: 'a'});
    calls.inc(1, {m: 'b'});
    calls.inc(1, {m: 'c'});
    const series = registry.series();
    t.equal(series.length, 2, 'the cap plus the overflow series');
    t.equal(series.find(item => item.labels.m === 'other')?.value, 2);
    t.ok(registry.dropped > 0, 'the registry reports dropped series');

    const unbounded = createRegistry({prefix: 'blong', maxSeries: 0});
    const unboundedCalls = unbounded.counter('calls');
    for (let i = 0; i < 10; i += 1) unboundedCalls.inc(1, {m: `m${i}`});
    t.equal(unbounded.series().length, 10, 'zero means no cap');
    t.end();
});
