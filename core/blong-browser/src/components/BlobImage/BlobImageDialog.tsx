import './BlobImage.css';

import React from 'react';

import {assetReference, type IAssetOptions} from '../../blob/assetReference.js';
import {useBlong} from '../../context/BlongContext.js';
import {useText} from '../../hooks/useText.js';
import {
    Button,
    Dialog,
    FileUpload,
    InputText,
    Message,
    ProgressSpinner,
} from '../../primereact/index.js';
import {useAppStore} from '../../state/appStore.js';
import {BlobImage} from './BlobImage.js';

// PrimeReact 8 declares chooseOptions via defaultProps which React 19 no longer merges.
const FILE_UPLOAD_OPTIONS = {
    label: undefined,
    icon: undefined,
    iconOnly: false,
    className: undefined,
    style: undefined,
} as const;

type HandlerCall = (params: object, meta: object) => Promise<unknown>;

/** A label the dictionary answers, or the English key itself. */
function useLabel(text: string): string {
    return useText(text) ?? text;
}

/**
 * The upload exchange declares its failures as expected.
 *
 * A store refuses a file it will not keep — a mismatched type, a size over the ceiling — and the dialog
 * is where that answer belongs: without the declaration the global error popup would also open, covering
 * the dialog that already says what happened (`@@D-695`).
 */
const UPLOAD_META = {expect: 'blob.*'};

/** What the store reserved for a file that has not been written yet. */
interface IPrepared {
    namespace: string;
    key: string;
    uri: string;
    uploadUrl: string;
}

/** What the store answers for a committed file. */
interface ICommitted {
    uri: string;
    namespace?: string;
    key?: string;
}

/** The record a stored file answers with, as far as the dialog reads it. */
interface IBlobRecord {
    key?: string;
    contentType?: string;
    size?: number;
    createdAt?: string;
    originalFilename?: string;
}

export interface IBlobImageDialogProps {
    visible: boolean;
    onHide: () => void;
    /** The value the field holds now. */
    value?: string | null;
    name?: string;
    /** The blob namespace an uploaded file is written to. */
    namespace?: string;
    scopes?: string[];
    accept?: string;
    infoMethod?: string;
    basePath?: IAssetOptions['basePath'];
    title?: string;
    /** The value to keep — a reference, a link, or `null` when the picture is cleared. */
    onCommit: (value: string | null) => void;
}

/** A byte count a reader can take in at a glance. */
function formatBytes(size: number | undefined): string | undefined {
    if (typeof size !== 'number' || !Number.isFinite(size)) return undefined;
    const units = ['B', 'kB', 'MB', 'GB'];
    let value = size;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** The name a link ends with, for a picture that lives somewhere else. */
function linkName(url: string): string | undefined {
    if (url.startsWith('data:')) return undefined;
    try {
        const path = new URL(url, 'http://localhost').pathname;
        const last = path.split('/').filter(Boolean).pop();
        return last ? decodeURIComponent(last) : undefined;
    } catch {
        return undefined;
    }
}

/** What an inline `data:` URI says the picture is, and how many bytes it carries. */
function parseDataUri(value: string): {type?: string; size?: number} | null {
    if (!value.startsWith('data:')) return null;
    const comma = value.indexOf(',');
    if (comma < 0) return null;
    const header = value.slice('data:'.length, comma).split(';');
    const type = header[0] || undefined;
    const base64 = header.includes('base64');
    if (!base64) return {type};
    const payload = value.length - comma - 1;
    const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
    return {type, size: Math.max(0, Math.floor((payload * 3) / 4) - padding)};
}

/**
 * When the record arrived, as a reader thinks of it.
 *
 * A picture uploaded a moment ago is "just now": an absolute timestamp for something the reader did a
 * second ago says nothing, and it is the one field of the metadata a screenshot cannot pin.
 */
function addedWhen(createdAt: string | undefined): {recent: boolean; at?: string} {
    if (!createdAt) return {recent: false};
    const then = new Date(createdAt).getTime();
    if (!Number.isFinite(then)) return {recent: false};
    const minutes = (Date.now() - then) / 60_000;
    if (minutes >= 0 && minutes < 15) return {recent: true};
    return {recent: false, at: new Date(createdAt).toLocaleString()};
}

/**
 * `BlobImageDialog` — the four ways a photograph arrives, and what the store knows about it.
 *
 * One dialog rather than a widget per source: a file is uploaded (the same prepare / PUT / commit the
 * asset field makes, @@D-840), a link is kept as it is, a camera frame is captured into the same upload,
 * and a paste is either an image (uploaded) or a link (kept). The metadata is the record's: a stored
 * file's own name, size and date are what the store recorded, and the dimensions come from the picture
 * the browser decoded — a key carries neither.
 */
export function BlobImageDialog({
    visible,
    onHide,
    value,
    name,
    namespace,
    scopes,
    accept = 'image/*',
    infoMethod = 'blob.blob.get',
    basePath,
    title,
    onCommit,
}: IBlobImageDialogProps) {
    const {handler} = useBlong();
    const token = useAppStore(state => state.auth.token);
    const [busy, setBusy] = React.useState(false);
    const [failure, setFailure] = React.useState<string | null>(null);
    const [url, setUrl] = React.useState('');
    /**
     * The picture this dialog has chosen, before the field has redrawn with it.
     *
     * The dialog stays open once a picture arrives, so it has to show that picture at once: the caller
     * keeps the value, but a dialog that waited for its own props to come back would show the previous
     * photograph between the upload and the redraw.
     */
    const [chosen, setChosen] = React.useState<string | null | undefined>(undefined);
    const current = chosen === undefined ? value : chosen;
    const [dimensions, setDimensions] = React.useState<{
        for: string;
        width: number;
        height: number;
    } | null>(null);
    const [stream, setStream] = React.useState<MediaStream | null>(null);
    const [cameraFailure, setCameraFailure] = React.useState<string | null>(null);
    const videoRef = React.useRef<HTMLVideoElement | null>(null);
    /** The key reserved for an upload that has not been committed — discarded if the dialog goes away. */
    const reservedRef = React.useRef<{namespace: string; key: string} | null>(null);
    /** The tracks currently open, read by the unmount cleanup — state would be stale there. */
    const streamRef = React.useRef<MediaStream | null>(null);

    const dialogTitle = useLabel(title ?? 'Photograph');
    const uploadLabel = useLabel('Upload');
    const chooseLabel = useLabel('Choose a file');
    const cameraLabel = useLabel('Take photo');
    const captureLabel = useLabel('Capture');
    const cameraStartLabel = useLabel('Start the camera');
    const cameraFailedLabel = useLabel('The camera is not available');
    const linkLabel = useLabel('Link');
    const linkPlaceholder = useLabel('Paste or type a link');
    const useLinkLabel = useLabel('Use link');
    const pasteLabel = useLabel('Paste');
    const pasteHintLabel = useLabel('or press Ctrl+V');
    const clipboardFailedLabel = useLabel('The clipboard is not available');
    const removeLabel = useLabel('Remove');
    const closeLabel = useLabel('Close');
    const uploadFailedLabel = useLabel('Upload failed');
    const noNameLabel = useLabel('No file selected');
    const nameLabel = useLabel('Name');
    const sizeLabel = useLabel('Size');
    const typeLabel = useLabel('Type');
    const addedLabel = useLabel('Added');
    const justNowLabel = useLabel('Just now');
    const dimensionsLabel = useLabel('Dimensions');

    const call = React.useCallback(
        (method: string, params: object, meta: object = {}) =>
            (handler as unknown as Record<string, HandlerCall>)[method](params, meta),
        [handler],
    );

    /** What the field holds next: shown here at once, and handed to the caller who keeps it. */
    const commit = React.useCallback(
        (next: string | null) => {
            setChosen(next);
            onCommit(next);
        },
        [onCommit],
    );

    const reference = React.useMemo(() => assetReference(current, {basePath}), [current, basePath]);
    const src = reference?.src ?? null;
    const inline = React.useMemo(
        () => (typeof current === 'string' ? parseDataUri(current) : null),
        [current],
    );
    const [brokenFor, setBrokenFor] = React.useState<string | null>(null);

    const stopCamera = React.useCallback(() => {
        for (const track of streamRef.current?.getTracks() ?? []) track.stop();
        setStream(null);
    }, []);

    // The dialog's own resources do not outlive it: a camera left running keeps a light on and an
    // upload nobody kept leaves a blob in the store (@@D-840).
    React.useEffect(
        () => () => {
            for (const track of streamRef.current?.getTracks() ?? []) track.stop();
            streamRef.current = null;
            const reserved = reservedRef.current;
            reservedRef.current = null;
            if (reserved) {
                void call('blob.upload.discard', reserved, UPLOAD_META).catch(() => undefined);
            }
        },
        [call],
    );
    streamRef.current = stream;

    // A hidden dialog keeps no camera open — the tracks are stopped by reference, because the state
    // that names the stream is what a re-render would need and this is not a render.
    React.useEffect(() => {
        if (visible) return;
        for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    }, [visible]);

    // The record is what says a stored file is called, how big it is and when it arrived. It is read
    // once per value the dialog shows, and remembered against that value, so a picture that changes
    // never keeps the previous one's metadata.
    const recordKey =
        reference?.namespace && reference.key ? `${reference.namespace}/${reference.key}` : null;
    const [recordFor, setRecordFor] = React.useState<{
        for: string;
        record: IBlobRecord | null;
    } | null>(null);
    React.useEffect(() => {
        if (!visible || !recordKey || !reference?.namespace || !reference.key) return;
        let cancelled = false;
        void (async () => {
            try {
                const answer = (await call(infoMethod, {
                    namespace: reference.namespace,
                    key: reference.key,
                })) as IBlobRecord | null;
                if (!cancelled) setRecordFor({for: recordKey, record: answer ?? null});
            } catch {
                // A record that cannot be read leaves the picture and nothing else — which is what a
                // link has anyway.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [visible, call, infoMethod, recordKey, reference?.namespace, reference?.key]);
    const record = recordFor && recordFor.for === recordKey ? recordFor.record : null;

    // The video element receives the stream as soon as both exist.
    React.useEffect(() => {
        if (videoRef.current && stream) videoRef.current.srcObject = stream;
    }, [stream]);

    const discard = React.useCallback(
        async (target: {namespace: string; key: string}) => {
            try {
                await call('blob.upload.discard', target, UPLOAD_META);
            } catch {
                // A discard that fails is the sweep's business.
            }
        },
        [call],
    );

    const upload = React.useCallback(
        async (file: File) => {
            setBusy(true);
            setFailure(null);
            try {
                const prepared = (await call(
                    'blob.upload.prepare',
                    {
                        namespace,
                        contentType: file.type || 'application/octet-stream',
                        filename: file.name,
                        size: file.size,
                        scopes,
                    },
                    UPLOAD_META,
                )) as IPrepared;
                reservedRef.current = {namespace: prepared.namespace, key: prepared.key};

                const response = await fetch(prepared.uploadUrl, {
                    method: 'PUT',
                    body: file,
                    headers: {
                        ...(file.type ? {'content-type': file.type} : {}),
                        ...(token ? {authorization: `Bearer ${token}`} : {}),
                    },
                });
                if (!response.ok) {
                    throw new Error(`${uploadFailedLabel} (${response.status})`);
                }
                const committed = (await call(
                    'blob.upload.commit',
                    {namespace: prepared.namespace, key: prepared.key},
                    UPLOAD_META,
                )) as ICommitted;
                reservedRef.current = null;
                commit(committed.uri);
            } catch (problem) {
                const target = reservedRef.current;
                reservedRef.current = null;
                if (target) void discard(target);
                setFailure((problem as Error)?.message ?? uploadFailedLabel);
            } finally {
                setBusy(false);
            }
        },
        [call, commit, discard, namespace, scopes, token, uploadFailedLabel],
    );

    const startCamera = React.useCallback(async () => {
        setCameraFailure(null);
        try {
            const media = await navigator.mediaDevices?.getUserMedia({
                video: {facingMode: 'user'},
                audio: false,
            });
            if (!media) throw new Error(cameraFailedLabel);
            setStream(media);
        } catch {
            setCameraFailure(cameraFailedLabel);
        }
    }, [cameraFailedLabel]);

    const capture = React.useCallback(() => {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d')?.drawImage(video, 0, 0);
        canvas.toBlob(blob => {
            if (!blob) return;
            stopCamera();
            void upload(new File([blob], `photo-${Date.now()}.png`, {type: 'image/png'}));
        }, 'image/png');
    }, [stopCamera, upload]);

    const applyLink = React.useCallback(() => {
        const pasted = url.trim();
        if (!pasted) return;
        commit(pasted);
        setUrl('');
    }, [commit, url]);

    const pasteFromClipboard = React.useCallback(async () => {
        setFailure(null);
        try {
            const items = await navigator.clipboard?.read();
            for (const item of items ?? []) {
                const type = item.types.find(candidate => candidate.startsWith('image/'));
                if (type) {
                    const blob = await item.getType(type);
                    void upload(new File([blob], `pasted-${Date.now()}.png`, {type}));
                    return;
                }
            }
            const text = await navigator.clipboard?.readText();
            if (text?.trim()) setUrl(text.trim());
        } catch {
            setFailure(clipboardFailedLabel);
        }
    }, [clipboardFailedLabel, upload]);

    const handlePaste = React.useCallback(
        (event: React.ClipboardEvent) => {
            const items = Array.from(event.clipboardData?.items ?? []);
            for (const item of items) {
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) {
                        event.preventDefault();
                        void upload(file);
                        return;
                    }
                }
            }
            const text = event.clipboardData?.getData('text/plain');
            if (text?.trim()) setUrl(text.trim());
        },
        [upload],
    );

    const written =
        record?.size !== undefined ? formatBytes(record.size) : formatBytes(inline?.size);
    const type = record?.contentType ?? inline?.type;
    const added = addedWhen(record?.createdAt);
    const fileName =
        record?.originalFilename ?? (typeof value === 'string' ? linkName(value) : undefined);
    const size = dimensions && dimensions.for === src ? dimensions : null;

    const meta: Array<[string, string | undefined]> = [
        [nameLabel, fileName],
        [typeLabel, type],
        [sizeLabel, written],
        [addedLabel, added.recent ? justNowLabel : added.at],
        [dimensionsLabel, size ? `${size.width} × ${size.height} px` : undefined],
    ];
    const previewBroken = brokenFor !== null && brokenFor === src;

    return (
        <Dialog
            visible={visible}
            onHide={onHide}
            header={dialogTitle}
            style={{width: '46rem', maxWidth: '95vw'}}
            footer={
                <div className="blong-blob-image-dialog__footer">
                    <Button
                        type="button"
                        severity="danger"
                        text
                        icon="pi pi-trash"
                        label={removeLabel}
                        onClick={() => commit(null)}
                    />
                    <Button
                        type="button"
                        text
                        label={closeLabel}
                        onClick={onHide}
                    />
                </div>
            }
        >
            <div
                className="blong-blob-image-dialog"
                onPaste={handlePaste}
            >
                <div className="blong-blob-image-dialog__top">
                    <div className="blong-blob-image-dialog__preview">
                        {src && !previewBroken ? (
                            <img
                                src={src}
                                alt={name ?? ''}
                                onError={() => setBrokenFor(src)}
                                onLoad={event =>
                                    setDimensions({
                                        for: src,
                                        width: event.currentTarget.naturalWidth,
                                        height: event.currentTarget.naturalHeight,
                                    })
                                }
                            />
                        ) : (
                            <BlobImage
                                value={null}
                                name={name}
                                size={160}
                                shape="square"
                            />
                        )}
                    </div>
                    <dl className="blong-blob-image-dialog__meta">
                        {meta
                            .filter(([, answer]) => Boolean(answer))
                            .map(([label, answer]) => (
                                <div
                                    key={label}
                                    className="blong-blob-image-dialog__meta-row"
                                >
                                    <dt>{label}</dt>
                                    <dd>{answer}</dd>
                                </div>
                            ))}
                        {!fileName && !written && !added ? (
                            <span className="blong-blob-image-dialog__empty">{noNameLabel}</span>
                        ) : null}
                    </dl>
                </div>

                <div className="blong-blob-image-dialog__actions">
                    <div className="blong-blob-image-dialog__action">
                        <span className="blong-blob-image-dialog__action-label">
                            <i
                                className="pi pi-upload"
                                aria-hidden
                            />{' '}
                            {uploadLabel}
                        </span>
                        <FileUpload
                            mode="basic"
                            auto
                            customUpload
                            uploadHandler={event => {
                                const file = (event as unknown as {files?: File[]}).files?.[0];
                                if (file) void upload(file);
                            }}
                            accept={accept}
                            multiple={false}
                            disabled={busy}
                            chooseOptions={{
                                ...FILE_UPLOAD_OPTIONS,
                                label: chooseLabel,
                                icon: 'pi pi-folder-open',
                            }}
                            className="blong-blob-image-dialog__upload"
                        />
                    </div>

                    <div className="blong-blob-image-dialog__action">
                        <span className="blong-blob-image-dialog__action-label">
                            <i
                                className="pi pi-camera"
                                aria-hidden
                            />{' '}
                            {cameraLabel}
                        </span>
                        {stream ? (
                            <div className="blong-blob-image-dialog__camera">
                                <video
                                    ref={videoRef}
                                    autoPlay
                                    playsInline
                                    muted
                                />
                                <Button
                                    type="button"
                                    label={captureLabel}
                                    icon="pi pi-camera"
                                    onClick={capture}
                                    disabled={busy}
                                />
                            </div>
                        ) : (
                            <Button
                                type="button"
                                text
                                label={cameraStartLabel}
                                icon="pi pi-video"
                                onClick={startCamera}
                                disabled={busy}
                            />
                        )}
                        {cameraFailure ? <small className="p-error">{cameraFailure}</small> : null}
                    </div>

                    <div className="blong-blob-image-dialog__action">
                        <span className="blong-blob-image-dialog__action-label">
                            <i
                                className="pi pi-link"
                                aria-hidden
                            />{' '}
                            {linkLabel}
                        </span>
                        <div className="blong-blob-image-dialog__link">
                            <InputText
                                value={url}
                                placeholder={linkPlaceholder}
                                onChange={event => setUrl(event.target.value)}
                                onKeyDown={event => {
                                    if (event.key === 'Enter') applyLink();
                                }}
                            />
                            <Button
                                type="button"
                                label={useLinkLabel}
                                onClick={applyLink}
                                disabled={busy || !url.trim()}
                            />
                            <Button
                                type="button"
                                text
                                label={pasteLabel}
                                icon="pi pi-clipboard"
                                onClick={() => void pasteFromClipboard()}
                                disabled={busy}
                            />
                            <small className="blong-blob-image-dialog__hint">
                                {pasteHintLabel}
                            </small>
                        </div>
                    </div>
                </div>

                {failure ? (
                    <Message
                        severity="error"
                        text={failure}
                        className="blong-blob-image-dialog__failure"
                    />
                ) : null}
                {busy ? (
                    <div className="blong-blob-image-dialog__busy">
                        <ProgressSpinner
                            style={{width: '2rem', height: '2rem'}}
                            strokeWidth="6"
                        />
                    </div>
                ) : null}
            </div>
        </Dialog>
    );
}
