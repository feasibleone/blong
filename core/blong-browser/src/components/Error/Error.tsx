/**
 * Error — global error dialog.
 */
import {Dialog} from '../../primereact/shell.js';

import {useEffect} from 'react';
import {isAuthError, promptLogin} from '../../lib/authError.js';
import {useAppStore} from '../../state/appStore.js';
import {Button} from '../Button/Button.js';

export function ErrorDialog() {
    const error = useAppStore(s => s.error);
    const clearError = useAppStore(s => s.clearError);
    const unauthorized = !!error && isAuthError(error);

    useEffect(() => {
        if (unauthorized) promptLogin();
    }, [unauthorized, error]);

    if (!error || unauthorized) return null;

    return (
        <Dialog
            visible
            header={
                <span className="blong-error-dialog__title">
                    <i className="pi pi-exclamation-circle blong-error-dialog__icon" /> Error
                </span>
            }
            onHide={clearError}
            closable
            className="blong-error-dialog"
            style={{width: '480px'}}
            modal
        >
            <div className="blong-error-dialog__body">
                <p className="blong-error-dialog__message">{error.print ?? error.message}</p>
                {error.validation && error.validation.length > 0 && (
                    <ul className="blong-error-dialog__validation">
                        {error.validation.map(v => (
                            <li key={v.field}>
                                <strong>{v.field}:</strong> {v.message}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <div className="blong-error-dialog__footer">
                <Button
                    label="Close"
                    icon="pi pi-times"
                    onClick={clearError}
                />
            </div>
        </Dialog>
    );
}
