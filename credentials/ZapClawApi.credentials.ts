import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

import { USER_AGENT } from '../nodes/ZapClaw/requests';

export class ZapClawApi implements ICredentialType {
	name = 'zapClawApi';

	displayName = 'ZapClaw API';

	icon: Icon = {
		light: 'file:../icons/zapclaw.svg',
		dark: 'file:../icons/zapclaw.dark.svg',
	};

	documentationUrl = 'https://github.com/zapclaw/n8n-nodes-zapclaw#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'The ZapClaw API key of one client, created in the ZapClaw dashboard under API Keys. It is sent in the X-API-Key header.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.zapclaw.app',
			url: '/api/v1/send/numbers',
			method: 'GET',
			headers: { 'User-Agent': USER_AGENT },
		},
	};
}
