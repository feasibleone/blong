/**
 * The cipher `blong-config` seals a configuration with, and the one this CLI opens a sealed
 * `.blong_callrc` with (`@@D-1077`).
 *
 * It sits in a package of its own rather than in a `src/*.d.ts` because a `file:` dependency is what
 * a consumer sees: `test/blong-ci-report` imports these sources directly, so its TypeScript program
 * compiles them and reads the types from the package folder it resolves — an ambient declaration
 * inside `src/` is invisible to it, which is how the same import passed here and failed in CI
 * (`@@F-914`).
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
