export type Route =
  | { name: 'setup' }
  | { name: 'profiles' }
  | { name: 'map'; profileId: string }
  | { name: 'step'; profileId: string; stepId: string; explain: boolean }
  | { name: 'parent' }
  | { name: 'settings'; profileId: string };

const dec = (s: string | undefined): string => {
  try {
    return decodeURIComponent(s ?? '');
  } catch {
    return s ?? '';
  }
};

export function parseRoute(hash: string): Route {
  const [name, a, b, c] = hash.replace(/^#\/?/, '').split('/');
  switch (name) {
    case 'setup':
      return { name: 'setup' };
    case 'map':
      return a ? { name: 'map', profileId: dec(a) } : { name: 'profiles' };
    case 'step':
      return a && b ? { name: 'step', profileId: dec(a), stepId: dec(b), explain: c === 'explain' } : { name: 'profiles' };
    case 'parent':
      return { name: 'parent' };
    case 'settings':
      return { name: 'settings', profileId: dec(a) };
    default:
      return { name: 'profiles' };
  }
}

export function formatRoute(r: Route): string {
  const e = encodeURIComponent;
  switch (r.name) {
    case 'setup':
    case 'profiles':
    case 'parent':
      return `#/${r.name}`;
    case 'map':
      return `#/map/${e(r.profileId)}`;
    case 'step':
      return `#/step/${e(r.profileId)}/${e(r.stepId)}${r.explain ? '/explain' : ''}`;
    case 'settings':
      return r.profileId === '' ? '#/settings' : `#/settings/${e(r.profileId)}`;
  }
}
