/* eslint-disable @n8n/community-nodes/no-restricted-imports -- test only: Node built in test runner, never part of the published package (files: dist) */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mapApiError } from '../nodes/ZapClaw/errors';

describe('error mapping', () => {
	it('keeps the API message, code and Meta code', () => {
		const mapped = mapApiError(
			422,
			{
				error:
					'The 24-hour customer service window with this contact is closed. Send an approved template to reopen the conversation.',
				code: 'WINDOW_CLOSED',
				meta_code: 131047,
			},
			{ 'x-request-id': '7f1c2c1e-0000-4000-8000-000000000001' },
		);
		assert.equal(mapped.httpCode, 422);
		assert.match(mapped.message, /^The 24-hour customer service window/);
		assert.equal(mapped.code, 'WINDOW_CLOSED');
		assert.equal(mapped.metaCode, 131047);
		assert.equal(mapped.requestId, '7f1c2c1e-0000-4000-8000-000000000001');
		assert.match(mapped.description, /Code: WINDOW_CLOSED/);
		assert.match(mapped.description, /Meta code: 131047/);
		assert.match(mapped.description, /24 hours/);
		assert.match(mapped.description, /Request ID/);
	});

	it('works with the bare { error } body of a 401', () => {
		const mapped = mapApiError(401, { error: 'Invalid API key' });
		assert.equal(mapped.message, 'Invalid API key');
		assert.equal(mapped.code, null);
		assert.equal(mapped.metaCode, null);
		assert.match(mapped.description, /HTTP status: 401/);
	});

	it('does not invent text for a body that is not the error envelope', () => {
		const mapped = mapApiError(502, '<html>Bad gateway</html>');
		assert.equal(mapped.message, 'ZapClaw answered HTTP 502 without an error message');
		assert.equal(mapped.code, null);
		const none = mapApiError(503, undefined);
		assert.equal(none.httpCode, 503);
	});

	it('passes a lower case code through unchanged', () => {
		const mapped = mapApiError(402, { error: 'Quota', code: 'message_quota_exceeded' });
		assert.equal(mapped.code, 'message_quota_exceeded');
		assert.match(mapped.description, /allowance/);
	});
});
