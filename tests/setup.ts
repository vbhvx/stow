import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.SESSION_PEPPER = 'test-pepper-0123456789abcdef0123456789abcdef'
process.env.ENCRYPTION_KEY = 'test-encryption-key-0123456789abcdef0123'
process.env.APP_URL = 'http://localhost:3000'
process.env.WORKER_INLINE = '0'
process.env.HIBP_DISABLED = '1'
process.env.WEBHOOK_ALLOW_PRIVATE = '1'
process.env.STORAGE_ROOT = mkdtempSync(join(tmpdir(), 'stow-test-'))
