/**
 * error/error.ts — the `fs` realm's typed errors.
 *
 * The status codes are the ones the editor and the gateway agree on: 401 missing or invalid token,
 * 403 a missing grant or a permission the filesystem refused, 404 a missing file, disabled realm,
 * unknown root or ineligible pod, 409 an overwrite conflict or a non-empty directory, 413 a body over
 * the streamed limit and 422 a path outside the named root.
 */
export default {
    /** The realm is installed but `fs.enabled` is false. */
    'fs.notAvailable': {
        message: 'The filesystem realm is not enabled on this process',
        statusCode: 404,
        silent: true,
    },
    /** The target pod is not an eligible suite pod, or the local process is the only member. */
    'fs.podNotFound': {
        message: 'Pod {pod} is not an eligible filesystem target',
        statusCode: 404,
        silent: true,
    },
    /** The named root alias is not configured on the target. */
    'fs.rootUnknown': {
        message: 'Root "{root}" is not configured',
        statusCode: 404,
        silent: true,
    },
    /** The path is outside the named root, a traversal, or crosses via a symlink. */
    'fs.pathOutsideRoot': {
        message: 'Path "{path}" is outside the named root',
        statusCode: 422,
        silent: true,
    },
    /** The filesystem refused access (EACCES) or the path had an invalid shape. */
    'fs.forbidden': {
        message: 'The filesystem refused access: {reason}',
        statusCode: 403,
        silent: true,
    },
    /** A file or directory was not found (ENOENT). */
    'fs.notFound': {
        message: 'Path "{path}" was not found in root "{root}"',
        statusCode: 404,
        silent: true,
    },
    /** The write or rename would overwrite an existing path without `overwrite`. */
    'fs.exists': {
        message: 'Path "{path}" already exists',
        statusCode: 409,
        silent: true,
    },
    /** A directory could not be removed because it is not empty. */
    'fs.notEmpty': {
        message: 'Directory "{path}" is not empty (use recursive=true)',
        statusCode: 409,
        silent: true,
    },
    /** A streamed body exceeded `fs.maxFileSize`. */
    'fs.tooLarge': {
        message: 'The body exceeds the {limit} byte limit',
        statusCode: 413,
    },
    /** Shell is disabled in the realm configuration. */
    'fs.shellDisabled': {
        message: 'The shell operation is disabled in this realm',
        statusCode: 404,
        silent: true,
    },
    /** Shell was asked for without the `fsShell` capability. */
    'fs.shellDenied': {
        message: 'Running a shell command needs the fsShell capability',
        statusCode: 403,
        silent: true,
    },
    /** The shell command is missing or malformed. */
    'fs.invalidRequest': {
        message: 'Invalid filesystem request: {reason}',
        statusCode: 400,
        silent: true,
    },
    /** The forwarded pod proxy refused or could not reach the target. */
    'fs.forwardFailed': {
        message: 'Forwarding to pod {pod} failed: {reason}',
        statusCode: 502,
    },
};
