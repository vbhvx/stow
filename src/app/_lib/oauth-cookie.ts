import { isProd } from '@/lib/env'

/** Signed HttpOnly cookie carrying {state, verifier, nonce, provider, next} between /start and /callback. */
export const OAUTH_COOKIE = () => (isProd() ? '__Host-stow_oauth' : 'stow_oauth')
