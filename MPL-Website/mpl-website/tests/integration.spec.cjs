const {test,expect} = require('@playwright/test');
const {fork} = require('node:child_process');
const {mkdtempSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const {randomUUID} = require('node:crypto');
const sharp = require('sharp');

const origin='http://127.0.0.1:4250';
const key=randomUUID(), headers={'x-admin-key':key};
let dir,service;
test.use({baseURL:origin, reducedMotion:'reduce', launchOptions:{ channel:process.env.MPL_BROWSER||undefined,
  args:['--enable-unsafe-swiftshader'] }});
test.describe.configure({timeout:120000});
async function start(env={}){
  service=fork('backend/src/server.js',[],{silent:true,env:{...process.env,PORT:'4250',MPL_DATA_DIR:dir,
    MPL_UPLOADS_DIR:path.join(dir,'uploads'),NODE_ENV:'production',MPL_STORAGE:'persistent',FRONTEND_ORIGIN:origin,ADMIN_API_KEY:key,...env}});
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
test.beforeAll(async()=>{
  dir=mkdtempSync(path.join(tmpdir(),'mpl-ops-'));
  await start({RAILWAY_GIT_COMMIT_SHA:'1234567890abcdef1234567890abcdef12345678',
    GA4_MEASUREMENT_ID:'G-MPLTEST123', GOOGLE_SITE_VERIFICATION:'google-example',
    BING_SITE_VERIFICATION:'bing-example', INDEXNOW_KEY:'test-indexnow-1234'});
});
test.afterAll(async()=>{await stop(); if(dir)rmSync(dir,{recursive:true,force:true});});
async function picture(){
  return { name:'nonpayable.png',mimeType:'image/png',buffer:await sharp({create:{width:220,height:160,channels:3,
    background:'#492614'}}).png().toBuffer() };
}
test('verification, consent and one analytics event per public page',async({page,request})=>{
  const scripts=[];
  expect(await (await request.get('/test-indexnow-1234.txt')).text()).toBe('test-indexnow-1234');
  expect((await request.get('/not-an-indexnow-key.txt')).status()).toBe(404);
  await page.route('https://www.googletagmanager.com/**',route=>{
    scripts.push(route.request().url());
    return route.fulfill({contentType:'application/javascript',body:''});
  });
  const views=()=>page.evaluate(()=>(window.dataLayer||[]).filter(a=>a[1]==='page_view').map(a=>a[2]));
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?private=ignored');
  await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute('content','google-example');
  await expect(page.locator('meta[name="msvalidate.01"]')).toHaveAttribute('content','bing-example');
  await button('Decline').click();
  await page.reload();
  await expect(button('Cookie settings')).toBeVisible();
  await expect(button('Allow')).toHaveCount(0);
  expect(scripts).toEqual([]);
  await button('Cookie settings').click();
  await button('Allow').click();
  await expect.poll(()=>scripts).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-MPLTEST123']);
  const init=await page.evaluate(()=>window.dataLayer.slice(0,4).map(a=>[a[0],a[1]?.send_page_view,a[1]?.page_location]));
  expect(init.map(row=>row[0])).toEqual(['consent','set','js','config']);
  expect(init[1]).toEqual(['set',false,origin+'/']);
  await page.locator('.score-badge').click();
  await expect(page).toHaveTitle(/Final/);
  await expect.poll(async()=>(await views()).length).toBe(2);
  const events=await views();
  expect(events[0].page_location).toBe(origin+'/');
  expect(events[1]).toMatchObject({page_location:page.url(),page_referrer:origin+'/',page_title:await page.title()});
  await page.goBack();
  await expect.poll(async()=>(await views()).length).toBe(3);
  await page.locator('footer a[href="/admin"]').click();
  await expect(page.getByLabel('Admin key')).toBeVisible();
  expect(await views()).toEqual([]);
  for (const url of ['/admin','/admin/players','/score/test','/missing']) {
    const res=await request.get(url);
    expect(res.headers()['content-security-policy']).not.toContain('googletagmanager');
    expect(await res.text()).not.toMatch(/data-ga=|google-site-verification|msvalidate/);
  }
  await page.goto('/teams');
  await expect.poll(async()=>(await views()).length).toBe(1);
  await button('Cookie settings').click();
  await button('Decline').click();
  await page.locator('.score-badge').click();
  await expect(page).toHaveTitle(/Final/);
  expect(await views()).toHaveLength(1);
});

test('MVP and Best Fielder reconcile with the Season 1 cards and share tied ranks', async ({ request, page }) => {
  const load = async path => (await request.get('/api/' + path)).json();
  const mvp = await load('leaderboards?metric=mvp');
  const fielders = await load('leaderboards?metric=fielding&type=turf&season=Season%201');
  const players = new Map((await load('players')).map(p => [p.id,p]));
  expect(mvp[0]).toMatchObject({ name:'Pranit Parte', rank:1, matches:5, value:338,
    runs:11, wickets:7, dotBalls:61, catches:2, runOuts:3, battingPoints:11, bowlingPoints:262, fieldingPoints:65 });
  expect(fielders[0]).toMatchObject({ name:'Vijay Dengra', rank:1, matches:2, catches:0, runOuts:4, stumpings:3, value:105 });
  expect(fielders.slice(0,4).map(p=>p.rank)).toEqual([1,2,2,4]);
  expect(await load('leaderboards?metric=mvp&type=ground')).toEqual([]);
  for (const row of mvp) {
    const player = players.get(row.id);
    expect(row.matches).toBe(player.matches);
    expect(row.teamId).toBe(player.teamId);
    expect(row.value).toBe(player.mvpPoints);
    expect(row.value).toBe(row.runs + 20*row.wickets + 2*row.dotBalls + row.fieldingPoints);
  }
  for (const row of fielders) {
    expect(players.get(row.id).fieldingPoints).toBe(row.value);
    expect(row.value).toBe(10*row.catches + 15*(row.stumpings + row.runOuts));
  }
  const sum = key => mvp.reduce((total,p)=>total+p[key],0);
  expect(['runs','wickets','dotBalls','catches','runOuts','stumpings'].map(sum)).toEqual([1462,130,1270,96,100,9]);
  await page.goto('/');
  await page.locator('a.record-row').filter({hasText:'Best fielder'}).click();
  await expect(page.getByRole('heading',{name:'Best Fielder leaderboard'})).toBeVisible();
  await expect(page.locator('.award-entry').first()).toContainText('Vijay Dengra');
  await page.locator('.award-entry summary').first().click();
  await expect(page.locator('.award-calculation').first()).toContainText('4 × 15 = 60');
  await page.locator('.metric-tabs button').filter({hasText:'MVP Points'}).click();
  await expect(page.locator('.award-entry').first()).toContainText('Pranit Parte');
  await page.locator('.award-guide summary').click();
  await expect(page.locator('.award-guide')).toContainText('20 per wicket');
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:850});
    expect(await page.locator('.award-entry summary').first().evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.locator('.leaderboard-season select').selectOption('Season 2');
  await expect(page.locator('.leaderboard-rows')).toContainText('No scorecard data');
});

test('API privacy, retry, projection, backup and restart',async({request})=>{
  const health=await request.get('/api/health');
  expect(health.headers()['x-mpl-revision']).toBe('1234567890abcdef1234567890abcdef12345678');
  const get=async path=>(await request.get('/api/'+path)).json();
  const send=(p,data,h=headers)=>request.post('/api/'+p,{headers:h,data});
  const old=await get('matches/s1m-27901599');
  expect(old.innings.length).toBe(4);
  const players=await get('players');
  const summary=await get('leaderboards/summary');
  for (const [metric,top] of Object.entries(summary)) expect(top).toEqual((await get('leaderboards?metric='+metric))[0]);
  const archive=await get('leaderboards?type=turf&season=Season%201');
  const teams=['s1-dbxi','s1-akshuxi'].map(id=>{
    const ids=players.filter(p=>p.teamId===id).map(p=>p.id).slice(0,4);
    return {id,players:ids,captain:ids[0],keeper:ids[3]};
  });
  const id='live-'+randomUUID(), path='live/'+id;
  const config={id,competition:'s2-turf-2027',teams,date:'2027-02-20',time:'11:01',venue:'Test Ground',
    stage:'Test only',ball:'Tennis',officials:'',overs:1,per:1,cap:1,powerplay:0,wickets:3,strength:4,
    toss:teams[0].id,decision:'bat',freeHit:true,subs:false,tie:'Tie'};
  const open=n=>({kind:'open',striker:teams[n].players[0],partner:teams[n].players[1],bowler:teams[1-n].players[0]});
  const cmd=(revision,event,action='append',more)=>({eventId:randomUUID(),revision,action,event,...more});
  const startCmd=cmd(0,open(0),'start',{setup:config});
  expect((await send(path,startCmd,{})).status()).toBe(401);
  expect((await send(path,cmd(0,undefined,'draft',{setup:config}))).status()).toBe(200);
  expect((await request.get('/api/matches/'+id)).status()).toBe(404);
  startCmd.revision=1;
  const started=await send(path,startCmd);
  expect(started.status(),await started.text()).toBe(200);
  expect((await send(path,{...startCmd,eventId:randomUUID(),revision:2})).status()).toBe(409);
  const other='live-'+randomUUID();
  expect((await send('live/'+other,cmd(0,open(0),'start',{setup:{...config,id:other,time:'12:01'}}))).status()).toBe(200);
  const scorer={'x-scorer-key':(await (await send('admin/live/'+id+'/scorer',{name:'Test scorer'})).json()).key};
  for(const route of ['admin/orders','admin/orders.xlsx','admin/orders/any/receipt','live/'+other,'admin/backup'])
    expect((await request.get('/api/'+route,{headers:scorer})).status()).toBe(401);
  const entry=cmd(2,{kind:'ball',runs:2});
  const competing=await Promise.all([send(path,entry,scorer),send(path,{...entry,eventId:randomUUID()})]);
  expect(competing.map(v=>v.status()).sort()).toEqual([200,409]);
  const accepted=(await (await request.get('/api/'+path,{headers})).json()).events.at(-1);
  entry.eventId=accepted.eventId;
  expect((await send(path,entry,scorer)).status()).toBe(200);
  expect((await send(path,cmd(3,open(1)))).status()).toBe(200);
  expect((await send(path,cmd(4,undefined,'undo'))).status()).toBe(200);
  expect((await send(path,cmd(5,open(1)))).status()).toBe(200);
  expect((await send(path,cmd(6,{kind:'ball',runs:1}))).status()).toBe(200);
  const seasonMVP=async()=>get('leaderboards?metric=mvp&type=turf&season=Season%202');
  expect(await seasonMVP()).toEqual([]);
  const publish=cmd(7,{kind:'publish',player:teams[0].captain});
  for(let n=0;n<2;n++)expect((await send(path,publish)).status()).toBe(200);
  expect((await seasonMVP())[0]).toMatchObject({id:teams[0].captain,playerOfMatch:1,bonusPoints:30,value:32,matches:1});
  const standings=async()=> (await get('standings?type=turf&season=Season%202')).find(r=>r.id===teams[0].id);
  const leaders=async()=> (await get('leaderboards?type=turf&season=Season%202')).find(r=>r.id===teams[0].captain);
  expect((await standings()).points).toBe(2);
  expect((await leaders()).runs).toBe(2);
  const edit=cmd(8,{kind:'ball',runs:4,boundary:true},'edit',{index:1,reason:'Scorer reviewed boundary'});
  expect((await send(path,edit,scorer)).status()).toBe(403);
  expect((await send(path+'?preview=1',edit)).status()).toBe(200);
  expect((await leaders()).runs).toBe(2);
  expect((await send(path,edit)).status()).toBe(200);
  expect((await leaders()).runs).toBe(4);
  expect((await seasonMVP())[0]).toMatchObject({battingPoints:4,bonusPoints:30,value:34});
  const captain = players.find(p=>p.id===teams[0].captain);
  expect((await get('players')).find(p=>p.id===captain.id)).toMatchObject({
    mvpPoints:captain.mvpPoints+34, playerOfMatch:1,
    scorecardStats:{matches:captain.matches+1, runs:captain.runs+4}
  });
  expect((await standings()).played).toBe(1);
  expect(await get('leaderboards?type=turf&season=Season%201')).toEqual(archive);
  expect((await get('matches')).find(m=>m.id===id).revision).toBe(9);
  // Replacing the only legal ball with a wide would leave the first innings unfinished.
  const invalid=cmd(9,{kind:'ball',extra:'wide'},'edit',{index:1,reason:'Check legality'});
  const conflict=await send(path+'?preview=1',invalid);
  expect(conflict.status()).toBe(400);
  expect((await conflict.json()).error).toContain('Resolve later selections');
  const corrected=await send(path+'?preview=1',{...invalid,truncate:true});
  expect((await corrected.json()).phase).toBe('playing');
  expect((await leaders()).runs).toBe(4);
  expect((await get('matches/'+other)).live.revision).toBe(1);
  expect(await get('matches/s1m-27901599')).toEqual(old);
  const img=await picture();
  const proof='data:image/png;base64,'+img.buffer.toString('base64');
  await request.delete('/api/admin/jersey-payment',{headers});
  const order={key:randomUUID(),quote:randomUUID(),paise:100,teamId:teams[0].id,delivery:'+Test',mobile:'9000000000',
    printed:'VASITA',number:'07',size:'5XL',icon:true,proof};
  expect((await send('jersey-orders',order,{})).status()).toBe(409);
  const payment=await request.put('/api/admin/jersey-payment',{headers,data:{paise:100,recipient:'NONPAYABLE',qr:proof,upi:''}});
  expect(payment.status()).toBe(204);
  order.quote=(await get('jersey-payment')).quote;
  for(const bad of [{paise:200},{number:7},{mobile:'123'},{size:'XXL'},{proof:proof.replace('png','jpeg')},
    {proof:proof.slice(0,80)},{proof:'data:image/png;base64,'+Buffer.alloc(5242881).toString('base64')}]){
    expect([400,409,413]).toContain((await send('jersey-orders',{...order,...bad},{})).status());
  }
  const results=await Promise.all([send('jersey-orders',order,{}),send('jersey-orders',order,{})]);
  const saved=await results[0].json();
  expect(saved.id).toBeTruthy();
  expect((await results[1].json()).id).toBe(saved.id);
  expect((await request.get('/api/admin/orders/'+saved.id+'/receipt')).status()).toBe(401);
  for (const endpoint of ['admin/orders','admin/orders.xlsx','admin/orders/'+saved.id+'/history']) {
    expect((await request.get('/api/'+endpoint)).status()).toBe(401);
  }
  expect((await send('jersey-orders',{...order,icon:false},{})).status()).toBe(409);
  const data=await (await request.get('/api/admin/backup',{headers})).body();
  await stop(); await start({RAILWAY_GIT_COMMIT_SHA:'invalid'});
  expect((await request.get('/api/health')).headers()['x-mpl-revision']).toBeUndefined();
  expect((await get('matches/'+id)).live.revision).toBe(9);
  expect((await leaders()).runs).toBe(4);
  expect((await request.post('/api/admin/restore',{headers:{...headers,'Content-Type':'application/octet-stream'},data})).status()).toBe(204);
  expect((await request.get('/api/admin/orders/'+saved.id+'/receipt',{headers})).headers()['content-type']).toContain('image/webp');
  const orders=await (await request.get('/api/admin/orders?q='+saved.id,{headers})).json();
  expect(orders).toHaveLength(1); expect(orders[0].status).toBe('Pending');
  const endpoint='/api/admin/orders/'+saved.id;
  const decision={previous:'Pending',decision:'Rejected',reviewer:'Testing',note:'Nonpayable'};
  expect((await request.patch(endpoint,{headers,data:decision})).status()).toBe(204);
  expect((await request.patch(endpoint,{headers,data:decision})).status()).toBe(409);
  expect(await (await request.get(endpoint+'/history',{headers})).json()).toHaveLength(1);
  expect((await request.get('/api/admin/orders.xlsx?status=Rejected',{headers})).status()).toBe(200);
  const reopen=cmd(9,undefined,'reopen',{reason:'Check audited withdrawal'});
  expect((await send(path,reopen)).status()).toBe(200);
  expect((await standings()).played).toBe(0);
  expect(await leaders()).toBeUndefined();
  expect(await seasonMVP()).toEqual([]);
  expect((await send(path,cmd(10,publish.event))).status()).toBe(200);
  expect((await standings()).played).toBe(1);
  expect((await leaders()).runs).toBe(4);
  expect(await (await request.get('/api/admin/live/'+id+'/audit',{headers})).json()).toHaveLength(11);
});

test('temporary storage serves the archive and refuses payment data on temporary storage',async({request})=>{
  await stop();
  await start({MPL_STORAGE:'temporary',MPL_DATA_DIR:path.join(dir,'free'),MPL_UPLOADS_DIR:path.join(dir,'free-uploads')});
  expect((await (await request.get('/api/health')).json()).counts.matches).toBe(19);
  expect((await (await request.get('/api/admin/access',{headers})).json()).temporary).toBe(true);
  expect(await (await request.get('/api/jersey-payment')).json()).toBeNull();
  expect((await request.get('/api/jersey-payment/qr')).status()).toBe(404);
  expect((await request.put('/api/admin/jersey-payment',{headers,data:{}})).status()).toBe(503);
  expect((await request.post('/api/jersey-orders',{data:{}})).status()).toBe(503);
  expect(await (await request.get('/api/admin/orders',{headers})).json()).toEqual([]);
});
