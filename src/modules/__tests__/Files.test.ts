import { Buffer } from "node:buffer";

import "../../extensions/global/crypto.node";

import SideDrawer, { FileUploadOptions, FileUploadParams } from "../..";
import { HttpServiceError } from "../../core/HttpServiceError";
import nock from "nock";
import { of, Subject } from "rxjs";

function generateBlob(sizeInBytes = 1024, type = "application/octet-stream") {
  const buffer = Buffer.alloc(sizeInBytes);
  const blob = new Blob([buffer], { type });

  return blob;
}

class File extends Blob {
  name: string;
  constructor(a: any, name: string) {
    super(a);
    this.name = name;
  }
}

// @ts-ignore
globalThis.File = File;

const BASE_URL = "https://localhost";
const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

afterEach(() => {
  nock.cleanAll();
  // Download "browser" tests flip the build flag; keep it from leaking.
  process.env.NODE_ENV = ORIGINAL_NODE_ENV;
});

afterAll(() => {
  nock.restore();
});

describe("Files", () => {
  const sd: SideDrawer = new SideDrawer({
    baseUrl: BASE_URL,
    accessToken: "test",
  });

  it(
    "Files.upload",
    (done) => {
      expect.assertions(10);

      const file = generateBlob(1024 * 1024 * 9);

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query({
          order: 2,
        })
        .delay({ head: 500, body: 500 })
        .reply(403, (urlString) => {
          expect(urlString).not.toBe(undefined);

          return {};
        });

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((actualQueryObject) => {
          return actualQueryObject.order != null;
        })
        .delay({ head: 500, body: 500 })
        .times(3)
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: Date.now().toString(),
            order: parseInt(order),
          };
        });

      nock(BASE_URL)
        .post(
          `/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files`
        )
        .query((actualQueryObject) => {
          return (
            actualQueryObject.fileName != null &&
            actualQueryObject.uploadTitle != null &&
            actualQueryObject.fileType != null
          );
        })
        .delay({ head: 500, body: 500 })
        .reply(200, () => {
          return {
            id: "test",
          };
        });

      const progressSubscriber$ = new Subject<number>();

      progressSubscriber$.subscribe((progressPercentage: number) => {
        expect(progressPercentage).not.toBe(undefined);
      });

      sd.files
        .upload({
          sidedrawerId: "test",
          recordId: "test",
          file,
          fileName: Date.now().toString(),
          uploadTitle: "test.txt",
          fileType: "document",
          metadata: {
            testKey: "test value",
          },
          externalKeys: [{ key: "test", value: "test" }],
          progressSubscriber$,
        })
        .subscribe({
          next: (uploadResult: any) => {
            expect(uploadResult).not.toBe(undefined);
            expect(uploadResult.id).toBe("test");
          },
          complete: () => {
            done();
          },
          error: (e) => {
            console.log("Files > Files.upload", e);
          },
        });
    },
    1000 * 13
  );

  it(
    "Files.upload fail",
    (done) => {
      expect.assertions(13);

      const file = generateBlob(4 * 1024 * 1024 * 9);

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((actualQueryObject) => {
          return actualQueryObject.order != null;
        })
        .delay(1000)
        .times(8)
        .reply(200, (urlString) => {
          expect(urlString).not.toBe(undefined);

          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: Date.now().toString(),
            order: parseInt(order),
          };
        });

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query(() => {
          return true;
        })
        .delay(1000)
        .times(3)
        .reply(403, (url) => {
          expect(url).not.toBe(undefined);

          return {};
        });

      sd.files
        .upload({
          sidedrawerId: "test",
          recordId: "test",
          file,
          fileName: Date.now().toString(),
          uploadTitle: "test.txt",
          fileType: "document",
        })
        .subscribe({
          next: (uploadResult: any) => {
            console.log({ uploadResult });
          },
          error: (err: Error) => {
            expect(err).not.toBe(undefined);
            expect(err.message).toMatch(/403|close/);

            done();
          },
        });
    },
    1000 * 14
  );

  it(
    "Files.upload fail 2",
    (done) => {
      expect.assertions(13);

      const file = generateBlob(4 * 1024 * 1024 * 9);

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((actualQueryObject) => {
          return (
            actualQueryObject.order != null && actualQueryObject.order !== "3"
          );
        })
        .delay(1000)
        .times(4)
        .reply(200, (urlString) => {
          expect(urlString).not.toBe(undefined);

          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: Date.now().toString(),
            order: parseInt(order),
          };
        });

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((actualQueryObject) => {
          return actualQueryObject.order === "3";
        })
        .delay(1000)
        .times(3)
        .reply(401, (url) => {
          expect(url).not.toBe(undefined);

          return { statusCode: 401, message: "Unauthorized" };
        });

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((actualQueryObject) => {
          return actualQueryObject.order != null;
        })
        .delay(1000)
        .times(4)
        .reply(200, (urlString) => {
          expect(urlString).not.toBe(undefined);

          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: Date.now().toString(),
            order: parseInt(order),
          };
        });

      sd.files
        .upload({
          sidedrawerId: "test",
          recordId: "test",
          file,
          fileName: Date.now().toString(),
          uploadTitle: "test.txt",
          fileType: "document",
        })
        .subscribe({
          next: (uploadResult: any) => {
            console.log({ uploadResult });
          },
          error: (err: Error) => {
            expect(err).not.toBe(undefined);
            expect(err.message).toMatch(/401|close/);

            done();
          },
        });
    },
    1000 * 14
  );

  it("Files.upload abort", (done) => {
    expect.assertions(3);

    const file = generateBlob(4 * 1024 * 1024 * 2);

    nock(BASE_URL)
      .post(
        `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
      )
      .query(() => {
        return true;
      })
      .delayConnection(1000)
      .times(2)
      .reply(204);

    const controller = new AbortController();
    const signal = controller.signal;

    signal.addEventListener("abort", () => {
      expect(signal.aborted).toBe(true);
    });

    sd.files
      .upload({
        sidedrawerId: "test",
        recordId: "test",
        file,
        fileName: Date.now().toString(),
        uploadTitle: "test.txt",
        fileType: "document",
        signal,
      })
      .subscribe({
        error: (err: Error) => {
          expect(err).not.toBe(undefined);
          expect(err.message).toMatch(/canceled|cancelled|close|abort/i);

          done();
        },
      });

    setTimeout(() => {
      controller.abort();
    }, 100);
  }, 3000);

  it("Files.upload fail emitBlock", (done) => {
    expect.assertions(2);

    const file = generateBlob(4 * 1024 * 1024 * 2);

    // @ts-ignore
    file.slice = undefined;

    sd.files
      .upload({
        sidedrawerId: "test",
        recordId: "test",
        file,
        fileName: Date.now().toString(),
        uploadTitle: "test.txt",
        fileType: "document",
      })
      .subscribe({
        error: (err: Error) => {
          expect(err).not.toBe(undefined);
          expect(err.message).toMatch(/slice/);

          done();
        },
      });
  });

  it("Files.upload fail required params", () => {
    const file = generateBlob(4 * 1024 * 1024 * 2);

    const params: FileUploadParams & Partial<FileUploadOptions> = {
      sidedrawerId: "test",
      recordId: "test",
      file,
      fileName: Date.now().toString(),
      uploadTitle: "test.txt",
      fileType: "document",
    };

    const requiredParams = [
      "sidedrawerId",
      "recordId",
      "file",
      "fileName",
      "uploadTitle",
      "fileType",
    ];

    expect.assertions(requiredParams.length * 3);

    for (let i = 0; i < requiredParams.length; i++) {
      const param = requiredParams[i];

      const controller = new AbortController();
      const signal = controller.signal;

      try {
        sd.files.upload({
          ...params,
          [param]: undefined,
          signal,
        });
      } catch (err: any) {
        expect(err).not.toBe(undefined);
        expect(err.message).toContain("required");
        expect(err.message).toContain(param);
      }

      controller.abort();
    }
  });

  describe("Files.uploadToSmartFormRequest", () => {
    const sfrResponse = {
      _id: "sfr-file-1",
      fileToken: "token-1",
      fileName: "test.pdf",
      caption: "Test",
      uploadTitle: "Test",
      fileExtension: "pdf",
      fileSize: 1024,
      fileType: "document",
      format: "blocks",
      uploader: "user-1",
      sidedrawer: "test",
      recordDetail: "test-detail",
      blocks: [{ hash: "hash-1", order: 1 }],
      checkSum: "abc",
      correlationId: "",
      displayType: "review",
      createdAt: "2026-07-30T15:33:04.631Z",
      updatedAt: "2026-07-30T15:33:04.631Z",
      active: true,
      quarantined: false,
      cloudStorage: false,
    };

    function mockBlockUploads(times = 1) {
      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((actualQueryObject) => actualQueryObject.order != null)
        .times(times)
        .reply(200, (urlString) => {
          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: `hash-${order}`,
            order: parseInt(order),
          };
        });
    }

    it("uploads via sidedrawer-scoped finalize", (done) => {
      expect.assertions(7);

      const file = generateBlob(1024);

      mockBlockUploads(1);

      nock(BASE_URL)
        .post(
          `/api/v1/smart-forms-request/sidedrawer/sidedrawer-id/test/smart-forms-request/smart-form-request-id/sfr-1/items/item-id/item-1/record-files`,
          (body: any) => {
            expect(Array.isArray(body.blocks)).toBe(true);
            expect(body.blocks[0]).toEqual(
              expect.objectContaining({
                hash: expect.any(String),
                order: expect.any(Number),
              })
            );
            expect(typeof body.blocks).not.toBe("string");
            expect(body.recordId).toBe("test");
            return true;
          }
        )
        .query((q) => q.fileName != null && q.checkSum != null)
        .reply(201, () => sfrResponse);

      const progressValues: number[] = [];
      const progressSubscriber$ = new Subject<number>();
      progressSubscriber$.subscribe((p) => progressValues.push(p));

      sd.files
        .uploadToSmartFormRequest({
          sidedrawerId: "test",
          smartFormRequestId: "sfr-1",
          smartFormItemId: "item-1",
          recordId: "test",
          file,
          fileName: "test.pdf",
          uploadTitle: "Test",
          fileType: "document",
          progressSubscriber$,
        })
        .subscribe({
          next: (result) => {
            expect(result._id).toBe("sfr-file-1");
            expect(result.fileToken).toBe("token-1");
            expect(progressValues.length).toBeGreaterThan(0);
          },
          complete: () => done(),
          error: (e) => {
            console.log("uploadToSmartFormRequest sidedrawer", e);
            done(e);
          },
        });
    }, 10000);

    it("uploads via SFR blocks + admin finalize when smartFormId is set with optional recordId", (done) => {
      expect.assertions(4);

      const file = generateBlob(1024);

      nock(BASE_URL)
        .post(
          `/api/v1/blocks/smart-forms/sf-1/smart-forms-request/sfr-1/items/item-1/upload`
        )
        .query((actualQueryObject) => actualQueryObject.order != null)
        .reply(200, (urlString) => {
          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: `hash-${order}`,
            order: parseInt(order),
          };
        });

      nock(BASE_URL)
        .post(
          `/api/v1/smart-forms/sf-1/smart-forms-request/sfr-1/items/item-1/record-files`,
          (body: any) => {
            expect(Array.isArray(body.blocks)).toBe(true);
            expect(body.recordId).toBe("test");
            return true;
          }
        )
        .query((q) => q.fileName != null && q.checkSum != null)
        .reply(201, () => sfrResponse);

      sd.files
        .uploadToSmartFormRequest({
          smartFormId: "sf-1",
          smartFormRequestId: "sfr-1",
          smartFormItemId: "item-1",
          recordId: "test",
          file,
          fileName: "test.pdf",
          uploadTitle: "Test",
          fileType: "document",
        })
        .subscribe({
          next: (result) => {
            expect(result).not.toBe(undefined);
            expect(result._id).toBe("sfr-file-1");
          },
          complete: () => done(),
          error: (e) => {
            console.log("uploadToSmartFormRequest admin", e);
            done(e);
          },
        });
    }, 10000);

    it("retries transient block 5xx failures", (done) => {
      expect.assertions(1);

      const file = generateBlob(1024);

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((q) => q.order != null)
        .reply(503, {});

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query((q) => q.order != null)
        .reply(200, (urlString) => {
          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: `hash-${order}`,
            order: parseInt(order),
          };
        });

      nock(BASE_URL)
        .post(
          `/api/v1/smart-forms-request/sidedrawer/sidedrawer-id/test/smart-forms-request/smart-form-request-id/sfr-1/items/item-id/item-1/record-files`
        )
        .query(() => true)
        .reply(201, () => sfrResponse);

      sd.files
        .uploadToSmartFormRequest({
          sidedrawerId: "test",
          smartFormRequestId: "sfr-1",
          smartFormItemId: "item-1",
          recordId: "test",
          file,
          fileName: "test.pdf",
          uploadTitle: "Test",
          fileType: "document",
          maxRetries: 2,
        })
        .subscribe({
          next: (result) => {
            expect(result._id).toBe("sfr-file-1");
          },
          complete: () => done(),
          error: (e) => done(e),
        });
    }, 10000);

    it("aborts mid-upload", (done) => {
      expect.assertions(2);

      const file = generateBlob(4 * 1024 * 1024 * 2);

      nock(BASE_URL)
        .post(
          `/api/v2/blocks/sidedrawer/sidedrawer-id/test/records/record-id/test/upload`
        )
        .query(() => true)
        .delayConnection(1000)
        .times(2)
        .reply(204);

      const controller = new AbortController();

      sd.files
        .uploadToSmartFormRequest({
          sidedrawerId: "test",
          smartFormRequestId: "sfr-1",
          smartFormItemId: "item-1",
          recordId: "test",
          file,
          fileName: "test.pdf",
          uploadTitle: "Test",
          fileType: "document",
          signal: controller.signal,
        })
        .subscribe({
          error: (err: Error) => {
            expect(err).not.toBe(undefined);
            expect(err.message).toMatch(/canceled|cancelled|close|abort/i);
            done();
          },
        });

      setTimeout(() => {
        controller.abort();
      }, 100);
    }, 5000);

    it("uploads without recordId using admin SFR block upload", (done) => {
      expect.assertions(4);

      const file = generateBlob(1024);

      nock(BASE_URL)
        .post(
          `/api/v1/blocks/smart-forms/sf-1/smart-forms-request/sfr-1/items/item-1/upload`
        )
        .query((actualQueryObject) => actualQueryObject.order != null)
        .reply(200, (urlString) => {
          const url = new URL(`${BASE_URL}${urlString}`);
          const order: any = url.searchParams.get("order");

          return {
            hash: `hash-${order}`,
            order: parseInt(order),
          };
        });

      nock(BASE_URL)
        .post(
          `/api/v1/smart-forms/sf-1/smart-forms-request/sfr-1/items/item-1/record-files`,
          (body: any) => {
            expect(Array.isArray(body.blocks)).toBe(true);
            expect(body.recordId).toBeUndefined();
            return true;
          }
        )
        .query((q) => q.fileName != null && q.checkSum != null)
        .reply(201, () => sfrResponse);

      sd.files
        .uploadToSmartFormRequest({
          smartFormId: "sf-1",
          smartFormRequestId: "sfr-1",
          smartFormItemId: "item-1",
          file,
          fileName: "test.pdf",
          uploadTitle: "Test",
          fileType: "document",
        })
        .subscribe({
          next: (result) => {
            expect(result).not.toBe(undefined);
            expect(result._id).toBe("sfr-file-1");
          },
          complete: () => done(),
          error: (e) => done(e),
        });
    }, 10000);

    it("fails when required params are missing", () => {
      const file = generateBlob(1024);

      const params = {
        sidedrawerId: "test",
        smartFormRequestId: "sfr-1",
        smartFormItemId: "item-1",
        recordId: "test",
        file,
        fileName: "test.pdf",
        uploadTitle: "Test",
        fileType: "document" as const,
      };

      const requiredParams = [
        "smartFormRequestId",
        "smartFormItemId",
        "file",
        "fileName",
        "uploadTitle",
        "fileType",
      ];

      expect.assertions(requiredParams.length * 3 + 6);

      for (const param of requiredParams) {
        try {
          sd.files.uploadToSmartFormRequest({
            ...params,
            [param]: undefined,
          } as any);
        } catch (err: any) {
          expect(err).not.toBe(undefined);
          expect(err.message).toContain("required");
          expect(err.message).toContain(param);
        }
      }

      try {
        sd.files.uploadToSmartFormRequest({
          ...params,
          sidedrawerId: undefined,
          smartFormId: undefined,
        } as any);
      } catch (err: any) {
        expect(err).not.toBe(undefined);
        expect(err.message).toContain("required");
        expect(err.message).toMatch(/sidedrawerId or smartFormId/);
      }

      try {
        sd.files.uploadToSmartFormRequest({
          ...params,
          recordId: undefined,
          smartFormId: undefined,
        } as any);
      } catch (err: any) {
        expect(err).not.toBe(undefined);
        expect(err.message).toContain("required");
        expect(err.message).toMatch(/recordId or smartFormId/);
      }
    });
  });

  it("Files.download fail required params", () => {
    const params = {
      sidedrawerId: "test",
      recordId: "test",
    };

    const requiredParams = ["sidedrawerId", "recordId"];

    expect.assertions(requiredParams.length * 3);

    for (let i = 0; i < requiredParams.length; i++) {
      const param = requiredParams[i];

      try {
        sd.files.download({
          ...params,
          [param]: undefined,
        });
      } catch (err: any) {
        expect(err).not.toBe(undefined);
        expect(err.message).toContain("required");
        expect(err.message).toContain(param);
      }
    }
  });

  it("Files.download fail required fileNameWithExtension or fileToken", () => {
    expect.assertions(4);

    try {
      sd.files.download({
        sidedrawerId: "test",
        recordId: "test",
      });
    } catch (err: any) {
      expect(err).not.toBe(undefined);
      expect(err.message).toContain("required");
      expect(err.message).toContain("fileNameWithExtension");
      expect(err.message).toContain("fileToken");
    }
  });

  it(
    "Files.download with fileNameWithExtension",
    (done) => {
      expect.assertions(3);

      nock(BASE_URL)
        .get(
          `/api/v1/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/test`
        )
        .delay({ head: 500, body: 500 })
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          return generateBlob(40 * 1024 * 1024 * 2);
        });

      const progressSubscriber$ = new Subject<number>();

      progressSubscriber$.subscribe((progressPercentage: number) => {
        expect(progressPercentage).not.toBe(undefined);
      });

      sd.files
        .download({
          sidedrawerId: "test",
          recordId: "test",
          fileNameWithExtension: "test",
          progressSubscriber$,
        })
        .subscribe({
          next: (file: Blob | ArrayBuffer) => {
            expect(file).not.toBe(undefined);
            expect(file).toBeInstanceOf(Buffer);
          },
          complete: () => {
            done();
          },
        });
    },
    1000 * 5
  );

  it(
    "Files.download with fileToken",
    (done) => {
      expect.assertions(3);

      nock(BASE_URL)
        .get(
          `/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/test`
        )
        .delay({ head: 500, body: 500 })
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          return generateBlob(4 * 1024 * 1024 * 2);
        });

      sd.files
        .download({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "test",
        })
        .subscribe({
          next: (file: Blob | ArrayBuffer) => {
            expect(file).not.toBe(undefined);
            expect(file).toBeInstanceOf(Buffer);
          },
          complete: () => {
            done();
          },
        });
    },
    1000 * 5
  );

  it(
    "Files.download with fileToken priority",
    (done) => {
      expect.assertions(3);

      nock(BASE_URL)
        .get(
          `/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/test`
        )
        .delay({ head: 500, body: 500 })
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          return generateBlob(4 * 1024 * 1024 * 2);
        });

      sd.files
        .download({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "test",
          fileNameWithExtension: "testbad"
        })
        .subscribe({
          next: (file: Blob | ArrayBuffer) => {
            expect(file).not.toBe(undefined);
            expect(file).toBeInstanceOf(Buffer);
          },
          complete: () => {
            done();
          },
        });
    },
    1000 * 5
  );

  it(
    "Files.download with fileNameWithExtension browser",
    (done) => {
      expect.assertions(3);

      process.env.NODE_ENV = "browser";

      nock(BASE_URL)
        .get(
          `/api/v1/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/test`
        )
        .delay({ head: 500, body: 500 })
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          return generateBlob(4 * 1024 * 1024 * 2);
        });

      sd.files
        .download({
          sidedrawerId: "test",
          recordId: "test",
          fileNameWithExtension: "test",
        })
        .subscribe({
          next: (file: Blob | ArrayBuffer) => {
            expect(file).not.toBe(undefined);
            expect(file).not.toBeInstanceOf(Buffer);
          },
          complete: () => {
            done();
          },
        });
    },
    1000 * 5
  );

  it(
    "Files.download with fileToken browser",
    (done) => {
      expect.assertions(3);

      process.env.NODE_ENV = "browser";

      nock(BASE_URL)
        .get(
          `/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/test`
        )
        .delay({ head: 500, body: 500 })
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          return generateBlob(4 * 1024 * 1024 * 2);
        });

      sd.files
        .download({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "test",
        })
        .subscribe({
          next: (file: Blob | ArrayBuffer) => {
            expect(file).not.toBe(undefined);
            expect(file).not.toBeInstanceOf(Buffer);
          },
          complete: () => {
            done();
          },
        });
    },
    1000 * 5
  );

  it(
    "Files.download with fileNameWithExtension arraybuffer",
    (done) => {
      expect.assertions(3);

      nock(BASE_URL)
        .get(
          `/api/v1/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/test`
        )
        .delay({ head: 500, body: 500 })
        .reply(200, function (urlString) {
          expect(urlString).not.toBe(undefined);

          return generateBlob(4 * 1024 * 1024 * 2);
        });

      sd.files
        .download({
          sidedrawerId: "test",
          recordId: "test",
          fileNameWithExtension: "test",
          responseType: "arraybuffer",
        })
        .subscribe({
          next: (file: Blob | ArrayBuffer) => {
            expect(file).not.toBe(undefined);
            expect(file).toBeInstanceOf(Buffer);
          },
          complete: () => {
            done();
          },
        });
    },
    1000 * 5
  );

  describe("Files.getDownloadUrl", () => {
    const STREAM_URL_PATH =
      "/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/token-abc/stream";
    const SIGNED_URL =
      "https://blocks-gateway-api-sbx.sidedrawersbx.com/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/token-abc?Bearer=eyJ.fake.token";

    it("rejects when required params are missing", async () => {
      const requiredParams = [
        "sidedrawerId",
        "recordId",
        "fileToken",
      ] as const;

      expect.assertions(requiredParams.length * 3);

      const baseParams: any = {
        sidedrawerId: "test",
        recordId: "test",
        fileToken: "token-abc",
      };

      for (const param of requiredParams) {
        const params = { ...baseParams, [param]: undefined };
        try {
          await sd.files.getDownloadUrl(params);
        } catch (err: any) {
          expect(err).not.toBe(undefined);
          expect(err.message).toContain("required");
          expect(err.message).toContain(param);
        }
      }
    });

    it("hits the /stream endpoint with Range bytes=0- and resolves with the signed URL", async () => {
      let observedRangeHeader: string | undefined;
      let observedUrlPath: string | undefined;

      nock(BASE_URL)
        .get(STREAM_URL_PATH)
        .reply(200, function (uri: string) {
          observedUrlPath = uri;
          observedRangeHeader = this.req.headers["range"] as string | undefined;
          return { url: SIGNED_URL };
        });

      const url = await sd.files.getDownloadUrl({
        sidedrawerId: "test",
        recordId: "test",
        fileToken: "token-abc",
      });

      expect(observedUrlPath).toBe(STREAM_URL_PATH);
      expect(observedRangeHeader).toBe("bytes=0-");
      expect(url).toBe(SIGNED_URL);
    });

    it("rejects with ERR_BAD_RESPONSE when the backend response is missing `url`", async () => {
      nock(BASE_URL)
        .get(STREAM_URL_PATH)
        .reply(200, { somethingElse: "no-url-here" });

      expect.assertions(2);

      try {
        await sd.files.getDownloadUrl({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
        });
      } catch (err) {
        expect(err).toBeInstanceOf(HttpServiceError);
        expect((err as HttpServiceError).code).toBe("ERR_BAD_RESPONSE");
      }
    });

    it("rejects with ERR_BAD_RESPONSE when `url` is an empty string", async () => {
      nock(BASE_URL).get(STREAM_URL_PATH).reply(200, { url: "" });

      expect.assertions(2);

      try {
        await sd.files.getDownloadUrl({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
        });
      } catch (err) {
        expect(err).toBeInstanceOf(HttpServiceError);
        expect((err as HttpServiceError).code).toBe("ERR_BAD_RESPONSE");
      }
    });

    it("surfaces HttpServiceError on non-2xx response", async () => {
      nock(BASE_URL)
        .get(STREAM_URL_PATH)
        .reply(404, { message: "not_found", statusCode: 404 });

      expect.assertions(3);

      try {
        await sd.files.getDownloadUrl({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
        });
      } catch (err) {
        expect(err).toBeInstanceOf(HttpServiceError);
        const e = err as HttpServiceError & {
          response?: { status?: number; data?: { message?: string } };
        };
        expect(e.response?.status).toBe(404);
        expect(e.response?.data?.message).toBe("not_found");
      }
    });

    it("propagates AbortSignal cancellation", async () => {
      nock(BASE_URL)
        .get(STREAM_URL_PATH)
        .delay(200)
        .reply(200, { url: SIGNED_URL });

      const controller = new AbortController();
      const pending = sd.files.getDownloadUrl({
        sidedrawerId: "test",
        recordId: "test",
        fileToken: "token-abc",
        signal: controller.signal,
      });

      queueMicrotask(() => controller.abort());

      expect.assertions(2);

      try {
        await pending;
      } catch (err) {
        expect(err).toBeInstanceOf(HttpServiceError);
        expect((err as HttpServiceError).code).toBe("ERR_CANCELED");
      }
    });
  });

  describe("Files.triggerNativeDownload", () => {
    const STREAM_URL_PATH =
      "/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/token-abc/stream";
    const SIGNED_URL =
      "https://blocks-gateway-api-sbx.sidedrawersbx.com/api/v2/record-files/sidedrawer/sidedrawer-id/test/records/record-id/test/record-files/token-abc?Bearer=eyJ.fake.token";

    type FakeIframe = {
      src: string;
      style: { display: string };
      setAttribute: jest.Mock;
      parentNode: { removeChild: jest.Mock } | null;
    };

    function installFakeDom(): {
      iframe: FakeIframe;
      createElement: jest.Mock;
      appendChild: jest.Mock;
      setTimeoutSpy: jest.SpyInstance;
      runScheduledCleanup: () => void;
      cleanup: () => void;
    } {
      const iframe: FakeIframe = {
        src: "",
        style: { display: "" },
        setAttribute: jest.fn(),
        parentNode: null,
      };
      const appendChild = jest.fn((node: FakeIframe) => {
        node.parentNode = {
          removeChild: jest.fn(() => {
            node.parentNode = null;
          }),
        };
      });
      const createElement = jest.fn(() => iframe);
      const fakeDocument = {
        createElement,
        body: { appendChild },
      };
      const previousDocument = (globalThis as any).document;
      (globalThis as any).document = fakeDocument;

      let capturedCb: (() => void) | undefined;
      const setTimeoutSpy = jest
        .spyOn(globalThis, "setTimeout")
        .mockImplementation((cb: any, _ms?: number) => {
          capturedCb = cb;
          return 0 as unknown as ReturnType<typeof setTimeout>;
        });

      return {
        iframe,
        createElement,
        appendChild,
        setTimeoutSpy,
        runScheduledCleanup: () => {
          if (capturedCb) capturedCb();
        },
        cleanup: () => {
          setTimeoutSpy.mockRestore();
          if (previousDocument === undefined) {
            delete (globalThis as any).document;
          } else {
            (globalThis as any).document = previousDocument;
          }
        },
      };
    }

    it("throws synchronously when run outside a browser (no `document`)", async () => {
      const previousDocument = (globalThis as any).document;
      delete (globalThis as any).document;

      expect.assertions(2);

      try {
        await sd.files.triggerNativeDownload({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
        });
      } catch (err) {
        expect(err).toBeInstanceOf(HttpServiceError);
        expect((err as HttpServiceError).code).toBe("ERR_NOT_BROWSER");
      } finally {
        if (previousDocument !== undefined) {
          (globalThis as any).document = previousDocument;
        }
      }
    });

    it("fetches the signed URL and inserts a hidden iframe pointing at it", async () => {
      nock(BASE_URL).get(STREAM_URL_PATH).reply(200, { url: SIGNED_URL });

      const { iframe, createElement, appendChild, cleanup } = installFakeDom();
      try {
        await sd.files.triggerNativeDownload({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
          suggestedName: "my-file.pdf",
        });

        expect(createElement).toHaveBeenCalledWith("iframe");
        expect(iframe.src).toBe(SIGNED_URL);
        expect(iframe.style.display).toBe("none");
        expect(iframe.setAttribute).toHaveBeenCalledWith("aria-hidden", "true");
        expect(appendChild).toHaveBeenCalledWith(iframe);
        expect(createElement).toHaveBeenCalledTimes(1);
      } finally {
        cleanup();
      }
    });

    it("schedules iframe cleanup ~60s later and the callback removes it", async () => {
      nock(BASE_URL).get(STREAM_URL_PATH).reply(200, { url: SIGNED_URL });

      const {
        iframe,
        setTimeoutSpy,
        runScheduledCleanup,
        cleanup,
      } = installFakeDom();
      try {
        await sd.files.triggerNativeDownload({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
        });

        expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 60_000);
        expect(iframe.parentNode).not.toBeNull();

        runScheduledCleanup();
        expect(iframe.parentNode).toBeNull();
      } finally {
        cleanup();
      }
    });

    it("propagates errors from getDownloadUrl without inserting an iframe", async () => {
      nock(BASE_URL)
        .get(STREAM_URL_PATH)
        .reply(404, { message: "not_found", statusCode: 404 });

      const { appendChild, cleanup } = installFakeDom();
      expect.assertions(3);

      try {
        await sd.files.triggerNativeDownload({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: "token-abc",
        });
      } catch (err) {
        expect(err).toBeInstanceOf(HttpServiceError);
        const e = err as HttpServiceError & {
          response?: { status?: number };
        };
        expect(e.response?.status).toBe(404);
        expect(appendChild).not.toHaveBeenCalled();
      } finally {
        cleanup();
      }
    });

    it("rejects when fileToken is missing (same validation as getDownloadUrl)", async () => {
      const { appendChild, cleanup } = installFakeDom();
      expect.assertions(3);

      try {
        await sd.files.triggerNativeDownload({
          sidedrawerId: "test",
          recordId: "test",
          fileToken: undefined as unknown as string,
        });
      } catch (err: any) {
        expect(err).not.toBe(undefined);
        expect(err.message).toContain("fileToken");
        expect(appendChild).not.toHaveBeenCalled();
      } finally {
        cleanup();
      }
    });
  });
});

describe("Files.upload hosts and token refresh", () => {
  const GATEWAY = "https://gateway.test";
  const BLOCKS = "https://blocks.test";
  const BLOCK_PATH =
    "/api/v2/blocks/sidedrawer/sidedrawer-id/sd/records/record-id/rec/upload";
  const FINALIZE_PATH =
    "/api/v2/record-files/sidedrawer/sidedrawer-id/sd/records/record-id/rec/record-files";
  const CHUNK = 1024;

  function blockReply(host: string) {
    return function (urlString: string) {
      const order = new URL(`${host}${urlString}`).searchParams.get("order");

      return { hash: `hash-${order}`, order: Number(order) };
    };
  }

  function uploadParams(
    overrides: Partial<FileUploadOptions> = {}
  ): FileUploadParams & Partial<FileUploadOptions> {
    return {
      sidedrawerId: "sd",
      recordId: "rec",
      file: generateBlob(CHUNK * 3),
      fileName: "file",
      uploadTitle: "file.bin",
      fileType: "document",
      maxChunkSizeBytes: CHUNK,
      ...overrides,
    };
  }

  it("sends blocks to blocksBaseUrl and finalize to baseUrl", async () => {
    const sd = new SideDrawer({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
    });

    const blocks = nock(BLOCKS)
      .post(BLOCK_PATH)
      .query(true)
      .times(3)
      .reply(200, blockReply(BLOCKS));

    const finalize = nock(GATEWAY)
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    const result: any = await sd.files.upload(uploadParams());

    expect(result.id).toBe("file-1");
    expect(blocks.isDone()).toBe(true);
    expect(finalize.isDone()).toBe(true);
  });

  it("sends blocks and finalize to baseUrl when blocksBaseUrl is omitted", async () => {
    const sd = new SideDrawer({ accessToken: "t1", baseUrl: GATEWAY });

    const scope = nock(GATEWAY)
      .post(BLOCK_PATH)
      .query(true)
      .times(3)
      .reply(200, blockReply(GATEWAY))
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    const result: any = await sd.files.upload(uploadParams());

    expect(result.id).toBe("file-1");
    expect(scope.isDone()).toBe(true);
  });

  it("uses a token refreshed mid-upload for the remaining blocks and finalize", async () => {
    const sd = new SideDrawer({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
    });

    const firstBlock = nock(BLOCKS)
      .matchHeader("authorization", "Bearer t1")
      .post(BLOCK_PATH)
      .query({ order: 1 })
      .reply(200, function (urlString) {
        sd.context.refresh({ accessToken: "t2" });

        return blockReply(BLOCKS)(urlString);
      });

    const remainingBlocks = nock(BLOCKS)
      .matchHeader("authorization", "Bearer t2")
      .post(BLOCK_PATH)
      .query((query) => query.order === "2" || query.order === "3")
      .times(2)
      .reply(200, blockReply(BLOCKS));

    const finalize = nock(GATEWAY)
      .matchHeader("authorization", "Bearer t2")
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    const result: any = await sd.files.upload(
      uploadParams({ maxConcurrency: 1 })
    );

    expect(result.id).toBe("file-1");
    expect(firstBlock.isDone()).toBe(true);
    expect(remainingBlocks.isDone()).toBe(true);
    expect(finalize.isDone()).toBe(true);
    expect(sd.context.config.blocksBaseUrl).toBe(BLOCKS);
  });

  it("retries a block with the refreshed token after a 401", async () => {
    const sd = new SideDrawer({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
    });

    const rejected = nock(BLOCKS)
      .matchHeader("authorization", "Bearer t1")
      .post(BLOCK_PATH)
      .query({ order: 1 })
      .reply(401, () => {
        sd.context.refresh({ accessToken: "t2" });

        return { statusCode: 401 };
      });

    const accepted = nock(BLOCKS)
      .matchHeader("authorization", "Bearer t2")
      .post(BLOCK_PATH)
      .query(true)
      .times(3)
      .reply(200, blockReply(BLOCKS));

    const finalize = nock(GATEWAY)
      .matchHeader("authorization", "Bearer t2")
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    const result: any = await sd.files.upload(
      uploadParams({ maxConcurrency: 1 })
    );

    expect(result.id).toBe("file-1");
    expect(rejected.isDone()).toBe(true);
    expect(accepted.isDone()).toBe(true);
    expect(finalize.isDone()).toBe(true);
  });

  it("keeps smart-form blocks on baseUrl when blocksBaseUrl is set", async () => {
    const sd = new SideDrawer({
      accessToken: "t1",
      baseUrl: GATEWAY,
      blocksBaseUrl: BLOCKS,
    });

    const scope = nock(GATEWAY)
      .post("/api/v1/blocks/smart-forms/sf/smart-forms-request/sfr/items/item/upload")
      .query(true)
      .times(3)
      .reply(200, blockReply(GATEWAY))
      .post("/api/v1/smart-forms/sf/smart-forms-request/sfr/items/item/record-files")
      .query(true)
      .reply(200, { _id: "sfr-file" });

    const result: any = await sd.files.uploadToSmartFormRequest({
      smartFormId: "sf",
      smartFormRequestId: "sfr",
      smartFormItemId: "item",
      file: generateBlob(CHUNK * 3),
      fileName: "file",
      uploadTitle: "file.bin",
      fileType: "document",
      maxChunkSizeBytes: CHUNK,
    });

    expect(result._id).toBe("sfr-file");
    expect(scope.isDone()).toBe(true);
  });
});

describe("Files.upload progress and abort without XMLHttpRequest", () => {
  const HOST = "https://worker.test";
  const BLOCK_PATH =
    "/api/v2/blocks/sidedrawer/sidedrawer-id/sd/records/record-id/rec/upload";
  const FINALIZE_PATH =
    "/api/v2/record-files/sidedrawer/sidedrawer-id/sd/records/record-id/rec/record-files";
  const CHUNK = 1024;

  function blockReply(urlString: string) {
    const order = new URL(`${HOST}${urlString}`).searchParams.get("order");

    return { hash: `hash-${order}`, order: Number(order) };
  }

  function uploadParams(
    overrides: Partial<FileUploadOptions> = {}
  ): FileUploadParams & Partial<FileUploadOptions> {
    return {
      sidedrawerId: "sd",
      recordId: "rec",
      file: generateBlob(CHUNK * 3),
      fileName: "file",
      uploadTitle: "file.bin",
      fileType: "document",
      maxChunkSizeBytes: CHUNK,
      maxConcurrency: 1,
      ...overrides,
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
    // @ts-ignore
    delete globalThis.XMLHttpRequest;
  });

  it("reports per-block progress ending at 100 with the browser build flag and no XHR", async () => {
    process.env.NODE_ENV = "browser";
    expect(typeof XMLHttpRequest).toBe("undefined");

    const sd = new SideDrawer({ accessToken: "t1", baseUrl: HOST });
    const progress: number[] = [];
    const progressSubscriber$ = new Subject<number>();
    progressSubscriber$.subscribe((value) => progress.push(value));

    const postSpy = jest.spyOn(sd.context.blocksHttp, "post");

    nock(HOST)
      .post(BLOCK_PATH)
      .query(true)
      .times(3)
      .reply(200, blockReply)
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    const result: any = await sd.files.upload(
      uploadParams({ progressSubscriber$ })
    );

    expect(result.id).toBe("file-1");
    expect(progress).toEqual([0, 33, 67, 100]);
    expect(postSpy).toHaveBeenCalledTimes(3);
    for (const call of postSpy.mock.calls) {
      expect(call[2]?.onUploadProgress).toBeUndefined();
    }
  });

  it("passes a byte-progress callback when XMLHttpRequest exists", async () => {
    // @ts-ignore
    globalThis.XMLHttpRequest = class {};

    const sd = new SideDrawer({ accessToken: "t1", baseUrl: HOST });
    const progress: number[] = [];
    const progressSubscriber$ = new Subject<number>();
    progressSubscriber$.subscribe((value) => progress.push(value));

    jest
      .spyOn(sd.context.blocksHttp, "post")
      .mockImplementation((_url: string, _data: any, config: any) => {
        config.onUploadProgress({ loaded: CHUNK / 2, total: CHUNK });

        return of({ hash: "h", order: config.params.order }) as any;
      });

    nock(HOST)
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    const result: any = await sd.files.upload(
      uploadParams({ progressSubscriber$ })
    );

    expect(result.id).toBe("file-1");
    // half of block 1 (17%) is reported before the block completes (33%)
    expect(progress).toEqual([0, 17, 33, 50, 67, 83, 100]);
  });

  it("aborting the signal after block 1 cancels the pending blocks", (done) => {
    const sd = new SideDrawer({ accessToken: "t1", baseUrl: HOST });
    const controller = new AbortController();
    const progressSubscriber$ = new Subject<number>();

    progressSubscriber$.subscribe((value) => {
      if (value > 0) {
        controller.abort();
      }
    });

    const firstBlock = nock(HOST)
      .post(BLOCK_PATH)
      .query({ order: 1 })
      .reply(200, blockReply);

    const pendingBlocks = nock(HOST)
      .post(BLOCK_PATH)
      .query(true)
      .times(2)
      .reply(200, blockReply);

    const finalize = nock(HOST)
      .post(FINALIZE_PATH)
      .query(true)
      .reply(200, { id: "file-1" });

    sd.files
      .upload(uploadParams({ progressSubscriber$, signal: controller.signal }))
      .subscribe({
        next: () => done(new Error("upload should not complete")),
        error: (err: HttpServiceError) => {
          try {
            expect(err.code).toBe("ERR_CANCELED");
            expect(firstBlock.isDone()).toBe(true);
            expect(pendingBlocks.isDone()).toBe(false);
            expect(pendingBlocks.pendingMocks().length).toBeGreaterThan(0);
            expect(finalize.isDone()).toBe(false);
            done();
          } catch (e) {
            done(e);
          }
        },
      });
  });
});
