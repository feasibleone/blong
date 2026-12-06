import type {IAgentPeakHours} from '@feasibleone/blong';

/**
 * `peakWindow.ts` — whether an account is inside the hours its provider charges more (`@@D-1110`).
 *
 * The window list is the account's, because the prices are: DeepSeek halves its rate outside
 * `01:00–04:00` and `06:00–10:00` UTC on weekdays, while a provider billed by the token has no such
 * calendar. A worker inside one of these windows starts nothing — it is not a failure, it is a
 * cheaper hour later — and the tag it leaves says so (`@@D-1111`).
 *
 * Three readings of a window are worth pinning: a window is half-open (`from` counts, `to` does
 * not), a window may wrap midnight (`22:00–02:00`), and a day list narrows the window to the
 * weekdays it names. The time is read in the account's own `timezone`, UTC when it names none.
 */

/** The parts of an instant in a timezone, as the comparison needs them. */
const partsOf = (now: Date, timezone: string): {weekday: string; minutes: number} => {
    const format = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    });
    const parts = format.formatToParts(now);
    const read = (type: string): string => parts.find(part => part.type === type)?.value ?? '';
    const hour = Number(read('hour'));
    const minute = Number(read('minute'));
    return {
        weekday: read('weekday'),
        minutes: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
    };
};

/** `HH:MM` as a minute of the day, or `undefined` when it is not a time. */
const minuteOf = (text: string): number | undefined => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
    if (!match) return undefined;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return undefined;
    return hour * 60 + minute;
};

/** Whether the weekday a window names applies on this day; no list means every day. */
const dayApplies = (window: IAgentPeakHours['windows'][number], weekday: string): boolean => {
    const days = window.days ?? [];
    if (days.length === 0) return true;
    const wanted = weekday.slice(0, 3).toLowerCase();
    return days.some(day => day.slice(0, 3).toLowerCase() === wanted);
};

/**
 * Whether `now` is inside one of the account's peak windows.
 *
 * A window that does not parse is ignored rather than treated as always: a deployment that mistyped
 * a time should run its work at the price it expected to pay, not refuse to work at all.
 */
export const inPeakWindow = (
    peak: IAgentPeakHours | undefined,
    now: Date = new Date(),
): boolean => {
    const windows = peak?.windows ?? [];
    if (windows.length === 0) return false;
    const {weekday, minutes} = partsOf(now, peak?.timezone ?? 'UTC');
    for (const window of windows) {
        if (!dayApplies(window, weekday)) continue;
        const from = minuteOf(window.from);
        const to = minuteOf(window.to);
        if (from === undefined || to === undefined) continue;
        // `from > to` wraps midnight, which is how a nightly window is written.
        if (from <= to ? minutes >= from && minutes < to : minutes >= from || minutes < to)
            return true;
    }
    return false;
};
