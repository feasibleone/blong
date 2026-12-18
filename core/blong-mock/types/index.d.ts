import type { IAdapter, IHandlerProxy, IModelSpec, IObjectSchema, ValidationFn } from '@feasibleone/blong';
import './lukaot.ts';
export { modelWarnings, withDefaults } from './defaults.ts';
export declare function mock(this: IAdapter<{
    context: {
        fixtureData?: Record<string, Record<string, Record<string, unknown>[]>>;
        subjectObject?: Record<string, Record<string, IModelSpec>>;
    };
    portal?: object;
}, object>, models: IModelSpec[], blong: IHandlerProxy<unknown>): Promise<Record<string, () => Promise<object>>>;
export declare function validation(models: IModelSpec[], schemas?: IObjectSchema): Record<string, ValidationFn>;
