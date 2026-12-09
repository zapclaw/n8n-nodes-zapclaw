/**
 * Pure builders: one function per operation, each returning the HTTP request the
 * ZapClaw public API documents (site/openapi.yaml of the ZapClaw project). Nothing
 * here touches n8n, so the exact request of every operation can be unit tested.
 */

import { version } from '../../package.json';

export const BASE_URL = 'https://api.zapclaw.app';

/**
 * The User-Agent of every request to ZapClaw, so the API can count the calls
 * this package makes apart from any other integration. The version comes from
 * package.json, which the build copies into dist; it is never typed here.
 */
export const USER_AGENT = `n8n-nodes-zapclaw/${version}`;

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface ZapClawRequest {
	method: 'GET' | 'POST';
	/** Path under the fixed base URL. */
	path: string;
	body?: { [key: string]: Json };
	qs?: { [key: string]: string };
	headers?: { [key: string]: string };
}

/** Thrown for a value the API would refuse, before any request is made. */
export class ZapClawInputError extends Error {
	constructor(
		message: string,
		readonly description?: string,
	) {
		super(message);
		this.name = 'ZapClawInputError';
	}
}

export type MediaType = 'image' | 'video' | 'document' | 'audio' | 'sticker';

export interface CommonSendInput {
	from: string;
	to: string;
	replyTo?: string;
	idempotencyKey?: string;
}

export interface SendTextInput extends CommonSendInput {
	text: string;
	previewUrl?: boolean;
}

export interface SendMediaInput extends CommonSendInput {
	type: MediaType;
	link: string;
	caption?: string;
	filename?: string;
}

export interface TemplateVariableEntry {
	name?: string;
	value: string;
}

export interface TemplateButtonEntry {
	index: number;
	value: string;
}

export interface SendTemplateInput extends CommonSendInput {
	templateName: string;
	language: string;
	bodyVariables?: TemplateVariableEntry[];
	headerVariable?: string;
	buttons?: TemplateButtonEntry[];
	headerMediaUrl?: string;
}

export interface ListTemplatesInput {
	from?: string;
	name?: string;
	language?: string;
	category?: string;
}

/**
 * The API wants the number as digits with the country code. People type "+55 (11)
 * 99999-9999", so a leading plus and the usual separators are removed first.
 */
export const normalizePhone = (value: string, field: string): string => {
	const digits = String(value ?? '')
		.trim()
		.replace(/^\+/, '')
		.replace(/[\s().-]/g, '');
	if (!/^[0-9]{8,15}$/.test(digits)) {
		throw new ZapClawInputError(
			`${field} must be a phone number with the country code`,
			`Use 8 to 15 digits, for example 15551234567. Received: "${String(value ?? '')}".`,
		);
	}
	return digits;
};

/**
 * A Business-Scoped User ID as the API accepts it: two capital letters, a dot,
 * then letters and digits, for example US.13491208655302741918.
 */
const BSUID = /^[A-Z]{2}\.[A-Za-z0-9]{1,160}$/;

/**
 * The recipient of a send: a phone number with the country code, or the
 * contact's BSUID. A person who hides their number reaches the trigger with
 * `from` null and only `user_id`, and that BSUID is the address to reply to.
 */
export const normalizeRecipient = (value: string, field: string): string => {
	const text = String(value ?? '').trim();
	if (BSUID.test(text)) return text;
	const digits = text.replace(/^\+/, '').replace(/[\s().-]/g, '');
	if (!/^[0-9]{8,15}$/.test(digits)) {
		throw new ZapClawInputError(
			`${field} must be a phone number with the country code, or a BSUID`,
			`Use 8 to 15 digits, for example 15551234567, or the contact's BSUID, for example US.13491208655302741918. Received: "${String(value ?? '')}".`,
		);
	}
	return digits;
};

const requireText = (value: string | undefined, field: string): string => {
	if (typeof value !== 'string' || value.trim() === '') {
		throw new ZapClawInputError(`${field} is required`);
	}
	return value;
};

const requireHttps = (value: string | undefined, field: string): string => {
	const text = requireText(value, field).trim();
	if (!/^https:\/\//i.test(text)) {
		throw new ZapClawInputError(
			`${field} must be a public https URL`,
			'WhatsApp media is fetched by Meta from a public https address.',
		);
	}
	return text;
};

const sendHeaders = (input: CommonSendInput): { [key: string]: string } | undefined =>
	input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : undefined;

const withReplyTo = (
	body: { [key: string]: Json },
	input: CommonSendInput,
): { [key: string]: Json } => {
	if (input.replyTo && input.replyTo.trim() !== '') body.replyTo = input.replyTo.trim();
	return body;
};

export const buildSendText = (input: SendTextInput): ZapClawRequest => {
	const text = requireText(input.text, 'Text');
	const body: { [key: string]: Json } = {
		from: normalizePhone(input.from, 'From'),
		to: normalizeRecipient(input.to, 'To'),
		text,
	};
	if (input.previewUrl) body.previewUrl = true;
	return {
		method: 'POST',
		path: '/api/v1/send/text',
		body: withReplyTo(body, input),
		headers: sendHeaders(input),
	};
};

export const buildSendMedia = (input: SendMediaInput): ZapClawRequest => {
	const body: { [key: string]: Json } = {
		from: normalizePhone(input.from, 'From'),
		to: normalizeRecipient(input.to, 'To'),
		type: input.type,
		link: requireHttps(input.link, 'Media URL'),
	};
	// Caption: image, video and document. Filename: document only. Audio and
	// sticker take neither (a sticker "does not accept a caption").
	if (input.caption && ['image', 'video', 'document'].includes(input.type)) {
		body.caption = input.caption;
	}
	if (input.filename && input.type === 'document') body.filename = input.filename;
	return {
		method: 'POST',
		path: '/api/v1/send/media',
		body: withReplyTo(body, input),
		headers: sendHeaders(input),
	};
};

/**
 * Body variables: all unnamed entries become the array form ({{1}}, {{2}} in order),
 * all named entries the object form (named template variables). A mix is refused.
 */
export const buildBodyVariables = (
	entries: TemplateVariableEntry[],
): string[] | { [key: string]: string } => {
	const named = entries.filter((entry) => (entry.name ?? '').trim() !== '');
	if (named.length === 0) return entries.map((entry) => String(entry.value ?? ''));
	if (named.length !== entries.length) {
		throw new ZapClawInputError(
			'Body variables must all have a name or none of them',
			'Use names for a template with named variables, and leave every name empty for a template with {{1}}, {{2}} variables.',
		);
	}
	const result: { [key: string]: string } = {};
	for (const entry of named) result[(entry.name as string).trim()] = String(entry.value ?? '');
	return result;
};

export const buildSendTemplate = (input: SendTemplateInput): ZapClawRequest => {
	const body: { [key: string]: Json } = {
		from: normalizePhone(input.from, 'From'),
		to: normalizeRecipient(input.to, 'To'),
		templateName: requireText(input.templateName, 'Template Name').trim(),
		language: requireText(input.language, 'Language').trim(),
	};
	const variables: { [key: string]: Json } = {};
	if (input.headerVariable && input.headerVariable !== '')
		variables.header = [input.headerVariable];
	if (input.bodyVariables && input.bodyVariables.length > 0) {
		variables.body = buildBodyVariables(input.bodyVariables);
	}
	if (input.buttons && input.buttons.length > 0) {
		variables.buttons = input.buttons.map((button) => ({
			index: Number(button.index),
			value: String(button.value ?? ''),
		}));
	}
	if (Object.keys(variables).length > 0) body.variables = variables;
	if (input.headerMediaUrl && input.headerMediaUrl.trim() !== '') {
		body.headerMediaUrl = requireHttps(input.headerMediaUrl, 'Header Media URL');
	}
	return {
		method: 'POST',
		path: '/api/v1/send/template',
		body: withReplyTo(body, input),
		headers: sendHeaders(input),
	};
};

export const buildListNumbers = (): ZapClawRequest => ({
	method: 'GET',
	path: '/api/v1/send/numbers',
});

export const buildListTemplates = (input: ListTemplatesInput = {}): ZapClawRequest => {
	const qs: { [key: string]: string } = {};
	if (input.from && input.from.trim() !== '') qs.from = normalizePhone(input.from, 'From');
	if (input.name && input.name.trim() !== '') qs.name = input.name.trim();
	if (input.language && input.language.trim() !== '') qs.language = input.language.trim();
	if (input.category && input.category !== '') qs.category = input.category;
	return {
		method: 'GET',
		path: '/api/v1/send/templates',
		qs: Object.keys(qs).length > 0 ? qs : undefined,
	};
};
