import HttpService from "./HttpService";

export interface SideDrawerConfig {
  accessToken?: string;
  locale?: string;
  /** Gateway API host. Defaults to production (`https://api.sidedrawer.com`). */
  baseUrl?: string;
  /** Host for file block uploads (blocks-gateway). Defaults to `baseUrl`. */
  blocksBaseUrl?: string;
}

const API_URL = "https://api.sidedrawer.com";

const CONFIG_DEFAULTS = {
  baseUrl: API_URL,
  locale: "en-CA",
};

const privateScope = new WeakMap();

function createHttpService(baseURL: string, accessToken?: string): HttpService {
  return new HttpService({
    baseURL,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

/**
 * Module base class
 */
export default class Context {
  /**
   * @param config SideDrawer SDK configurations
   */
  constructor(config: SideDrawerConfig) {
    this.refresh(config);
  }

  /**
   * Rebuilds the HTTP services. The given config is merged over the current
   * one, so `refresh({ accessToken })` rotates the token and keeps the hosts.
   * Pass a field explicitly as `undefined` to reset it to its default.
   */
  public refresh(config: SideDrawerConfig) {
    const previousConfig: SideDrawerConfig | undefined =
      privateScope.get(this)?.configWithDefaults;

    const mergedConfig = {
      ...CONFIG_DEFAULTS,
      ...previousConfig,
      ...config,
    } satisfies SideDrawerConfig;

    const configWithDefaults = {
      ...mergedConfig,
      baseUrl: mergedConfig.baseUrl ?? API_URL,
    } satisfies SideDrawerConfig;

    const http = createHttpService(
      configWithDefaults.baseUrl,
      configWithDefaults.accessToken
    );

    const blocksHttp = createHttpService(
      configWithDefaults.blocksBaseUrl ?? configWithDefaults.baseUrl,
      configWithDefaults.accessToken
    );

    privateScope.set(this, {
      configWithDefaults,
      http,
      blocksHttp,
    });
  }

  /** @ignore */
  get config(): SideDrawerConfig {
    return privateScope.get(this).configWithDefaults;
  }

  /** @ignore */
  get http(): HttpService {
    return privateScope.get(this).http;
  }

  /** @ignore HTTP service for file block uploads (`blocksBaseUrl ?? baseUrl`). */
  get blocksHttp(): HttpService {
    return privateScope.get(this).blocksHttp;
  }

  /** @ignore */
  get locale(): string {
    let locale = this.config.locale;

    if (locale == null) {
      locale = CONFIG_DEFAULTS.locale;
    }

    return locale;
  }
}

export { Context };
