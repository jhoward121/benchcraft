import { WOODWORKING_ARTICLES, type EditorialArticleSeed } from './articles/woodworking.js';
import { PRINTING3D_ARTICLES } from './articles/printing3d.js';
import { CRAFTING_AND_CNC_ARTICLES } from './articles/craftingAndCnc.js';
import { ELECTRONICS_AND_METAL_ARTICLES } from './articles/electronicsAndMetal.js';

export type { EditorialArticleSeed };

export const EDITORIAL_ARTICLES: EditorialArticleSeed[] = [
  ...WOODWORKING_ARTICLES,
  ...PRINTING3D_ARTICLES,
  ...CRAFTING_AND_CNC_ARTICLES,
  ...ELECTRONICS_AND_METAL_ARTICLES,
];
