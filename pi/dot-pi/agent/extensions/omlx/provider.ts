import { stream, streamSimple } from "@earendil-works/pi-ai/compat";
import type { AuthContext, Model, Provider, RefreshModelsContext } from "@earendil-works/pi-ai";
import {
	DEFAULT_OMLX_SERVER_URL,
	inferenceUrl,
	isConnectionError,
	normalizeServerUrl,
	OmlxClient,
	type OmlxModelStatus,
	omlxBasePath,
	readLocalSettings,
} from "./client.ts";

export const OMLX_PROVIDER_ID = "omlx";

/** Pi thinking levels above "off", in order. */
const PI_EFFORT_LEVELS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;

/** oMLX model types that serve chat completions. */
const CHAT_MODEL_TYPES = new Set(["llm", "vlm"]);

/** Connection used for discovery and requests: stored credential, then env, then oMLX settings. */
export interface OmlxConnection {
	serverUrl: string;
	apiKey?: string;
	source: string;
}

type StoredCredential = RefreshModelsContext["credential"];

function storedServerUrl(credential: StoredCredential): string | undefined {
	const value = credential?.type === "api_key" ? credential.env?.OMLX_BASE_URL : undefined;
	return typeof value === "string" && value.trim() ? normalizeServerUrl(value) : undefined;
}

export async function resolveConnection(
	credential: StoredCredential,
	env: (name: string) => Promise<string | undefined> | string | undefined = (name) => process.env[name],
): Promise<OmlxConnection> {
	const envUrl = (await env("OMLX_BASE_URL"))?.trim();
	const envKey = (await env("OMLX_API_KEY"))?.trim();
	const storedKey = credential?.type === "api_key" ? credential.key : undefined;
	const local = await readLocalSettings({ ...process.env, OMLX_BASE_PATH: await env("OMLX_BASE_PATH") });

	const serverUrl =
		storedServerUrl(credential) ??
		(envUrl ? normalizeServerUrl(envUrl) : undefined) ??
		local?.serverUrl ??
		DEFAULT_OMLX_SERVER_URL;
	const apiKey = storedKey || envKey || local?.apiKey;
	const source = credential ? "stored credential" : envUrl || envKey ? "OMLX_* environment" : "oMLX settings";
	return { serverUrl, apiKey, source };
}

/**
 * Map oMLX's reasoning stops onto Pi thinking levels. oMLX reports the levels a model's chat
 * template accepts, such as `["off", "low", "medium", "xhigh"]`. A level oMLX does not list is
 * hidden. `off` sends `reasoning_effort: "none"`, which oMLX turns into `enable_thinking: false`.
 * A model that only has an on/off switch reports `["off", "on"]` and gets one "medium" level.
 */
function thinkingLevelMap(levels: readonly string[]): Record<string, string | null> {
	const efforts = levels.filter((level) => level !== "off" && level !== "on");
	const map: Record<string, string | null> = { off: levels.includes("off") ? "none" : null };
	const offered = efforts.length > 0 ? efforts : ["medium"];
	for (const level of PI_EFFORT_LEVELS) {
		map[level] = offered.includes(level) ? level : null;
	}
	return map;
}

export function isChatModel(status: OmlxModelStatus): boolean {
	return CHAT_MODEL_TYPES.has(status.model_type ?? "") && !status.is_helper && !status.is_hidden;
}

/** The ID oMLX lists in `/v1/models` and accepts in requests: the alias when one is set. */
export function requestId(status: OmlxModelStatus): string {
	return status.model_alias || status.id;
}

function toPiModel(status: OmlxModelStatus, serverUrl: string): Model<"openai-completions"> {
	const levels = status.reasoning_levels ?? [];
	const reasoning = levels.length > 0;
	const contextWindow = status.max_context_window && status.max_context_window > 0 ? status.max_context_window : 128000;
	const maxTokens = status.max_tokens && status.max_tokens > 0 ? Math.min(status.max_tokens, contextWindow) : 16384;
	return {
		id: requestId(status),
		name: status.profile_display_name || requestId(status),
		api: "openai-completions",
		provider: OMLX_PROVIDER_ID,
		baseUrl: inferenceUrl(serverUrl),
		reasoning,
		...(reasoning && { thinkingLevelMap: thinkingLevelMap(levels) }),
		input: status.model_type === "vlm" ? ["text", "image"] : ["text"],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow,
		maxTokens,
		compat: {
			supportsStore: false,
			supportsDeveloperRole: false,
			supportsReasoningEffort: true,
			supportsUsageInStreaming: true,
			supportsStrictMode: false,
			maxTokensField: "max_tokens",
			thinkingFormat: "openai",
		},
	} as Model<"openai-completions">;
}

export function createOmlxProvider() {
	let models: Model<"openai-completions">[] = [];

	let live = false;

	const discover = async (connection: OmlxConnection, signal: AbortSignal) => {
		const catalog = await new OmlxClient(connection.serverUrl, connection.apiKey).status(signal);
		return catalog.filter(isChatModel).map((status) => toPiModel(status, connection.serverUrl));
	};

	/**
	 * Fetch the catalog once at extension load. Pi refreshes catalogs from the network only in
	 * interactive mode, so this keeps print mode and `--list-models` current too.
	 */
	const seed = async (): Promise<void> => {
		try {
			models = await discover(await resolveConnection(undefined), AbortSignal.timeout(2_000));
			live = true;
		} catch {
			// Server stopped or unreachable: fall back to the stored snapshot during refresh.
		}
	};

	const restore = async (context: RefreshModelsContext): Promise<boolean> => {
		if (!context.stored || live) return true;
		const stored = context.stored.models.filter(
			(model) => model.provider === OMLX_PROVIDER_ID && model.api === "openai-completions",
		) as Model<"openai-completions">[];
		return context.publish({ update: () => (models = stored) });
	};

	const provider: Provider<"openai-completions"> = {
		id: OMLX_PROVIDER_ID,
		name: "oMLX",
		baseUrl: inferenceUrl(DEFAULT_OMLX_SERVER_URL),
		auth: {
			apiKey: {
				name: "oMLX server",
				login: async (interaction) => {
					const detected = await readLocalSettings();
					const placeholder = process.env.OMLX_BASE_URL ?? detected?.serverUrl ?? DEFAULT_OMLX_SERVER_URL;
					const entered = await interaction.prompt({ type: "text", message: "oMLX server URL", placeholder });
					const serverUrl = normalizeServerUrl(entered.trim() || placeholder);
					const apiKey = (
						await interaction.prompt({
							type: "secret",
							message: "API key (leave blank to read it from oMLX settings at request time)",
						})
					).trim();
					const models = await new OmlxClient(serverUrl, apiKey || detected?.apiKey).status(interaction.signal);
					interaction.notify({
						type: "info",
						message: `Connected to oMLX: ${models.filter(isChatModel).length} chat model(s).`,
					});
					return { type: "api_key", key: apiKey || undefined, env: { OMLX_BASE_URL: serverUrl } };
				},
				check: async ({ ctx, credential }: { ctx: AuthContext; credential?: StoredCredential }) => {
					if (credential) return { type: "api_key", source: "stored credential" };
					if ((await ctx.env("OMLX_BASE_URL")) || (await ctx.env("OMLX_API_KEY"))) {
						return { type: "api_key", source: "OMLX_* environment" };
					}
					const base = (await ctx.env("OMLX_BASE_PATH"))?.trim() || omlxBasePath({});
					return (await ctx.fileExists(`${base}/settings.json`))
						? { type: "api_key", source: "oMLX settings" }
						: undefined;
				},
				resolve: async ({ ctx, credential }: { ctx: AuthContext; credential?: StoredCredential }) => {
					const connection = await resolveConnection(credential, (name) => ctx.env(name));
					if (!credential && connection.source === "oMLX settings") {
						const base = (await ctx.env("OMLX_BASE_PATH"))?.trim() || omlxBasePath({});
						if (!(await ctx.fileExists(`${base}/settings.json`))) return undefined;
					}
					return {
						// openai-completions needs some key; oMLX ignores it when auth is off.
						auth: { apiKey: connection.apiKey ?? "omlx", baseUrl: inferenceUrl(connection.serverUrl) },
						env: { OMLX_BASE_URL: connection.serverUrl },
						source: connection.source,
					};
				},
			},
		},
		getModels: () => models,
		refreshModels: async (context) => {
			if (!(await restore(context))) return;
			if (!context.allowNetwork || context.signal.aborted) {
				// Save the list found at load so the next offline start can restore it.
				if (live) await context.publish({ persist: { models, checkedAt: Date.now() } });
				return;
			}

			let refreshed: Model<"openai-completions">[];
			try {
				refreshed = await discover(await resolveConnection(context.credential), context.signal);
			} catch (error) {
				// A stopped server is normal for a local app. Keep the stored list and stay quiet.
				if (isConnectionError(error)) return;
				throw error;
			}
			if (context.signal.aborted) return;
			live = true;
			await context.publish({
				persist: { models: refreshed, checkedAt: Date.now() },
				update: () => (models = refreshed),
			});
		},
		stream: (model, context, options) => stream(model, context, options),
		streamSimple: (model, context, options) => streamSimple(model, context, options),
	};

	return { provider, seed };
}
