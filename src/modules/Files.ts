import {
  defer,
  from,
  mergeMap,
  Observable,
  of,
  retry,
  Subject,
  Subscriber,
  switchMap,
  tap,
  toArray,
} from "rxjs";

import Context from "../core/Context";
import HttpService from "../core/HttpService";
import { HttpServiceError } from "../core/HttpServiceError";
import { ExternalKeys, Metadata } from "../types/base";
import { Abortable, ObservablePromise } from "../types/core";
import {
  RecordFileDetail,
  RecordFileQueryParams,
  SmartFormRequestFileResponse,
  SmartFormRequestUploadParams,
} from "../types/files";
import { isBrowserEnvironment, isRequired } from "../utils/core";
import { generateHash } from "../utils/crypto";
import { SdkProgressEvent } from "../core/types/HttpRequestConfig";

interface UploadProcessParams {
  /** Resolved on every block attempt, so a `Context.refresh()` mid-upload is picked up. */
  getHttpService: () => HttpService;
  file: File | Blob;
  sidedrawerId?: string;
  recordId?: string;
  /** SFR-only. Classic `upload()` uses the record-id blocks path. */
  blockUploadUrl?: string;
}

type UploadResponse = {
  hash: string;
  order: number;
};

interface UploadProcessBlock {
  block: ArrayBuffer;
  order: number;
  hash?: string;
  size: number;
  checksum: string;
}

interface FinalizeUploadContext {
  blocks: UploadProcessBlock[];
  record: RecordFileQueryParams;
  metadata?: Metadata;
  externalKeys?: ExternalKeys;
  checksum: string;
  sidedrawerId?: string;
  recordId?: string;
}

type FinalizeUpload<T> = (
  context: FinalizeUploadContext
) => ObservablePromise<T>;

export interface FileUploadOptions extends Abortable {
  maxRetries: number;
  maxConcurrency: number;
  progressSubscriber$?: Subject<number>;
  maxChunkSizeBytes: number;
}

export interface FileUploadParams extends RecordFileQueryParams {
  sidedrawerId: string;
  recordId: string;
  file: File | Blob;
  metadata?: Metadata;
  externalKeys?: ExternalKeys;
}

export type DownloadResponse = Blob | ArrayBuffer;

export interface FileDownloadParams {
  sidedrawerId: string;
  recordId: string;
  fileNameWithExtension?: string;
  fileToken?: string;
}

export type FileDownloadResponseType = "blob" | "arraybuffer";

export interface FileDownloadOptions {
  responseType: FileDownloadResponseType;
  progressSubscriber$?: Subject<number>;
}

export interface FileGetDownloadUrlParams {
  sidedrawerId: string;
  recordId: string;
  fileToken: string;
  signal?: AbortSignal;
}

export interface FileTriggerNativeDownloadParams
  extends FileGetDownloadUrlParams {
  suggestedName?: string;
}

interface FileStreamRedirectResponse {
  url?: string;
}

class UploadProcess {
  private sidedrawerId?: string;
  private recordId?: string;
  private blockUploadUrl?: string;
  private getHttpService: () => HttpService;
  private file: File | Blob;

  private uploadedBytesByBlockOrder: {
    [key: number]: number;
  };

  private progressSubscriber$?: Subject<number>;
  private maxChunkSizeBytes: number;

  constructor(
    {
      getHttpService,
      file,
      sidedrawerId,
      recordId,
      blockUploadUrl,
    }: UploadProcessParams,
    { progressSubscriber$, maxChunkSizeBytes }: FileUploadOptions
  ) {
    this.getHttpService = getHttpService;
    this.file = file;
    this.sidedrawerId = sidedrawerId;
    this.recordId = recordId;
    this.blockUploadUrl = blockUploadUrl;
    this.uploadedBytesByBlockOrder = {};
    this.progressSubscriber$ = progressSubscriber$;
    this.maxChunkSizeBytes = maxChunkSizeBytes;
  }

  async getFileChecksum(): Promise<string> {
    const fileArrayBuffer: ArrayBuffer = await this.file.arrayBuffer();
    return await generateHash(fileArrayBuffer, "SHA-256");
  }

  private async emitBlock(
    subscriber: Subscriber<UploadProcessBlock>,
    totalChunks: number,
    i: number
  ): Promise<void> {
    if (i === totalChunks) {
      subscriber.complete();

      return;
    }

    const start = i * this.maxChunkSizeBytes;
    const end = Math.min(start + this.maxChunkSizeBytes, this.file.size);

    const blob: Blob = this.file.slice(start, end);
    const block: ArrayBuffer = await blob.arrayBuffer();
    const size = block.byteLength;

    const checksum = await generateHash(block, "SHA-256");

    const data: UploadProcessBlock = {
      block,
      order: i + 1,
      size,
      checksum,
    };

    subscriber.next(data);
    await this.emitBlock(subscriber, totalChunks, i + 1);
  }

  private emitBlocks(): ObservablePromise<UploadProcessBlock> {
    const self = this;

    return new Observable<UploadProcessBlock>(
      (subscriber: Subscriber<UploadProcessBlock>) => {
        const totalChunks = Math.ceil(self.file.size / this.maxChunkSizeBytes);

        self
          .emitBlock(subscriber, totalChunks, 0)
          .catch((e) => subscriber.error(e));
      }
    );
  }

  private uploadBlock(
    uploadProcessBlock: UploadProcessBlock,
    signal?: AbortSignal
  ): ObservablePromise<UploadProcessBlock> {
    const { uploadedBytesByBlockOrder } = this;

    uploadedBytesByBlockOrder[uploadProcessBlock.order] = 0;

    let onUploadProgress:
      | ((progressEvent: SdkProgressEvent) => void)
      | undefined;

    // Byte progress needs XHR; decided at runtime because a service worker
    // runs the browser build without XHR. Without it, progress is per block.
    if (typeof XMLHttpRequest !== "undefined") {
      onUploadProgress = (progressEvent: SdkProgressEvent) => {
        uploadedBytesByBlockOrder[uploadProcessBlock.order] =
          progressEvent.loaded;
        this.emitUploadProgress();
      };
    }

    const formData = new FormData();
    formData.append("block", new Blob([uploadProcessBlock.block]));

    const blockUploadUrl =
      this.blockUploadUrl ??
      `/api/v2/blocks/sidedrawer/sidedrawer-id/${this.sidedrawerId}/records/record-id/${this.recordId}/upload`;

    // `defer` resolves the http service per attempt, so retries after a
    // `Context.refresh()` use the new token.
    return defer(() =>
      this.getHttpService().post<UploadResponse>(blockUploadUrl, formData, {
        params: {
          order: uploadProcessBlock.order,
        },
        signal,
        onUploadProgress,
      })
    ).pipe(
      switchMap(({ order, hash }) => {
        uploadProcessBlock.order = order;
        uploadProcessBlock.hash = hash;

        return of(uploadProcessBlock);
      }),
      tap((uploadProcessBlock) => {
        uploadedBytesByBlockOrder[uploadProcessBlock.order] =
          uploadProcessBlock.size;
        this.emitUploadProgress();
      })
    );
  }

  emitUploadProgress() {
    if (this.progressSubscriber$ == null) {
      return;
    }

    const totalUploadedBytes = Object.values(
      this.uploadedBytesByBlockOrder
    ).reduce((accumulator, blockUploadedBytes) => {
      return accumulator + blockUploadedBytes;
    }, 0);

    const uploadedPercentage = Math.round(
      (totalUploadedBytes * 100) / this.file.size
    );

    this.progressSubscriber$.next(uploadedPercentage);
  }

  public uploadWithFinalize<T>({
    record,
    metadata,
    externalKeys,
    options,
    finalize,
  }: {
    record: RecordFileQueryParams;
    metadata?: Metadata;
    externalKeys?: ExternalKeys;
    options: FileUploadOptions;
    finalize: FinalizeUpload<T>;
  }): ObservablePromise<T> {
    this.emitUploadProgress();

    return this.emitBlocks().pipe(
      mergeMap((block) => {
        return this.uploadBlock(block, options.signal).pipe(
          retry(options.maxRetries)
        );
      }, options.maxConcurrency),
      toArray(),
      switchMap((blocks: UploadProcessBlock[]) => {
        blocks.sort((a, b) => a.order - b.order);

        return from(this.getFileChecksum()).pipe(
          mergeMap((checksum) => {
            return finalize({
              blocks,
              record,
              metadata,
              externalKeys,
              checksum,
              sidedrawerId: this.sidedrawerId,
              recordId: this.recordId,
            });
          })
        );
      })
    );
  }
}

function mapUploadBlocks(
  blocks: UploadProcessBlock[]
): { hash?: string; order: number }[] {
  return blocks.map(({ hash, order }) => {
    return {
      hash,
      order,
    };
  });
}

function buildRecordBlockUploadUrl(
  sidedrawerId: string,
  recordId: string
): string {
  return `/api/v2/blocks/sidedrawer/sidedrawer-id/${sidedrawerId}/records/record-id/${recordId}/upload`;
}

function buildSmartFormBlockUploadUrl(
  smartFormId: string,
  smartFormRequestId: string,
  smartFormItemId: string
): string {
  return `/api/v1/blocks/smart-forms/${smartFormId}/smart-forms-request/${smartFormRequestId}/items/${smartFormItemId}/upload`;
}

/** Classic record-files finalize expects nested fields as JSON strings. */
function buildFinalizeBody({
  blocks,
  metadata,
  externalKeys,
}: {
  blocks: UploadProcessBlock[];
  metadata?: Metadata;
  externalKeys?: ExternalKeys;
}): {
  metadata?: string;
  externalKeys?: string;
  blocks: string;
} {
  let metadataJSON: string | undefined;
  let externalKeysJSON: string | undefined;

  if (metadata != null) {
    metadataJSON = JSON.stringify(metadata);
  }

  if (externalKeys != null) {
    externalKeysJSON = JSON.stringify(externalKeys);
  }

  return {
    metadata: metadataJSON,
    externalKeys: externalKeysJSON,
    blocks: JSON.stringify(mapUploadBlocks(blocks)),
  };
}

/**
 * SFR finalize expects real JSON objects/arrays (not stringified nested JSON).
 * UAT rejects string `blocks` with: "must be either object or array".
 */
function buildSmartFormRequestFinalizeBody({
  blocks,
  metadata,
  externalKeys,
  recordId,
}: {
  blocks: UploadProcessBlock[];
  metadata?: Metadata;
  externalKeys?: ExternalKeys;
  recordId?: string;
}): {
  metadata?: Metadata;
  externalKeys?: ExternalKeys;
  blocks: { hash?: string; order: number }[];
  recordId?: string;
} {
  return {
    blocks: mapUploadBlocks(blocks),
    ...(recordId != null ? { recordId } : {}),
    ...(metadata != null ? { metadata } : {}),
    ...(externalKeys != null ? { externalKeys } : {}),
  };
}

function buildSmartFormRequestFinalizeUrl({
  sidedrawerId,
  smartFormId,
  smartFormRequestId,
  smartFormItemId,
}: {
  sidedrawerId?: string;
  smartFormId?: string;
  smartFormRequestId: string;
  smartFormItemId: string;
}): string {
  // Prefer admin finalize when smartFormId is present so console flows can
  // still pass sidedrawerId for the blocks API without hitting the
  // sidedrawer-scoped finalize endpoint.
  if (smartFormId) {
    return `/api/v1/smart-forms/${smartFormId}/smart-forms-request/${smartFormRequestId}/items/${smartFormItemId}/record-files`;
  }

  if (sidedrawerId) {
    return `/api/v1/smart-forms-request/sidedrawer/sidedrawer-id/${sidedrawerId}/smart-forms-request/smart-form-request-id/${smartFormRequestId}/items/item-id/${smartFormItemId}/record-files`;
  }

  return isRequired("sidedrawerId or smartFormId");
}

const DEFAULT_FILE_UPLOAD_OPTIONS = {
  maxRetries: 2,
  maxConcurrency: 4,
  maxChunkSizeBytes: 4 * 1024 * 1024,
} satisfies FileUploadOptions;

/**
 * Files Module
 */
export default class Files {
  private context: Context;

  constructor(context: Context) {
    this.context = context;
  }

  /**
   * Upload file to a record.
   */
  public upload(
    params: FileUploadParams & Partial<FileUploadOptions>
  ): ObservablePromise<RecordFileDetail> {
    const {
      sidedrawerId = isRequired("sidedrawerId"),
      recordId = isRequired("recordId"),
      file = isRequired("file"),
      fileName = isRequired("fileName"),
      uploadTitle = isRequired("uploadTitle"),
      fileType = isRequired("fileType"),
      displayType,
      envelopeId,
      correlationId,
      fileExtension,
      metadata,
      externalKeys,
      ...options
    } = params;

    const optionsWithDefaults = {
      ...DEFAULT_FILE_UPLOAD_OPTIONS,
      ...options,
    } satisfies FileUploadOptions;

    const uploadProcess = new UploadProcess(
      {
        getHttpService: () => this.context.blocksHttp,
        sidedrawerId,
        recordId,
        file,
      },
      optionsWithDefaults
    );

    return uploadProcess.uploadWithFinalize<RecordFileDetail>({
      record: {
        fileName,
        uploadTitle,
        fileType,
        displayType,
        envelopeId,
        correlationId,
        fileExtension,
      },
      metadata,
      externalKeys,
      options: optionsWithDefaults,
      finalize: ({
        blocks,
        record,
        metadata: finalizeMetadata,
        externalKeys: finalizeExternalKeys,
        checksum,
        sidedrawerId: finalizeSidedrawerId,
        recordId: finalizeRecordId,
      }) => {
        return this.context.http.post<RecordFileDetail>(
          `/api/v2/record-files/sidedrawer/sidedrawer-id/${finalizeSidedrawerId}/records/record-id/${finalizeRecordId}/record-files`,
          buildFinalizeBody({
            blocks,
            metadata: finalizeMetadata,
            externalKeys: finalizeExternalKeys,
          }),
          {
            params: {
              ...record,
              checkSum: checksum,
            },
          }
        );
      },
    });
  }

  /**
   * Upload file to a Smart Forms Request item.
   *
   * Prefer this over `upload()` for SFR item files. Classic record uploads
   * stay on `upload()`.
   *
   * When `smartFormId` is set (SFR / new endpoints):
   * - Blocks always use the smart-form item upload API
   * - Finalize uses the admin-scoped SFR `record-files` API
   * - `recordId` is optional and only forwarded on the finalize body
   *
   * Legacy end-user path (no `smartFormId`):
   * - Requires `sidedrawerId` + `recordId`
   * - Blocks use sidedrawer record upload; finalize is sidedrawer-scoped SFR
   */
  public uploadToSmartFormRequest(
    params: SmartFormRequestUploadParams & Partial<FileUploadOptions>
  ): ObservablePromise<SmartFormRequestFileResponse> {
    const {
      smartFormRequestId = isRequired("smartFormRequestId"),
      smartFormItemId = isRequired("smartFormItemId"),
      file = isRequired("file"),
      fileName = isRequired("fileName"),
      uploadTitle = isRequired("uploadTitle"),
      fileType = isRequired("fileType"),
      recordId,
      sidedrawerId,
      smartFormId,
      displayType,
      envelopeId,
      correlationId,
      fileExtension,
      metadata,
      externalKeys,
      ...options
    } = params;

    if (sidedrawerId == null && smartFormId == null) {
      return isRequired("sidedrawerId or smartFormId");
    }

    // Legacy sidedrawer path still needs recordId for record-scoped blocks.
    if (smartFormId == null && recordId == null) {
      return isRequired("recordId or smartFormId");
    }

    const optionsWithDefaults = {
      ...DEFAULT_FILE_UPLOAD_OPTIONS,
      ...options,
    } satisfies FileUploadOptions;

    const finalizeUrl = buildSmartFormRequestFinalizeUrl({
      sidedrawerId,
      smartFormId,
      smartFormRequestId,
      smartFormItemId,
    });

    // With smartFormId, always use SFR blocks — recordId does not switch paths.
    const blockUploadUrl = smartFormId
      ? buildSmartFormBlockUploadUrl(
          smartFormId,
          smartFormRequestId,
          smartFormItemId
        )
      : buildRecordBlockUploadUrl(
          sidedrawerId ?? isRequired("sidedrawerId"),
          recordId ?? isRequired("recordId")
        );

    const uploadProcess = new UploadProcess(
      {
        // Smart-form blocks stay on the gateway host.
        getHttpService: () => this.context.http,
        sidedrawerId,
        recordId,
        file,
        blockUploadUrl,
      },
      optionsWithDefaults
    );

    return uploadProcess.uploadWithFinalize<SmartFormRequestFileResponse>({
      record: {
        fileName,
        uploadTitle,
        fileType,
        displayType,
        envelopeId,
        correlationId,
        fileExtension,
      },
      metadata,
      externalKeys,
      options: optionsWithDefaults,
      finalize: ({
        blocks,
        record,
        metadata: finalizeMetadata,
        externalKeys: finalizeExternalKeys,
        checksum,
        recordId: finalizeRecordId,
      }) => {
        return this.context.http.post<SmartFormRequestFileResponse>(
          finalizeUrl,
          buildSmartFormRequestFinalizeBody({
            blocks,
            metadata: finalizeMetadata,
            externalKeys: finalizeExternalKeys,
            recordId: finalizeRecordId,
          }),
          {
            params: {
              ...record,
              checkSum: checksum,
            },
          }
        );
      },
    });
  }

  public download(
    params: FileDownloadParams & Partial<FileDownloadOptions>
  ): ObservablePromise<DownloadResponse> {
    const {
      sidedrawerId = isRequired("sidedrawerId"),
      recordId = isRequired("recordId"),
      fileNameWithExtension,
      fileToken,
      ...options
    } = params;

    const {
      responseType = isBrowserEnvironment() ? "blob" : "arraybuffer",
      progressSubscriber$,
    } = options;

    let downloadUrl;

    if (fileToken) {
      downloadUrl = `/api/v2/record-files/sidedrawer/sidedrawer-id/${sidedrawerId}/records/record-id/${recordId}/record-files/${fileToken}`;
    } else if (fileNameWithExtension) {
      downloadUrl = `/api/v1/record-files/sidedrawer/sidedrawer-id/${sidedrawerId}/records/record-id/${recordId}/record-files/${fileNameWithExtension}`;
    } else {
      return isRequired("fileNameWithExtension or fileToken");
    }

    let onDownloadProgress:
      | ((progressEvent: SdkProgressEvent) => void)
      | undefined;

    if (isBrowserEnvironment()) {
      onDownloadProgress = (progressEvent: SdkProgressEvent) => {
        if (
          progressSubscriber$ !== undefined &&
          progressEvent.total !== undefined
        ) {
          const progress = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total
          );

          progressSubscriber$.next(progress);
        }
      };
    }

    return this.context.http.get<DownloadResponse>(downloadUrl, {
      responseType,
      onDownloadProgress,
    });
  }

  public getDownloadUrl(
    params: FileGetDownloadUrlParams
  ): Promise<string> {
    const {
      sidedrawerId = isRequired("sidedrawerId"),
      recordId = isRequired("recordId"),
      fileToken = isRequired("fileToken"),
      signal,
    } = params;

    const url = `/api/v2/record-files/sidedrawer/sidedrawer-id/${sidedrawerId}/records/record-id/${recordId}/record-files/${fileToken}/stream`;

    return new Promise<string>((resolve, reject) => {
      this.context.http
        .get<FileStreamRedirectResponse>(url, {
          headers: { Range: "bytes=0-" },
          signal,
        })
        .subscribe({
          next: (data) => {
            if (!data || typeof data.url !== "string" || data.url.length === 0) {
              reject(
                new HttpServiceError(
                  "Files.getDownloadUrl: unexpected response shape (missing url)",
                  "ERR_BAD_RESPONSE",
                  { url },
                  undefined
                )
              );
              return;
            }
            resolve(data.url);
          },
          error: (err) => reject(err),
        });
    });
  }

  public async triggerNativeDownload(
    params: FileTriggerNativeDownloadParams
  ): Promise<void> {
    if (typeof document === "undefined") {
      throw new HttpServiceError(
        "Files.triggerNativeDownload requires a browser environment (no `document` available). Use `getDownloadUrl()` if you need the raw URL in a non-browser context.",
        "ERR_NOT_BROWSER",
        undefined,
        undefined
      );
    }

    const { suggestedName: _suggestedName, ...urlParams } = params;
    const url = await this.getDownloadUrl(urlParams);

    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.setAttribute("aria-hidden", "true");
    iframe.src = url;

    document.body.appendChild(iframe);

    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 60_000);
  }
}

export { Files };
