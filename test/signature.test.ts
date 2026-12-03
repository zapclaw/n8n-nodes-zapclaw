/* eslint-disable @n8n/community-nodes/no-restricted-imports -- test only: Node built in test runner, never part of the published package (files: dist) */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';

import { verifySignature } from '../nodes/ZapClawTrigger/signature';

const secret = 'test-signing-secret-not-real';
const raw = Buffer.from('{"event":"message.received","data":{"text":"héllo"}}', 'utf8');
const sign = (body: Buffer | string, key = secret) =>
	'sha256=' + createHmac('sha256', key).update(body).digest('hex');

describe('signature check', () => {
	it('accepts the signature of the raw body', () => {
		assert.equal(verifySignature(raw, sign(raw), secret), true);
	});

	it('refuses a signature made with another secret', () => {
		assert.equal(verifySignature(raw, sign(raw, 'another-secret'), secret), false);
	});

	it('refuses a tampered body', () => {
		const tampered = Buffer.from(raw.toString('utf8').replace('héllo', 'hello'), 'utf8');
		assert.equal(verifySignature(tampered, sign(raw), secret), false);
	});

	it('refuses a body that was parsed and serialized again', () => {
		const reserialized = Buffer.from(JSON.stringify(JSON.parse(raw.toString('utf8')), null, 2));
		assert.equal(verifySignature(reserialized, sign(raw), secret), false);
	});

	it('refuses a missing header', () => {
		assert.equal(verifySignature(raw, undefined, secret), false);
	});

	it('refuses a repeated header', () => {
		assert.equal(verifySignature(raw, [sign(raw), sign(raw)], secret), false);
	});

	it('refuses a malformed header', () => {
		const good = sign(raw);
		for (const bad of [
			'',
			'sha256=',
			good.replace('sha256=', ''),
			good.replace('sha256=', 'sha1='),
			good.toUpperCase(),
			good + '00',
			good + ' ',
			'sha256=' + 'z'.repeat(64),
		]) {
			assert.equal(verifySignature(raw, bad, secret), false, `accepted: ${bad}`);
		}
	});

	it('refuses a signature of a different length without throwing', () => {
		assert.doesNotThrow(() => verifySignature(raw, 'sha256=abcd', secret));
		assert.equal(verifySignature(raw, 'sha256=abcd', secret), false);
		assert.equal(verifySignature(raw, 'sha256=' + 'a'.repeat(128), secret), false);
	});

	it('refuses when there is no raw body or no secret', () => {
		assert.equal(verifySignature(undefined, sign(raw), secret), false);
		assert.equal(verifySignature(raw, sign(raw, ''), ''), false);
	});

	it('checks an empty body too', () => {
		assert.equal(verifySignature(Buffer.alloc(0), sign(''), secret), true);
	});
});
