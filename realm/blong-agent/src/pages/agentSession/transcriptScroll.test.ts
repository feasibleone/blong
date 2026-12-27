import t from 'tap';

import {
    initialTranscriptScrollState,
    transcriptScrollOf,
    type ITranscriptScrollEvent,
    type ITranscriptScrollResult,
} from './transcriptScroll.ts';

/**
 * The scroll-follow rules (`@@D-1554` `@@D-1555`), pinned without a browser.
 */

const step = (
    result: ITranscriptScrollResult,
    event: ITranscriptScrollEvent,
): ITranscriptScrollResult =>
    transcriptScrollOf({stick: result.stick, lastTop: result.lastTop}, event);

const scroll = (
    top: number,
    height: number,
    clientHeight: number,
    user: boolean,
): ITranscriptScrollEvent => ({type: 'scroll', top, height, clientHeight, user});

t.test('growth while stuck pins and stays stuck', async t => {
    const started = transcriptScrollOf(initialTranscriptScrollState, scroll(600, 1000, 400, false));
    t.equal(started.stick, true);
    const grown = step(started, {type: 'layout', height: 1200, clientHeight: 400});
    t.equal(grown.stick, true, 'growth does not unstick');
    t.equal(grown.pin, true, 'and the hook is asked to pin');
});

t.test('collapse while stuck pins and stays stuck', async t => {
    const started = transcriptScrollOf(initialTranscriptScrollState, scroll(600, 1000, 400, false));
    const collapsed = step(started, {type: 'layout', height: 700, clientHeight: 400});
    t.equal(collapsed.stick, true, 'a shrinking transcript is not a reader moving up');
    t.equal(collapsed.pin, true);
});

t.test('a user up-scroll unsticks and later growth does not pin', async t => {
    const started = transcriptScrollOf(initialTranscriptScrollState, scroll(600, 1000, 400, false));
    const up = step(started, scroll(520, 1000, 400, true));
    t.equal(up.stick, false, 'the user moved up');
    t.equal(up.pin, false);
    const grown = step(up, {type: 'layout', height: 1400, clientHeight: 400});
    t.equal(grown.stick, false, 'growth leaves the reader where they are');
    t.equal(grown.pin, false);
});

t.test('a user scroll back to the end re-sticks', async t => {
    const started = transcriptScrollOf(initialTranscriptScrollState, scroll(600, 1000, 400, false));
    const up = step(started, scroll(300, 1000, 400, true));
    t.equal(up.stick, false);
    const back = step(up, scroll(580, 1000, 400, true));
    t.equal(back.stick, true, 'within 48px of the end is watching again');
    const grown = step(back, {type: 'layout', height: 1300, clientHeight: 400});
    t.equal(grown.pin, true);
});

t.test('programmatic and layout samples leave stick unchanged', async t => {
    const unstuck = step(
        transcriptScrollOf(initialTranscriptScrollState, scroll(600, 1000, 400, false)),
        scroll(200, 1000, 400, true),
    );
    t.equal(unstuck.stick, false);
    const ownWrite = step(unstuck, scroll(200, 1000, 400, false));
    t.equal(ownWrite.stick, false, 'our own write never turns sticking on');
    t.equal(ownWrite.pin, false);
    const layout = step(unstuck, {type: 'layout', height: 1500, clientHeight: 400});
    t.equal(layout.stick, false);
    t.equal(layout.pin, false);
    const programmatic = step(unstuck, {type: 'programmatic', top: 600});
    t.equal(programmatic.stick, false);
    t.equal(programmatic.pin, false);
});

t.test('content that fits is stuck', async t => {
    const started = transcriptScrollOf(initialTranscriptScrollState, scroll(100, 100, 400, true));
    t.equal(started.stick, true, 'there is no off-end position');
    t.equal(started.pin, true);
});

t.test('an upward gesture unsticks before the scroll sample arrives', async t => {
    const started = transcriptScrollOf(initialTranscriptScrollState, scroll(600, 1000, 400, false));
    const gesture = step(started, {type: 'gesture', direction: 'up'});
    t.equal(gesture.stick, false);
});
