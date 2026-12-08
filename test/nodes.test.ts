/* eslint-disable @n8n/community-nodes/no-restricted-imports -- test only: Node built in test runner, never part of the published package (files: dist) */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { NodeApiError, NodeOperationError, type INodePropertyOptions } from 'n8n-workflow';

import { FROM_NUMBER_PATTERN, zapClawProperties } from '../nodes/ZapClaw/properties';
import { normalizePhone } from '../nodes/ZapClaw/requests';
import { ZapClaw, filterNumberChoices } from '../nodes/ZapClaw/ZapClaw.node';
import { ZapClawTrigger, eventSelected } from '../nodes/ZapClawTrigger/ZapClawTrigger.node';

type Params = { [name: string]: unknown };
type Calls = { credential: string; options: { [k: string]: unknown } }[];
type Answer = { statusCode: number; body: unknown; headers?: { [k: string]: unknown } };

/**
 * What n8n's getNodeParameter returns with extractValue: the value of a
 * resource locator ({ __rl, mode, value }), and any other value as it is.
 */
const extract = (value: unknown, options?: { extractValue?: boolean }) =>
	options?.extractValue &&
	typeof value === 'object' &&
	value !== null &&
	'mode' in value &&
	'value' in value
		? (value as { value: unknown }).value
		: value;

const makeExecute = (params: Params, answer: Answer, calls: Calls, continueOnFail = false) =>
	({
		getInputData: () => [{ json: {} }],
		getNodeParameter: (
			name: string,
			_i: number,
			fallback?: unknown,
			options?: { extractValue?: boolean },
		) => extract(name in params ? params[name] : fallback, options),
		getNode: () => ({ name: 'ZapClaw', type: 'n8n-nodes-zapclaw.zapClaw', typeVersion: 1 }),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async (credential: string, options: object) => {
				calls.push({ credential, options: options as { [k: string]: unknown } });
				return { headers: {}, ...answer };
			},
		},
	}) as never;

const makeLoadOptions = (answer: Answer, calls: Calls) =>
	({
		getNode: () => ({ name: 'ZapClaw', type: 'n8n-nodes-zapclaw.zapClaw', typeVersion: 1 }),
		helpers: {
			httpRequestWithAuthentication: async (credential: string, options: object) => {
				calls.push({ credential, options: options as { [k: string]: unknown } });
				return { headers: {}, ...answer };
			},
		},
	}) as never;

/** A resource locator value as the editor saves it. */
const locator = (mode: 'list' | 'number', value: string) => ({ __rl: true, mode, value });

describe('ZapClaw node execute', () => {
	it('sends text with the credential, the fixed URL and the documented body', async () => {
		const calls: Calls = [];
		const context = makeExecute(
			{
				resource: 'message',
				operation: 'sendText',
				from: locator('list', '15550001111'),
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

	it('sends from the number as a trigger gives it, in Number mode', async () => {
		const calls: Calls = [];
		await new ZapClaw().execute.call(
			makeExecute(
				{
					resource: 'message',
					operation: 'sendText',
					from: locator('number', '+55 51 8205-3893'),
					to: '5511999990000',
					text: 'Recebido',
				},
				{ statusCode: 201, body: {} },
				calls,
			),
		);
		assert.equal((calls[0].options.body as { from: string }).from, '555182053893');
	});

	it('still sends a From saved by 1.0.x, a plain value with no mode', async () => {
		const calls: Calls = [];
		for (const from of ['15550001111', '+1 555-000-1111']) {
			await new ZapClaw().execute.call(
				makeExecute(
					{ resource: 'message', operation: 'sendText', from, to: '15552223333', text: 'x' },
					{ statusCode: 201, body: {} },
					calls,
				),
			);
		}
		assert.deepEqual(
			calls.map((call) => (call.options.body as { from: string }).from),
			['15550001111', '15550001111'],
		);
	});

	it('sends media and templates from a resource locator too', async () => {
		const calls: Calls = [];
		await new ZapClaw().execute.call(
			makeExecute(
				{
					resource: 'message',
					operation: 'sendMedia',
					from: locator('number', '+1 (555) 000-1111'),
					to: '15552223333',
					mediaType: 'image',
					link: 'https://example.com/a.jpg',
				},
				{ statusCode: 201, body: {} },
				calls,
			),
		);
		await new ZapClaw().execute.call(
			makeExecute(
				{
					resource: 'message',
					operation: 'sendTemplate',
					from: locator('list', '15550001111'),
					to: '15552223333',
					templateName: 'order_update',
					language: 'en_US',
				},
				{ statusCode: 201, body: {} },
				calls,
			),
		);
		assert.deepEqual(
			calls.map((call) => (call.options.body as { from: string }).from),
			['15550001111', '15550001111'],
		);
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

describe('From field', () => {
	const fromField = zapClawProperties.find(
		(property) => property.name === 'from' && property.displayOptions?.show?.resource,
	);

	it('is a resource locator: From list, or Number for a typed or mapped number', () => {
		assert.equal(fromField?.type, 'resourceLocator');
		assert.deepEqual(
			fromField?.modes?.map((mode) => [mode.name, mode.displayName, mode.type]),
			[
				['list', 'From List', 'list'],
				['number', 'Number', 'string'],
			],
		);
		const listMethod = fromField?.modes?.[0].typeOptions?.searchListMethod as string;
		assert.equal(
			typeof new ZapClaw().methods.listSearch[listMethod as 'searchNumbers'],
			'function',
		);
	});

	it('Number accepts exactly the numbers the request builders accept', () => {
		// n8n checks a typed value with the pattern wrapped in ^ and $.
		const pattern = new RegExp(`^${FROM_NUMBER_PATTERN}$`);
		const accepted = (value: string) => {
			try {
				normalizePhone(value, 'From');
				return true;
			} catch {
				return false;
			}
		};
		for (const value of [
			'+55 51 8205-3893',
			'555182053893',
			'15551234567',
			'+1 (555) 123-4567',
			' +44 20 7946 0958 ',
			'55.51.8205.3893',
			'(51) 8205-3893',
			'1234567',
			'1234567890123456',
			'+55 51 8205-3893 ext',
			'++5551820538',
			'(+55) 51 8205-3893',
			'55+51 8205-3893',
			'abc',
			'',
		]) {
			assert.equal(pattern.test(value), accepted(value), `"${value}"`);
		}
		assert.equal(pattern.test('+55 51 8205-3893'), true);
	});
});

// n8n's verification review: notices are for short warnings; setup steps go to the
// README and plan or key requirements to the matching description.
describe('node form notices', () => {
	it('the ZapClaw node has none: the 24 hour window is in the send operations', () => {
		assert.deepEqual(
			zapClawProperties.filter((property) => property.type === 'notice').map((p) => p.name),
			[],
		);
		const operations = zapClawProperties.find(
			(property) =>
				property.name === 'operation' && property.displayOptions?.show?.resource?.[0] === 'message',
		)?.options as INodePropertyOptions[];
		const description = (value: string) =>
			String(operations.find((option) => option.value === value)?.description);
		assert.match(description('sendText'), /in the last 24 hours/);
		assert.match(description('sendMedia'), /in the last 24 hours/);
		assert.match(description('sendTemplate'), /outside the 24 hour window/);
		// n8n 3.4.3 shows an option description in two lines of about 60 characters at
		// its default width and cuts the rest, with no tooltip (measured).
		for (const option of operations) {
			assert.ok(String(option.description).length <= 110, String(option.value));
		}
	});

	it('the opt-in rule and the template list are in the matching fields', () => {
		const field = (name: string) =>
			String(
				zapClawProperties.find(
					(property) => property.name === name && property.displayOptions?.show?.resource,
				)?.description,
			);
		assert.match(field('to'), /Message only people who opted in/);
		assert.match(field('templateName'), /Template, Get Many lists the approved templates/);
	});

	it('the trigger keeps one short warning that links to the setup steps of the README', () => {
		const notices = new ZapClawTrigger().description.properties.filter(
			(property) => property.type === 'notice',
		);
		assert.equal(notices.length, 1);
		const text = notices[0].displayName.replace(/<[^>]+>/g, '');
		assert.ok(text.length <= 100, text);
		const link = /href="https:\/\/github\.com\/zapclaw\/n8n-nodes-zapclaw#([a-z-]+)"/.exec(
			notices[0].displayName,
		);
		assert.equal(link?.[1], 'trigger-setup');
		// GitHub derives #trigger-setup from this heading; the steps follow it.
		const readme = readFileSync('README.md', 'utf8');
		const steps = readme.split('\n### Trigger setup\n')[1] ?? '';
		assert.match(steps, /Production URL/);
		assert.match(steps, /Test URL/);
		assert.match(steps, /signing secret/);
	});
});

describe('number lists', () => {
	const numbers = {
		numbers: [
			{
				from: '555182053893',
				displayPhoneNumber: '+55 51 8205-3893',
				displayName: 'ZapClaw',
				label: null,
				canSend: true,
			},
			{
				from: '15550100199',
				displayPhoneNumber: '+1 555-010-0199',
				displayName: 'Acme',
				label: 'US line',
				canSend: false,
			},
			{ from: null, displayPhoneNumber: 'not a number', displayName: 'Broken' },
		],
	};
	const expected = [
		{ name: 'ZapClaw (+55 51 8205-3893)', value: '555182053893', description: undefined },
		{
			name: 'US line (+1 555-010-0199)',
			value: '15550100199',
			description: 'This number cannot send right now',
		},
	];

	it('From List lists the connected numbers by name, valued as the API wants them', async () => {
		const calls: Calls = [];
		const result = await new ZapClaw().methods.listSearch.searchNumbers.call(
			makeLoadOptions({ statusCode: 200, body: numbers }, calls),
		);
		assert.deepEqual(result.results, expected);
		assert.equal(calls[0].credential, 'zapClawApi');
		assert.equal(calls[0].options.url, 'https://api.zapclaw.app/api/v1/send/numbers');
	});

	it('the search finds a number by its name or by its digits, in any format', () => {
		assert.deepEqual(filterNumberChoices(expected, ''), expected);
		assert.deepEqual(filterNumberChoices(expected, 'us LINE'), [expected[1]]);
		assert.deepEqual(filterNumberChoices(expected, '8205'), [expected[0]]);
		assert.deepEqual(filterNumberChoices(expected, '+55 51 8205-3893'), [expected[0]]);
		assert.deepEqual(filterNumberChoices(expected, 'nothing like it'), []);
	});

	it('the Template filter list holds the same choices', async () => {
		const choices = await new ZapClaw().methods.loadOptions.getNumbers.call(
			makeLoadOptions({ statusCode: 200, body: numbers }, []),
		);
		assert.deepEqual(choices, expected);
	});

	it('a refused key fails the list with the API message', async () => {
		await assert.rejects(
			new ZapClaw().methods.listSearch.searchNumbers.call(
				makeLoadOptions({ statusCode: 401, body: { error: 'Invalid API key' } }, []),
			),
			(error: unknown) => {
				assert.ok(error instanceof NodeApiError);
				assert.equal(error.message, 'Invalid API key');
				return true;
			},
		);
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

	it('lets n8n answer its standard JSON when a run starts, not the text firstEntryJson', () => {
		// Measured on n8n 3.4.3: with responseData left out n8n answers the text
		// "firstEntryJson"; with it empty, {"message":"Workflow was started"}.
		const [webhook] = new ZapClawTrigger().description.webhooks ?? [];
		assert.equal(webhook.responseMode, 'onReceived');
		assert.equal(webhook.responseData, '');
	});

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
