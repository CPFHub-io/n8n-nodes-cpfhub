import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const BASE_URL = 'https://api.cpfhub.io';
const TIMEOUT_MS = 30_000;
/** Receita Federal answers in about 1 s, but it can take longer. */
const REALTIME_TIMEOUT_MS = 60_000;

const NOT_BILLED: Record<number, string> = {
	400: 'Invalid input. Not billed.',
	401: 'Check the API key in the CPFHub API credential.',
	403: 'Out of credits on a plan without overage, or account inactive. Not billed.',
	404: 'CPF not found. Not billed.',
	422: 'Wrong check digit, or Receita Federal refused the lookup (for example, the birth date does not match). Not billed.',
	429: 'Rate limit reached (default 30/min simple, 5/min real time). Not billed.',
	502: 'Receita Federal did not answer in time. Not billed; try again in a few seconds.',
	503: 'Temporarily unavailable. Not billed; try again in a few seconds.',
};

/** Returns the 11 digits, or null when the input does not have 11 digits. */
export function normalizeCpf(value: string): string | null {
	const digits = String(value ?? '').replace(/\D/g, '');
	return digits.length === 11 ? digits : null;
}

/** Accepts DD/MM/AAAA, DDMMAAAA or AAAA-MM-DD and returns DD/MM/AAAA, or null when invalid. */
export function normalizeBirthDate(value: string): string | null {
	const s = String(value ?? '').trim();
	let m = /^(\d{2})\/?(\d{2})\/?(\d{4})$/.exec(s);
	if (m) return `${m[1]}/${m[2]}/${m[3]}`;
	m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
	if (m) return `${m[3]}/${m[2]}/${m[1]}`;
	return null;
}

/** Reads the message from both API error formats. */
export function apiErrorMessage(body: unknown, status: number): string {
	if (body && typeof body === 'object') {
		const b = body as { error?: unknown; message?: unknown };
		if (b.error && typeof b.error === 'object' && typeof (b.error as { message?: unknown }).message === 'string') {
			return (b.error as { message: string }).message;
		}
		if (typeof b.message === 'string') return b.message;
		if (typeof b.error === 'string') return b.error;
	}
	return `CPFHub API returned HTTP ${status}`;
}

export class CPFHub implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CPFHub',
		name: 'cpfHub',
		icon: { light: 'file:cpfhub.svg', dark: 'file:cpfhub.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Brazilian CPF lookup (name, gender, birth date) and real-time Receita Federal check (situação cadastral)',
		defaults: {
			name: 'CPFHub',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'cpfhubApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Simple Lookup',
						value: 'lookup',
						description: 'Name, gender and birth date for a CPF. 1 credit per CPF found; not found is free.',
						action: 'Look up a CPF',
					},
					{
						name: 'Real-Time Lookup (Receita Federal)',
						value: 'realtime',
						description:
							'Situação cadastral, death year and proof straight from Receita Federal. Needs the birth date. 1.5 credits, only on success.',
						action: 'Check a CPF in real time',
					},
					{
						name: 'Get Quota',
						value: 'quota',
						description: 'Plan and remaining credits. Free.',
						action: 'Get credit balance',
					},
				],
				default: 'lookup',
			},
			{
				displayName: 'CPF',
				name: 'cpf',
				type: 'string',
				default: '',
				placeholder: '123.456.789-09',
				required: true,
				description: 'The CPF to look up, with or without formatting',
				displayOptions: {
					show: {
						operation: ['lookup', 'realtime'],
					},
				},
			},
			{
				displayName: 'Birth Date',
				name: 'birthDate',
				type: 'string',
				default: '',
				placeholder: '15/06/1990',
				required: true,
				description:
					'Birth date of the CPF holder, DD/MM/AAAA (DDMMAAAA and AAAA-MM-DD also work). A date that does not match Receita Federal returns an error and is not billed.',
				displayOptions: {
					show: {
						operation: ['realtime'],
					},
				},
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i, 'lookup') as string;

				let method: IHttpRequestMethods = 'GET';
				let url = '';
				let body: IDataObject | undefined;
				let timeout = TIMEOUT_MS;

				const node = this.getNode();
				const cpfParam = (): string => {
					const cpf = normalizeCpf(this.getNodeParameter('cpf', i) as string);
					if (!cpf) throw new NodeOperationError(node, 'Invalid CPF: it must have 11 digits', { itemIndex: i });
					return cpf;
				};

				if (operation === 'lookup') {
					url = `${BASE_URL}/cpf/${cpfParam()}`;
				} else if (operation === 'realtime') {
					const cpf = cpfParam();
					const birthDate = normalizeBirthDate(this.getNodeParameter('birthDate', i) as string);
					if (!birthDate) {
						throw new NodeOperationError(node, 'Invalid birth date: use DD/MM/AAAA', { itemIndex: i });
					}
					method = 'POST';
					url = `${BASE_URL}/cpf/realtime`;
					body = { cpf, birthDate };
					timeout = REALTIME_TIMEOUT_MS;
				} else if (operation === 'quota') {
					url = `${BASE_URL}/quota`;
				} else {
					throw new NodeOperationError(node, `Unknown operation: ${operation}`, { itemIndex: i });
				}

				const options: IHttpRequestOptions = {
					method,
					url,
					json: true,
					timeout,
					returnFullResponse: true,
					ignoreHttpStatusErrors: true,
					headers: { accept: 'application/json' },
				};
				if (body) options.body = body;

				// Never retried automatically: POST /cpf/realtime is not idempotent and may already be billed.
				const response = (await this.helpers.httpRequestWithAuthentication.call(this, 'cpfhubApi', options)) as {
					statusCode: number;
					headers?: Record<string, string>;
					body: unknown;
				};

				const status = response.statusCode;
				const resBody = response.body as IDataObject | undefined;

				if (status >= 400) {
					const message = apiErrorMessage(resBody, status);
					const retryAfter = response.headers?.['retry-after'];
					const hint = [NOT_BILLED[status], retryAfter ? `Retry after ${retryAfter}s.` : '']
						.filter(Boolean)
						.join(' ');
					throw new NodeApiError(this.getNode(), (resBody ?? {}) as JsonObject, {
						message: `HTTP ${status}: ${message}`,
						description: hint || undefined,
						httpCode: String(status),
						itemIndex: i,
					});
				}

				let data = (resBody && typeof resBody === 'object' && 'data' in resBody ? resBody.data : resBody) as IDataObject;
				if (operation === 'realtime' && data && typeof data === 'object' && data.deathYear === undefined) {
					data = { ...data, deathYear: null };
				}
				returnData.push({ json: data ?? {}, pairedItem: { item: i } });
			} catch (error) {
				const nodeError =
					error instanceof NodeApiError || error instanceof NodeOperationError
						? error
						: new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
				if (this.continueOnFail()) {
					const httpCode = (nodeError as NodeApiError).httpCode;
					returnData.push({
						json: {
							error: nodeError.message,
							status: httpCode ? Number(httpCode) : null,
							description: nodeError.description ?? null,
						},
						pairedItem: { item: i },
					});
					continue;
				}
				throw nodeError;
			}
		}

		return [returnData];
	}
}
