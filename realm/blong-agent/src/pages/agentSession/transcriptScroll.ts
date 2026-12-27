/**
 * Follow-the-bottom as a state machine (`@@D-1554` `@@D-1555`).
 *
 * A scroll event cannot tell a reader from a collapsing card or a browser clamping `scrollTop`, so
 * sticking is changed only by user-driven scroll samples; layout changes and our own writes re-pin
 * while sticking is on and never change it. The module is pure and has no DOM so the rules can be
 * asserted without a browser.
 */

export interface ITranscriptScrollState {
    stick: boolean;
    lastTop: number;
}

export type ITranscriptScrollEvent =
    | {type: 'gesture'; direction: 'up' | 'down'}
    | {type: 'scroll'; top: number; height: number; clientHeight: number; user: boolean}
    | {type: 'layout'; height: number; clientHeight?: number}
    | {type: 'programmatic'; top: number};

export interface ITranscriptScrollResult extends ITranscriptScrollState {
    /** Whether the DOM hook should pin the transcript to its bottom. */
    pin: boolean;
}

export const initialTranscriptScrollState: ITranscriptScrollState = {stick: true, lastTop: 0};

const NEAR_END_PX = 48;
const UPWARD_TOLERANCE_PX = 2;

export const transcriptScrollOf = (
    state: ITranscriptScrollState,
    event: ITranscriptScrollEvent,
): ITranscriptScrollResult => {
    let stick = state.stick;
    let lastTop = state.lastTop;
    let pin = false;

    switch (event.type) {
        case 'gesture':
            // The gesture is the user's intent before the first scroll sample lands.
            if (event.direction === 'up') stick = false;
            break;
        case 'scroll': {
            const fits = event.height <= event.clientHeight + 1;
            const nearEnd = event.height - event.top - event.clientHeight <= NEAR_END_PX;
            if (fits) stick = true;
            else if (event.user) {
                if (event.top < lastTop - UPWARD_TOLERANCE_PX) stick = false;
                else if (nearEnd) stick = true;
            }
            lastTop = event.top;
            pin = stick && (fits || (event.user ? nearEnd : true));
            break;
        }
        case 'layout': {
            if (
                event.clientHeight !== undefined &&
                event.height <= event.clientHeight + 1
            )
                stick = true;
            pin = stick;
            break;
        }
        case 'programmatic': {
            lastTop = event.top;
            pin = stick;
            break;
        }
    }

    return {stick, lastTop, pin};
};
