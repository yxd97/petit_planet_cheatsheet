// 体积检查：每页首次加载除图片外不超过 500KB，按传输大小算。
// 口径：GitHub Pages 会对 HTML、CSS、JS、JSON 做 gzip 压缩，玩家实际下载的是压缩后的字节。
// 所以把每个非图片响应的内容用 gzip（默认压缩级别）压一遍，累加压缩后的字节数和上限比。本地服务器不发 gzip。
// 另测带 #item= 打开小卡的情况：小卡会加载 items、recipes、starsea 三个数据文件；花的小卡另加载 dye（染发一栏）。
// 体积和视口无关，只在“电脑横屏”跑。
import { test, expect } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { PAGES } from './helpers.mjs';

const LIMIT = 500 * 1024;
const CASES = [...PAGES, `index.html#item=${encodeURIComponent('苹果')}`, `index.html#item=${encodeURIComponent('淡粉雏菊')}`];
const kb = (n) => (n / 1024).toFixed(1);

for (const name of CASES) {
  test(`体积 ${decodeURIComponent(name)}`, async ({ page }, info) => {
    test.skip(info.project.name !== '电脑横屏', '体积和视口无关，只在电脑横屏跑一次');
    const pending = [];
    page.on('response', (r) => {
      if (r.request().resourceType() === 'image' || r.status() !== 200) return;
      pending.push(r.body().then((b) => ({ file: new URL(r.url()).pathname.split('/').pop(), raw: b.length, gz: gzipSync(b).length })));
    });
    await page.goto(name);
    await page.waitForLoadState('networkidle');
    const files = await Promise.all(pending);
    const raw = files.reduce((s, f) => s + f.raw, 0);
    const gz = files.reduce((s, f) => s + f.gz, 0);
    console.log(`体积 ${decodeURIComponent(name)}：未压缩 ${kb(raw)} KB，gzip 后 ${kb(gz)} KB，${files.length} 个文件（${
      files.map((f) => `${decodeURIComponent(f.file)} ${kb(f.raw)}/${kb(f.gz)}`).join('，')}）`);
    expect(gz, 'gzip 后的传输大小').toBeLessThanOrEqual(LIMIT);
  });
}
