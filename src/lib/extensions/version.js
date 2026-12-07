/**
 * The version of the extension contract that this source tree implements.
 *
 * Bumped only by a change that an existing description could not survive: a renamed property, a
 * changed signature, a property becoming required, or a hook core already calls gaining a new call
 * site. Adding an optional hook or an optional property costs nothing, because core ignores what it
 * does not recognise. The same goes for an optional property core adds to a hook's context, such
 * as `checkConfig`: an extension written without it does not read it, and one that uses it tests
 * for it, as a core of the same version may predate it.
 *
 * - 1: the first contract.
 * - 2: `beforeStart` is also called on a config that is not valid, under
 *   `--on-invalid-config wait`, and its context gains `configValid` and `configErrors`. A hook
 *   written for 1 would read such a config as usable.
 * - 3: Butler SOS can reload its config while it runs. `beforeStop` and then `afterStart` are
 *   called again for each reload, `afterStart`'s context gains `reload`, and `beforeStop` is given
 *   its step's AbortSignal and the reason it runs. A hook written for 2 would assume each runs
 *   once.
 */
export const SEAM_VERSION = 3;

/**
 * Fail a build whose extensions module targets a different contract version.
 *
 * Build time is the only place this check belongs. The two halves of a variant build are always
 * built together, so a mismatch is a property of the build rather than of the machine the binary
 * later runs on - and with no override set the committed default matches by construction, so a
 * runtime assert would sit in every shipped binary guarding a condition that cannot occur there.
 *
 * Exported from here rather than written inline in `scripts/bundle.mjs` so that the comparison is
 * covered by the test suite.
 *
 * @param {object} description - The description exported by the extensions module being bundled.
 * @param {string} source - Where that module came from, for the error message.
 *
 * @returns {void} Nothing. Returns normally when the versions agree.
 *
 * @throws {Error} When the description targets a version other than {@link SEAM_VERSION}, so the
 *     build stops before esbuild runs rather than producing a binary that misreads its own
 *     extensions.
 */
export const assertSeamVersion = (description, source) => {
    const targeted = description?.seamVersion;

    if (targeted !== SEAM_VERSION) {
        throw new Error(
            `Extension contract mismatch: ${source} targets seamVersion ${targeted}, this source tree implements ${SEAM_VERSION}. Build both halves from matching revisions.`
        );
    }
};
