export { fold, plain, safeUrl, siteOf } from './text.js';
import { hasWord } from './score.js';
export const hasWordList = (folded, list) => list.reduce((n, w) => n + (hasWord(folded, w) ? 1 : 0), 0);
