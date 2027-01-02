const {test,expect} = require('@playwright/test');
const {fork} = require('node:child_process');
const {mkdtempSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const {randomUUID} = require('node:crypto');
const sharp = require('sharp');
const Excel = require('exceljs');
const origin='http://127.0.0.1:4253';
const key=randomUUID(), headers={'x-admin-key':key};
let dir,service;
test.use({baseURL:origin, reducedMotion:'reduce', launchOptions:{ channel:process.env.MPL_BROWSER||undefined,
  args:['--enable-unsafe-swiftshader'] }});
test.describe.configure({timeout:120000});
test.beforeEach(async ({page}) => {
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>console.log('page error',e.message));
});
async function start(){
  service=fork('backend/src/server.js',[],{silent:true,env:{...process.env,PORT:'4253',MPL_DATA_DIR:dir,
    MPL_UPLOADS_DIR:path.join(dir,'uploads'),NODE_ENV:'production',MPL_STORAGE:'persistent',FRONTEND_ORIGIN:origin,ADMIN_API_KEY:key}});
  await new Promise((resolve,reject)=>{
    service.stdout.on('data',b=>{if(String(b).includes('MPL API listening'))resolve();});
    service.stderr.on('data',b=>console.log(String(b)));
    service.once('exit',()=>reject(new Error('Test service stopped')));
  });
}
async function stop(){
  if (service && service.exitCode===null) {
    const done=once(service,'exit'); service.kill(); await done;
  }
}
test.beforeAll(async()=>{dir=mkdtempSync(path.join(tmpdir(),'mpl-ops-')); await start();});
test.afterAll(async()=>{await stop(); if(dir)rmSync(dir,{recursive:true,force:true});});
async function login(page,route='/admin'){
  await page.goto(route);
  await page.getByLabel('Admin key').fill(key);
  await page.getByRole('button',{name:'Sign in'}).click();
  await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
}
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>['Season and format','Team A','Team B','Captain','Wicketkeeper','Toss winner','Striker',
  'Non-striker','Opening bowler','Next bowler','Size','Team','Payment status'].includes(name)
  ? p.getByRole('combobox',{name,exact:true}):p.getByLabel(name,{exact:true});
async function picture(){
  return { name:'nonpayable.png',mimeType:'image/png',buffer:await sharp({create:{width:220,height:160,channels:3,
    background:'#492614'}}).png().toBuffer() };
}
const fit = async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
test('latest score badge opens the final from the public site', async ({ page }) => {
  await page.goto('/');
  const badge = page.locator('.score-badge');
  await expect(badge).toHaveAccessibleName(/^Latest scorecard/);
  await expect(badge).toHaveAttribute('href', '/matches/s1m-27901599');
  await expect(badge).toContainText('29/8 & 12/8');
  await expect(badge).toContainText('40/7 & 4/0');
  await badge.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/matches\/s1m-27901599$/);
  await expect(page).toHaveTitle(/Final/);
  await expect(badge).toHaveCount(0);
});

for (const width of [390,1440]) {
  test('Jersey checkout, private decisions and reference export '+width,async({page,request},info)=>{
    await page.setViewportSize({width,height:860});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await request.delete('/api/admin/jersey-payment',{headers});
    await page.goto('/jerseys#buy');
    const form=page.locator('#buy');
    await expect(form).toBeFocused();
    await expect(btn(form,'Submit order')).toBeDisabled();
    await expect(form).toContainText('Orders are closed');
    const image=await picture();
    await login(page);
    await btn(page,'Jersey Orders').click();
    await field(page,'Price (INR)').fill('425.50');
    await field(page,'Recipient display name').fill('NON-PAYABLE TEST');
    await field(page,'Google Pay QR image').setInputFiles(image);
    await btn(page,'Save payment settings').click();
    await expect(page.getByText('Payment settings saved.')).toBeVisible();
    await page.goto('/');
    await page.locator('.partner-spot').waitFor();
    await fit(page);
    await page.screenshot({path:info.outputPath('home.png')});
    await page.getByRole('link',{name:'Buy Jersey'}).click();
    await expect(form).toBeFocused();
    await expect(field(form,'Size').locator('option')).toHaveText(['Select size','S','M','L','XL','2XL','3XL','4XL','5XL']);
    await field(form,'Team').selectOption('s1-dbxi');
    await field(form,'Name on jersey').fill('VASITA');
    await field(form,'Number on jersey').fill('07');
    await field(form,'Size').selectOption('5XL');
    await expect(field(page,'Jersey number')).toHaveValue('07');
    const icon=form.getByRole('checkbox');
    await expect(icon).toBeChecked();
    const canvas=page.locator('.jersey-stage canvas');
    await expect(page.locator('.kit-feedback')).toContainText('ICON Yes');
    await page.getByLabel('Rotate automatically').click();
    await page.getByLabel('Pause rotation').click();
    await btn(page,'View back').click();
    await page.waitForTimeout(650);
    const first=await canvas.screenshot({path:info.outputPath('with-icon.png')});
    await icon.uncheck();
    await expect(page.locator('.kit-feedback')).toContainText('ICON No');
    await page.waitForTimeout(650);
    expect((await canvas.screenshot({path:info.outputPath('without-icon.png')})).equals(first)).toBe(false);
    if(width===1440)await icon.check();
    await field(form,'Delivery name').fill('=Literal Test');
    await field(form,'Mobile number').fill('+919000000000');
    await form.getByRole('button',{name:/Enlarge QR/}).click();
    await btn(form,'Close').click();
    const input=form.locator('input[type=file]');
    await input.setInputFiles(image);
    await btn(form,'Remove screenshot').click();
    await input.setInputFiles(image);
    await expect(btn(form,'Submit order')).toBeEnabled();
    await fit(page);
    await page.screenshot({path:info.outputPath('checkout.png')});
    // Drop only the response after the server has committed, then retry exactly the same order.
    let received;
    await page.route('**/api/jersey-orders',async route=>{
      const response=await route.fetch();
      received=(await response.json()).id;
      await route.abort('failed');
    },{times:1});
    await btn(form,'Submit order').click();
    await expect(form.getByRole('alert')).toContainText('without paying again');
    await expect(field(form,'Number on jersey')).toHaveValue('07');
    await expect(form.getByAltText('Payment screenshot preview')).toBeVisible();
    await btn(form,'Retry order').click();
    await expect(page.locator('.order-confirm')).toContainText('Order received — payment pending verification');
    const id=await page.locator('.order-confirm strong').textContent();
    expect(id).toBe(received);
    await expect(form).toHaveCount(0);
    await login(page,'/admin?receipt='+id);
    const dlg=page.getByRole('dialog');
    await expect(dlg.locator('img')).toBeVisible();
    await field(dlg,'Payment status').selectOption('Verified');
    await field(dlg,'Reviewed by').fill('Test reviewer');
    await field(dlg,'Reconciliation note').fill('Fixture');
    await btn(dlg,'Save decision').click();
    await expect(dlg).toHaveCount(0);
    await field(page,'Search orders').fill(id);
    await btn(page,'Apply filters').click();
    await expect(page.locator('.order-row')).toHaveCount(1);
    await expect(page.locator('.order-row')).toContainText('Verified');
    await fit(page);
    await page.screenshot({path:info.outputPath('orders.png')});
    const download=page.waitForEvent('download');
    await btn(page,'Export Excel').click();
    const book=new Excel.Workbook();
    await book.xlsx.readFile(await (await download).path());
    const sheet=book.getWorksheet('Orders');
    expect(sheet.rowCount).toBe(6);
    const row=sheet.getRow(6).values;
    expect(row[1]).toBe(id);
    expect(row.slice(3,11)).toEqual(['=Literal Test','+919000000000','DB XI','VASITA','07','5XL',width===1440?'Yes':'No',425.5]);
    expect(row[11].hyperlink).toBe(origin+'/admin?receipt='+id);
    expect(row[12]).toBe('Verified');
    expect(sheet.getCell('L4').result).toBe(425.5);
    expect(errors).toEqual([]);
  });

  test('Live scoring and separate signed-out spectator '+width, async({page,browser,request},info)=>{
    const spectator=await browser.newPage({baseURL:origin,viewport:{width:width===390?1440:390,height:850},reducedMotion:'reduce'});
    const errors=[];
    for(const p of [page,spectator]) p.on('pageerror',e=>{ errors.push(e.message);console.log('UI error',p.url(),e.message); });
    await page.setViewportSize({width,height:844});
    await login(page);
    await btn(page,'Live scoring').click();
    await btn(page,'Start Live Match').click();
    const panel=page.locator('.match-setup');
    await field(panel,'Season and format').selectOption('s2-turf-2027');
    await field(panel,'Venue').fill('TEST ONLY');
    await field(panel,'Time (IST)').fill(width===390?'09:01':'09:02');
    await field(panel,'Team A').selectOption('s1-dbxi');
    await field(panel,'Team B').selectOption('s1-akshuxi');
    for(const side of await panel.locator('section').all()) {
      await btn(side,'Fill from roster').click();
      await field(side,'Captain').selectOption({index:1});
      await field(side,'Wicketkeeper').selectOption({index:4});
    }
    await field(panel,'Toss winner').selectOption('s1-dbxi');
    for(const label of ['Striker','Non-striker','Opening bowler'])await field(panel,label).selectOption({index:1});
    await btn(panel,'Check setup').click();
    await btn(panel,'Go Live').click();
    const consoleBox=page.locator('.scoring-console');
    await expect(consoleBox).toBeVisible();
    await fit(page);
    const path=await consoleBox.locator('a').getAttribute('href');
    spectator.on('console',msg=>{if(msg.type()==='error') console.log(msg.text());});
    await spectator.goto(path);
    await spectator.waitForTimeout(800);
    if (!await spectator.locator('.score-total').count()) console.log((await spectator.locator('body').innerText()).slice(0,340));
    const current=async score=>{
      for(const p of [page,spectator])await expect(p.locator('.score-total b'),p.url()).toHaveText(score,{timeout:12000});
    };
    await current('0/0');
    const reader = await browser.newPage({baseURL:origin,viewport:{width,height:850},reducedMotion:'reduce'});
    await reader.goto('/teams');
    const badge = reader.locator('.score-badge');
    await expect(badge).toHaveAttribute('href', path);
    await expect(badge).toHaveAccessibleName(/^Live scorecard/);
    await expect(badge).toContainText('0/0');
    await fit(reader);
    if (width === 390) { await fitAll(page); await fitAll(spectator); }
    const tap=async label=>{
      await btn(consoleBox,label).click();
      await expect(consoleBox.locator('.score-now [role=status]')).toContainText('Saved');
    };
    await tap('1');
    await tap('Wide');
    await btn(page,'Save delivery').click();
    await current('2/0');
    await expect(badge).toContainText('2/0');
    await reader.close();
    await tap('No ball');
    await btn(page.getByRole('dialog'),'4').click();
    await btn(page,'Save delivery').click();
    await current('7/0');
    await tap('0');await tap('2');await tap('Leg bye');
    await btn(page.getByRole('dialog'),'1').click();
    await btn(page,'Save delivery').click();
    await current('10/0');
    await tap('0');
    await page.screenshot({path:info.outputPath('scoring.png')});
    await tap('0');
    await expect(field(consoleBox,'Next bowler')).toBeVisible();
    await expect(spectator.locator('.score-total')).toContainText('1.0');
    await expect(spectator.locator('.live-book')).toContainText('Extras 3');
    for (const p of [page,spectator]) await expect(p.locator('.score-now')).toContainText('0/9 (1.0)');
    await consoleBox.getByText(/2 off bat/).click();
    await btn(page.getByRole('dialog'),'4').click();
    await page.getByLabel('Correction reason').fill('Boundary');
    await btn(page,'Preview correction').click();
    await expect(page.getByRole('dialog')).toContainText('12/0');
    await btn(page,'Confirm correction').click();
    await current('12/0');
    for (const p of [page,spectator]) await expect(p.locator('.score-now')).toContainText('0/11 (1.0)');
    await fit(spectator);
    await spectator.screenshot({path:info.outputPath('spectator.png'),fullPage:true});
    await tap('Undo');
    await expect(spectator.locator('.score-total')).toContainText('0.5');
    const match=(await (await request.get('/api'+path)).json()).live;
    expect(activeBowler(match).runs).toBe(11);
    await page.context().setOffline(true);
    await btn(consoleBox,'1').click();
    await expect(consoleBox.locator('.score-conflict')).toBeVisible();
    await page.context().setOffline(false);
    await btn(consoleBox,'Retry saved entry').click();
    await current('13/0');
    await consoleBox.getByText('Assign scorer and review history').click();
    await consoleBox.getByLabel('Scorer name').fill('Fixture official');
    await btn(consoleBox,'Replace scorer key').click();
    await expect(field(consoleBox,'Assigned key')).toBeVisible();
    const link=await field(consoleBox,'Scorer link').inputValue();
    const assigned=await field(consoleBox,'Assigned key').inputValue();
    await page.goto(link);
    const signIn=async()=>{
      await field(page,'Match scorer key').fill(assigned);
      await btn(page,'Resume Scoring').click();
      await expect(consoleBox).toBeVisible();
      await expect(page.getByText('Jersey Orders')).toHaveCount(0);
    };
    await signIn();
    if (width === 390) await fitAll(page);
    await page.reload();
    await signIn();
    await field(consoleBox,'Next bowler').selectOption({index:1});
    await tap('Wicket');
    const details=page.getByRole('dialog');
    await details.getByRole('combobox',{name:'Next batter or return'}).selectOption({index:1});
    await btn(details,'Save delivery').click();
    await current('13/1');
    await consoleBox.getByText(/Match controls/).click();
    await consoleBox.getByLabel('Reason or note').fill('Drinks');
    await btn(consoleBox,'Apply action').click();
    await btn(consoleBox,'Resume play · Drinks').click();
    await consoleBox.getByText(/Match controls/).click();
    await consoleBox.getByRole('combobox',{name:'Action'}).selectOption('revise');
    await consoleBox.getByLabel('Reduced overs').fill('2');
    await consoleBox.getByLabel('Reason or note').fill('Umpire confirms rain reduction');
    await btn(consoleBox,'Apply action').click();
    await expect(consoleBox.locator('.score-total')).toContainText('/ 2 ov');
    for(let n=0;n<5;n++)await tap('0');
    for(const label of ['Striker','Non-striker','Opening bowler'])await field(consoleBox,label).selectOption({index:1});
    await btn(consoleBox,'Start next innings').click();
    await current('0/0');
    for(const label of ['6','6','1','Wide'])await tap(label);
    await btn(page,'Save delivery').click();
    await current('14/0');
    await expect(consoleBox).toContainText('Result preview');
    await consoleBox.getByRole('combobox',{name:'Player of the match'}).selectOption({index:1});
    page.once('dialog',d=>d.accept());
    await btn(consoleBox,'Confirm and publish result').click();
    await expect(consoleBox).toContainText('Locked');
    await expect(btn(consoleBox,'Undo')).toHaveCount(0);
    await expect(spectator.locator('.live-book')).toContainText('Player of the match');
    await spectator.goto('/tournaments');
    await btn(spectator.locator('.centre-tabs'),'Results').click();
    await expect(spectator.locator('.centre-list')).toContainText('won by 7 wickets');
    await spectator.goto('/');
    const summary=await (await request.get('/api/leaderboards/summary')).json();
    for(const metric of Object.values(summary)){
      await expect(spectator.locator('.record-row').filter({hasText:metric.name}).first()).toBeVisible();
    }
    await spectator.close();
    expect(errors).toEqual([]);
  });
}
for (const width of [390,1440]) {
  test('Existing fixture, private draft and public schedule '+width, async({page,request})=>{
    await page.setViewportSize({width,height:850});
    const venue='Fixture test '+width;
    const fixture=await request.post('/api/admin/fixtures',{headers,data:{
      type:'turf',matchNo:width,teamAId:'s1-dbxi',teamBId:'s1-akshuxi',venue,
      date:'2027-02-21',time:width===390?'12:05':'12:15',stage:'Trial',status:'scheduled'
    }});
    expect(fixture.ok()).toBe(true);
    const {id}=await fixture.json();
    await login(page);
    await btn(page,'Live scoring').click();
    const setup=page.locator('.match-setup');
    await setup.getByRole('combobox',{name:'Fixture'}).selectOption(id);
    await btn(setup,'Start Live Match').click();
    await expect(field(setup,'Venue')).toHaveValue(venue);
    await expect(field(setup,'Team A')).toHaveValue('s1-dbxi');
    for (const side of await setup.locator('section').all()) await btn(side,'Fill from roster').click();
    await field(setup,'Toss winner').selectOption('s1-dbxi');
    const striker=await field(setup,'Striker').selectOption({index:1});
    await btn(setup,'Save draft').click();
    await expect(setup.getByText(/ · draft$/)).toBeVisible();
    expect((await request.get('/api/matches/'+id)).status()).toBe(404);
    await btn(setup,'Continue setup').first().click();
    await expect(field(setup,'Venue')).toHaveValue(venue);
    await expect(field(setup,'Striker')).toHaveValue(striker[0]);
    await btn(setup,'Schedule fixture').click();
    await expect(setup.getByText(/ · scheduled$/).first()).toBeVisible();
    await expect(setup.getByText(/ · draft$/)).toHaveCount(0);
    await page.goto('/tournaments');
    await expect(page.locator('.centre-list')).toContainText(venue);
    await page.locator('.centre-list button').filter({hasText:venue}).click();
    await expect(page).toHaveURL(origin+'/matches/'+id);
    await expect(page.locator('.scorecard__header')).toContainText(venue);
    await fit(page);
  });
}
function activeBowler(s){const i=s.innings.at(-1);return i.bowl[i.bowler];}

test('single sponsor fills the slide and is reachable from the header and homepage', async ({ page }) => {
  await page.route('**/api/site', async route => {
    const response = await route.fetch();
    const site = await response.json();
    site.sponsors = [{ id: 'partner', name: 'Crease & Co.', tier: 'Title Sponsor', slideKind: 'banner',
      bannerImageUrl: '/assets/partners/crease.svg', active: true, linkUrl: 'https://example.org/' }];
    await route.fulfill({ response, json: site });
  });
  await page.goto('/');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const link = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Sponsors' });
    await expect(link).toBeInViewport();
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    const gallery = page.locator('.sponsor-strip');
    const logo = gallery.getByRole('img', { name: 'Crease & Co. banner' });
    await expect(logo).toBeInViewport({ ratio: 1 });
    expect((await logo.boundingBox()).width).toBeGreaterThan(200);
    await expect(gallery.getByRole('link', { name: 'Visit website' })).toHaveAttribute('href', 'https://example.org/');
    // With reduced motion, the sponsor is immediately readable and stays put.
    await expect(btn(gallery, 'Play sponsor slideshow')).toBeVisible();
    await expect(gallery.locator('.sponsor-crest')).toBeHidden();
    await btn(gallery, 'Show MPL logo').click();
    await expect(gallery.locator('.sponsor-crest')).toBeVisible();
    await expect(gallery.getByRole('link')).toHaveCount(0);
    await btn(gallery, 'Show Crease & Co.').click();
    await expect(logo).toBeVisible();
    await fit(page);
    await page.goBack();
  }
  await page.getByRole('link', { name: 'Our sponsors' }).click();
  await expect(page).toHaveURL(/\/sponsors$/);
});

test('one sponsor alternates with the MPL crest every two seconds and resumes mid-turn', async ({ page }) => {
  await page.route('**/api/site', async route => {
    const response = await route.fetch();
    const site = await response.json();
    site.sponsors = [{ id: 'partner', name: 'Crease & Co.', tier: 'Title Sponsor',
      imageUrl: '/assets/partners/crease.svg', active: true }];
    await route.fulfill({ response, json: site });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2027-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2027-01-01T00:01:00Z'));
  await page.goto('/sponsors');
  const gallery = page.locator('.sponsor-strip');
  const crest = gallery.locator('.sponsor-crest');
  const slide = gallery.locator('.sponsor-slide');
  await expect(crest).toHaveAttribute('aria-hidden', 'false');
  await expect(gallery.locator('.sponsor-progress span')).toHaveCSS('animation-duration', '2s');
  await page.clock.fastForward(800);
  await btn(gallery, 'Pause sponsor slideshow').click();
  await page.clock.fastForward(5000);
  await expect(crest).toHaveAttribute('aria-hidden', 'false');
  await btn(gallery, 'Play sponsor slideshow').click();
  await page.clock.fastForward(1199);
  await expect(crest).toHaveAttribute('aria-hidden', 'false');
  await page.clock.fastForward(1);
  await expect(slide).toHaveAttribute('aria-hidden', 'false');
  await page.clock.fastForward(1999);
  await expect(slide).toHaveAttribute('aria-hidden', 'false');
  await page.clock.fastForward(1);
  await expect(crest).toHaveAttribute('aria-hidden', 'false');
  await page.clock.fastForward(2000);
  await expect(slide).toHaveAttribute('aria-hidden', 'false');
});

test('published slideshow puts the MPL crest between sponsors, pauses on hover and respects focus', async({page,request})=>{
  const names = ['Boundary Bloom', 'Crease & Co.', 'Sixlane Sports'];
  for (const [displayOrder, name] of names.entries()) {
    const res = await request.post('/api/admin/sponsors', { headers, data: {
      name, displayOrder, imageUrl: '/assets/mpl-nav.webp', active: true
    } });
    expect(res.status()).toBe(201);
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.clock.install({time:new Date('2027-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2027-01-01T00:01:00Z'));
  await page.goto('/sponsors');
  const slide=page.locator('.sponsor-slide[aria-hidden="false"]');
  const crest=page.locator('.sponsor-crest');
  for(const name of names) {
    await expect(crest).toHaveAttribute('aria-hidden', 'false');
    await expect(slide).toHaveCount(0);
    await page.clock.fastForward(2000);
    await expect(slide).toContainText(name);
    await page.clock.fastForward(2000);
  }
  await expect(crest).toHaveAttribute('aria-hidden','false');
  await page.clock.fastForward(2000);
  await expect(slide).toContainText('Boundary Bloom');
  await slide.hover();
  await page.clock.fastForward(4500);
  await expect(slide).toContainText('Boundary Bloom');
  await page.mouse.move(0,0);
  await btn(page,'Next sponsor').focus();
  await page.clock.fastForward(4500);
  await expect(slide).toContainText('Boundary Bloom');
  await page.keyboard.press('ArrowRight');
  await expect(slide).toContainText('Crease & Co.');
});

const auditWidths = [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920];

async function fitAll(page) {
  const original = page.viewportSize();
  for (const width of auditWidths) {
    await page.setViewportSize({ width, height: width === 768 ? 360 : 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      page.url() + ' at ' + width).toBe(0);
  }
  await page.setViewportSize(original);
}

test('public metadata, icons, private pages and real 404 responses', async ({ page, request }) => {
  const local = await request.get('/');
  expect(local.headers()['content-security-policy']).not.toContain('upgrade-insecure-requests');
  const hosted = await request.get('/', { headers: { Host: 'league.example.org' } });
  expect(hosted.headers()['content-security-policy']).toContain('upgrade-insecure-requests');
  const robots = await (await request.get('/robots.txt')).text();
  for (const path of ['/admin', '/score/', '/api/']) expect(robots).toContain('Disallow: ' + path);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  const titles = new Set(), descriptions = new Set();
  expect(urls.length).toBeGreaterThanOrEqual(30);
  for (const url of urls) {
    expect(url.startsWith(origin + '/')).toBe(true);
    expect(url).not.toMatch(/\/(admin|score|api)(\/|$)/);
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    const html = await response.text();
    const title = html.match(/<title>(.*?)<\/title>/)[1];
    const desc = html.match(/name="description" content="([^"]+)"/)[1];
    expect(title).toContain('Mahakal Premier League');
    expect(html).toContain('property="og:title" content="' + title + '"');
    expect(html).toContain('property="og:description" content="' + desc + '"');
    expect(html).toContain('rel="canonical" href="' + url + '"');
    expect(html).toContain('property="og:url" content="' + url + '"');
    titles.add(title);
    descriptions.add(desc);
  }
  expect(titles.size).toBe(urls.length);
  expect(descriptions.size).toBe(urls.length);
  for (const size of [16,32,180,192,512]) {
    const file = await request.get('/assets/icons/mpl-' + size + '.png');
    expect(file.status()).toBe(200);
    const image = await sharp(await file.body()).metadata();
    expect([image.width, image.height]).toEqual([size, size]);
  }
  expect((await request.get('/assets/icons/site.webmanifest')).status()).toBe(200);
  for (const path of ['/admin','/admin/players','/score/invalid']) {
    const response = await request.get(path);
    expect(response.headers()['x-robots-tag']).toContain('noindex');
    expect(await response.text()).toContain('name="robots" content="noindex');
  }
  for (const path of ['/api/missing','/uploads/missing.png','/assets/missing.webp']) {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain('id="root"');
  }
  for (const path of ['/no-such-page','/matches/unknown','/matches/%ZZ','/matches/a/b']) {
    const response = await page.goto(path);
    expect(response.status()).toBe(404);
    await expect(page.locator('.not-found')).toContainText('bowled out');
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  }
  await fitAll(page);
  await btn(page,'Explore Matches').click();
  await expect(page).toHaveTitle('Match Centre | Mahakal Premier League');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await page.locator('.centre-list button').first().click();
  await expect(page.locator('.score-side')).toHaveCount(2);
  const title = await page.title();
  const desc = await page.locator('meta[name="description"]').getAttribute('content');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', desc);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', page.url());
  await page.locator('footer .league-wordmark').click();
  await expect(page).toHaveTitle('Mahakal Premier League | Official Website');
  await page.goBack();
  await expect(page).toHaveTitle(title);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', desc);
});

test('phone registration handles invalid input, interrupted requests, double taps and duplicates', async ({page,request}) => {
  const site = (await (await request.get('/api/site')).json()).site;
  expect(site.contactEmail).toBe('admin@mahakalpremierleague.com');
  expect(site.socials.instagram).toBe('https://www.instagram.com/mahakal_premier_leaguee?gwpx=Mmhjd3IyMDY5dmt5');
  expect((await request.patch('/api/admin/site',{headers,data:{registrationOpen:true}})).ok()).toBe(true);
  await page.setViewportSize({width:320,height:680});
  await page.goto('/register');
  await expect(page.locator('footer address a').first()).toHaveAttribute('href','mailto:' + site.contactEmail);
  await expect(page.getByRole('link',{name:'Instagram'})).toHaveAttribute('href',site.socials.instagram);
  const form = page.locator('form.registration-form');
  const submit = form.getByRole('button',{name:'Submit registration'});
  await submit.click();
  await expect(form.locator('[aria-invalid=true]')).toHaveCount(6);
  await expect(form.getByRole('alert')).toContainText('highlighted');
  await fitAll(page);
  const data = { fullName:'Isolated QA Player', email:'qa-test@example.org', phone:'+91 9000000000', age:'24', city:'Test City' };
  async function fill() {
    for (const [name, value] of Object.entries(data)) await form.locator('[name='+name+']').fill(value);
    await form.getByRole('checkbox').check();
  }
  await fill();
  await form.locator('[name=phone]').fill('abcdefghij');
  await form.locator('[name=email]').fill('incorrect');
  await submit.click();
  await expect(form.locator('#phone-error')).toBeVisible();
  await expect(form.locator('#email-error')).toBeVisible();
  await fill();
  const invalid = await request.post('/api/registrations',{data:{...data,phone:'abcdefghij',tournamentType:'turf',role:'Batter',experience:'Beginner',consent:true}});
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).details.phone).toBeTruthy();
  await page.route('**/api/registrations',route => route.abort('failed'),{times:1});
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('temporarily unavailable');
  await expect(form.locator('[name=email]')).toHaveValue(data.email);
  await page.route('**/api/registrations',route => route.fulfill({status:500,json:{error:'SQLITE_INTERNAL'}}),{times:1});
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('service is temporarily unavailable');
  await expect(form).not.toContainText('SQLITE');
  let sent = 0;
  await page.route('**/api/registrations',async route => {
    sent++;
    await new Promise(resolve => setTimeout(resolve,300));
    await route.continue();
  });
  await form.evaluate(el => { el.requestSubmit(); el.requestSubmit(); });
  await expect(form.getByRole('status')).toHaveCount(0);
  await expect(form.getByRole('status')).toContainText('Your reference');
  expect(sent).toBe(1);
  await fill();
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('already registered');
  await expect(form.locator('[name=fullName]')).toHaveValue(data.fullName);
  const rows = await (await request.get('/api/admin/registrations',{headers})).json();
  expect(rows.filter(row=>row.email===data.email)).toHaveLength(1);
  await request.patch('/api/admin/site',{headers,data:{registrationOpen:site.registrationOpen}});
});

test('organiser sign-in, website contact updates, sponsor editing and removal', async ({ page, request }) => {
  await page.setViewportSize({width:320,height:680});
  await page.goto('/admin');
  await page.getByLabel('Admin key').fill('invalid-test-key');
  await btn(page,'Sign in').click();
  await expect(page.getByRole('alert')).toContainText('Invalid organiser key');
  await login(page);
  await expect(page.getByText('Signed in successfully.')).toBeVisible();
  const panel = page.locator('.admin-panel');
  const tab = name => btn(page.getByLabel('Admin tools'),name).click();
  for (const name of ['Teams','Players','Fixtures','Live scoring','Jerseys','Jersey Orders','Auction','Backups','Website']) {
    await tab(name);
    await fitAll(page);
  }
  await panel.getByLabel('Contact phone').fill('invalid phone');
  await btn(panel,'Save website').click();
  await expect(panel.getByRole('alert')).toContainText('phone number');
  await panel.getByLabel('Contact phone').fill('+91 90000 00000');
  await btn(panel,'Save website').click();
  await expect(page.locator('footer a[href^="tel:"]')).toHaveAttribute('href','tel:+919000000000');
  await tab('Sponsors');
  const picker = panel.getByRole('combobox', { name: 'Sponsor', exact: true });
  await picker.selectOption({index:0});
  await panel.getByLabel('Name',{exact:true}).fill('QA partner');
  await panel.getByLabel('Artwork URL',{exact:true}).fill('/assets/mpl-nav.webp');
  await btn(panel,'Save sponsor').click();
  await expect(panel.getByRole('status')).toContainText('hidden');
  await panel.getByLabel('Name',{exact:true}).fill('Updated QA partner');
  await btn(panel,'Save sponsor').click();
  await expect(panel.getByRole('status')).toContainText('Updated QA partner');
  page.once('dialog',dialog => dialog.accept());
  await btn(panel,'Delete sponsor').click();
  await expect(panel.getByRole('status')).toContainText('Sponsor deleted');
  expect((await (await request.get('/api/admin/sponsors',{headers})).json()).some(row=>row.name==='Updated QA partner')).toBe(false);
  await btn(page,'Sign out').click();
  await expect(page.getByText('Signed out.')).toBeVisible();
});

// Exercise real touch input rather than translating a desktop mouse drag.
test.describe('touch jersey controls', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });
  test('drag, pinch, reset and keep the selected kit in checkout', async ({page}) => {
    await page.goto('/jerseys');
    await page.locator('.kit-feedback').waitFor({state:'attached'});
    const canvas = page.locator('.jersey-stage canvas');
    const box = await canvas.boundingBox();
    const session = await page.context().newCDPSession(page);
    const touch = (type, offsets) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: offsets.map((dx, id) => ({id, x:box.x + box.width/2 + dx, y:box.y + box.height/2}))
    });
    const front = page.locator('.jersey-stage__views').getByText('FRONT');
    await expect(front).toHaveAttribute('aria-pressed','true');
    await touch('touchStart',[-48]);
    await touch('touchMove',[55]);
    await touch('touchEnd',[]);
    await expect(front).toHaveAttribute('aria-pressed','false');
    await page.getByText('RESET',{exact:true}).tap();
    await expect(front).toHaveAttribute('aria-pressed','true');
    const initial = await canvas.screenshot();
    await touch('touchStart',[-30,30]);
    await touch('touchMove',[-75,75]);
    await touch('touchEnd',[]);
    await expect.poll(async () => (await canvas.screenshot()).equals(initial)).toBe(false);
    await page.locator('.kit-print select').selectOption('s1-akshuxi');
    await page.getByRole('link',{name:'Buy Jersey'}).tap();
    await expect(page.locator('#buy')).toBeFocused();
    await expect(page.locator('#buy select').first()).toHaveValue('s1-akshuxi');
  });
});

test('mobile auction settings, private unsold list, re-nomination, sale and filters', async ({page, request}) => {
  await page.setViewportSize({width:320,height:700});
  await page.goto('/auction');
  await page.locator('.auction-key-field input').fill(key);
  await btn(page,'SETTINGS').click();
  await expect(btn(page,'SAVE AUCTION RULES')).toBeEnabled();
  await btn(page,'SAVE AUCTION RULES').click();
  await expect(page.getByText('Auction settings updated.')).toBeVisible();
  await btn(page,'Close settings').click();
  const first = page.locator('.auction-row-action').first();
  await first.click();
  await expect(page.locator('.auction-current-player')).toBeVisible();
  await fitAll(page);
  await btn(page,'MARK UNSOLD').click();
  await expect(page.locator('.auction-current-player')).toHaveCount(0);
  await page.getByLabel('Filter by auction status').selectOption('unsold');
  await expect(first).toBeVisible();
  const pool = origin + '/api/auction/players?status=unsold';
  const privatePool = await request.get(pool, { headers });
  expect(privatePool.headers()['cache-control']).toContain('no-store');
  const [entry] = await privatePool.json();
  expect(await (await request.get(pool)).json()).toEqual([]);
  expect(await (await request.get(pool, {headers:{'x-admin-key':'invalid'}})).json()).toEqual([]);
  for (const endpoint of ['players', 'events']) {
    const rows = await (await request.get(origin + '/api/auction/' + endpoint)).json();
    expect(rows.some(row => row.playerId === entry.playerId)).toBe(false);
  }
  const input = page.locator('.auction-key-field input');
  await input.fill('');
  await input.blur();
  await expect(page.locator('.auction-table')).not.toContainText(entry.name);
  await input.fill(key);
  await input.blur();
  await expect(page.locator('.auction-table')).toContainText(entry.name);
  await first.click();
  await expect(page.locator('.auction-current-player')).toBeVisible();
  await page.locator('.auction-wallet').nth(1).press('Enter');
  await btn(page,'CONFIRM SALE').click();
  await expect(page.locator('.auction-current-player')).toHaveCount(0);
  await page.getByLabel('Filter by auction status').selectOption('sold');
  await expect(page.locator('.auction-table .auction-row-team').first()).toBeVisible();
  await btn(page,'REFRESH').click();
  await expect(btn(page,'REFRESH')).toBeEnabled();
});
