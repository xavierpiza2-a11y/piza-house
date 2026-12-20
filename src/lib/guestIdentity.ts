export interface GuestIdentity {
  id: string;
  name: string;
  avatar: string;
  nameSource: 'guest' | '';
  version: 2;
}

type RawGuestIdentity = Partial<GuestIdentity> | null | undefined;

const cleanName = (name: unknown): string =>
  typeof name === 'string' ? name.trim().slice(0, 20) : '';

/**
 * Normalise l'identité invité locale.
 *
 * Les anciennes versions stockaient un pseudo sans provenance : il pouvait
 * venir d'un compte connecté et réapparaissait après déconnexion. Seul un
 * pseudo explicitement saisi en mode invité (nameSource: 'guest') est
 * conservé ; tout le reste repart neutre, sans prénom prérempli.
 */
export function normalizeGuestIdentity(
  raw: RawGuestIdentity,
  createId: () => string,
  createAvatar: () => string,
): GuestIdentity {
  const id = typeof raw?.id === 'string' && raw.id ? raw.id : createId();
  const avatar = typeof raw?.avatar === 'string' && raw.avatar ? raw.avatar : createAvatar();
  const name = raw?.version === 2 && raw.nameSource === 'guest' ? cleanName(raw.name) : '';
  return {
    id,
    name,
    avatar,
    nameSource: name ? 'guest' : '',
    version: 2,
  };
}

export function withGuestName(guest: GuestIdentity, name: string): GuestIdentity {
  const clean = cleanName(name);
  return {
    ...guest,
    name: clean,
    nameSource: clean ? 'guest' : '',
    version: 2,
  };
}

export function clearGuestName(guest: GuestIdentity): GuestIdentity {
  return { ...guest, name: '', nameSource: '', version: 2 };
}
