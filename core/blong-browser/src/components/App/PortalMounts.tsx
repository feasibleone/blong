import type React from 'react';
import {useEffect, useState} from 'react';
import {useBlong} from '../../context/BlongContext.js';

type ComponentHandler = (params: object, $meta: object) => Promise<unknown>;
interface IMount {
    name: string;
    component: React.ComponentType;
}

/**
 * Resolve and render the portal's `mount` entries (`ui.portal.portal.mount`).
 *
 * Each name is a `component/<name>` handler answering with a React component (or an object carrying
 * one). A missing or failing handler is ignored: a mount must never keep the portal from painting.
 */
export function PortalMounts({names}: {names?: string[]}) {
    const {handler} = useBlong();
    const [mounts, setMounts] = useState<IMount[]>([]);
    const key = (names ?? []).join('\u0000');

    useEffect(() => {
        let cancelled = false;
        const list = key ? key.split('\u0000') : [];
        void Promise.all(
            list.map(async name => {
                try {
                    const call = (handler as unknown as Record<string, ComponentHandler | undefined>)[
                        `component/${name}`
                    ];
                    if (typeof call !== 'function') return undefined;
                    const resolved = await call({}, {});
                    if (typeof resolved === 'function') {
                        return {name, component: resolved as React.ComponentType};
                    }
                    if (resolved && typeof resolved === 'object' && 'component' in resolved) {
                        const component = (resolved as {component?: unknown}).component;
                        if (typeof component === 'function') {
                            return {name, component: component as React.ComponentType};
                        }
                        if (component && typeof component === 'object' && 'then' in component) {
                            return {name, component: (await component) as React.ComponentType};
                        }
                    }
                } catch {
                    // A failed mount leaves the portal working without it.
                }
                return undefined;
            }),
        ).then(found => {
            if (!cancelled) setMounts(found.filter(Boolean) as IMount[]);
        });
        return () => {
            cancelled = true;
        };
    }, [handler, key]);

    if (!mounts.length) return null;
    return (
        <>
            {mounts.map(({name, component: Component}) => (
                <Component key={`${key}:${name}`} />
            ))}
        </>
    );
}
