import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { isConnectionError, normalizeServerUrl, OmlxClient, type OmlxModelStatus } from "./client.ts";
import { createOmlxProvider, isChatModel, OMLX_PROVIDER_ID, requestId } from "./provider.ts";

const REFRESH = "↻ Refresh model list";
const CLOSE = "Close";

function formatTokens(value?: number | null): string {
	if (!value) return "?";
	return value >= 1024 ? `${Math.round(value / 1024)}k` : String(value);
}

function describe(status: OmlxModelStatus): string {
	let state = status.loaded ? "loaded" : "unloaded";
	if (status.is_loading) state = "loading";
	const marker = status.loaded ? "●" : "○";
	return `${marker} ${requestId(status)} · ${state} · ctx ${formatTokens(status.max_context_window)} · out ${formatTokens(status.max_tokens)}`;
}

async function configuredClient(ctx: ExtensionCommandContext): Promise<OmlxClient | undefined> {
	const result = await ctx.modelRegistry.getProviderAuth(OMLX_PROVIDER_ID);
	if (!result) {
		ctx.ui.notify(`Configure oMLX with /login ${OMLX_PROVIDER_ID}`, "warning");
		return undefined;
	}
	const url = result.env?.OMLX_BASE_URL;
	const serverUrl = normalizeServerUrl(typeof url === "string" && url ? url : (result.auth.baseUrl ?? ""));
	return new OmlxClient(serverUrl, result.auth.apiKey);
}

async function refreshCatalog(ctx: ExtensionCommandContext): Promise<void> {
	const result = await ctx.modelRegistry.refresh({
		providers: [OMLX_PROVIDER_ID],
		allowNetwork: true,
		force: true,
		signal: AbortSignal.timeout(15_000),
	});
	const error = result.errors.get(OMLX_PROVIDER_ID);
	if (error) throw error;
}

function errorMessage(error: unknown): string {
	if (isConnectionError(error)) return "Could not connect to the oMLX server. Is the oMLX app running?";
	return error instanceof Error ? error.message : String(error);
}

export default async function omlxExtension(pi: ExtensionAPI) {
	const { provider, seed } = createOmlxProvider();
	await seed();
	pi.registerProvider(provider);

	pi.registerCommand("omlx", {
		description: "Load, unload, and rediscover oMLX models",
		handler: async (_args, ctx) => {
			const client = await configuredClient(ctx);
			if (!client) return;

			while (true) {
				let catalog: OmlxModelStatus[];
				try {
					catalog = (await client.status()).filter(isChatModel);
					await refreshCatalog(ctx);
				} catch (error) {
					ctx.ui.notify(errorMessage(error), "error");
					return;
				}

				const labels = catalog.map(describe);
				const choice = await ctx.ui.select(`oMLX · ${client.serverUrl}`, [...labels, REFRESH, CLOSE]);
				if (!choice || choice === CLOSE) return;
				if (choice === REFRESH) {
					ctx.ui.notify("oMLX model list refreshed");
					continue;
				}

				const status = catalog[labels.indexOf(choice)];
				if (!status) continue;
				// Load and unload take the physical model ID, not the alias.
				const modelId = status.source_model_id || status.id;
				try {
					if (status.is_loading) {
						ctx.ui.notify(`${requestId(status)} is still loading`, "warning");
					} else if (status.loaded) {
						if (await ctx.ui.confirm("Unload model?", requestId(status))) {
							await client.unload(modelId);
							ctx.ui.notify(`Unloaded ${requestId(status)}`);
						}
					} else {
						ctx.ui.setStatus("omlx", `Loading ${requestId(status)}…`);
						try {
							await client.load(modelId);
						} finally {
							ctx.ui.setStatus("omlx", undefined);
						}
						ctx.ui.notify(`Loaded ${requestId(status)}`);
					}
				} catch (error) {
					ctx.ui.notify(errorMessage(error), "error");
				}
			}
		},
	});
}
