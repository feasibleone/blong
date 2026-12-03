/**
 * Ambient declarations for the packages this CLI uses that ship no types of their own.
 *
 * `ut-function.cbc` is the cipher `blong-config` seals a configuration with; the declaration is the
 * same one that package carries, because the CLI opens a sealed `.blong_callrc` with it
 * (`@@D-1077`).
 */
declare module 'ut-function.cbc' {
    function cbc(
        key: string | Buffer,
        validate?: boolean,
    ): {
        encrypt(data: string | Buffer): Buffer;
        decrypt(data: string | Buffer): string;
    };
    export default cbc;
}
