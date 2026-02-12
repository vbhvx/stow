export interface PutResult { size: number; sha256: string }
export interface HeadResult { size: number; modifiedAt: Date }

/**
 * Where the bytes live. Stow owns metadata, policy and access; a provider owns durable bytes.
 * The shipped provider is a local disk store. An S3 or R2 provider would implement this same interface;
 * none is wired because this build makes no cloud calls.
 */
export interface ObjectStore {
  readonly name: string
  /** Streams `body` into `key`, never holding more than `maxBytes`. Rejects with ObjectTooLargeError past the cap. */
  put(key: string, body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array> | Uint8Array, opts?: { maxBytes?: number }): Promise<PutResult>
  /** Returns a byte stream, optionally a closed byte range [start, end]. */
  get(key: string, range?: { start: number; end: number }): Promise<ReadableStream<Uint8Array>>
  /** Reads the first `n` bytes (used for content sniffing). */
  readHead(key: string, n: number): Promise<Uint8Array>
  head(key: string): Promise<HeadResult | null>
  /** Atomic rename within the store. */
  move(from: string, to: string): Promise<void>
  delete(key: string): Promise<void>
  /** Keys under a prefix, for the reconcile job. */
  list(prefix: string): Promise<string[]>
  /** SHA-256 hex of the stored bytes, streamed. */
  checksum(key: string): Promise<string>
}

export class ObjectTooLargeError extends Error {
  constructor(readonly maxBytes: number) { super(`body exceeds ${maxBytes} bytes`) }
}

