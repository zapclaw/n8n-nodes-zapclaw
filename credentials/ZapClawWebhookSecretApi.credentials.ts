import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

export class ZapClawWebhookSecretApi implements ICredentialType {
	name = 'zapClawWebhookSecretApi';

	displayName = 'ZapClaw Webhook Signing Secret API';

	icon: Icon = {
		light: 'file:../icons/zapclaw.svg',
		dark: 'file:../icons/zapclaw.dark.svg',
	};

	documentationUrl = 'https://github.com/zapclaw/n8n-nodes-zapclaw#trigger-setup';

	properties: INodeProperties[] = [
		{
			displayName: 'Signing Secret',
			name: 'signingSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'The signing secret of your ZapClaw webhook, shown on the Webhook page of the ZapClaw dashboard. ZapClaw signs every delivery with it, and the trigger refuses a request whose signature does not match.',
		},
	];
}
