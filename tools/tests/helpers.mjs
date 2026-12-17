// 测试共用的小工具。
import { expect } from '@playwright/test';

// 首页在前，后面按导航的顺序：数据库页（菜谱、花卉、星海、染发）、“攻略”菜单里的页面（杂交、果王、布局器）、关于（在页脚）
export const PAGES = ['index.html', 'recipes.html', 'flowers.html', 'starsea.html', 'dye.html', 'breeding.html', 'crops.html', 'layout.html', 'about.html'];
/** 主导航里直接是链接的 4 项，和 PAGES 的第 2～5 项一一对应。 */
export const NAV_TEXT = ['菜谱', '花卉', '星海', '染发'];
/** “攻略”菜单里的 3 项，和 PAGES 的第 6～8 项一一对应。 */
export const GUIDE_TEXT = ['花卉杂交', '果王培育', '奇异作物布局器'];
/** 菜单里这三页的文件名。 */
export const GUIDE_PAGES = PAGES.slice(5, 8);

/**
 * 记下页面上的报错：控制台 error、脚本异常、HTTP 4xx/5xx、请求失败。
 * allow 是正则数组，匹配（解码后的）网址的加载失败不算报错。
 */
export function watchErrors(page, allow = []) {
  const errors = [];
  const allowed = (url) => allow.some((re) => re.test(decodeURIComponent(url)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !allowed(m.location().url ?? '')) errors.push(`控制台：${m.text()} @ ${m.location().url}`);
  });
  page.on('pageerror', (e) => errors.push(`脚本异常：${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && !allowed(r.url())) errors.push(`HTTP ${r.status()}：${decodeURIComponent(r.url())}`);
  });
  page.on('requestfailed', (r) => {
    // ERR_ABORTED：跳到别的页面时，旧页面还没加载完的请求被浏览器取消，不是加载失败
    if (r.failure()?.errorText === 'net::ERR_ABORTED') return;
    if (!allowed(r.url())) errors.push(`请求失败：${decodeURIComponent(r.url())} ${r.failure()?.errorText}`);
  });
  return errors;
}

/**
 * 页面没有横向滚动条。
 * 手机模拟下内容超宽时浏览器会自动缩小整页（innerWidth 变得比视口宽），这种情况也算超宽。
 */
export async function expectNoHScroll(page) {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(iw, '内容超宽，手机上整页被缩小').toBe(page.viewportSize().width);
  expect(sw, '页面宽度超出视口，出现横向滚动').toBeLessThanOrEqual(iw);
}

/** 当前网址的 # 片段（close 事件是异步的，所以要等）。 */
export function expectHash(page, hash) {
  return expect.poll(() => new URL(page.url()).hash).toBe(hash);
}

/**
 * 可点区域不小于 44×44。元素本身够大就算；不够大的（靠透明伪元素撑开点击范围的小链接），
 * 在以它为中心的 44×44 方框四条边的中点（各往里收 2px）上实际找最上层的元素，都要是它或它里面的东西。
 */
export async function expectHitArea(locator) {
  const box = await locator.boundingBox();
  expect(box, '元素不可见').not.toBeNull();
  if (box.width >= 44 && box.height >= 44) return;
  const miss = await locator.evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'center' }); // 放到屏幕中间，免得被吸顶的顶栏、底部导航盖住
    const b = el.getBoundingClientRect();
    const [cx, cy] = [b.left + b.width / 2, b.top + b.height / 2];
    const [w, h] = [Math.max(b.width, 44) / 2 - 2, Math.max(b.height, 44) / 2 - 2]; // 往里收 2px，避开小数像素的取整
    return [[cx, cy - h], [cx, cy + h], [cx - w, cy], [cx + w, cy]]
      .filter(([x, y]) => { const t = document.elementFromPoint(x, y); return !t || !(t === el || el.contains(t)); })
      .map(([x, y]) => `(${Math.round(x)},${Math.round(y)}) 是 ${document.elementFromPoint(x, y)?.outerHTML.slice(0, 60)}`);
  });
  expect(miss, `${Math.round(box.width)}×${Math.round(box.height)} 的元素，44×44 范围内点不到它`).toEqual([]);
}

/** 当前网址的查询参数（已解码）。 */
export function params(page) {
  return Object.fromEntries(new URL(page.url()).searchParams);
}

/** 在页面里调用公共接口 js/site.js。fn 收到模块对象。 */
export function withSite(page, fn, arg) {
  return page.evaluate(async ([src, a]) => {
    const m = await import(new URL('js/site.js', document.baseURI).href); // baseURI：宿主页 tools/host.html 用 <base> 指回站点根目录
    return new Function('m', 'arg', `return (${src})(m, arg)`)(m, a);
  }, [fn.toString(), arg]);
}

/**
 * 模拟输入法组字：startComposing 派发 compositionstart，再把拼音写进框里派发组字中的 input；
 * endComposing 把上屏的字写进框里，按 Chrome 的顺序先派发组字中的 input，再派发 compositionend。
 */
export function startComposing(input, pinyin) {
  return input.evaluate((el, v) => {
    el.focus();
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    el.value = v;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: v }));
  }, pinyin);
}

export function endComposing(input, text) {
  return input.evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: v }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: v }));
  }, text);
}

/** 元素的上沿和下沿都在屏幕上：顶栏下面、屏幕底边（手机竖屏时是底部导航）上面。 */
export async function expectFullyShown(page, locator, what = '元素') {
  const r = await locator.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const head = document.querySelector('.site-head').getBoundingClientRect().bottom;
    const nav = document.querySelector('.site-nav');
    const bottom = getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
    return { top: b.top, bottom: b.bottom, head, end: bottom };
  });
  expect(r.top, `${what}的上沿被顶栏挡住`).toBeGreaterThanOrEqual(r.head - 1);
  expect(r.bottom, `${what}的下沿在屏幕外`).toBeLessThanOrEqual(r.end + 1);
}

/**
 * 页面主体里加载失败的图片（网址已解码）。懒加载的图片改成立即加载，等每张都有结果（最多 10 秒）再看。
 */
export function brokenImages(page, scope = 'main') {
  return page.evaluate(async (sel) => {
    const imgs = [...document.querySelectorAll(`${sel} img`)];
    const done = (im) => (im.complete ? null : new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); }));
    imgs.forEach((im) => { im.loading = 'eager'; });
    await Promise.race([Promise.all(imgs.map(done)), new Promise((r) => setTimeout(r, 10_000))]);
    return imgs.filter((im) => !im.complete || !im.naturalWidth).map((im) => decodeURIComponent(im.src));
  }, scope);
}

/** 元素在屏幕上，而且没有被吸顶的顶栏挡住。 */
export async function expectOnScreen(page, locator) {
  await expect(locator).toBeInViewport();
  const head = await page.locator('.site-head').boundingBox();
  const box = await locator.boundingBox();
  expect(box.y, '被顶栏挡住').toBeGreaterThanOrEqual(head.y + head.height);
}
