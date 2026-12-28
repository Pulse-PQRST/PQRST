// 연결된 앱이 정보를 받는 곳 — 이름은 누구나 'Claude'로 등록할 수 있어 등록한 주소로 판단한다
//   동의 페이지(apps/oauth-consent/public/client.js)와 같은 기준. React Native를 import하지 않음 (oauth-hosts.test.ts)
const CLAUDE = ['claude.ai', 'claude.com'];
/** 컴퓨터에 설치된 앱 (Claude Code 등). 정보가 그 컴퓨터 밖으로 가지 않는다 */
export const LOCAL_APP = 'localhost';
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

/** Claude가 아닌 받는 곳들. 모두 Claude면 null. 서버는 주소를 쉼표로 이어 준다 */
export function unknownHosts(redirectUris: string): string | null {
  const hosts = redirectUris
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((uri) => {
      const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(uri);
      if (!m) return uri.slice(0, 60);
      const [scheme, authority] = [m[1].toLowerCase(), m[2].toLowerCase()];
      if (scheme === 'https' && CLAUDE.includes(authority)) return null;
      const host = authority.replace(/^.*@/, '').replace(/:\d*$/, '');
      if (LOCAL.includes(host)) return LOCAL_APP;
      return scheme === 'https' || scheme === 'http' ? host : `${scheme}://${host}`;
    })
    .filter((x) => x !== null);
  return hosts.length ? [...new Set(hosts)].join(', ') : null;
}
