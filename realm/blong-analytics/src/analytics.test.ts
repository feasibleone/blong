import {test} from 'tap';
import {
    gtagBootstrapArgs,
    gtagLoaderUrl,
    measurementIdOf,
    pageLocationOf,
    pageViewOf,
    startAnalyticsSession,
    type IAnalyticsPageView,
    type IAnalyticsStore,
} from './analytics.ts';

test('analytics is off without a valid measurement account', t => {
    t.equal(measurementIdOf(undefined), undefined, 'no document');
    t.equal(measurementIdOf({}), undefined, 'no analytics block');
    t.equal(measurementIdOf({analytics: {}}), undefined, 'no measurement id');
    t.equal(measurementIdOf({analytics: {measurementId: ''}}), undefined, 'empty id');
    t.equal(
        measurementIdOf({analytics: {measurementId: 'UA-12345'}}),
        undefined,
        'a Universal Analytics id is not a GA4 id',
    );
    t.equal(
        measurementIdOf({analytics: {measurementId: 'not-a-tag'}}),
        undefined,
        'a malformed id is inert',
    );
    t.equal(
        measurementIdOf({analytics: {measurementId: 42}}),
        undefined,
        'a non-string id is inert',
    );
    t.end();
});

test('a valid measurement account enables the tag', t => {
    t.equal(
        measurementIdOf({analytics: {measurementId: 'G-ABC123'}}),
        'G-ABC123',
        'the GA4 id is accepted',
    );
    t.equal(
        measurementIdOf({analytics: {measurementId: '  G-ABC123  '}}),
        'G-ABC123',
        'the id is trimmed',
    );
    t.equal(
        gtagLoaderUrl('G-ABC123'),
        'https://www.googletagmanager.com/gtag/js?id=G-ABC123',
        'the loader URL names the account',
    );
    const now = new Date('2026-12-18T00:00:00.000Z');
    t.same(
        gtagBootstrapArgs('G-ABC123', now),
        [
            ['js', now],
            ['config', 'G-ABC123', {send_page_view: false}],
        ],
        'the tag configures with automatic page views off',
    );
    t.end();
});

test('a page view maps the active tab to its title and method path', t => {
    const tab = {
        id: 'sport.athlete.browse:{}',
        title: 'Athletes',
        actionName: 'sport.athlete.browse',
    };
    t.equal(
        pageLocationOf('https://portal.example/s/', 'sport.athlete.browse'),
        'https://portal.example/s/sport.athlete.browse',
        'the tab method is appended to the document path',
    );
    t.equal(
        pageLocationOf('/s/?tab=1#section', '/sport.athlete.browse'),
        '/s/sport.athlete.browse',
        'a relative URL drops its query and hash',
    );
    t.same(
        pageViewOf(tab, undefined, 'https://portal.example/s/'),
        {
            page_title: 'Athletes',
            page_location: 'https://portal.example/s/sport.athlete.browse',
        },
        'the first activation is a view',
    );
    t.equal(
        pageViewOf(tab, tab.id, 'https://portal.example/s/'),
        undefined,
        'the unchanged active tab is not another view',
    );
    // Closing the only tab makes the active id null; reopening the same page is a new view.
    t.equal(pageViewOf(undefined, tab.id, 'https://portal.example/s/'), undefined, 'no tab');
    t.same(
        pageViewOf(tab, null, 'https://portal.example/s/'),
        {
            page_title: 'Athletes',
            page_location: 'https://portal.example/s/sport.athlete.browse',
        },
        'a closed-and-reopened page is a new view',
    );
    t.end();
});

test('the session reports one page_view per tab activation', t => {
    const tabs = [
        {id: 'a', title: 'Alpha', actionName: 'alpha.browse'},
        {id: 'b', title: 'Beta', actionName: 'beta.browse'},
    ];
    let state: {activeTabId: string | null; tabs: typeof tabs} = {activeTabId: null, tabs: []};
    const listeners = new Set<() => void>();
    const store: IAnalyticsStore = {
        getState: () => ({portal: state}),
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    const views: IAnalyticsPageView[] = [];
    const setState = (next: typeof state) => {
        state = next;
        for (const listener of listeners) listener();
    };
    const stop = startAnalyticsSession(store, view => views.push(view), () => 'https://p/s/');

    t.same(views, [], 'no view while no tab is open');

    setState({activeTabId: 'a', tabs: [tabs[0]]});
    t.same(views, [{page_title: 'Alpha', page_location: 'https://p/s/alpha.browse'}], 'open');

    setState({activeTabId: 'a', tabs: [tabs[0]]});
    t.equal(views.length, 1, 'a repeated render of the same tab is not a view');

    setState({activeTabId: 'b', tabs});
    t.same(
        views[1],
        {page_title: 'Beta', page_location: 'https://p/s/beta.browse'},
        'switch',
    );
    t.equal(views.length, 2);

    setState({activeTabId: 'a', tabs});
    t.equal(views.length, 3, 'switching back reports the page again');

    setState({activeTabId: null, tabs: [tabs[0]]});
    t.equal(views.length, 3, 'closing the active tab reports nothing');
    setState({activeTabId: 'a', tabs: [tabs[0]]});
    t.equal(views.length, 4, 'reopening the same page reports a new view');

    stop();
    setState({activeTabId: 'b', tabs});
    t.equal(views.length, 4, 'the subscription is torn down');

    // A page opened before the mount is the first view.
    const initial: IAnalyticsPageView[] = [];
    const liveStore: IAnalyticsStore = {
        getState: () => ({portal: {activeTabId: 'a', tabs: [tabs[0]]}}),
        subscribe: () => () => undefined,
    };
    startAnalyticsSession(liveStore, view => initial.push(view), () => 'https://p/s/')();
    t.equal(initial.length, 1, 'first activation after installation is a view');
    t.end();
});
