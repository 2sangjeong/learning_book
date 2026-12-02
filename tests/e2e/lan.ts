import { networkInterfaces } from 'node:os';

/** 이 PC의 루프백이 아닌 첫 IPv4 주소(비보안 출처 시험용). 없으면 null. 값은 코드·로그·기록에 남기지 않는다. */
export function firstLanIPv4(): string | null {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}
