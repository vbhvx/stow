import { env } from '../env'
import { LocalDiskStore } from './local-disk'

export * from './types'
import type { ObjectStore } from './types'

type G = typeof globalThis & { __stowStore?: ObjectStore }
const g = globalThis as G

export function objectStore(): ObjectStore {
  g.__stowStore ??= new LocalDiskStore(env().STORAGE_ROOT)
  return g.__stowStore
}

/** Opaque layout: the user's key never reaches the provider, so renames and odd characters cannot matter. */
export const finalKey = (workspaceId: string, bucketId: string, objectId: string) => `w/${workspaceId}/${bucketId}/${objectId}`
export const stagingKey = (uploadId: string) => `stg/${uploadId}`
