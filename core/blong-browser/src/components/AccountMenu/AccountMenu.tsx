import './AccountMenu.css';

import React, {useEffect, useMemo, useRef} from 'react';
import {useBlong} from '../../context/BlongContext.js';
import {useText} from '../../hooks/useText.js';
import {isAuthError, promptLogin} from '../../lib/authError.js';
import {deriveInitials} from '../../lib/initials.js';
import type {MenuItem} from '../../primereact/shell.js';
import {Avatar, Menu} from '../../primereact/shell.js';
import {useAppStore} from '../../state/appStore.js';
import {BlobImage} from '../BlobImage/BlobImage.js';

/**
 * AccountMenu — the top-right account element in the portal menubar.
 *
 * Renders an avatar showing the current user's initials (derived from the
 * store profile — populated from the configured profile-get method — falling
 * back to a generic user icon). Clicking it opens a small menu with:
 *   - "Profile" — opens the configured profile page as a portal tab
 *   - "Sign out" — revokes the session and resets auth state
 *
 * The profile wiring is config-driven (see `IPortalConfig.profile`): `page`
 * is the component method that returns the profile page, `get` is the server
 * method returning the caller's own profile for the avatar. When neither is
 * configured the avatar still renders but only offers "Sign out".
 */
export interface IAccountMenuProps {
    /** Component method that opens the profile page (e.g. 'access.user.profile'). */
    profilePage?: string;
    /** Server method returning the caller's profile (e.g. 'access.profile.get'). */
    profileGet?: string;
}

/** The menubar avatar's box, in pixels — the photograph and the initials fill the same circle. */
const AVATAR_SIZE = 32;

/** A raw profile-get result — shaped loosely so both access-profile and IUserProfile shapes work. */
interface IProfileData {
    actorId?: string;
    userId?: string;
    firstName?: string;
    lastName?: string;
    userName?: string;
    emailAddress?: string;
    initials?: string;
    language?: string;
    preferredLanguage?: string;
    /** access.profile.get nests the personal-name fields under `person`. */
    person?: {firstName?: string; lastName?: string; photoUrl?: string | null};
    /** The photograph itself: a `blob://` reference or an external URL (`@@D-842`). */
    photoUrl?: string | null;
}

/** The runtime handler proxy — any method key, called with (params, $meta). */
type HandlerCall = (params: object, meta: object) => Promise<unknown>;

export function AccountMenu({profilePage, profileGet}: IAccountMenuProps) {
    const {handler} = useBlong();
    const profile = useAppStore(s => s.auth.profile);
    const isAuthenticated = useAppStore(s => s.auth.isAuthenticated);
    const portalConfig = useAppStore(s => s.portal.portalConfig);
    const setProfile = useAppStore(s => s.setProfile);
    const openTab = useAppStore(s => s.openTab);
    const menuRef = useRef<Menu>(null);

    // Props win over the portal config (which is populated asynchronously).
    const page = profilePage ?? portalConfig?.profile?.page;
    const get = profileGet ?? portalConfig?.profile?.get;

    const profileLabel = useText('Profile');
    const signOutLabel = useText('Sign out');

    // Populate the store profile from the configured profile-get method so the
    // avatar shows the user's initials right after login (best-effort).
    //
    // Gated on an established session: the call reaches the server through the
    // gateway broker, which exists only once a session does, so an anonymous
    // load of the portal would otherwise answer `remote.bindingFailed` and put
    // an error dialog in front of the login screen.
    useEffect(() => {
        if (!get || !isAuthenticated) return;
        let cancelled = false;
        void (async () => {
            try {
                const data = (await (handler as Record<string, HandlerCall>)[get](
                    {},
                    {},
                )) as IProfileData;
                if (cancelled || !data) return;
                const firstName = data.person?.firstName ?? data.firstName;
                const lastName = data.person?.lastName ?? data.lastName;
                const name =
                    [firstName, lastName].filter(Boolean).join(' ') ||
                    data.userName ||
                    data.emailAddress ||
                    '';
                setProfile({
                    actorId: data.actorId ?? data.userId ?? '',
                    name: name || undefined,
                    initials: data.initials ?? undefined,
                    language: data.language ?? data.preferredLanguage ?? undefined,
                    // The profile page calls `setProfile` after a save, so a replaced
                    // photograph reaches this avatar without a reload (`@@D-842`).
                    photoUrl: data.person?.photoUrl ?? data.photoUrl ?? undefined,
                });
            } catch {
                // Profile fetch is best-effort — the avatar falls back to the
                // generic user icon.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [get, handler, setProfile, isAuthenticated]);

    const initials = useMemo(() => profile?.initials ?? deriveInitials(profile?.name), [profile]);

    const onLogout = React.useCallback(async () => {
        // Server-side revoke (closes the session + clears the restore cookie)
        // then resets the local auth state.
        await handler.authLogout({}, {});
    }, [handler]);

    const openProfile = React.useCallback(async () => {
        if (!page) return;
        try {
            const resolved = (await (handler as Record<string, HandlerCall>)[`component/${page}`](
                {},
                {},
            )) as {
                title?: string;
                component: () => Promise<React.ComponentType>;
            };
            const component = await resolved.component();
            openTab({
                id: `page-${page}`,
                actionName: page,
                title: resolved.title ?? profileLabel ?? '',
                component,
            });
        } catch (err) {
            // The tab stays closed; an auth failure raises the login popup and a
            // non-auth failure is reported once through the error dialog.
            if (isAuthError(err)) {
                promptLogin();
            } else if (!useAppStore.getState().error) {
                const failure = err as {type?: string; message?: string; print?: string};
                useAppStore.getState().showError({
                    type: failure.type ?? 'error.component.load',
                    message: failure.message ?? String(err),
                    print: failure.print,
                });
            }
        }
    }, [page, handler, openTab, profileLabel]);

    const model = useMemo<MenuItem[]>(() => {
        const items: MenuItem[] = [];
        if (page) {
            items.push({
                label: profileLabel,
                icon: 'pi pi-user',
                command: () => void openProfile(),
            });
            items.push({separator: true});
        }
        items.push({label: signOutLabel, icon: 'pi pi-sign-out', command: () => void onLogout()});
        return items;
    }, [page, profileLabel, signOutLabel, openProfile, onLogout]);

    return (
        <div className="blong-account-menu">
            {profile?.photoUrl ? (
                // A person who has a photograph gets it; the initials are the fallback for one who
                // has not chosen one, and the picture's own error path falls back to them too
                // (`@@D-842`).
                <span
                    className="blong-account-menu__avatar blong-account-menu__photo"
                    onClick={e => menuRef.current?.toggle(e)}
                    title={typeof profile?.name === 'string' ? profile.name : undefined}
                >
                    <BlobImage
                        value={profile.photoUrl}
                        name={typeof profile.name === 'string' ? profile.name : undefined}
                        size={AVATAR_SIZE}
                    />
                </span>
            ) : (
                <Avatar
                    label={initials}
                    icon={initials ? undefined : 'pi pi-user'}
                    shape="circle"
                    className="blong-account-menu__avatar"
                    onClick={e => menuRef.current?.toggle(e)}
                    title={profile?.name}
                />
            )}
            <Menu
                model={model}
                popup
                ref={menuRef}
                className="blong-account-menu__menu"
            />
        </div>
    );
}
