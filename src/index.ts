import { FcaClient } from "./core/FcaClient";
import { ValidationError } from "./errors/FcaError";
import type { LoginCredentials } from "./types/auth";
import type { FcaClientOptions, NodeCallback } from "./types/client";

export { FcaClient } from "./core/FcaClient";
export { SessionContext } from "./core/SessionContext";
export { buildStaticApiRegistry, type FcaApiMethods } from "./core/apis";

export * from "./errors";
export * from "./logger/Logger";
export * from "./protocol/docIds";
export * from "./protocol/endpoints";
export { parseBootstrapHtml, type BootstrapData } from "./protocol/bootstrapParser";
export * from "./protocol/parsers/responseSanitizer";
export * from "./protocol/parsers/attachmentParser";
export * from "./protocol/parsers/messageDeltaParser";
export * from "./protocol/parsers/threadParser";
export * from "./protocol/parsers/userParser";

export { BrowserProfile, type BrowserProfileData } from "./transport/BrowserProfile";
export { CookieVault, type CookiesChangedHandler } from "./transport/CookieVault";
export { HttpClient, type HttpClientOptions } from "./transport/HttpClient";
export { createProxyAgents, normalizeProxyUrl, type ProxyAgentPair } from "./transport/proxyAgentFactory";
export { checkUidLiveStatusBatch } from "./core/apis/health";

export { DedupeCache } from "./realtime/DedupeCache";
export { TimerRegistry } from "./realtime/TimerRegistry";
export { MqttTransport, type MqttTransportOptions } from "./realtime/MqttTransport";
export { RealtimeGatewayStream, type RealtimeGatewayOptions } from "./realtime/RealtimeGatewayStream";

export { findAllByKey, findFirstByPredicate } from "./utils/jsonTraversal";
export * from "./types";

/**
 * Factory helper to create an isolated FcaClient instance.
 */
export function createClient(options?: FcaClientOptions): FcaClient {
  return new FcaClient(options);
}

/**
 * Backward-compatible `login(credentials, options, callback)` wrapper.
 * Delegates to a 100% isolated FcaClient instance.
 * Direct email/password login is intentionally removed for account safety.
 */
export function login(
  credentials: LoginCredentials,
  options?: FcaClientOptions | NodeCallback<FcaClient>,
  callback?: NodeCallback<FcaClient>
): Promise<FcaClient> {
  let resolvedOptions: FcaClientOptions = {};
  let resolvedCallback: NodeCallback<FcaClient> | undefined = callback;

  if (typeof options === "function") {
    resolvedCallback = options;
  } else if (options) {
    resolvedOptions = options;
  }

  const run = async (): Promise<FcaClient> => {
    if (credentials.email || credentials.password) {
      throw new ValidationError(
        "Direct email/password login has been removed due to high checkpoint risk. Please authenticate using appState cookies."
      );
    }
    if (!credentials.appState) {
      throw new ValidationError("appState is required to login");
    }

    const client = new FcaClient(resolvedOptions);
    await client.loginWithAppState(credentials.appState);
    return client;
  };

  const promise = run();

  if (resolvedCallback) {
    promise.then(
      (client) => resolvedCallback?.(null, client),
      (err: Error) => resolvedCallback?.(err)
    );
  }

  return promise;
}
