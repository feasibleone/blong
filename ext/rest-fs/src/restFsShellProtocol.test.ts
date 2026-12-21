import assert from 'node:assert/strict';
import test from 'node:test';

import {RestShellDecoder, shellTerminalText} from './restFsShellProtocol.ts';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

test('decoder handles frames and UTF-8 split across chunks', () => {
    const decoder = new RestShellDecoder();
    const frame = Buffer.from(
        'data: {"type":"stdout","data":"héllo 😀\\n"}\n\n' +
            'data: {"type":"stderr","data":"oops"}\n\n' +
            'data: {"type":"exit","code":7}\n\n',
    );
    const emojiAt = frame.indexOf(Buffer.from('😀'));
    assert.ok(emojiAt > 0);
    assert.deepEqual(decoder.push(new Uint8Array(frame.subarray(0, emojiAt + 2))), []);
    const events = decoder.push(new Uint8Array(frame.subarray(emojiAt + 2)));
    assert.deepEqual(events, [
        {type: 'stdout', data: 'héllo 😀\n'},
        {type: 'stderr', data: 'oops'},
        {type: 'exit', code: 7},
    ]);
});

test('decoder skips keepalive comments and reports error frames', () => {
    const decoder = new RestShellDecoder();
    const events = decoder.push(
        bytes(': keepalive\n\ndata: {"error":{"type":"fs.shellDisabled","message":"disabled"}}\n\n'),
    );
    assert.deepEqual(events, [
        {type: 'error', errorType: 'fs.shellDisabled', message: 'disabled'},
    ]);
    assert.deepEqual(decoder.end(), []);
});

test('terminal text keeps LF to CRLF normalization', () => {
    assert.equal(shellTerminalText('a\nb\r\nc'), 'a\r\nb\r\nc');
});
