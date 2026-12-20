import type { Category, ListProfile } from '@iptvnator/tv/util';

const ADULT_PATTERN =
    /\b(adult|adulto|adultos|xxx|\+18|18\+|porno|porn|sexy|erotic|erotico|erótico|hot\s*club|playboy|venus)\b/i;

const LOW_QUALITY_ONLY_PATTERN = /\b(sd|low|baixa|h265\s*sd|360p|480p)\b/i;
const HIGH_QUALITY_PATTERN = /\b(4k|uhd|fhd|full\s*hd|hd|1080p|720p)\b/i;

const FOREIGN_PREFIX_PATTERN =
    /^(?:ar|arabic|de|germany|fr|france|it|italy|es|spain|uk|us|usa|tr|turkey|in|india|pl|poland|ru|russia|nl|gr|ro|al|bg|hr|se|no|dk|fi|cz|hu|il|af|pk|africa|latino|mexico|argentina|chile|colombia|peru|venezuela|uruguay|paraguay|bolivia|ecuador)\s*[|:\-\[]/i;

const KEEP_BRAZIL_PATTERN = /\b(br|bra|brasil|brazil|pt-br|dub|dublado|leg|legendado|nacional)\b/i;

/**
 * Identifies heavy noise/duplicate categories (adult, SD-only duplicates, foreign regions)
 * to keep TV memory and scrolling fast in Optimized List mode.
 */
export function isNoisyCategory(name: string): boolean {
    const trimmed = name.trim();
    if (!trimmed) return false;
    if (ADULT_PATTERN.test(trimmed)) return true;
    if (
        LOW_QUALITY_ONLY_PATTERN.test(trimmed) &&
        !HIGH_QUALITY_PATTERN.test(trimmed)
    ) {
        return true;
    }
    if (
        FOREIGN_PREFIX_PATTERN.test(trimmed) &&
        !KEEP_BRAZIL_PATTERN.test(trimmed)
    ) {
        return true;
    }
    return false;
}

export interface OptimizedCategoriesResult {
    categories: Category[];
    allowedIds: Set<string> | null;
    hiddenCount: number;
}

/**
 * Filters noisy categories when `profile === 'optimized'`.
 * Safety guard: if filtering would drop >85% of categories, returns the full list
 * so non-standard providers never end up empty.
 */
export function optimizeCategories(
    categories: Category[],
    profile?: ListProfile
): OptimizedCategoriesResult {
    if (profile !== 'optimized' || categories.length === 0) {
        return { categories, allowedIds: null, hiddenCount: 0 };
    }
    const kept = categories.filter((c) => !isNoisyCategory(c.name));
    if (kept.length === 0 || kept.length / categories.length < 0.15) {
        return { categories, allowedIds: null, hiddenCount: 0 };
    }
    const hiddenCount = categories.length - kept.length;
    if (hiddenCount === 0) {
        return { categories, allowedIds: null, hiddenCount: 0 };
    }
    return {
        categories: kept,
        allowedIds: new Set(kept.map((c) => c.id)),
        hiddenCount,
    };
}
