import {type IMeta, handler} from '@feasibleone/blong';
import {sportAthleteDetails} from '../../meta/model/sportAthleteDetails.ts';

/** `sport.athlete.add` — the person is created by party, the profile and related rows in one transaction. */
export default handler(({handler: {partyPersonAdd}, lib: {profileCreate}, schema}) => ({
    async sportAthleteAdd(params: Record<string, unknown>, $meta: IMeta) {
        const qb = this.config?.context?.queryBuilder;
        return profileCreate(qb, 'athlete', params, partyPersonAdd as never, $meta as never, {
            subject: 'sport',
            schema,
            details: sportAthleteDetails,
        });
    },
}));
