"""Exercise a saved tournament and CPU launch in a mobile-sized browser."""
import asyncio
import os
import sys
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8766'

async def main():
    async with async_playwright() as playwright:
        browser = await getattr(playwright, os.getenv("BLADE_BROWSER", "chromium")).launch()
        page = await browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        await page.route('**/googletagmanager.com/**', lambda route: route.abort())
        await page.goto(BASE + '/blade/')
        await page.locator('#start-tournament').click()
        menu = page.locator('#tournament-screen')
        await menu.get_by_role('button', name='新しい大会').click()
        async def choose(name):
            await menu.get_by_role('button', name=name).click()
            await menu.get_by_role('button', name='決定', exact=True).click()
        await choose('地方大会')
        await page.locator('.prefecture-card[data-prefecture="高知県"]').click()
        await page.locator('#confirm-match').click()
        await choose('県ピース 1対1')
        await choose('観戦モード')
        await choose('1勝先取')
        await expect(menu.get_by_role('heading')).to_have_text('四国 地方大会')
        await expect(menu.get_by_text('4地域 ／ 1勝先取')).to_be_visible()
        assert await page.locator('body').evaluate('node => node.scrollWidth <= innerWidth')
        await page.reload()
        await page.locator('#start-tournament').click()
        await menu.get_by_role('button', name='保存中の大会を続ける').click()
        await menu.get_by_role('combobox',name='観戦速度').select_option('4')
        await menu.get_by_role('button', name='準決勝').click()
        await page.locator('#skip-vs').click()
        await expect(page.locator('#launch-callout')).to_have_text('READY')
        await expect(page.locator('#status')).to_contain_text('発射後')
        await expect(page.locator('#tournament-next')).to_be_visible(timeout=22000)
        await page.locator('#tournament-next').click()
        await expect(menu.get_by_text('✓')).to_be_visible()
        assert not errors, errors
        await browser.close()
        print('Tournament: shared map, mobile layout, resume, CPU battle and advancement PASS')

asyncio.run(main())
