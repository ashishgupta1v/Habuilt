const BUILTIN_CATEGORY_APPEARANCE = {
  fitness: {
    id: 'fitness',
    label: 'Fitness',
    accentVar: 'var(--cat-fitness)',
    inkVar: 'var(--cat-fitness-ink)',
  },
  nutrition: {
    id: 'nutrition',
    label: 'Nutrition',
    accentVar: 'var(--cat-nutrition)',
    inkVar: 'var(--cat-nutrition-ink)',
  },
  work: {
    id: 'work',
    label: 'Work',
    accentVar: 'var(--cat-work)',
    inkVar: 'var(--cat-work-ink)',
  },
  family: {
    id: 'family',
    label: 'Family',
    accentVar: 'var(--cat-family)',
    inkVar: 'var(--cat-family-ink)',
  },
  rest: {
    id: 'rest',
    label: 'Rest',
    accentVar: 'var(--cat-rest)',
    inkVar: 'var(--cat-rest-ink)',
  },
  ops: {
    id: 'ops',
    label: 'Routine',
    accentVar: 'var(--cat-ops)',
    inkVar: 'var(--cat-ops-ink)',
  },
};

/**
 * Resolve Calm multi-accent color CSS variables and concise pill label for a habit category.
 */
export function resolveCategoryAppearance(categoryId, meta = null) {
  const key = String(categoryId || meta?.id || 'ops').trim().toLowerCase() || 'ops';
  if (BUILTIN_CATEGORY_APPEARANCE[key]) {
    const base = BUILTIN_CATEGORY_APPEARANCE[key];
    if (meta && meta.isCustom === false) return base;
    if (meta?.label && !meta?.isDefault) return { ...base, label: String(meta.label).trim() || base.label };
    return base;
  }
  const rawLabel = String(meta?.label || key).trim();
  const label = rawLabel ? rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1) : 'Routine';
  return {
    id: key,
    label,
    accentVar: meta?.accentColor || 'var(--cat-ops)',
    inkVar: 'var(--text-primary)',
  };
}
