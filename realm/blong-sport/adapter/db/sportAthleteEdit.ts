import {type IMeta, handler} from '@feasibleone/blong';
import {sportAthleteDetails} from '../../meta/model/sportAthleteDetails.ts';

/** `sport.athlete.edit` — writes the person half, the profile half and related rows; the id never moves. */
export default handler(({handler: {partyPersonEdit}, lib: {profileUpdate}, schema}) => ({
    async sportAthleteEdit(params: Record<string, unknown>, $meta: IMeta) {
        const qb = this.config?.context?.queryBuilder;
        return profileUpdate(qb, 'athlete', params, partyPersonEdit as never, $meta as never, {
            subject: 'sport',
            schema,
            details: sportAthleteDetails,
        });
    },
}));
