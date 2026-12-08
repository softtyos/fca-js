/**
 * Standard FCA AppState cookie format.
 */
export interface AppStateCookie {
  key: string;
  value: string;
  domain: string;
  path: string;
  hostOnly?: boolean;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
  creation?: string;
  lastAccessed?: string;
  expires?: string | number | null;
}

/**
 * Alternative cookie export format (J2Team, Cookie-Editor, Chrome DevTools).
 */
export interface BrowserExportCookie {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  hostOnly?: boolean;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
  expirationDate?: number;
  expires?: string | number | null;
}

export type AppStateInput = Array<AppStateCookie | BrowserExportCookie> | string;

export interface SessionSnapshot {
  userId: string;
  pageId?: string;
  fbDtsg: string;
  jazoest: string;
  irisSeqId?: string;
  mqttEndpoint?: string;
  region?: string;
  appState: AppStateCookie[];
  capturedAt: string;
}

export interface LoginCredentials {
  appState?: AppStateInput;
  email?: string;
  password?: string;
}

export interface ProtocolOverrides {
  docIds?: Partial<Record<string, string>>;
  lightspeed?: {
    appId?: string;
    versionId?: string;
    taskLabels?: Partial<Record<string, string>>;
  };
  mqtt?: {
    appId?: string;
    capabilities?: number;
    endpointCapabilities?: number;
  };
}
