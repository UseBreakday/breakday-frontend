// Run with node scripts/export-icons.mjs after changing public/icon.svg.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const source = await readFile('public/icon.svg', 'utf8');
const browser = await chromium.launch({ channel: 'chromium', executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  for (const [name, size] of [['192',192], ['512',512], ['apple',180], ['maskable',512], ['badge',96]]) {
    let svg = source;
    // Apple and Android apply their own masks. Keep the B inside Android's safe circle.
    if (name === 'apple' || name === 'maskable') svg = svg.replace('rx="154"', 'rx="0"');
    if (name === 'maskable') svg = svg.replace('<path ', '<path transform="translate(200 300) scale(.81) translate(-200 -300)" ');
    if (name === 'badge') svg = svg.replace(/<rect[^>]+>/, '');
    const png = await page.evaluate(async ({ svg, size }) => {
      const img = new Image(size, size);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(img, 0, 0, size, size);
      return canvas.toDataURL().split(',')[1];
    }, { svg, size });
    await writeFile('public/icons/' + name + '.png', Buffer.from(png, 'base64'));
  }
} finally { await browser.close(); }
