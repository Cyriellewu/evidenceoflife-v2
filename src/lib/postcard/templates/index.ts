import type { PostcardTemplate } from '../types';
import { enamelBadgeTemplate } from './enamelBadge';
import { paperRisoTemplate } from './paperRiso';

export type PostcardTemplateId = 'paper-riso' | 'enamel-badge';

const REGISTRY: Record<PostcardTemplateId, PostcardTemplate> = {
  'paper-riso': paperRisoTemplate,
  'enamel-badge': enamelBadgeTemplate,
};

export const getPostcardTemplate = (id: PostcardTemplateId = 'paper-riso'): PostcardTemplate => REGISTRY[id] ?? paperRisoTemplate;
