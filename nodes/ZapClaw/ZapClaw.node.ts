import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestOptions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodeListSearchResult,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';

import { mapApiError } from './errors';
import { zapClawProperties } from './properties';
import {
	BASE_URL,
	USER_AGENT,
	ZapClawInputError,
	buildListNumbers,
	buildListTemplates,
	buildSendMedia,
	buildSendTemplate,
	buildSendText,
	type MediaType,
	type TemplateButtonEntry,
	type TemplateVariableEntry,
	type ZapClawRequest,
} from './requests';

const CREDENTIAL = 'zapClawApi';

interface FullResponse {
	statusCode: number;
	body: unknown;
	headers: { [key: string]: unknown };
}

async function callApi(
	context: IExecuteFunctions | ILoadOptionsFunctions,
	request: ZapClawRequest,
): Promise<FullResponse> {
	const options: IHttpRequestOptions = {
		method: request.method,
		url: `${BASE_URL}${request.path}`,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		// n8n adds its own User-Agent only to a request that has none.
		headers: { ...request.headers, 'User-Agent': USER_AGENT },
	};
	if (request.body) options.body = request.body;
	if (request.qs) options.qs = request.qs;
	return (await context.helpers.httpRequestWithAuthentication.call(
		context,
		CREDENTIAL,
		options,
	)) as FullResponse;
}

/**
 * The connected numbers as choices: the label or display name with the number
 * as shown, and the API's `from` value (digits with the country code).
 */
async function numberChoices(context: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const response = await callApi(context, buildListNumbers());
	if (response.statusCode >= 400) {
		const mapped = mapApiError(response.statusCode, response.body, response.headers);
		throw new NodeApiError(context.getNode(), (response.body ?? {}) as JsonObject, {
			message: mapped.message,
			description: mapped.description,
			httpCode: String(mapped.httpCode),
		});
	}
	const numbers = ((response.body as IDataObject)?.numbers ?? []) as IDataObject[];
	return numbers
		.filter((entry) => typeof entry.from === 'string')
		.map((entry) => {
			const label =
				(entry.label as string | null) || (entry.displayName as string | undefined) || '';
			const shown = (entry.displayPhoneNumber as string | undefined) ?? (entry.from as string);
			return {
				name: label ? `${label} (${shown})` : shown,
				value: entry.from as string,
				description: entry.canSend === false ? 'This number cannot send right now' : undefined,
			};
		});
}

/**
 * The choices whose name holds the filter, or whose number holds its digits,
 * so "8205" and "+55 51 8205" both find +55 51 8205-3893.
 */
export const filterNumberChoices = (
	choices: INodePropertyOptions[],
	filter?: string,
): INodePropertyOptions[] => {
	const text = (filter ?? '').trim().toLowerCase();
	if (text === '') return choices;
	const digits = text.replace(/\D/g, '');
	return choices.filter(
		(choice) =>
			choice.name.toLowerCase().includes(text) ||
			(digits !== '' && String(choice.value).includes(digits)),
	);
};

export class ZapClaw implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZapClaw',
		name: 'zapClaw',
		icon: { light: 'file:../../icons/zapclaw.svg', dark: 'file:../../icons/zapclaw.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send WhatsApp messages through the official Meta Cloud API with ZapClaw',
		defaults: { name: 'ZapClaw' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: CREDENTIAL, required: true }],
		properties: zapClawProperties,
	};

	methods = {
		loadOptions: {
			// The From filter of Template, Get Many.
			async getNumbers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await numberChoices(this);
			},
		},
		listSearch: {
			// The From List mode of a send's From.
			async searchNumbers(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				return { results: filterNumberChoices(await numberChoices(this), filter) };
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const request = buildRequest(this, resource, operation, i);
				const response = await callApi(this, request);

				if (response.statusCode >= 400) {
					const mapped = mapApiError(response.statusCode, response.body, response.headers);
					const errorBody: IDataObject = {
						...(typeof response.body === 'object' && response.body !== null
							? (response.body as IDataObject)
							: {}),
						statusCode: mapped.httpCode,
					};
					throw new NodeApiError(this.getNode(), errorBody as JsonObject, {
						message: mapped.message,
						description: mapped.description,
						httpCode: String(mapped.httpCode),
						itemIndex: i,
					});
				}

				const body = (response.body ?? {}) as IDataObject;
				if (operation === 'getAll') {
					const key = resource === 'number' ? 'numbers' : 'templates';
					const list = (body[key] ?? []) as IDataObject[];
					for (const entry of list) returnData.push({ json: entry, pairedItem: { item: i } });
				} else {
					returnData.push({ json: body, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				if (error instanceof ZapClawInputError) {
					throw new NodeOperationError(this.getNode(), error.message, {
						itemIndex: i,
						description: error.description,
					});
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

function buildRequest(
	context: IExecuteFunctions,
	resource: string,
	operation: string,
	i: number,
): ZapClawRequest {
	if (resource === 'number' && operation === 'getAll') return buildListNumbers();

	if (resource === 'template' && operation === 'getAll') {
		const filters = context.getNodeParameter('filters', i, {}) as IDataObject;
		return buildListTemplates({
			from: filters.from as string | undefined,
			name: filters.name as string | undefined,
			language: filters.language as string | undefined,
			category: filters.category as string | undefined,
		});
	}

	if (resource === 'message') {
		// The number of either mode of the resource locator, or the plain value a
		// 1.0.x workflow saved, which n8n returns as it is.
		const from = context.getNodeParameter('from', i, '', { extractValue: true }) as string;
		const to = context.getNodeParameter('to', i) as string;
		const options = context.getNodeParameter('options', i, {}) as IDataObject;
		const common = {
			from,
			to,
			replyTo: options.replyTo as string | undefined,
			idempotencyKey: options.idempotencyKey as string | undefined,
		};

		if (operation === 'sendText') {
			return buildSendText({
				...common,
				text: context.getNodeParameter('text', i) as string,
				previewUrl: options.previewUrl as boolean | undefined,
			});
		}
		if (operation === 'sendMedia') {
			return buildSendMedia({
				...common,
				type: context.getNodeParameter('mediaType', i) as MediaType,
				link: context.getNodeParameter('link', i) as string,
				// Top level fields of the form, not Options (n8n's review, 2026-12-09).
				caption: context.getNodeParameter('caption', i, '') as string,
				filename: context.getNodeParameter('filename', i, '') as string,
			});
		}
		if (operation === 'sendTemplate') {
			const variables = context.getNodeParameter('bodyVariables', i, {}) as IDataObject;
			const buttonValues = context.getNodeParameter('buttonVariables', i, {}) as IDataObject;
			return buildSendTemplate({
				...common,
				templateName: context.getNodeParameter('templateName', i) as string,
				language: context.getNodeParameter('language', i) as string,
				bodyVariables: (variables.values ?? []) as TemplateVariableEntry[],
				buttons: (buttonValues.values ?? []) as TemplateButtonEntry[],
				headerVariable: options.headerVariable as string | undefined,
				headerMediaUrl: options.headerMediaUrl as string | undefined,
			});
		}
	}

	throw new NodeOperationError(
		context.getNode(),
		`The operation "${operation}" of "${resource}" is not supported`,
		{ itemIndex: i },
	);
}
