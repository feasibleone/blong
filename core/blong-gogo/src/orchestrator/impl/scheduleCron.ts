/**
 * Five-field cron for the schedule base, evaluated in a job's IANA time zone.
 *
 * The dialect is the one an operator copies from `crontab(5)`: numeric fields, `7` accepted as
 * Sunday, and Vixie's OR rule when both day-of-month and day-of-week are restricted. Month and
 * weekday names are refused rather than parsed as `NaN` (@@D-1126).
 */

export interface IParsedCronField {
    values: number[];
    restricted: boolean;
}

export interface IParsedCron {
    minute: IParsedCronField;
    hour: IParsedCronField;
    dayOfMonth: IParsedCronField;
    month: IParsedCronField;
    dayOfWeek: IParsedCronField;
}

interface IWallTime {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
}

const FIELD_NAMES = ['minute', 'hour', 'day-of-month', 'month', 'day-of-week'] as const;
const FIELD_RANGES: ReadonlyArray<[number, number]> = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
];

function parseNumber(value: string, field: string, min: number, max: number): number {
    if (!/^\d+$/.test(value)) {
        throw new Error(`cron ${field} field '${value}' is not a number`);
    }
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
        throw new Error(`cron ${field} field '${value}' is outside ${min}-${max}`);
    }
    return number;
}

function parseField(
    raw: string,
    field: string,
    min: number,
    max: number,
    normalize?: (value: number) => number,
): IParsedCronField {
    const trimmed = raw.trim();
    if (!trimmed) throw new Error(`cron ${field} field is empty`);
    const values = new Set<number>();
    const parts = trimmed.split(',');
    for (const rawPart of parts) {
        const part = rawPart.trim();
        if (!part) throw new Error(`cron ${field} field has an empty list item`);
        if (/[A-Za-z]/.test(part)) {
            throw new Error(`cron ${field} field accepts numbers only, not '${part}'`);
        }
        const [rangePart, stepPart, extra] = part.split('/');
        if (extra !== undefined) throw new Error(`cron ${field} field '${part}' has too many steps`);
        let step = 1;
        if (stepPart !== undefined) {
            if (!/^\d+$/.test(stepPart) || Number(stepPart) < 1) {
                throw new Error(`cron ${field} field step '${stepPart}' must be a positive integer`);
            }
            step = Number(stepPart);
        }
        let start: number;
        let end: number;
        if (rangePart === '*') {
            start = min;
            end = max;
        } else if (rangePart.includes('-')) {
            const [left, right, more] = rangePart.split('-');
            if (more !== undefined) {
                throw new Error(`cron ${field} field range '${rangePart}' is malformed`);
            }
            start = parseNumber(left!, field, min, max);
            end = parseNumber(right!, field, min, max);
            if (end < start) {
                throw new Error(`cron ${field} field range '${rangePart}' ends before it starts`);
            }
        } else {
            start = parseNumber(rangePart!, field, min, max);
            end = stepPart !== undefined ? max : start;
        }
        for (let value = start; value <= end; value += step) {
            values.add(normalize ? normalize(value) : value);
        }
    }
    if (values.size === 0) throw new Error(`cron ${field} field matches nothing`);
    return {
        values: [...values].sort((a, b) => a - b),
        restricted: !trimmed.startsWith('*'),
    };
}

/** Parse a five-field cron expression, refusing names and out-of-range values. */
export function cronParse(expression: string): IParsedCron {
    if (typeof expression !== 'string') {
        throw new Error('cron expression must be a string');
    }
    const fields = expression.trim().split(/\s+/);
    if (fields.length !== 5) {
        throw new Error(
            `cron expression must have five fields (${FIELD_NAMES.join(' ')}): '${expression}'`,
        );
    }
    const parsed = fields.map((field, index) =>
        parseField(
            field,
            FIELD_NAMES[index]!,
            FIELD_RANGES[index]![0],
            FIELD_RANGES[index]![1],
            index === 4 ? value => (value === 7 ? 0 : value) : undefined,
        ),
    );
    return {
        minute: parsed[0]!,
        hour: parsed[1]!,
        dayOfMonth: parsed[2]!,
        month: parsed[3]!,
        dayOfWeek: parsed[4]!,
    };
}

/** Whether an expression parses; the message is `cronParse`'s own. */
export function cronValidate(expression: string): boolean {
    try {
        cronParse(expression);
        return true;
    } catch {
        return false;
    }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
    let instance = formatters.get(timeZone);
    if (!instance) {
        instance = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });
        formatters.set(timeZone, instance);
    }
    return instance;
}

function partsInZone(ms: number, timeZone: string) {
    const parts = formatter(timeZone).formatToParts(new Date(ms));
    const values: Record<string, number> = {};
    for (const part of parts) {
        if (part.type === 'literal') continue;
        values[part.type] = Number(part.value);
    }
    const hour = values.hour === 24 ? 0 : (values.hour ?? 0);
    return {
        year: values.year ?? 0,
        month: values.month ?? 1,
        day: values.day ?? 1,
        hour,
        minute: values.minute ?? 0,
        second: values.second ?? 0,
    };
}

function zoneOffset(ms: number, timeZone: string): number {
    const parts = partsInZone(ms, timeZone);
    const asUTC = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
    );
    return asUTC - Math.floor(ms / 1000) * 1000;
}

/**
 * The earlier UTC instant matching a wall-clock time, or `undefined` when that wall time does not
 * exist (the spring-forward gap). The probes pick up both sides of a DST change so a repeated
 * wall time resolves to the earlier instant.
 */
function resolveWallTime(wall: IWallTime, timeZone: string): number | undefined {
    const wallMs = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, 0);
    const offsets = new Set<number>();
    for (const probe of [-48, -24, 0, 24, 48]) {
        offsets.add(zoneOffset(wallMs + probe * 3_600_000, timeZone));
    }
    let earliest: number | undefined;
    for (const offset of offsets) {
        const instant = wallMs - offset;
        const parts = partsInZone(instant, timeZone);
        if (
            parts.year === wall.year &&
            parts.month === wall.month &&
            parts.day === wall.day &&
            parts.hour === wall.hour &&
            parts.minute === wall.minute &&
            parts.second === 0 &&
            (earliest === undefined || instant < earliest)
        ) {
            earliest = instant;
        }
    }
    return earliest;
}

function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dayMatches(parsed: IParsedCron, year: number, month: number, day: number): boolean {
    const dom = parsed.dayOfMonth.values.includes(day);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const dow = parsed.dayOfWeek.values.includes(weekday);
    if (parsed.dayOfMonth.restricted && parsed.dayOfWeek.restricted) return dom || dow;
    if (parsed.dayOfMonth.restricted) return dom;
    if (parsed.dayOfWeek.restricted) return dow;
    return true;
}

function incrementMinute(wall: IWallTime): void {
    wall.minute += 1;
    if (wall.minute < 60) return;
    wall.minute = 0;
    wall.hour += 1;
    if (wall.hour < 24) return;
    wall.hour = 0;
    wall.day += 1;
    const dim = daysInMonth(wall.year, wall.month);
    if (wall.day <= dim) return;
    wall.day = 1;
    wall.month += 1;
    if (wall.month <= 12) return;
    wall.month = 1;
    wall.year += 1;
}

function asMillis(value: Date | number | string): number {
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return value;
    return new Date(value).getTime();
}

/**
 * The first occurrence strictly after `after`, in `timeZone` (UTC when omitted).
 *
 * The search walks wall-clock fields with carry rather than minute by minute, so a sparse
 * expression such as `0 0 29 2 *` costs a handful of steps per year.
 */
export function cronNext(
    expression: string,
    after: Date | number | string,
    timeZone = 'UTC',
): Date {
    const parsed = cronParse(expression);
    const afterMs = asMillis(after);
    if (!Number.isFinite(afterMs)) throw new Error('cronNext needs a valid instant');
    const zone = timeZone || 'UTC';
    const parts = partsInZone(afterMs, zone);
    const wall: IWallTime = {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
    };
    incrementMinute(wall);

    const minutes = parsed.minute.values;
    const hours = parsed.hour.values;
    const months = parsed.month.values;
    const maxYear = parts.year + 100;
    let guard = 0;
    while (wall.year <= maxYear) {
        if (++guard > 500_000) {
            throw new Error(
                `cron '${expression}' has no occurrence after ${new Date(afterMs).toISOString()}`,
            );
        }
        if (!months.includes(wall.month)) {
            const nextMonth = months.find(month => month > wall.month);
            if (nextMonth === undefined) {
                wall.year += 1;
                wall.month = months[0]!;
            } else {
                wall.month = nextMonth;
            }
            wall.day = 1;
            wall.hour = 0;
            wall.minute = 0;
            continue;
        }
        if (wall.minute > 59) {
            wall.minute = 0;
            wall.hour += 1;
        }
        if (wall.hour > 23) {
            wall.hour = 0;
            wall.day += 1;
        }
        const dim = daysInMonth(wall.year, wall.month);
        if (wall.day > dim) {
            wall.day = 1;
            wall.month += 1;
            if (wall.month > 12) {
                wall.month = 1;
                wall.year += 1;
            }
            wall.hour = 0;
            wall.minute = 0;
            continue;
        }
        if (!dayMatches(parsed, wall.year, wall.month, wall.day)) {
            wall.day += 1;
            wall.hour = 0;
            wall.minute = 0;
            continue;
        }
        if (!hours.includes(wall.hour)) {
            const nextHour = hours.find(hour => hour > wall.hour);
            if (nextHour === undefined) {
                wall.day += 1;
                wall.hour = 0;
                wall.minute = 0;
            } else {
                wall.hour = nextHour;
                wall.minute = 0;
            }
            continue;
        }
        if (!minutes.includes(wall.minute)) {
            const nextMinute = minutes.find(minute => minute > wall.minute);
            if (nextMinute === undefined) {
                wall.hour += 1;
                wall.minute = 0;
                continue;
            }
            wall.minute = nextMinute;
        }
        const instant = resolveWallTime(wall, zone);
        if (instant === undefined || instant <= afterMs) {
            incrementMinute(wall);
            continue;
        }
        return new Date(instant);
    }
    throw new Error(
        `cron '${expression}' has no occurrence within 100 years after ${new Date(afterMs).toISOString()}`,
    );
}
