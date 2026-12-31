// Unit tests with a fake n8n execution context and mocked HTTP. No network, no credits.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CpfHub } = (() => {
	const m = require('../dist/nodes/CpfHub/CpfHub.node.js');
	return { CpfHub: m.CpfHub };
})();
const { CPFHubApi } = require('../dist/credentials/CPFHubApi.credentials.js');

function context({ params, responses, continueOnFail = false }) {
	const calls = [];
	const items = params.map(() => ({ json: {} }));
	return {
		calls,
		ctx: {
			getInputData: () => items,
			getNodeParameter: (name, i, fallback) => (params[i][name] !== undefined ? params[i][name] : fallback),
			getNode: () => ({ id: '1', name: 'CPFHub', type: 'n8n-nodes-cpfhub.cpfHub', typeVersion: 1, position: [0, 0], parameters: {} }),
			continueOnFail: () => continueOnFail,
			helpers: {
				httpRequestWithAuthentication: async function (credentialName, options) {
					calls.push({ credentialName, options });
					const r = responses.shift();
					if (r instanceof Error) throw r;
					return { statusCode: r.status ?? 200, headers: r.headers ?? {}, body: r.body };
				},
			},
		},
	};
}

const run = (c) => new CpfHub().execute.call(c.ctx);

test('credential: x-api-key header and free GET /quota test', () => {
	const cred = new CPFHubApi();
	assert.equal(cred.name, 'cpfhubApi');
	assert.equal(cred.authenticate.properties.headers['x-api-key'], '={{$credentials.apiKey}}');
	assert.equal(cred.test.request.baseURL, 'https://api.cpfhub.io');
	assert.equal(cred.test.request.url, '/quota');
});

test('description: 3 operations, usable as AI tool, internal name kept', () => {
	const d = new CpfHub().description;
	assert.equal(d.name, 'cpfHub');
	assert.equal(d.usableAsTool, true);
	const op = d.properties.find((p) => p.name === 'operation');
	assert.deepEqual(op.options.map((o) => o.value), ['lookup', 'realtime', 'quota']);
	assert.equal(op.default, 'lookup');
});

test('simple lookup: GET /cpf/{digits}, unwraps data', async () => {
	const person = { cpf: '12345678909', name: 'Fulano de Tal', gender: 'M', birthDate: '15/06/1990' };
	const c = context({ params: [{ operation: 'lookup', cpf: '123.456.789-09' }], responses: [{ body: { success: true, data: person } }] });
	const [out] = await run(c);
	assert.deepEqual(out[0].json, person);
	assert.deepEqual(out[0].pairedItem, { item: 0 });
	const { credentialName, options } = c.calls[0];
	assert.equal(credentialName, 'cpfhubApi');
	assert.equal(options.method, 'GET');
	assert.equal(options.url, 'https://api.cpfhub.io/cpf/12345678909');
	assert.equal(options.timeout, 30000);
});

test('1.x workflows without operation default to simple lookup', async () => {
	const c = context({ params: [{ cpf: '12345678909' }], responses: [{ body: { success: true, data: { name: 'X' } } }] });
	const [out] = await run(c);
	assert.equal(out[0].json.name, 'X');
	assert.equal(c.calls[0].options.url, 'https://api.cpfhub.io/cpf/12345678909');
});

test('real-time lookup: POST body, 60 s timeout, deathYear null kept', async () => {
	const data = { cpf: '12345678909', name: 'FULANO', birthDate: '15/06/1990', situation: 'REGULAR' };
	const c = context({
		params: [{ operation: 'realtime', cpf: '12345678909', birthDate: '15061990' }],
		responses: [{ body: { success: true, data } }],
	});
	const [out] = await run(c);
	assert.equal(out[0].json.situation, 'REGULAR');
	assert.equal(out[0].json.deathYear, null);
	const { options } = c.calls[0];
	assert.equal(options.method, 'POST');
	assert.equal(options.url, 'https://api.cpfhub.io/cpf/realtime');
	assert.deepEqual(options.body, { cpf: '12345678909', birthDate: '15/06/1990' });
	assert.ok(options.timeout >= 60000);
});

test('get quota: GET /quota', async () => {
	const c = context({ params: [{ operation: 'quota' }], responses: [{ body: { success: true, data: { plan: 'Básico', remainingCredits: 10 } } }] });
	const [out] = await run(c);
	assert.equal(out[0].json.remainingCredits, 10);
	assert.equal(c.calls[0].options.url, 'https://api.cpfhub.io/quota');
});

test('API errors throw NodeApiError with status and billing hint; no retry', async () => {
	const c = context({
		params: [{ operation: 'realtime', cpf: '12345678909', birthDate: '15/06/1990' }],
		responses: [{ status: 422, body: { success: false, data: null, error: { message: 'Data de nascimento divergente' } } }, { body: {} }],
	});
	await assert.rejects(run(c), (e) => {
		assert.equal(e.constructor.name, 'NodeApiError');
		assert.match(e.message, /HTTP 422: Data de nascimento divergente/);
		assert.match(e.description, /Not billed/);
		assert.equal(String(e.httpCode), '422');
		return true;
	});
	assert.equal(c.calls.length, 1);
});

test('continueOnFail: error items for 401 string body and 429 Retry-After', async () => {
	const c = context({
		continueOnFail: true,
		params: [{ operation: 'lookup', cpf: '12345678909' }, { operation: 'lookup', cpf: '12345678909' }],
		responses: [
			{ status: 401, body: { success: false, error: 'API Key inválida' } },
			{ status: 429, headers: { 'retry-after': '12' }, body: { success: false, data: null, error: { message: 'Limite' } } },
		],
	});
	const [out] = await run(c);
	assert.equal(out[0].json.status, 401);
	assert.match(out[0].json.error, /API Key inválida/);
	assert.equal(out[1].json.status, 429);
	assert.match(out[1].json.description, /Retry after 12s/);
});

test('invalid CPF or birth date fail before any request', async () => {
	const c = context({ continueOnFail: true, params: [{ operation: 'lookup', cpf: '123' }, { operation: 'realtime', cpf: '12345678909', birthDate: '1990/06/15' }], responses: [] });
	const [out] = await run(c);
	assert.match(out[0].json.error, /11 digits/);
	assert.match(out[1].json.error, /birth date/);
	assert.equal(c.calls.length, 0);
});
