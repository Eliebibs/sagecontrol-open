import { orbitType } from '@/orbit/tokens';

type Weight = 'regular' | 'italic' | 'semiBold';

const sans = orbitType.family.sans;
const mono = orbitType.family.mono;

export const Typography = {
  default: (_weight: Weight = 'regular') => ({ fontFamily: sans }),
  mono: (_weight: Weight = 'regular') => ({ fontFamily: mono }),
  logo: () => ({ fontFamily: sans }),
  header: () => ({ fontFamily: sans }),
  body: () => ({ fontFamily: sans }),
};
