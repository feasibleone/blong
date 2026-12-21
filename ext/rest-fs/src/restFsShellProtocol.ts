/**
 * The shell route's stream protocol: server-sent-event frames carrying JSON values
 * (`stdout`, `stderr`, `exit`, or a gateway `error` frame).
 */

export interface IRestShellEvent {
    type: 'stdout' | 'stderr' | 'exit' | 'error';
    data?: string;
    code?: number;
    reason?: string;
    signal?: string;
    message?: string;
    errorType?: string;
}

const parsePayload = (raw: string): IRestShellEvent | undefined => {
    const data = raw
        .split(/\r?\n/)
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).replace(/^\s/, ''))
        .join('\n');
    if (!data) {return undefined;}
    let value: unknown;
    try {
        value = JSON.parse(data);
    } catch {
        return {type: 'stdout', data};
    }
    if (!value || typeof value !== 'object') {return {type: 'stdout', data: String(value)};}
    const frame = value as {
        type?: string;
        data?: unknown;
        code?: unknown;
        reason?: unknown;
        signal?: unknown;
        error?: {type?: unknown; message?: unknown};
    };
    if (frame.error) {
        return {
            type: 'error',
            ...(typeof frame.error.type === 'string' && {errorType: frame.error.type}),
            message:
                typeof frame.error.message === 'string'
                    ? frame.error.message
                    : 'The shell command failed',
        };
    }
    if (frame.type === 'stdout' || frame.type === 'stderr') {
        return {
            type: frame.type,
            data: typeof frame.data === 'string' ? frame.data : String(frame.data ?? ''),
        };
    }
    if (frame.type === 'exit') {
        return {
            type: 'exit',
            ...(typeof frame.code === 'number' && {code: frame.code}),
            ...(typeof frame.reason === 'string' && {reason: frame.reason}),
            ...(typeof frame.signal === 'string' && {signal: frame.signal}),
        };
    }
    return {type: 'stdout', data};
};

/**
 * Decode a response body into shell events, handling a UTF-8 sequence or an SSE
 * frame split across arbitrary chunk boundaries.
 */
export class RestShellDecoder {
    private buffer = '';
    private readonly decoder = new TextDecoder('utf-8');

    /** Feed one HTTP body chunk and return every complete event it completed. */
    push(chunk: Uint8Array): IRestShellEvent[] {
        this.buffer += this.decoder.decode(chunk, {stream: true});
        return this.drain();
    }

    /** Flush any trailing bytes and frame after the HTTP body ends. */
    end(): IRestShellEvent[] {
        this.buffer += this.decoder.decode();
        const events = this.drain();
        const trailing = this.buffer.trim();
        this.buffer = '';
        if (trailing) {
            const event = parsePayload(trailing);
            if (event) {events.push(event);}
        }
        return events;
    }

    private drain(): IRestShellEvent[] {
        const events: IRestShellEvent[] = [];
        while (true) {
            const match = /\r?\n\r?\n/.exec(this.buffer);
            if (!match || match.index === undefined) {break;}
            const block = this.buffer.slice(0, match.index);
            this.buffer = this.buffer.slice(match.index + match[0].length);
            const event = parsePayload(block);
            if (event) {events.push(event);}
        }
        return events;
    }
}

/** Normalize line endings for the task terminal, preserving text as received. */
export function shellTerminalText(text: string): string {
    return text.replace(/\r?\n/g, '\r\n');
}
