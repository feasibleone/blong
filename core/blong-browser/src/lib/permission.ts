/**
 * Capability names in the form the gateway compares them.
 *
 * `access.authorization.list` strips dots and case, so `sport.athlete.find` and `accessUserFind`
 * are the same action. A realm spells an action the way its handler is named, while a model spec
 * names the route it calls, and a page that compared the raw strings hid a button the server would
 * have allowed (`@@D-1054`).
 */
export const normalizeMethodId = (name: string): string => name.toLowerCase().replaceAll('.', '');

/**
 * Whether the session holds a permission, under either spelling.
 *
 * The store keeps the map the login returned; its keys are the names the capabilities were granted
 * by, not necessarily the spelling the page asks for. Both sides are normalised here so a dotted
 * route and a camelCase capability agree.
 */
export function permissionGranted(
    permissions: Record<string, boolean> | boolean,
    permission: string | boolean | null | undefined,
): boolean {
    if (typeof permissions === 'boolean') return permissions;
    if (permission == null) return true;
    if (typeof permission === 'boolean') return permission;
    const wanted = normalizeMethodId(permission);
    for (const [name, value] of Object.entries(permissions)) {
        if (value === true && normalizeMethodId(name) === wanted) return true;
    }
    return false;
}
