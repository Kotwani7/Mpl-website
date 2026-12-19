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
    await page.locator('.partner-spot .sponsor-slide').waitFor();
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
    const tap=async label=>{
      await btn(consoleBox,label).click();
      await expect(consoleBox.locator('.score-now [role=status]')).toContainText('Saved');
    };
    await tap('1');
    await tap('Wide');
    await btn(page,'Save delivery').click();
    await current('2/0');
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

test('demo slideshow loops, pauses on hover and respects focus', async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.clock.install({time:new Date('2027-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2027-01-01T00:01:00Z'));
  await page.goto('/sponsors');
  const slide=page.locator('.sponsor-slide');
  await expect(slide).toContainText('Boundary Bloom');
  for(const name of ['Crease & Co.','Sixlane Sports','Boundary Bloom']) {
    await page.clock.fastForward(4000);
    await expect(slide).toContainText(name);
  }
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
