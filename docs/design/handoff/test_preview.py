from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},color_scheme='dark',reduced_motion='reduce')
    errors=[]; page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_content(Path(__file__).with_name('unveiled.html').read_text())
    def click(text): page.get_by_role('button',name=text,exact=True).click()
    def nav(text): page.locator('nav').get_by_role('button',name=text,exact=True).click()
    def heading(text): assert page.locator('main h1').first.inner_text()==text, page.locator('main').inner_text()
    heading('Good morning, Patrice.')
    nav('Journey'); heading('Every chapter matters.')
    assert page.locator('main h1').evaluate('(e)=>getComputedStyle(e).color')=='rgb(255, 255, 255)'
    page.locator('.event').first.click();heading('The introduction')
    nav('Home');page.locator('.haven').click();heading('Some days, your heart needs somewhere to rest.')
    page.locator('[data-act=feeling]').first.click();click('Guide me through my feelings');page.locator('#entry').fill('private haven entry');click('Continue gently');click('Skip');click('Skip');heading('A little kindness for yourself.');click('View my private journal');assert 'private haven entry' in page.locator('main').inner_text()
    nav('Explore');page.locator('[data-go=rooms]').first.click();page.locator('[data-act=room]').first.click();page.locator('[data-act=choice]').first.click();click('Discover my insight');click('Continue discovery');click('Skip for now');click('Skip for now');heading('Your relationship portrait.');assert 'private haven entry' not in page.locator('main').inner_text();click('Choose what to share');click('Preview shared profile');assert 'Sharing is off.' in page.locator('main').inner_text()
    click('♥ New match');nav('Connect');heading('Someone worth knowing.');click('Discover your match');click('Accept introduction');click('Simulate mutual acceptance');
    for i in range(3):
        click('Use this question');nav('Home');nav('Connect');assert page.locator('#ask').input_value();click('Seal and send ✉');click('Open letter');click('Open their question');page.locator('#reply').fill('Test response');click('Seal and send my answer');click('Next exchange' if i<2 else 'Shall we meet?')
    click('Yes, I would love to');click('Simulate mutual yes');click('Coffee & conversation');page.locator('#day').fill('2027-01-01');page.locator('#time').fill('18:00');click('Submit preferences');click('Simulate concierge confirmation');click('Experience the date');click('I arrived safely');click('Our date has finished');click('Comfortable and connected');click('Continue to my decision');click('Yes, I would');click('Simulate mutual yes');click('Unveil our profiles');heading('Alex, 29');click('Send a message');page.locator('#message').fill('Hello');click('Send sample message');assert 'Hello' in page.locator('main').inner_text();nav('Connect');click('Relationship mode');click('Simulate mutual relationship consent');click('Shared milestones');click('Our engagement · simulate mutual confirmation');nav('Journey');assert 'completed' in page.locator('.event').nth(6).inner_text().lower();nav('Connect');click('Withdraw from connection');click('Withdraw privately');click('Past connections');click('Request a second chance');assert 'Request pending' in page.locator('main').inner_text();
    assert not errors,errors
    nav('Home');page.screenshot(path=str(Path(__file__).with_name('mobile-preview.png')))
    print('PASS: Chromium mobile viewport, dark host preference, journey, Haven, discovery, consent, 3 exchanges, draft navigation, date, safety check-in, mutual unveiling, messaging, relationship milestones, closure, retry; no page errors.')
    browser.close()
