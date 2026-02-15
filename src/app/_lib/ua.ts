/** Rough, dependency-free user agent reading, good enough to tell devices apart in a list. */
export function describeDevice(ua: string | null | undefined): { browser: string; os: string } {
  if (!ua) return { browser: 'Unknown browser', os: 'unknown system' }
  const browser =
    /Edg\//.test(ua) ? 'Edge' :
    /OPR\/|Opera/.test(ua) ? 'Opera' :
    /Firefox\//.test(ua) ? 'Firefox' :
    /Chrome\/|CriOS\//.test(ua) ? 'Chrome' :
    /Safari\//.test(ua) ? 'Safari' :
    /curl\//i.test(ua) ? 'curl' :
    /dev-session/.test(ua) ? 'Development script' :
    'Unknown browser'
  const os =
    /Windows/.test(ua) ? 'Windows' :
    /iPhone|iPad|iOS/.test(ua) ? 'iOS' :
    /Android/.test(ua) ? 'Android' :
    /Mac OS X|Macintosh/.test(ua) ? 'macOS' :
    /CrOS/.test(ua) ? 'ChromeOS' :
    /Linux/.test(ua) ? 'Linux' :
    'unknown system'
  return { browser, os }
}
