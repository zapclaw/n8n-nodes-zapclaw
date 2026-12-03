import { createHmac, timingSafeEqual } from 'crypto';

/** The header format ZapClaw documents: sha256= and 64 lower case hex digits. */
const SIGNATURE_FORMAT = /^sha256=[0-9a-f]{64}$/;

/**
 * Checks X-ZapClaw-Signature: HMAC-SHA256 of the RAW request body, keyed with the
 * webhook signing secret. Compares in constant time. Returns false for a missing,
 * repeated, malformed or wrong signature, and when there is no raw body.
 */
export const verifySignature = (
	rawBody: Buffer | string | undefined,
	header: string | string[] | undefined,
	secret: string,
): boolean => {
	if (typeof header !== 'string' || !SIGNATURE_FORMAT.test(header)) return false;
	if (rawBody === undefined || secret === '') return false;
	const expected = createHmac('sha256', secret).update(rawBody).digest();
	const received = Buffer.from(header.slice('sha256='.length), 'hex');
	return received.length === expected.length && timingSafeEqual(received, expected);
};
