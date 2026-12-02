/**
 * usePermission — check a single named permission.
 */
import {permissionGranted} from '../lib/permission.js';
import {useAppStore} from '../state/appStore.js';

/**
 * Returns true if the current user has the given permission.
 * Also accepts a boolean override for testing.
 *
 * The comparison normalises both spellings: a model toolbar names the route it opens
 * (`agent.session.start`) while the capability is granted by the handler name
 * (`agentSessionStart`), and a direct map lookup hid buttons the gateway would have allowed.
 */
export function usePermission(permission: string | boolean | undefined | null): boolean {
    const permissions = useAppStore(s => s.auth.permissions);
    return permissionGranted(permissions, permission);
}
