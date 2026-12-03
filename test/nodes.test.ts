/* eslint-disable @n8n/community-nodes/no-restricted-imports -- test only: Node built in test runner, never part of the published package (files: dist) */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';

import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { ZapClaw } from '../nodes/ZapClaw/ZapClaw.node';
import { ZapClawTrigger, eventSelected } from '../nodes/ZapClawTrigger/ZapClawTrigger.node';

type Params = { [name: string]: unknown };

const makeExecute = (
	params: Params,
	answer: { statusCode: number; body: unknown; headers?: { [k: string]: unknown } },
	calls: { credential: string; options: { [k: string]: unknown } }[],
	continueOnFail = false,
) =>
	({
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name: string, _i: number, fallback?: unknown) =>
			name in params ? params[name] : fallback,
		getNode: () => ({ name: 'ZapClaw', type: 'n8n-nodes-zapclaw.zapClaw', typeVersion: 1 }),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async (credential: string, options: object) => {
				calls.push({ credential, options: options as { [k: string]: unknown } });
				return { headers: {}, ...answer };
			},
		},
	}) as never;

describe('ZapClaw node execute', () => {
	it('sends text with the credential, the fixed URL and the documented body', async () => {
		const calls: { credential: string; options: { [k: string]: unknown } }[] = [];
		const context = makeExecute(
			{
				resource: 'message',
				operation: 'sendText',
				from: '15550001111',
				to: '+1 555 222 3333',
				text: 'Hi',
				options: { idempotencyKey: 'abc' },
			},
			{ statusCode: 201, body: { message: { id: 'm1' } } },
			calls,
		);
		const out = await new ZapClaw().execute.call(context);
		assert.equal(calls.length, 1);
		assert.equal(calls[0].credential, 'zapClawApi');
		assert.equal(calls[0].options.method, 'POST');
		assert.equal(calls[0].options.url, 'https://api.zapclaw.app/api/v1/send/text');
		assert.deepEqual(calls[0].options.body, { from: '15550001111', to: '15552223333', text: 'Hi' });
		assert.deepEqual(calls[0].options.headers, { 'Idempotency-Key': 'abc' });
		assert.deepEqual(out[0][0].json, { message: { id: 'm1' } });
	});

	it('returns one item per number and per template', async () => {
		const calls: { credential: string; options: { [k: string]: unknown } }[] = [];
		const numbers = await new ZapClaw().execute.call(
			makeExecute(
				{ resource: 'number', operation: 'getAll' },
				{ statusCode: 200, body: { numbers: [{ from: '1' }, { from: '2' }] } },
				calls,
			),
		);
		assert.equal(numbers[0].length, 2);
		assert.equal(calls[0].options.url, 'https://api.zapclaw.app/api/v1/send/numbers');
		const templates = await new ZapClaw().execute.call(
			makeExecute(
				{ resource: 'template', operation: 'getAll', filters: { category: 'UTILITY' } },
				{ statusCode: 200, body: { templates: [{ name: 'a' }] } },
				calls,
			),
		);
		assert.equal(templates[0].length, 1);
		assert.deepEqual(calls[1].options.qs, { category: 'UTILITY' });
	});

	it('returns an indeterminate 202 as data, without throwing', async () => {
		const calls: { credential: string; options: { [k: string]: unknown } }[] = [];
		const body = { code: 'DELIVERY_INDETERMINATE', delivery: 'unknown', warning: 'Check first' };
		const out = await new ZapClaw().execute.call(
			makeExecute(
				{
					resource: 'message',
					operation: 'sendText',
					from: '15550001111',
					to: '15552223333',
					text: 'x',
				},
				{ statusCode: 202, body },
				calls,
			),
		);
		assert.deepEqual(out[0][0].json, body);
	});

	it('throws NodeApiError with the API message and code on a 422', async () => {
		const calls: { credential: string; options: { [k: string]: unknown } }[] = [];
		const context = makeExecute(
			{
				resource: 'message',
				operation: 'sendText',
				from: '15550001111',
				to: '15552223333',
				text: 'x',
			},
			{
				statusCode: 422,
				body: { error: 'The window is closed.', code: 'WINDOW_CLOSED', meta_code: 131047 },
			},
			calls,
		);
		await assert.rejects(new ZapClaw().execute.call(context), (error: unknown) => {
			assert.ok(error instanceof NodeApiError);
			assert.equal(error.message, 'The window is closed.');
			assert.match(error.description ?? '', /Code: WINDOW_CLOSED/);
			assert.match(error.description ?? '', /Meta code: 131047/);
			return true;
		});
	});

	it('throws NodeOperationError for a bad number before any request', async () => {
		const calls: { credential: string; options: { [k: string]: unknown } }[] = [];
		const context = makeExecute(
			{ resource: 'message', operation: 'sendText', from: 'x', to: '15552223333', text: 'x' },
			{ statusCode: 201, body: {} },
			calls,
		);
		await assert.rejects(new ZapClaw().execute.call(context), NodeOperationError);
		assert.equal(calls.length, 0);
	});

	it('continues on fail with the error message as data', async () => {
		const calls: { credential: string; options: { [k: string]: unknown } }[] = [];
		const context = makeExecute(
			{
				resource: 'message',
				operation: 'sendText',
				from: '15550001111',
				to: '15552223333',
				text: 'x',
			},
			{ statusCode: 401, body: { error: 'Invalid API key' } },
			calls,
			true,
		);
		const out = await new ZapClaw().execute.call(context);
		assert.deepEqual(out[0][0].json, { error: 'Invalid API key' });
	});
});

const secret = 'test-signing-secret-not-real';

const makeWebhook = (options: {
	rawBody?: Buffer;
	headers?: { [k: string]: string };
	body?: object;
	events?: string[];
	secret?: string;
}) => {
	const sent: { status?: number; json?: unknown } = {};
	const res = {
		status(code: number) {
			sent.status = code;
			return res;
		},
		json(value: unknown) {
			sent.json = value;
			return res;
		},
	};
	const context = {
		getRequestObject: () => ({ rawBody: options.rawBody, headers: options.headers ?? {} }),
		getResponseObject: () => res,
		getCredentials: async () => ({ signingSecret: options.secret ?? secret }),
		getBodyData: () => options.body ?? {},
		getNodeParameter: () => options.events ?? ['*'],
		getNode: () => ({
			name: 'ZapClaw Trigger',
			type: 'n8n-nodes-zapclaw.zapClawTrigger',
			typeVersion: 1,
		}),
		helpers: { returnJsonArray: (data: object) => [{ json: data }] },
	} as never;
	return { context, sent };
};

const signed = (raw: Buffer) => ({
	'x-zapclaw-signature': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex'),
});

describe('ZapClaw Trigger webhook', () => {
	const body = { event: 'message.received', data: { text: 'hi' } };
	const raw = Buffer.from(JSON.stringify(body));

	it('starts a run for a correctly signed request', async () => {
		const { context, sent } = makeWebhook({ rawBody: raw, headers: signed(raw), body });
		const result = await new ZapClawTrigger().webhook.call(context);
		assert.deepEqual(result.workflowData, [[{ json: body }]]);
		assert.equal(sent.status, undefined);
	});

	it('refuses an unsigned request with 401 and no run', async () => {
		const { context, sent } = makeWebhook({ rawBody: raw, headers: {}, body });
		const result = await new ZapClawTrigger().webhook.call(context);
		assert.equal(sent.status, 401);
		assert.equal(result.noWebhookResponse, true);
		assert.equal(result.workflowData, undefined);
	});

	it('refuses a wrong, malformed or tampered signature with 401', async () => {
		for (const headers of [
			{ 'x-zapclaw-signature': 'sha256=' + '0'.repeat(64) },
			{ 'x-zapclaw-signature': 'garbage' },
			signed(Buffer.from('{"event":"other"}')),
		]) {
			const { context, sent } = makeWebhook({ rawBody: raw, headers, body });
			const result = await new ZapClawTrigger().webhook.call(context);
			assert.equal(sent.status, 401);
			assert.equal(result.workflowData, undefined);
		}
	});

	it('refuses when n8n gives no raw body', async () => {
		const { context, sent } = makeWebhook({ headers: signed(raw), body });
		await new ZapClawTrigger().webhook.call(context);
		assert.equal(sent.status, 401);
	});

	it('acknowledges a signed event that the filter does not select, without a run', async () => {
		const { context, sent } = makeWebhook({
			rawBody: raw,
			headers: signed(raw),
			body,
			events: ['message.status'],
		});
		const result = await new ZapClawTrigger().webhook.call(context);
		assert.equal(result.workflowData, undefined);
		assert.deepEqual(result.webhookResponse, { ignored: true });
		assert.equal(sent.status, undefined);
	});

	it('throws a clear error when the credential has no secret', async () => {
		const { context } = makeWebhook({ rawBody: raw, headers: signed(raw), body, secret: '' });
		await assert.rejects(new ZapClawTrigger().webhook.call(context), NodeOperationError);
	});
});

describe('event filter', () => {
	it('lets everything through by default and for All Events', () => {
		assert.equal(eventSelected(['*'], 'message.received'), true);
		assert.equal(eventSelected([], 'account.account_update'), true);
	});

	it('selects by event type, with account.<field> as one choice', () => {
		assert.equal(eventSelected(['message.status'], 'message.status'), true);
		assert.equal(eventSelected(['message.status'], 'message.received'), false);
		assert.equal(eventSelected(['account'], 'account.account_update'), true);
		assert.equal(eventSelected(['account'], 'message.echo'), false);
		assert.equal(eventSelected(['message.echo'], 'account.phone_number_quality_update'), false);
	});

	it('always lets the dashboard test event through', () => {
		assert.equal(eventSelected(['message.status'], 'webhook.test'), true);
	});
});
