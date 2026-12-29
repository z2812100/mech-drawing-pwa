import { describe, expect, it } from 'vitest';
import { BUILTIN_PROBLEMS } from './builtinProblems';
import { EXAM_CATEGORIES } from './examCategories';

describe('BUILTIN_PROBLEMS integrity', () => {
  it('covers every exam category q1-q8 with unique IDs and expected counts', () => {
    const ids = BUILTIN_PROBLEMS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    const expectedCounts: Record<string, number> = {
      q1: 2,
      q2: 2,
      q3: 2,
      q4: 2,
      q5: 2,
      q6: 3,
      q7: 2,
      q8: 3,
    };

    for (const cat of EXAM_CATEGORIES) {
      const items = BUILTIN_PROBLEMS.filter((p) => p.categoryId === cat.id);
      expect(items.length).toBe(expectedCounts[cat.id]);
    }
  });

  it('configures all 12 built-in image problems with paired 4:3 base & answer URLs', () => {
    const imageProblems = BUILTIN_PROBLEMS.filter((p) => p.mode === 'image');
    expect(imageProblems).toHaveLength(12);

    const urls = new Set<string>();
    for (const prob of imageProblems) {
      expect(prob.isBuiltin).toBe(true);
      expect(prob.worldWidth).toBe(1200);
      expect(prob.worldHeight).toBe(900);
      expect(prob.baseImageUrl).toMatch(/^\.\/problems\/q[3-8]-[1-3]-base\.png$/);
      expect(prob.answerImageUrl).toMatch(/^\.\/problems\/q[3-8]-[1-3]-answer\.png$/);
      expect(prob.baseImageUrl!.replace('-base.png', '-answer.png')).toBe(prob.answerImageUrl);
      urls.add(prob.baseImageUrl!);
      urls.add(prob.answerImageUrl!);
    }
    expect(urls.size).toBe(24);
  });
});
