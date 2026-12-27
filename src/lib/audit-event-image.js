import { readPngHeader } from './audit-screenshot-metadata-image.js';

/** The event type of a screenshot whose image arrives with the event, not as a link to download. */
export const IMAGE_EVENT_TYPE = 'screenshot.image.received';

/** Largest image accepted, in bytes. Audit.qs is told it, and sends a link for a larger one. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Largest envelope accepted beside an image: what the route for JSON events accepts. */
const MAX_ENVELOPE_BYTES = 1024 * 1024;

/** Body limit of the image route: the image, the envelope, and the multipart lines around them. */
export const IMAGE_UPLOAD_BODY_LIMIT = MAX_IMAGE_BYTES + MAX_ENVELOPE_BYTES + 16 * 1024;

/**
 * Most bytes held in memory for images: the uploads that are arriving, and the images of events
 * that wait in the queue. The queue counts events, not bytes: at its default 200 events, images of
 * the largest size would take 1 GB. An upload that is arriving is not in the queue at all.
 */
export const MAX_IMAGE_MEMORY_BYTES = 128 * 1024 * 1024;

/**
 * How long a received image event is remembered. Audit.qs sends the same event again when it gets
 * no answer, for up to about seven minutes.
 */
const REMEMBER_MS = 15 * 60_000;

/** Most received image events remembered at once. */
const MAX_REMEMBERED = 10_000;

/**
 * Why an upload can't be used, and the HTTP status that says so.
 *
 * @typedef {object} UploadProblem
 * @property {number} statusCode HTTP status to answer with.
 * @property {string} reason What is wrong, for the answer and the log.
 */

/**
 * Reads an uploaded audit event: a `multipart/form-data` body with the event's envelope as JSON in
 * the part `envelope`, and its PNG image in the part `image`. Other parts are ignored.
 *
 * Only the upload is checked here. The envelope is checked as any other event's is.
 *
 * @param {Buffer} body The request body.
 * @param {string} contentType The request's `Content-Type` header, which names the boundary.
 * @param {(text: string) => unknown} parseJson Reads the envelope, and throws when it can't: the
 *   parser that the route for JSON events has, so that both refuse the same envelopes.
 * @returns {Promise<{ envelope: unknown, image: Buffer } | { problem: UploadProblem }>}
 *   The envelope and the image, or what is wrong with the upload.
 */
export async function readImageUpload(body, contentType, parseJson) {
    let form;
    try {
        form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
    } catch {
        return refuse(400, 'The body is not valid multipart/form-data');
    }

    const envelopes = form.getAll('envelope');
    const images = form.getAll('image');
    if (envelopes.length !== 1 || typeof envelopes[0] !== 'string') {
        return refuse(400, 'The upload needs one text part named envelope');
    }
    if (images.length !== 1 || typeof images[0] === 'string') {
        return refuse(400, 'The upload needs one file part named image');
    }
    if (Buffer.byteLength(envelopes[0]) > MAX_ENVELOPE_BYTES) {
        return refuse(413, `The envelope is larger than ${MAX_ENVELOPE_BYTES} bytes`);
    }
    if (images[0].size > MAX_IMAGE_BYTES) {
        return refuse(413, `The image is larger than ${MAX_IMAGE_BYTES} bytes`);
    }

    let envelope;
    try {
        envelope = parseJson(envelopes[0]);
    } catch {
        return refuse(400, 'The envelope is not valid JSON');
    }

    const image = Buffer.from(await images[0].arrayBuffer());
    const header = readPngHeader(image);
    if (!header || header.width === 0 || header.height === 0) {
        return refuse(422, 'The image is not a PNG');
    }

    return { envelope, image };
}

/**
 * Builds the result for an upload that can't be used.
 *
 * @param {number} statusCode HTTP status to answer with.
 * @param {string} reason What is wrong.
 * @returns {{ problem: UploadProblem }} The result.
 */
function refuse(statusCode, reason) {
    return { problem: { statusCode, reason } };
}

/**
 * Keeps count of the memory that images take, so that they never take more than they may.
 *
 * Room is taken before an upload is read, and held until its event has been handled.
 *
 * @param {number} maxBytes The most bytes that may be held at once.
 * @returns {{ held: () => number, take: (bytes: number) => (() => void) | null }} `held` tells how
 *   many bytes are held now. `take` answers with the function that gives the room back, or with
 *   `null` when there is no room for that many more.
 */
export function createImageRoom(maxBytes) {
    let held = 0;

    return {
        /**
         * Tells how much is held now.
         *
         * @returns {number} Bytes.
         */
        held: () => held,

        /**
         * Takes room for an upload.
         *
         * @param {number} bytes How many bytes it needs.
         * @returns {(() => void) | null} Gives the room back: only the first call counts. `null`
         *   when there is no room.
         */
        take(bytes) {
            if (held + bytes > maxBytes) return null;
            held += bytes;

            let isHeld = true;
            return () => {
                if (isHeld) held -= bytes;
                isHeld = false;
            };
        },
    };
}

/**
 * Remembers which image events have been received, so that the same event is stored once.
 *
 * Audit.qs sends an event again when it got no answer to it, with the image or, at the end, with
 * a link to it. The first one may have arrived all the same.
 *
 * @returns {{ has: (eventId: string) => boolean, add: (eventId: string) => void, remove: (eventId: string) => void }}
 *   The memory. `remove` is for an event that could not be taken in after all.
 */
export function createReceivedImages() {
    /** @type {Map<string, number>} Event id to when it was received, oldest first. */
    const receivedAt = new Map();

    return {
        /**
         * Tells whether an image event with this id has been received.
         *
         * @param {string} eventId The event's id.
         * @returns {boolean} True when it has, and not too long ago to be remembered.
         */
        has(eventId) {
            const at = receivedAt.get(eventId);
            return at !== undefined && Date.now() - at <= REMEMBER_MS;
        },

        /**
         * Remembers an image event, and forgets those that are too old or too many.
         *
         * @param {string} eventId The event's id.
         * @returns {void}
         */
        add(eventId) {
            const now = Date.now();
            receivedAt.delete(eventId);
            receivedAt.set(eventId, now);
            for (const [id, at] of receivedAt) {
                if (receivedAt.size <= MAX_REMEMBERED && now - at <= REMEMBER_MS) break;
                receivedAt.delete(id);
            }
        },

        /**
         * Forgets an image event.
         *
         * @param {string} eventId The event's id.
         * @returns {void}
         */
        remove(eventId) {
            receivedAt.delete(eventId);
        },
    };
}
