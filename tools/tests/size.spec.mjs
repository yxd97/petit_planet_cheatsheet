// 体积检查：每页首次加载除图片外不超过 500KB（按未压缩的响应体算，比线上 gzip 后更严）。
// 另测一次带 #item= 打开小卡的情况：小卡会加载 items、recipes、starsea 三个数据文件。
// 体积和视口无关，只在“电脑横屏”跑。
import { test, expect } from '@playwright/test';
import { PAGES } from './helpers.mjs';

const LIMIT = 500 * 1024;
const CASES = [...PAGES, `index.html#item=${encodeURIComponent('苹果')}`];

for (const name of CASES) {
  test(`体积 ${decodeURIComponent(name)}`, async ({ page }, info) => {
    test.skip(info.project.name !== '电脑横屏', '体积和视口无关，只在电脑横屏跑一次');
    const pending = [];
    page.on('response', (r) => {
      if (r.request().resourceType() === 'image' || r.status() !== 200) return;
      pending.push(r.body().then((b) => [decodeURIComponent(new URL(r.url()).pathname), b.length]));
    });
    await page.goto(name);
    await page.waitForLoadState('networkidle');
    const files = await Promise.all(pending);
    const total = files.reduce((s, [, n]) => s + n, 0);
    console.log(`体积 ${decodeURIComponent(name)}：${(total / 1024).toFixed(1)} KB，${files.length} 个文件（${files.map(([p, n]) => `${p.split('/').pop()} ${(n / 1024).toFixed(1)}`).join('，')}）`);
    expect(total).toBeLessThanOrEqual(LIMIT);
  });
}
