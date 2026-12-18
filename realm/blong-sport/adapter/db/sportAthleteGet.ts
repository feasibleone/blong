import {handler} from '@feasibleone/blong';
import {sportAthleteDetails} from '../../meta/model/sportAthleteDetails.ts';

/** `sport.athlete.get` — one flat person + athlete row with its declared related tables. */
export default handler(({lib: {profileGet}, schema}) => ({
    async sportAthleteGet(params: Record<string, unknown>) {
        const qb = this.config?.context?.queryBuilder;
        return profileGet(qb, 'athlete', params, {
            subject: 'sport',
            schema,
            details: sportAthleteDetails,
        });
    },
}));
