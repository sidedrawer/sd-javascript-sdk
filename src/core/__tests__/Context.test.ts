import Context from "../Context";
import HttpService from "../HttpService";
import nock from "nock";
import { firstValueFrom } from "rxjs";

describe("core", () => {
  let context: Context;

  it("Context.constructor", () => {
    context = new Context({
      accessToken: 'test'
    });
  });

  it("Context.config", () => {
    expect.assertions(7);

    expect(context.config).not.toEqual(undefined);
    expect(context.config.accessToken).not.toEqual(undefined);
    expect(context.config.locale).not.toEqual(undefined);
    expect(context.config.baseUrl).not.toEqual(undefined);

    expect(context.config.accessToken).toEqual("test");
    expect(context.config.locale).toEqual("en-CA");
    expect(context.config.baseUrl).toEqual("https://api.sidedrawer.com"); 
  });

  it("Context.locale", () => {
    expect.assertions(6);

    expect(context.locale).not.toEqual(undefined);
    expect(context.locale).toEqual(context.config.locale);
    expect(context.locale).toEqual("en-CA");

    const context2 = new Context({
      // @ts-ignore
      locale: null
    });

    expect(context2.locale).not.toEqual(undefined);
    expect(context2.locale).not.toEqual(context2.config.locale);
    expect(context2.locale).toEqual("en-CA");
  });

  it("Context.http", () => {
    expect.assertions(2);

    expect(context.http).not.toEqual(undefined);
    expect(context.http).toBeInstanceOf(HttpService);
  });
});

describe("Context hosts and refresh", () => {
  const PROD = "https://api.sidedrawer.com";
  const GATEWAY = "https://gateway.test";
  const BLOCKS = "https://blocks.test";

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.restore();
  });

  function expectRequest(
    http: HttpService,
    host: string,
    token: string
  ): Promise<unknown> {
    const scope = nock(host)
      .matchHeader("authorization", `Bearer ${token}`)
      .get("/ping")
      .reply(200, { ok: true });

    return firstValueFrom(http.get("/ping")).then((data) => {
      expect(data).toEqual({ ok: true });
      expect(scope.isDone()).toBe(true);
    });
  }

  it("defaults blocksHttp to production when no hosts are given", async () => {
    const context = new Context({ accessToken: "t1" });

    expect(context.blocksHttp).toBeInstanceOf(HttpService);
    expect(context.blocksHttp).not.toBe(context.http);
    expect(context.config.blocksBaseUrl).toBeUndefined();

    await expectRequest(context.http, PROD, "t1");
    await expectRequest(context.blocksHttp, PROD, "t1");
  });

  it("uses baseUrl for blocks when blocksBaseUrl is omitted", async () => {
    const context = new Context({ accessToken: "t1", baseUrl: GATEWAY });

    await expectRequest(context.http, GATEWAY, "t1");
    await expectRequest(context.blocksHttp, GATEWAY, "t1");
  });

  it("uses blocksBaseUrl for blocksHttp and baseUrl for http", async () => {
    const context = new Context({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
    });

    await expectRequest(context.http, GATEWAY, "t1");
    await expectRequest(context.blocksHttp, BLOCKS, "t1");
  });

  it("refresh({ accessToken }) keeps the hosts and swaps the token on both services", async () => {
    const context = new Context({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
      locale: "fr-CA",
    });

    context.refresh({ accessToken: "t2" });

    expect(context.config).toEqual({
      accessToken: "t2",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
      locale: "fr-CA",
    });

    await expectRequest(context.http, GATEWAY, "t2");
    await expectRequest(context.blocksHttp, BLOCKS, "t2");
  });

  it("refresh with explicit undefined resets a field to its default", async () => {
    const context = new Context({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
    });

    context.refresh({ blocksBaseUrl: undefined });
    expect(context.config.blocksBaseUrl).toBeUndefined();
    await expectRequest(context.blocksHttp, GATEWAY, "t1");

    context.refresh({ baseUrl: undefined });
    expect(context.config.baseUrl).toEqual(PROD);
    await expectRequest(context.http, PROD, "t1");
    await expectRequest(context.blocksHttp, PROD, "t1");
  });
});
