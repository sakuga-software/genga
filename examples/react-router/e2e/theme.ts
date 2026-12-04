import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

export type ColorScheme = 'light' | 'dark';

const SCREENS_DIR =
  process.env.E2E_SCREENS_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../screens');

/** The color scheme that the project emulates for the system. */
export function systemScheme(): ColorScheme {
  return test.info().project.use.colorScheme === 'dark' ? 'dark' : 'light';
}

/**
 * Checks the contrast of the text on the page with axe (WCAG 2.2 AA), then saves a screenshot
 * in `screens/<scheme>/`. Run it after the screen shows its content.
 */
export async function checkScreen(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const transitions = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(transitions.map((animation) => animation.finished.catch(() => undefined)));
  });
  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  const failures = results.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${node.target.join(' ')}: ${node.failureSummary ?? ''}`),
  );
  expect(failures, `contrast on ${name}`).toEqual([]);
  const dir = path.join(SCREENS_DIR, systemScheme());
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
}

/**
 * The contrast ratio of the token `front` on each token of `behind`, as `{ behind: ratio }`. The
 * browser converts each color to sRGB on a canvas.
 */
export async function tokenContrasts(page: Page, front: string, behind: string[]): Promise<Record<string, number>> {
  return page.evaluate(
    ([front, behind]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      const styles = getComputedStyle(document.documentElement);
      const rgb = (token: string) => {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, 1, 1);
        context.fillStyle = styles.getPropertyValue(token);
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const luminance = (color: number[]) => {
        const [r, g, b] = color.map((value) => {
          const c = value / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a: number[], b: number[]) => {
        const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
      };
      const color = rgb(front);
      return Object.fromEntries(behind.map((token) => [token, ratio(color, rgb(token))]));
    },
    [front, behind] as const,
  );
}
