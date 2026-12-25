// @ctx: Minimal JSON-RPC 2.0 client for the MCP server used by API E2E tests.
// Every request carries an X-Trace-Id header for cross-service correlation.
// Tokens are never logged. Responses are narrowed with runtime type guards.
import { randomUUID } from 'crypto';

export const MCP_BASE_URL = process.env.MCP_BASE_URL || 'http://localhost:18095';

export interface McpRpcResponse {
  jsonrpc?: string;
  id?: unknown;
  result?: unknown;
  error?: {
    code?: number;
    message?: string;
    data?: { code?: string; status?: string };
  };
}

export interface McpToolSpec {
  name: string;
  description?: string;
  inputSchema?: {
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

export interface McpToolError {
  code: string;
  message: string;
  rpcCode?: number;
  status?: string;
}

export interface McpToolCallOutcome {
  ok: boolean;
  data?: unknown;
  error?: McpToolError;
  traceId: string;
}

export function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isObjectRecord(value) ? value : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

export function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function parseRpcResponse(raw: unknown): McpRpcResponse {
  if (!isObjectRecord(raw)) return {};
  const response: McpRpcResponse = {
    jsonrpc: asString(raw.jsonrpc),
    id: raw.id,
    result: raw.result,
  };
  if (isObjectRecord(raw.error)) {
    const data = isObjectRecord(raw.error.data) ? raw.error.data : undefined;
    response.error = {
      code: asNumber(raw.error.code),
      message: asString(raw.error.message),
      data: data
        ? { code: asString(data.code), status: asString(data.status) }
        : undefined,
    };
  }
  return response;
}

function parseToolSpecs(result: unknown): McpToolSpec[] {
  const resultRecord = asRecord(result);
  const rawTools = asArray(resultRecord?.tools);
  if (!rawTools) return [];
  const specs: McpToolSpec[] = [];
  for (const item of rawTools) {
    const tool = asRecord(item);
    const name = asString(tool?.name);
    if (!tool || !name) continue;
    const schema = asRecord(tool.inputSchema);
    const required = asArray(schema?.required)
      ?.map((entry) => asString(entry))
      .filter((entry): entry is string => entry !== undefined);
    specs.push({
      name,
      description: asString(tool.description),
      inputSchema: schema
        ? {
            properties: asRecord(schema.properties),
            required,
          }
        : undefined,
    });
  }
  return specs;
}

export class McpClient {
  constructor(private readonly baseUrl: string = MCP_BASE_URL) {}

  async rpc(
    method: string,
    params: Record<string, unknown> | undefined,
    token: string,
    traceId: string = randomUUID(),
  ): Promise<{ httpStatus: number; body: McpRpcResponse; traceId: string }> {
    const response = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Trace-Id': traceId,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: randomUUID(),
        method,
        ...(params ? { params } : {}),
      }),
    });
    const raw: unknown = await response.json();
    return { httpStatus: response.status, body: parseRpcResponse(raw), traceId };
  }

  async listTools(token: string, traceId: string = randomUUID()): Promise<McpToolSpec[]> {
    const { body } = await this.rpc('tools/list', undefined, token, traceId);
    return parseToolSpecs(body.result);
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    token: string,
    traceId: string = randomUUID(),
  ): Promise<McpToolCallOutcome> {
    const { body } = await this.rpc('tools/call', { name, arguments: args }, token, traceId);
    if (body.error) {
      const data = body.error.data;
      return {
        ok: false,
        traceId,
        error: {
          code: data?.code ?? 'UNKNOWN',
          message: body.error.message ?? 'unknown MCP error',
          rpcCode: body.error.code,
          status: data?.status,
        },
      };
    }
    const result = asRecord(body.result);
    const content = asArray(result?.content);
    const first = asRecord(content?.[0]);
    const text = asString(first?.text);
    let data: unknown;
    if (typeof text === 'string') {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    return { ok: true, data, traceId };
  }
}
