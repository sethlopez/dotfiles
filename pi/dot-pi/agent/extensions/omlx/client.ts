import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_OMLX_SERVER_URL = "http://127.0.0.1:8000";

/** One entry of `GET /v1/models/status`. Only the fields this extension reads are listed. */
export interface OmlxModelStatus {
	id: string;
	model_alias?: string | null;
	model_type?: string | null;
	loaded?: boolean;
	is_loading?: boolean;
	is_helper?: boolean;
	is_hidden?: boolean;
	pinned?: boolean;
	max_context_window?: number | null;
	max_tokens?: number | null;
	reasoning_levels?: string[] | null;
	source_model_id?: string | null;
	profile_display_name?: string | null;
	estimated_size?: number | null;
	actual_size?: number | null;
}

/** Connection values read from oMLX's own settings file. */
export interface OmlxLocalSettings {
	serverUrl: string;
	apiKey?: string;
}

/** Strip trailing slashes and a trailing `/v1`, so the URL names the server root. */
export function normalizeServerUrl(value: string): string {
	let url = value.trim().replace(/\/+$/, "");
	if (url.endsWith("/v1")) url = url.slice(0, -3);
	if (!/^https?:\/\//.test(url)) url = `http://${url}`;
	return url;
}

export function inferenceUrl(serverUrl: string): string {
	return `${normalizeServerUrl(serverUrl)}/v1`;
}

/** oMLX data directory: `OMLX_BASE_PATH`, else `~/.omlx`. */
export function omlxBasePath(env: Record<string, string | undefined> = process.env): string {
	return env.OMLX_BASE_PATH?.trim() || join(homedir(), ".omlx");
}

function clientHost(host: string): string {
	if (!host || host === "0.0.0.0" || host === "::") return "127.0.0.1";
	return host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
}

/**
 * Read the server address and API key from `<base>/settings.json`, the file the oMLX app
 * writes. `OMLX_HOST` and `OMLX_PORT` override it, as they do for the server itself.
 */
export async function readLocalSettings(
	env: Record<string, string | undefined> = process.env,
): Promise<OmlxLocalSettings | undefined> {
	let raw: any;
	try {
		raw = JSON.parse(await readFile(join(omlxBasePath(env), "settings.json"), "utf8"));
	} catch {
		return undefined;
	}
	const host = clientHost(String(env.OMLX_HOST || raw?.server?.host || "127.0.0.1"));
	const port = Number(env.OMLX_PORT || raw?.server?.port || 8000);
	const apiKey = typeof raw?.auth?.api_key === "string" && raw.auth.api_key ? raw.auth.api_key : undefined;
	return { serverUrl: `http://${host}:${port}`, apiKey };
}

export class OmlxError extends Error {
	constructor(
		message: string,
		readonly status?: number,
	) {
		super(message);
		this.name = "OmlxError";
	}
}

export function isConnectionError(error: unknown): boolean {
	if (!(error instanceof Error) || error instanceof OmlxError) return false;
	const text = `${error.name} ${error.message} ${String((error as any).cause?.code ?? "")}`.toLowerCase();
	return text.includes("fetch failed") || text.includes("econnrefused") || text.includes("network");
}

export class OmlxClient {
	readonly serverUrl: string;

	constructor(
		serverUrl: string,
		private readonly apiKey?: string,
	) {
		this.serverUrl = normalizeServerUrl(serverUrl);
	}

	private async request<T>(method: string, path: string, signal?: AbortSignal): Promise<T> {
		const headers: Record<string, string> = { Accept: "application/json" };
		if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
		const response = await fetch(`${this.serverUrl}${path}`, { method, headers, signal });
		const text = await response.text();
		let body: any;
		try {
			body = text ? JSON.parse(text) : undefined;
		} catch {
			body = undefined;
		}
		if (!response.ok) {
			const detail = body?.error?.message ?? body?.detail ?? (text || response.statusText);
			const hint = response.status === 401 ? " Check the oMLX API key." : "";
			throw new OmlxError(`oMLX ${response.status}: ${detail}.${hint}`, response.status);
		}
		return body as T;
	}

	async status(signal?: AbortSignal): Promise<OmlxModelStatus[]> {
		const body = await this.request<{ models?: OmlxModelStatus[] }>("GET", "/v1/models/status", signal);
		return Array.isArray(body?.models) ? body.models : [];
	}

	/** Blocks until the model finishes loading. */
	async load(modelId: string, signal?: AbortSignal): Promise<void> {
		await this.request("POST", `/v1/models/${encodeURIComponent(modelId)}/load`, signal);
	}

	async unload(modelId: string, signal?: AbortSignal): Promise<void> {
		await this.request("POST", `/v1/models/${encodeURIComponent(modelId)}/unload`, signal);
	}
}
