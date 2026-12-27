/**
 * Ends one proxy session the monitor currently sees, on the proxy and virtual proxy it is on.
 * Only sessions in the monitor's own list can be ended: the page can't name an arbitrary one.
 *
 * The page knows a session by the hash of its ID. The ID itself is looked up here, and goes to Sense
 * and nowhere else.
 *
 * @param {string} hash The hash of the session's ID.
 * @param {object} monitor What the monitor works with.
 * @param {import('./model.js').Tracker} monitor.tracker Knows the sessions.
 * @param {import('./simulate.js').SimulatedSite | null} monitor.site The simulated site, if that is what is watched.
 * @param {import('./sense.js').SenseClient | null} monitor.client Sense client.
 * @param {Array<{host: string, port: number, prefix: string}>} monitor.targets What is polled now.
 * @param {(line: string) => void} monitor.log Writes a line on the console.
 * @returns {Promise<{ok: boolean, message: string}>} What happened, for the page.
 */
export async function endProxySession(hash, { tracker, site, client, targets, log }) {
    const found = tracker.sessionsByHash(hash);
    // Never guess: ending the wrong one would sign somebody else out.
    if (found.length > 1)
        return { ok: false, message: 'More than one session has that hash, so none was ended.' };
    const [t] = found;
    if (!t || t.recordOnly || t.endedAt || !t.proxyHost)
        return { ok: false, message: 'That session is not open, or has already ended.' };
    // The ID becomes part of the address of the request, so it must not be able to change that.
    if (!/^[\w-]+$/.test(t.sessionId))
        return { ok: false, message: 'The monitor can’t end that session: its ID is unusual.' };
    const who = `${t.userDirectory}\\${t.userId}`;
    // The proxy and virtual proxy it was seen on in the latest poll.
    const { proxyHost, virtualProxy } = t.seenOn || t;
    const where = `${proxyHost}${virtualProxy === '/' ? '/' : `/${virtualProxy}`}`;
    if (site) site.endSession(t.sessionId);
    else {
        const prefix = virtualProxy === '/' ? '' : virtualProxy;
        const target = targets.find((x) => x.host === proxyHost && x.prefix === prefix);
        if (!target) return { ok: false, message: `The proxy ${where} is not being polled now.` };
        try {
            await client.endSession(target.host, target.port, prefix, t.sessionId);
        } catch (err) {
            log(`ending session ${hash} of ${who} on ${where} failed: ${err.message}`);
            return { ok: false, message: `Sense refused: ${err.message}` };
        }
    }
    // Every session ended from the page is logged, as a record of who lost what and when.
    log(`ended proxy session ${hash} of ${who} on ${where} (from the page)`);
    return { ok: true, message: `Ended session ${hash.slice(0, 8)} of ${who}.` };
}
