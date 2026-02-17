import { describe, expect, it } from 'vitest'
import { decide, type PolicyRule, type ObjectRef } from '@/modules/policies/engine'
import type { Principal } from '@/modules/workspaces/rbac'
import { roleCan, keyCan, can } from '@/modules/workspaces/rbac'
import { ipMatches, makeToken, parseToken } from '@/modules/links'
import { PLANS, formatBytes, limitsFor } from '@/modules/plans'
import { signPayload, assertWebhookUrl } from '@/modules/webhooks'

const user = (role: 'owner' | 'admin' | 'member' | 'viewer', id = 'usr_1'): Principal => ({ kind: 'user', userId: id, role })
const obj = (over: Partial<ObjectRef> = {}): ObjectRef => ({ id: 'obj_1', key: 'a/b.txt', ownerType: 'user', ownerId: 'usr_1', accessMode: 'workspace', ...over })
const rule = (r: Partial<PolicyRule>): PolicyRule => ({ scope: 'bucket', effect: 'allow', principalType: 'any', principalRef: '*', actions: ['read'], ...r })
const d = (principal: Principal, action: any, o: ObjectRef | null, policies: PolicyRule[] = []) => decide({ principal, action, bucket: { id: 'bkt_1' }, object: o, policies })

describe('roles', () => {
  it('gives each role the documented powers', () => {
    expect(roleCan('viewer', 'object.read')).toBe(true)
    expect(roleCan('viewer', 'object.write')).toBe(false)
    expect(roleCan('member', 'link.create')).toBe(true)
    expect(roleCan('member', 'bucket.manage')).toBe(false)
    expect(roleCan('admin', 'billing.manage')).toBe(false)
    expect(roleCan('owner', 'workspace.delete')).toBe(true)
    expect(keyCan('read', 'object.write')).toBe(false)
    expect(keyCan('write', 'object.write')).toBe(true)
    expect(keyCan('admin', 'billing.manage')).toBe(false)
    expect(can({ principal: user('viewer') }, 'object.read')).toBe(true)
  })
})

describe('policy engine', () => {
  it('uses the role as the default', () => {
    expect(d(user('viewer'), 'read', obj()).allowed).toBe(true)
    expect(d(user('viewer'), 'write', obj()).allowed).toBe(false)
    expect(d(user('member', 'usr_2'), 'write', obj()).allowed).toBe(true)
  })
  it('lets members delete only their own objects', () => {
    expect(d(user('member', 'usr_1'), 'delete', obj()).allowed).toBe(true)
    expect(d(user('member', 'usr_2'), 'delete', obj()).allowed).toBe(false)
    expect(d(user('admin', 'usr_2'), 'delete', obj()).allowed).toBe(true)
  })
  it('lets an explicit deny beat an allow and the role', () => {
    const policies = [rule({ effect: 'allow', actions: ['read'] }), rule({ effect: 'deny', principalType: 'role', principalRef: 'member', actions: ['read'] })]
    expect(d(user('member', 'usr_2'), 'read', obj(), policies)).toEqual({ allowed: false, reason: 'policy_deny' })
    expect(d(user('admin', 'usr_2'), 'read', obj(), policies).allowed).toBe(true)
  })
  it('scopes rules by prefix and object', () => {
    const policies = [rule({ scope: 'prefix', prefix: 'secret/', effect: 'deny', actions: ['*'] })]
    expect(d(user('owner'), 'read', obj({ key: 'secret/x' }), policies).allowed).toBe(false)
    expect(d(user('owner'), 'read', obj({ key: 'public/x' }), policies).allowed).toBe(true)
    const objRule = [rule({ scope: 'object', objectId: 'obj_9', effect: 'deny', actions: ['read'] })]
    expect(d(user('owner'), 'read', obj({ id: 'obj_9' }), objRule).allowed).toBe(false)
    expect(d(user('owner'), 'read', obj({ id: 'obj_1' }), objRule).allowed).toBe(true)
  })
  it('lets an explicit allow extend a role', () => {
    const policies = [rule({ effect: 'allow', principalType: 'user', principalRef: 'usr_v', actions: ['write'] })]
    expect(d(user('viewer', 'usr_v'), 'write', obj(), policies)).toEqual({ allowed: true, reason: 'policy_allow' })
    expect(d(user('viewer', 'usr_w'), 'write', obj(), policies).allowed).toBe(false)
  })
  it('honours owner-only objects', () => {
    const o = obj({ accessMode: 'owner' })
    expect(d(user('member', 'usr_2'), 'read', o)).toEqual({ allowed: false, reason: 'owner_only' })
    expect(d(user('member', 'usr_1'), 'read', o).allowed).toBe(true)
    expect(d(user('admin', 'usr_2'), 'read', o).allowed).toBe(true)
    expect(d(user('member', 'usr_2'), 'read', o, [rule({ scope: 'object', objectId: 'obj_1', principalType: 'user', principalRef: 'usr_2' })]).allowed).toBe(true)
  })
  it('keeps API keys inside their buckets', () => {
    const key: Principal = { kind: 'key', keyId: 'key_1', permission: 'write', bucketIds: ['bkt_other'], createdBy: null }
    expect(d(key, 'read', obj())).toEqual({ allowed: false, reason: 'key_scope' })
    expect(d({ ...key, bucketIds: ['bkt_1'] } as Principal, 'write', obj()).allowed).toBe(true)
    expect(d({ ...key, permission: 'read', bucketIds: null } as Principal, 'write', obj()).allowed).toBe(false)
  })
})

describe('link tokens and IP rules', () => {
  it('round-trips a token and rejects malformed ones', () => {
    const t = makeToken('secret', 'lnk_01ARZ3NDEKTSV4RRFFQ69G5FAV', 'k_abcdef', 1893456000)
    const p = parseToken(t)!
    expect(p).toMatchObject({ linkId: 'lnk_01ARZ3NDEKTSV4RRFFQ69G5FAV', kid: 'k_abcdef', exp: 1893456000 })
    expect(parseToken(t + 'x')).toBeNull()
    expect(parseToken('nonsense')).toBeNull()
  })
  it('matches single addresses and IPv4 ranges', () => {
    expect(ipMatches('203.0.113.9', '203.0.113.0/24')).toBe(true)
    expect(ipMatches('203.0.114.9', '203.0.113.0/24')).toBe(false)
    expect(ipMatches('203.0.113.9', '203.0.113.9')).toBe(true)
    expect(ipMatches('::ffff:10.0.0.1', '10.0.0.0/8')).toBe(true)
    expect(ipMatches('1.2.3.4', '0.0.0.0/0')).toBe(true)
  })
})

describe('plans and webhooks helpers', () => {
  it('orders plans by limits', () => {
    expect(PLANS.pro.limits.storageBytes).toBeGreaterThan(PLANS.free.limits.storageBytes)
    expect(limitsFor('free', { objects: 5 }).objects).toBe(5)
    expect(formatBytes(1536)).toBe('1.50 KB')
  })
  it('signs payloads deterministically', () => {
    expect(signPayload('s', 100, '{}')).toBe(signPayload('s', 100, '{}'))
    expect(signPayload('s', 100, '{}')).not.toBe(signPayload('s', 101, '{}'))
  })
  it('validates webhook URLs', () => {
    expect(() => assertWebhookUrl('not a url')).toThrow()
    expect(() => assertWebhookUrl('ftp://x.test')).toThrow()
    expect(assertWebhookUrl('http://localhost:9/x')).toContain('localhost')
  })
})
