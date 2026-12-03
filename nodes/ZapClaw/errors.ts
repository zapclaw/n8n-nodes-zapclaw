/**
 * Turns a non-2xx ZapClaw answer into the text n8n shows. The API's error body is
 * { error, code?, action?, meta_code? } (docs: Errors). Branch on `code`, never on
 * the text of `error`; the text is shown to the person and passed through whole.
 */

export interface MappedApiError {
	httpCode: number;
	message: string;
	description: string;
	code: string | null;
	metaCode: number | null;
	requestId: string | null;
}

/** One practical line per code a workflow author is likely to meet. */
const HINTS: { [code: string]: string } = {
	WINDOW_CLOSED:
		"WhatsApp only allows free form messages within 24 hours of the contact's last message to your number. Send an approved template (ZapClaw, Message, Send Template) to reopen the conversation.",
	message_quota_exceeded:
		'The plan allowance is used up. Upgrade the plan or wait for the next monthly cycle in the ZapClaw dashboard.',
	credit_balance_depleted: 'The prepaid balance is used up. Add credit in the ZapClaw dashboard.',
	ACCESS_TOKEN_INVALID:
		'Meta no longer accepts the access token of this number. Reconnect the number in the ZapClaw dashboard.',
	CONTACT_OPTED_OUT:
		'The contact opted out of messages from your business. Do not message this contact again until they opt in.',
};

const asRecord = (value: unknown): { [key: string]: unknown } | null =>
	value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as { [key: string]: unknown })
		: null;

export const mapApiError = (
	statusCode: number,
	body: unknown,
	headers: { [key: string]: unknown } = {},
): MappedApiError => {
	const record = asRecord(body);
	const apiMessage =
		record && typeof record.error === 'string' && record.error !== '' ? record.error : null;
	const code = record && typeof record.code === 'string' && record.code !== '' ? record.code : null;
	const metaCode = record && typeof record.meta_code === 'number' ? record.meta_code : null;
	const requestIdHeader = headers['x-request-id'];
	const requestId = typeof requestIdHeader === 'string' ? requestIdHeader : null;

	const message = apiMessage ?? `ZapClaw answered HTTP ${statusCode} without an error message`;

	const lines: string[] = [];
	if (code) lines.push(`Code: ${code}`);
	if (metaCode !== null) lines.push(`Meta code: ${metaCode}`);
	lines.push(`HTTP status: ${statusCode}`);
	const hint = code ? HINTS[code] : undefined;
	if (hint) lines.push(hint);
	if (requestId) lines.push(`Request ID (quote it to ZapClaw support): ${requestId}`);

	return {
		httpCode: statusCode,
		message,
		description: lines.join('\n'),
		code,
		metaCode,
		requestId,
	};
};
