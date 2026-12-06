// 测试共用的小工具。
import { expect } from '@playwright/test';

export const PAGES = ['index.html', 'recipes.html', 'flowers.html', 'crops.html', 'starsea.html', 'about.html'];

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

/** 可点区域不小于 44×44。 */
export async function expectHitArea(locator) {
  const box = await locator.boundingBox();
  expect(box, '元素不可见').not.toBeNull();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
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
