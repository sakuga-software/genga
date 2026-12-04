import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

export type ColorScheme = 'light' | 'dark';

const SCREENS_DIR =
  process.env.E2E_SCREENS_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../screens');

/** The color scheme that the project emulates for the system. */
export function systemScheme(): ColorScheme {
  return test.info().project.use.colorScheme === 'dark' ? 'dark' : 'light';
}

/**
 * Checks the contrast of the text on the page with axe (WCAG 2.2 AA), then saves a screenshot
 * in `screens/<scheme>/`. Run it after the screen shows its content. `mask` hides secrets, such
 * as a token or a setup link, in the screenshot.
 */
export async function checkScreen(page: Page, name: string, mask: Locator[] = []) {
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
  // axe cannot decide on text over a gradient or an image. The tokens test covers these colors.
  const undecided = results.incomplete.reduce((count, result) => count + result.nodes.length, 0);
  if (undecided) test.info().annotations.push({ type: 'contrast', description: `${name}: ${undecided} undecided` });
  const dir = path.join(SCREENS_DIR, systemScheme());
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), mask });
}

/** A color token drawn on a background token. `base` is under `back` when `back` is translucent. */
export type TokenPair = { front: string; back: string; base?: string };

/**
 * The contrast ratio of each pair of color tokens of `<html>`. The browser converts each color to
 * sRGB on a canvas, and draws `front` over `back` over `base`, so translucent tokens mix as on the page.
 */
export async function tokenContrasts(page: Page, pairs: TokenPair[]): Promise<number[]> {
  return page.evaluate((pairs) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    const styles = getComputedStyle(document.documentElement);
    const paint = (tokens: string[]) => {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 1, 1);
      for (const token of tokens) {
        context.fillStyle = styles.getPropertyValue(token);
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (color: number[]) => {
      const [r, g, b] = color.map((value) => {
        const c = value / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return pairs.map(({ front, back, base = '--background' }) => {
      const below = [base, back];
      const [high, low] = [luminance(paint([...below, front])), luminance(paint(below))].sort((x, y) => y - x);
      return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
    });
  }, pairs);
}

/** The pairs of tokens that the admin draws as text, with WCAG 2.2 AA asking 4.5:1. */
export function textTokenPairs(): TokenPair[] {
  const surfaces = ['--background', '--surface', '--surface-secondary', '--overlay', '--field-background'];
  const texts = ['--foreground', '--muted', '--accent', '--link', '--danger', '--warning', '--success'];
  const pairs: TokenPair[] = texts.flatMap((front) => surfaces.map((back) => ({ front, back })));
  pairs.push({ front: '--field-placeholder', back: '--field-background' });
  for (const fill of ['accent', 'danger', 'warning', 'success', 'default', 'segment']) {
    pairs.push({ front: `--${fill}-foreground`, back: `--${fill}` });
  }
  for (const status of ['accent', 'danger', 'warning', 'success']) {
    for (const base of ['--background', '--surface']) {
      pairs.push({ front: `--${status}-soft-foreground`, back: `--${status}-soft`, base });
    }
  }
  return pairs;
}
