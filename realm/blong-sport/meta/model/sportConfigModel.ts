import {model} from '@feasibleone/blong';

/**
 * `sportConfigModel` — the sport realm's contribution to the configuration editor.
 *
 * A part model registers no page and no menu entry (`pages: 'none'`); the configuration editor
 * auto-discovers it and places its schema and cards under the realm key `sport`, which is the key
 * the stored document uses.
 */
export default model(
    () =>
        async function sportConfigModel() {
            return {
                subject: 'sport',
                object: 'config',
                pages: 'none',
                schema: {
                    properties: {
                        sport: {
                            title: 'Sport',
                            properties: {
                                competition: {
                                    type: 'object',
                                    title: 'Competition',
                                    properties: {
                                        defaultRoundCount: {
                                            title: 'Default rounds',
                                            type: 'integer',
                                        },
                                    },
                                },
                                club: {
                                    type: 'object',
                                    title: 'Club',
                                    properties: {
                                        renewalNoticeDays: {
                                            title: 'Renewal notice (days)',
                                            type: 'integer',
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                cards: {
                    competition: {
                        label: 'Sport',
                        widgets: [
                            'sport.competition.defaultRoundCount',
                            'sport.club.renewalNoticeDays',
                        ],
                    },
                },
            };
        },
);
