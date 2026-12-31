import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class CPFHubApi implements ICredentialType {
	name = 'cpfhubApi';

	displayName = 'CPFHub API';

	icon: Icon = { light: 'file:../nodes/CpfHub/cpfhub.svg', dark: 'file:../nodes/CpfHub/cpfhub.dark.svg' };

	documentationUrl = 'https://github.com/CPFHub-io/n8n-nodes-cpfhub?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'Your CPFHub.io API key. Create one for free at https://app.cpfhub.io.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'x-api-key': '={{$credentials.apiKey}}',
			},
		},
	};

	// GET /quota does not consume credits.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.cpfhub.io',
			url: '/quota',
		},
	};
}
