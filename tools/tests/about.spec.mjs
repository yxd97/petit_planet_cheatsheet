// 声明页 about.html：一页短声明。每个要点一条断言：是什么、数据来源、许可、素材版权、“待确认”的意思、其他提醒。
// 不写的话也查：没有“解包”，不讲 wiki 两处许可说法，不链接数据文件。README 的“数据来源和许可”一节核对同样的要点。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea } from './helpers.mjs';

const sources = JSON.parse(readFileSync(new URL('../../data/sources.json', import.meta.url), 'utf8'));
const LICENSE = 'CC BY-NC-SA 4.0';
const LICENSE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans';
const REPO = 'https://github.com/yxd97/petit_planet_cheatsheet';
const DISCUSSIONS = `${REPO}/discussions`;
// 攻略图上有署名的作者
const authors = [...new Set(sources.refs.map((r) => r.author).filter(Boolean))];
// 数据来源列表：名字和链接（作者的链接是小红书原帖）
const SOURCES = [
  ['B 站《星布谷地》wiki', encodeURI(sources.wiki.site)],
  ['远行四刻', 'https://xhslink.cn/o/GuJGTGCJe6'],
  ['星布谷地攻略组', 'https://xhslink.cn/o/2aDOS1AxsIl'],
  ['猫冲冲', 'https://xhslink.cn/o/vowPvO7g90'],
  ['GameWith 《星布谷地》攻略站', 'https://gamewith.ai/petitplanet/zh-hans/'],
];
// 不该出现的话
const BAD = ['meowdb', '解包', 'BY-SA 3.0', 'BY-NC-SA 3.0', '不一致', '玩家攻略记载', '.json'];

const main = (page) => page.locator('main');

test.beforeEach(async ({ page }) => {
  await page.goto('about.html');
});

test('第一屏：是什么站、数据哪来、许可', async ({ page }) => {
  for (const id of ['#ab-what', '#ab-from', '#ab-license']) await expect(page.locator(id)).toBeInViewport();
});

test('是什么：非官方、可能有错、以游戏内为准', async ({ page }) => {
  const what = page.locator('#ab-what');
  for (const s of ['非官方', '可能有错', '以游戏内为准']) await expect(what).toContainText(s);
});

test('数据来源：五项的列表，每项是名字加链接；有署名的作者一个不少，也不重复', async ({ page }) => {
  const items = page.locator('#ab-from ul.ab-src > li');
  await expect(items).toHaveCount(SOURCES.length);
  for (const [i, [name, href]] of SOURCES.entries()) {
    const a = items.nth(i).locator('a');
    await expect(a).toHaveText(name);
    await expect(a).toHaveAttribute('href', href);
  }
  expect(authors.length).toBeGreaterThan(0);
  const text = await page.locator('#ab-from').innerText();
  for (const a of authors) {
    expect(SOURCES.some(([name]) => name === a), a).toBe(true);
    expect(text.split(a).length - 1, `${a} 只出现一次`).toBe(1);
  }
  expect(text).not.toContain('http'); // 网址不裸露成正文
  // dd 里只有列表，没有引导语
  expect(text.trim()).toBe((await page.locator('#ab-from ul.ab-src').innerText()).trim());
});

test('数据来源列表：一行一项、左对齐；只有很矮的横屏（手机横屏）排成两列三行', async ({ page }, info) => {
  const boxes = await page.locator('#ab-from ul.ab-src > li').evaluateAll((ls) => ls.map((l) => {
    const b = l.getBoundingClientRect();
    return { x: Math.round(b.left), y: Math.round(b.top) };
  }));
  if (info.project.name === '手机横屏') {
    expect(boxes[0].y).toBe(boxes[1].y);
    expect(boxes[2].y).toBe(boxes[3].y);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    expect(boxes[4].y).toBeGreaterThan(boxes[2].y);
    expect(boxes[0].x).toBe(boxes[2].x);
    expect(boxes[0].x).toBe(boxes[4].x);
    expect(boxes[1].x).toBe(boxes[3].x);
  } else {
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].x, `第 ${i + 1} 项左对齐`).toBe(boxes[0].x);
      expect(boxes[i].y, `第 ${i + 1} 项另起一行`).toBeGreaterThan(boxes[i - 1].y);
    }
  }
});

test('许可：CC BY-NC-SA 4.0 和协议链接，和 sources.json 一致；转载要求', async ({ page }) => {
  expect(sources.license.name).toBe(LICENSE);
  expect(sources.license.url).toBe(LICENSE_URL);
  expect(sources.wiki).not.toHaveProperty("license");
  const lic = page.locator('#ab-license');
  await expect(lic.locator('a')).toHaveText(LICENSE);
  await expect(lic.locator('a')).toHaveAttribute('href', LICENSE_URL);
  await expect(lic).toContainText('署名、非商业性使用、相同方式共享');
  await expect(lic).toContainText('转载请注明出处，不得商用，并沿用同一协议');
});

test('素材版权；“待确认”的意思；其他提醒；仓库链接', async ({ page }) => {
  await expect(page.locator('#ab-art')).toContainText('版权归游戏官方所有');
  const marks = page.locator('.ab-marks');
  await expect(marks.locator('dt')).toHaveCount(1);
  await expect(marks.locator('dt .tag.warn')).toHaveText('待确认');
  await expect(marks.locator('dd')).toHaveText('资料读不清或拿不准的地方。');
  for (const s of ['测试版本', '钓鱼、赶海、捕虫', '按 wiki 图鉴的分类归的', '没有图标', '不要账号，没有广告和统计脚本']) {
    await expect(main(page)).toContainText(s);
  }
  await expect(main(page).locator(`a[href="${REPO}"]`)).toHaveCount(1);
});

test('反馈入口：到仓库的 Discussions 留言', async ({ page }) => {
  const talk = page.locator('#ab-talk');
  await expect(talk).toContainText('发现数据错误');
  await expect(talk.locator('a')).toHaveAttribute('href', DISCUSSIONS);
  await expect(talk.locator('a')).toHaveText('Discussions');
});

test('不写的话：没有解包、没有 wiki 两处许可的说法、不链接数据文件、不加载数据；无报错、无横向滚动', async ({ page }) => {
  const errors = watchErrors(page);
  const requests = [];
  page.on('request', (r) => requests.push(decodeURIComponent(new URL(r.url()).pathname)));
  await page.reload();
  await page.waitForLoadState('networkidle');
  const text = await main(page).innerText();
  for (const bad of BAD) expect(text).not.toContain(bad);
  await expect(main(page).locator('a[href*="data/"]')).toHaveCount(0);
  expect(requests.filter((p) => p.includes('/data/') || p.endsWith('/about.js'))).toEqual([]);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('行内链接的可点区域不小于 44×44', async ({ page }) => {
  const links = main(page).locator('a');
  await expect(links).toHaveCount(8);
  for (const a of await links.all()) await expectHitArea(a);
});

// README 的“数据来源和许可”一节：和声明页同样的要点、同样的说法
test('README 的“数据来源和许可”一节和声明页一致', () => {
  test.skip(test.info().project.name !== '电脑横屏', '和视口无关，只跑一次');
  const md = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // 工作区里可能是 CRLF
  const sec = md.slice(md.indexOf('## 数据来源和许可'), md.indexOf('\n## 数据\n'));
  for (const s of ['非官方', '以游戏内为准', ...SOURCES.map(([name, href]) => `[${name}](${href})`), ...authors,
    `[${LICENSE}](${LICENSE_URL})`, '署名、非商业性使用、相同方式共享', '转载请注明出处，不得商用，并沿用同一协议',
    '代码的许可还没有定', '版权归游戏官方所有', `[Discussions](${DISCUSSIONS})`, '待确认', '测试版本', '钓鱼、赶海、捕虫']) expect(sec, s).toContain(s);
  for (const bad of BAD) expect(sec, bad).not.toContain(bad);
  // 整份 README 不再提旧协议和已删掉的统计文件
  expect(md.replace(/BY-NC-SA 4\.0/g, '')).not.toMatch(/BY-SA|BY-NC-SA/);
  expect(md).not.toContain('wiki-statements');
});
