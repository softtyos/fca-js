# Multi-Account & Isolation

Because `@softtynet/fca-js` has **zero global state**, you can safely run dozens or hundreds of `FcaClient` instances inside a single Node.js worker process, each with its own proxy, cookie jar, and browser fingerprint.

## Production Multi-Account Pool Example

```ts
import { FcaClient, FcaError, type AppStateCookie } from "@softtynet/fca-js";

interface AccountConfig {
  id: string;
  proxy: string;
  userAgent: string;
  appState: AppStateCookie[];
}

export class AccountPool {
  private readonly clients = new Map<string, FcaClient>();

  public async startAccount(cfg: AccountConfig): Promise<FcaClient> {
    if (this.clients.has(cfg.id)) {
      await this.stopAccount(cfg.id);
    }

    const client = new FcaClient({
      proxy: cfg.proxy,
      userAgent: cfg.userAgent,
      autoMarkRead: false,
      autoMarkDelivery: false,
      autoReconnect: true,
    });

    client.on("session:update", (updatedCookies) => {
      // Save encrypted cookies to DB
    });

    client.on("auth:invalid", async (err: FcaError) => {
      // Checkpoint or session expired — immediately remove from active pool
      await this.stopAccount(cfg.id);
    });

    await client.loginWithAppState(cfg.appState);
    await client.startListening();

    this.clients.set(cfg.id, client);
    return client;
  }

  public async stopAccount(accountId: string): Promise<void> {
    const client = this.clients.get(accountId);
    if (!client) return;
    this.clients.delete(accountId);
    await client.destroy();
  }

  public async shutdownAll(): Promise<void> {
    await Promise.all([...this.clients.keys()].map((id) => this.stopAccount(id)));
  }
}
```

## Best Practices for 24/7 Stability

- **Pin 1 proxy + 1 `userAgent` per account** across restarts to avoid fingerprint drift.
- **Always persist `session:update`**: Facebook rotates `xs` and `fr` cookies periodically; saving them keeps sessions alive for months.
- **Call `await client.destroy()` on shutdown (`SIGINT`/`SIGTERM`)** so all timers and sockets exit cleanly.
