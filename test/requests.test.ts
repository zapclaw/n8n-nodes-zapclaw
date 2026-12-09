/* eslint-disable @n8n/community-nodes/no-restricted-imports -- test only: Node built in test runner, never part of the published package (files: dist) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
	BASE_URL,
	USER_AGENT,
	ZapClawInputError,
	buildListNumbers,
	buildListTemplates,
	buildSendMedia,
	buildSendTemplate,
	buildSendText,
	normalizePhone,
} from '../nodes/ZapClaw/requests';

const from = '15550001111';
const to = '15552223333';

describe('request builders', () => {
	it('fixes the base URL', () => {
		assert.equal(BASE_URL, 'https://api.zapclaw.app');
	});

	it('names the package and the version of package.json in the User-Agent', () => {
		const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
			name: string;
			version: string;
		};
		assert.equal(USER_AGENT, `${pkg.name}/${pkg.version}`);
		// The prefix the ZapClaw API counts the calls of this package by.
		assert.match(USER_AGENT, /^n8n-nodes-zapclaw\/\d+\.\d+\.\d+$/);
	});

	it('send text: POST /api/v1/send/text with from, to and text only', () => {
		const request = buildSendText({ from, to, text: 'Hello' });
		assert.equal(request.method, 'POST');
		assert.equal(request.path, '/api/v1/send/text');
		assert.deepEqual(request.body, { from, to, text: 'Hello' });
		assert.equal(request.headers, undefined);
		assert.equal(request.qs, undefined);
	});

	it('send text: previewUrl, replyTo and the Idempotency-Key header', () => {
		const request = buildSendText({
			from,
			to,
			text: 'See https://example.com',
			previewUrl: true,
			replyTo: 'wamid.HBg123',
			idempotencyKey: 'order-42',
		});
		assert.deepEqual(request.body, {
			from,
			to,
			text: 'See https://example.com',
			previewUrl: true,
			replyTo: 'wamid.HBg123',
		});
		assert.deepEqual(request.headers, { 'Idempotency-Key': 'order-42' });
	});

	it('To takes the BSUID of a contact who hides the number, From never does', () => {
		const bsuid = 'US.13491208655302741918';
		assert.equal(buildSendText({ from, to: bsuid, text: 'Hi' }).body?.to, bsuid);
		assert.equal(buildSendMedia({ from, to: ` ${bsuid} `, type: 'image', link: 'https://example.com/a.jpg' }).body?.to, bsuid);
		assert.equal(buildSendTemplate({ from, to: bsuid, templateName: 'hello', language: 'en_US' }).body?.to, bsuid);
		assert.throws(() => buildSendText({ from: bsuid, to, text: 'Hi' }), /From must be a phone number with the country code$/);
		assert.throws(() => buildSendText({ from, to: 'us.123', text: 'Hi' }), /To must be a phone number with the country code, or a BSUID/);
		assert.throws(() => buildSendText({ from, to: 'US.', text: 'Hi' }), /or a BSUID/);
	});

	it('send text: cleans a typed number and refuses a bad one', () => {
		assert.equal(normalizePhone('+1 (555) 222-3333', 'To'), '15552223333');
		assert.throws(() => buildSendText({ from, to: '12', text: 'x' }), ZapClawInputError);
		assert.throws(() => buildSendText({ from: 'abc', to, text: 'x' }), /From must be/);
		assert.throws(() => buildSendText({ from, to, text: '  ' }), /Text is required/);
	});

	it('send media: image takes a caption and no filename', () => {
		const request = buildSendMedia({
			from,
			to,
			type: 'image',
			link: 'https://example.com/photo.jpg',
			caption: 'Look',
			filename: 'ignored.jpg',
		});
		assert.equal(request.path, '/api/v1/send/media');
		assert.deepEqual(request.body, {
			from,
			to,
			type: 'image',
			link: 'https://example.com/photo.jpg',
			caption: 'Look',
		});
	});

	it('send media: document takes caption and filename', () => {
		const request = buildSendMedia({
			from,
			to,
			type: 'document',
			link: 'https://example.com/a.pdf',
			caption: 'Invoice',
			filename: 'invoice.pdf',
		});
		assert.deepEqual(request.body, {
			from,
			to,
			type: 'document',
			link: 'https://example.com/a.pdf',
			caption: 'Invoice',
			filename: 'invoice.pdf',
		});
	});

	it('send media: audio and sticker never carry a caption or a filename', () => {
		for (const type of ['audio', 'sticker'] as const) {
			const request = buildSendMedia({
				from,
				to,
				type,
				link: 'https://example.com/x',
				caption: 'no',
				filename: 'no',
			});
			assert.deepEqual(request.body, { from, to, type, link: 'https://example.com/x' });
		}
	});

	it('send media: video keeps its caption, and the link must be https', () => {
		const request = buildSendMedia({
			from,
			to,
			type: 'video',
			link: 'https://example.com/v.mp4',
			caption: 'Demo',
		});
		assert.equal((request.body as { caption: string }).caption, 'Demo');
		assert.throws(
			() => buildSendMedia({ from, to, type: 'image', link: 'http://example.com/a.jpg' }),
			/public https URL/,
		);
	});

	it('send template: name and language, with no variables key when there are none', () => {
		const request = buildSendTemplate({
			from,
			to,
			templateName: 'order_update',
			language: 'en_US',
		});
		assert.equal(request.path, '/api/v1/send/template');
		assert.deepEqual(request.body, { from, to, templateName: 'order_update', language: 'en_US' });
	});

	it('send template: unnamed body variables become an array, in order', () => {
		const request = buildSendTemplate({
			from,
			to,
			templateName: 'order_update',
			language: 'es_MX',
			bodyVariables: [{ value: 'Ana' }, { name: '', value: '#1042' }],
		});
		assert.deepEqual((request.body as { variables: unknown }).variables, {
			body: ['Ana', '#1042'],
		});
	});

	it('send template: named body variables become an object, a mix is refused', () => {
		const request = buildSendTemplate({
			from,
			to,
			templateName: 'order_update',
			language: 'en_US',
			bodyVariables: [
				{ name: 'customer', value: 'Ana' },
				{ name: 'order', value: '#1042' },
			],
		});
		assert.deepEqual((request.body as { variables: unknown }).variables, {
			body: { customer: 'Ana', order: '#1042' },
		});
		assert.throws(
			() =>
				buildSendTemplate({
					from,
					to,
					templateName: 't',
					language: 'en_US',
					bodyVariables: [{ name: 'a', value: '1' }, { value: '2' }],
				}),
			/all have a name or none/,
		);
	});

	it('send template: header variable, buttons, header media and replyTo', () => {
		const request = buildSendTemplate({
			from,
			to,
			templateName: 'promo',
			language: 'en_US',
			headerVariable: 'Spring',
			buttons: [{ index: 0, value: 'abc123' }],
			headerMediaUrl: 'https://example.com/banner.jpg',
			replyTo: 'wamid.HBg9',
			idempotencyKey: 'k1',
		});
		assert.deepEqual(request.body, {
			from,
			to,
			templateName: 'promo',
			language: 'en_US',
			variables: { header: ['Spring'], buttons: [{ index: 0, value: 'abc123' }] },
			headerMediaUrl: 'https://example.com/banner.jpg',
			replyTo: 'wamid.HBg9',
		});
		assert.deepEqual(request.headers, { 'Idempotency-Key': 'k1' });
	});

	it('list numbers: GET /api/v1/send/numbers with nothing else', () => {
		assert.deepEqual(buildListNumbers(), { method: 'GET', path: '/api/v1/send/numbers' });
	});

	it('list templates: GET with only the filters that are set', () => {
		assert.deepEqual(buildListTemplates({}), {
			method: 'GET',
			path: '/api/v1/send/templates',
			qs: undefined,
		});
		const request = buildListTemplates({
			from: '+1 555 000 1111',
			name: 'order',
			language: 'en_US',
			category: 'UTILITY',
		});
		assert.deepEqual(request.qs, {
			from,
			name: 'order',
			language: 'en_US',
			category: 'UTILITY',
		});
	});
});
