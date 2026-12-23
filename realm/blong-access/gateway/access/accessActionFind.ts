import {validation} from '@feasibleone/blong';

/**
 * `access.action.find` — explicit read validation for a browse-only access model.
 *
 * The model is no longer `public: true` (so `subject.validation` publishes no
 * generated CRUD writes); this route keeps the page's read reachable.
 */
export default validation(
    async ({lib: {type}}) =>
        function accessActionFind() {
            return {
                params: type.Unknown(),
                result: type.Unknown(),
                description: 'Find action with optional paging',
            };
        },
);
