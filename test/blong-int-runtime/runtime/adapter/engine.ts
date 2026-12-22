import {adapter} from '@feasibleone/blong';
import type {IAgentEngineAccount} from '@feasibleone/blong/types';

export interface IEngineConfig {
    accounts?: Record<string, IAgentEngineAccount>;
}

export default adapter<IEngineConfig>(() => ({
    extends: 'adapter.engine',
    activation: {
        default: {
            namespace: 'engine',
            accounts: {
                step: {
                    kind: 'sim',
                    mode: 'step',
                    script: [
                        {
                            toolCall: {
                                toolName: 'writeFile',
                                args: {path: 'NOTES.md', content: 'ready'},
                            },
                        },
                        {text: 'step done'},
                    ],
                },
                native: {
                    kind: 'sim',
                    mode: 'native',
                    workspaceRoot: '/runtime/workspaces/native',
                    githubLogin: 'runtime-bot',
                    script: [
                        {text: 'native one'},
                        {toolCall: {toolName: 'readFile', args: {path: 'NOTES.md'}}},
                        {text: 'native end'},
                    ],
                },
                parked: {
                    kind: 'sim',
                    mode: 'native',
                    script: [
                        {suspend: {promptId: 'parked-1', question: 'Keep going?'}},
                        {text: 'resumed after answer'},
                    ],
                },
                unavailable: {
                    kind: 'mystery' as IAgentEngineAccount['kind'],
                    mode: 'step',
                    script: [{text: 'never reached'}],
                },
            },
        },
        integration: {
            accounts: {},
        },
    },
}));
