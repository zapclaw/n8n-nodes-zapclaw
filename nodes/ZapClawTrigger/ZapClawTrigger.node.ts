import {
	NodeConnectionTypes,
	NodeOperationError,
	type ICredentialsDecrypted,
	type ICredentialTestFunctions,
	type IDataObject,
	type INodeCredentialTestResult,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import { verifySignature } from './signature';

const CREDENTIAL = 'zapClawWebhookSecretApi';

/** True when the event type passes the filter chosen on the node. */
export const eventSelected = (selected: string[], eventType: string): boolean => {
	// The dashboard's "Send test event" button is always let through.
	if (eventType === 'webhook.test') return true;
	if (selected.length === 0 || selected.includes('*')) return true;
	if (eventType.startsWith('account.')) return selected.includes('account');
	return selected.includes(eventType);
};

export class ZapClawTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZapClaw Trigger',
		name: 'zapClawTrigger',
		icon: { light: 'file:../../icons/zapclaw.svg', dark: 'file:../../icons/zapclaw.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'WhatsApp webhook',
		description:
			'Starts a workflow when ZapClaw delivers a WhatsApp message, a status or an account event',
		defaults: { name: 'ZapClaw Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{ name: 'zapClawWebhookSecretApi', required: true, testedBy: 'zapClawWebhookSecretTest' },
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				// Left out, responseData defaults to "firstEntryJson", and n8n (3.4.3 measured)
				// answers that literal text, which ZapClaw's dashboard shows as the endpoint's
				// answer. Empty, n8n answers its standard JSON, as its Webhook node does when it
				// responds immediately: {"message":"Workflow was started"}. ("noData" answers an
				// empty body labelled application/json.)
				responseData: '',
				path: 'webhook',
			},
		],
		properties: [
			{
				// A short warning only, as n8n's review asked: the setup steps are in the
				// README's "Trigger setup", which the link opens.
				displayName:
					'Set this node\'s URL in the Webhook page of the ZapClaw dashboard to enable it. <a href="https://github.com/zapclaw/n8n-nodes-zapclaw#trigger-setup" target="_blank">More info</a>',
				name: 'setupNotice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				default: ['*'],
				description:
					'The event types that start the workflow. Other signed events are acknowledged and ignored, so ZapClaw does not retry them.',
				options: [
					{
						name: 'Account Event',
						value: 'account',
						description:
							'Account.&lt;field&gt;: account bans, restrictions, quality and template updates',
					},
					{ name: 'All Events', value: '*' },
					{
						name: 'Message Echo',
						value: 'message.echo',
						description: 'A message the business sent from the WhatsApp Business app',
					},
					{
						name: 'Message Received',
						value: 'message.received',
						description: 'A message a contact sent to your number',
					},
					{
						name: 'Message Status',
						value: 'message.status',
						description: 'A delivery status of a message you sent',
					},
				],
			},
		],
	};

	// ZapClaw webhook settings live in the dashboard on purpose: an API key must not be able
	// to redirect where a business's messages go. So the three lifecycle hooks register,
	// look up and remove nothing at ZapClaw; they only tell n8n the webhook needs no setup.
	webhookMethods = {
		default: {
			async checkExists(): Promise<boolean> {
				return true;
			},
			async create(): Promise<boolean> {
				return true;
			},
			async delete(): Promise<boolean> {
				return true;
			},
		},
	};

	methods = {
		credentialTest: {
			// There is no ZapClaw route to check a signing secret against, so this only
			// catches an empty value or one with stray whitespace. No network call is made.
			async zapClawWebhookSecretTest(
				this: ICredentialTestFunctions,
				credential: ICredentialsDecrypted,
			): Promise<INodeCredentialTestResult> {
				const secret = String((credential.data as IDataObject | undefined)?.signingSecret ?? '');
				if (secret === '') {
					return { status: 'Error', message: 'The signing secret is empty.' };
				}
				if (secret !== secret.trim()) {
					return {
						status: 'Error',
						message: 'The signing secret has a space or a new line at its start or end.',
					};
				}
				return {
					status: 'OK',
					message: 'The format is fine. It is checked for real when a signed request arrives.',
				};
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const res = this.getResponseObject();

		const credentials = await this.getCredentials(CREDENTIAL);
		const secret = String(credentials.signingSecret ?? '');
		if (secret === '') {
			throw new NodeOperationError(this.getNode(), 'The ZapClaw webhook signing secret is empty', {
				description:
					'Paste the signing secret of the Webhook page of the ZapClaw dashboard into the credential.',
			});
		}

		// The signature is computed over the exact bytes ZapClaw sent, so it needs the
		// raw body n8n keeps, never a re-serialized copy of the parsed JSON.
		if (req.rawBody === undefined && typeof req.readRawBody === 'function') {
			await req.readRawBody();
		}
		const header = req.headers['x-zapclaw-signature'];
		if (!verifySignature(req.rawBody, header, secret)) {
			res.status(401).json({ error: 'Invalid or missing X-ZapClaw-Signature' });
			return { noWebhookResponse: true };
		}

		const body = this.getBodyData();
		const headerEvent = req.headers['x-zapclaw-event'];
		const eventType =
			typeof body.event === 'string'
				? body.event
				: typeof headerEvent === 'string'
					? headerEvent
					: '';
		const selected = this.getNodeParameter('events', ['*']) as string[];
		if (!eventSelected(selected, eventType)) {
			// Signed and valid, only not wanted here: answer 200 so ZapClaw does not retry.
			return { webhookResponse: { ignored: true } };
		}

		return { workflowData: [this.helpers.returnJsonArray(body as IDataObject)] };
	}
}
