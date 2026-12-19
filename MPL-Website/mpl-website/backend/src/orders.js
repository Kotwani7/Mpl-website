import { createHash, randomUUID, randomBytes } from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import sharp from 'sharp';
import { z } from 'zod';
import { all, one, run, transaction } from './store.js';
import { adminOnly } from './organiser.js';
import { temporary } from './environment.js';
import { sizes, mobilePattern } from '../../shared/orders.mjs';
import { getJerseyBoard } from '../../frontend/src/lib/jersey-boards.js';

const status = z.enum(['Pending', 'Verified', 'Rejected']);
const label = z.string().trim().min(1).max(80).regex(/^[^\x00-\x1f]+$/);
const price = z.number().int().min(1).max(100000000);
const settings = z.object({ paise: price, recipient: label, upi: z.string().trim().max(120)
  .regex(/^(?:[\w.-]+@[\w.-]+)?$/), qr: z.string().optional() });
const order = z.object({
  key: z.string().uuid(), quote: z.string().uuid(), paise: price, teamId: label, delivery: label.min(2),
  mobile: z.string().trim().regex(mobilePattern), printed: label.transform(v => v.toUpperCase()).pipe(label.max(18)),
  number: z.string().regex(/^\d{1,4}$/), size: z.enum(sizes), icon: z.boolean(), proof: z.string().min(20)
}).strict();
const config = () => JSON.parse(one("SELECT value FROM site_settings WHERE key='jersey_payment'")?.value || 'null');
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const handle = fn => async (req,res,next) => {
  try { await fn(req,res); }
  catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Check ' + error.issues[0].path.join(' ') + '.' });
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
};
async function image(data, qr = false) {
  const match = /^data:image\/(jpeg|webp|png);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(data);
  if (!match) fail('Choose a JPG, PNG or WebP file.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > 5242880) fail('Use an image up to 5 MB.', 413);
  try {
    const source = sharp(bytes, { limitInputPixels: 20000000, failOn: 'warning' });
    const info = await source.metadata();
    if (info.format !== match[1] || (info.pages || 1) !== 1 || Math.min(info.width,info.height) < 100 ||
      Math.max(info.width,info.height) > 8192) throw new Error();
    return await source.rotate().resize({ width: 2000, height: 2600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88, lossless: qr }).toBuffer();
  } catch { fail('Use a valid still image, at least 100 × 100 and up to 20 MP (8192 pixels per side).'); }
}
function submit(o, fingerprint, proof) {
  const saved = one('SELECT id,ordered_at,fingerprint FROM jersey_orders WHERE request_key=?',[o.key]);
  if (saved) {
    if (saved.fingerprint !== fingerprint) fail('This order was already received. Do not pay again.',409);
    return { id:saved.id, orderedAt:saved.ordered_at };
  }
  const cfg = config();
  if (!cfg?.qr || !cfg.recipient || cfg.quote !== o.quote || cfg.paise !== o.paise)
    fail('Payment settings changed. Contact the organiser before paying again.',409);
  const team = one('SELECT id,name FROM teams WHERE id=?',[o.teamId]);
  if (!team || (!getJerseyBoard(team) && one('SELECT COUNT(*) AS n FROM team_jersey_assets WHERE team_id=?',[team.id]).n !== 2))
    fail('Choose an available jersey.');
  const id = 'MPL-' + randomBytes(7).toString('hex').toUpperCase();
  const orderedAt = new Date().toISOString();
  run(`INSERT INTO jersey_orders(id,request_key,fingerprint,ordered_at,delivery,mobile,team_id,team,printed,number,
    size,icon,paise,receipt_key,proof) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id,o.key,fingerprint,orderedAt,o.delivery,
    o.mobile,team.id,team.name,o.printed,o.number,o.size,Number(o.icon),cfg.paise,randomUUID(),proof]);
  return { id, orderedAt };
}

function orders(query) {
  const filters = z.object({ team: label, size:z.enum(sizes), status, from:z.string().date(), to:z.string().date(),
    q:z.string().trim().max(120) }).partial().parse(query);
  const clauses = [], params = [];
  for (const [key, column] of Object.entries({ team:'team_id',size:'size',status:'status' })) {
    if (filters[key]) { clauses.push(column+'=?'); params.push(filters[key]); }
  }
  for (const [key, op] of [['from','>='],['to','<=']]) {
    if (filters[key]) { clauses.push("date(ordered_at,'+330 minutes')"+op+'?'); params.push(filters[key]); }
  }
  if (filters.q) {
    clauses.push("instr(lower(id||' '||delivery||' '||mobile||' '||printed||' '||number||' '||team),lower(?))>0");
    params.push(filters.q);
  }
  return all(`SELECT id,ordered_at,delivery,mobile,team,printed,number,size,icon,paise,status
    FROM jersey_orders ${clauses.length ? 'WHERE '+clauses.join(' AND ') : ''} ORDER BY ordered_at DESC`,params);
}

async function spreadsheet(rows, origin) {
  const { default: Excel } = await import('exceljs');
  const book = new Excel.Workbook();
  const sheet = book.addWorksheet('Orders', { views:[{ state:'frozen',xSplit:1,ySplit:5,showGridLines:false }] });
  const columns = ['Order ID','Ordered at (IST)','Delivery name','Mobile number','Team','Name on jersey',
    'Jersey number','Size','ICON','Amount (INR)','Payment screenshot','Payment status'];
  sheet.columns = [26,24,25,22,27,23,21,13,13,19,29,23].map(width => ({width}));
  sheet.mergeCells('A2:L2');
  sheet.getCell('A2').value = 'MPL jersey orders';
  sheet.getCell('A2').font = { name:'Arial', size:15, bold:true, color:{argb:'FF17274C'} };
  [8,30,7,28,29].forEach((h,i) => { sheet.getRow(i+1).height=h; });
  const end = Math.max(6, rows.length+5);
  const verified = rows.filter(o => o.status === 'Verified');
  const summary = ['Orders',{ formula:'COUNTA(A6:A'+end+')', result:rows.length }];
  for (const value of status.options) summary.push(value, {
    formula:'COUNTIF(L6:L'+end+',"'+value+'")', result:rows.filter(o => o.status === value).length
  });
  sheet.getRow(4).values = [...summary,null,null,'Verified amount (INR)',{
    formula:'SUMIF(L6:L'+end+',"Verified",J6:J'+end+')', result:verified.reduce((n,o) => n+o.paise,0)/100
  }];
  // ExcelJS encodes plain strings as shared strings, including =, +, - and @ prefixes.
  const data = rows.map(o => [o.id,new Date(Date.parse(o.ordered_at)+330*60000),o.delivery,o.mobile,o.team,o.printed,
    o.number,o.size,o.icon?'Yes':'No',o.paise/100,{ text:'View receipt',hyperlink:origin+'/admin?receipt='+o.id },o.status]);
  if (data.length) sheet.addTable({ name:'JerseyOrders',ref:'A5',columns:columns.map(name=>({name,filterButton:true})),
    rows:data,style:{ theme:'TableStyleLight1',showRowStripes:true } });
  else { sheet.getRow(5).values = columns; sheet.autoFilter='A5:L5'; }
  for (const row of [4,5]) for (let col=1;col<=12;col++) {
    const cell = sheet.getCell(row,col);
    cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:row===4?'FFF0F3FA':'FF263566'}};
    cell.font = {name:'Arial',bold:true,size:11,color:{argb:row===4?'FF253866':'FFFFFFFF'}};
    cell.alignment = { vertical:'middle',wrapText:true };
  }
  sheet.getCell('L4').numFmt = '#,##0.00';
  for (let r=6;r<=end;r++) {
    sheet.getCell(r,2).numFmt = 'dd mmm yyyy hh:mm';
    for (const c of [4,7]) sheet.getCell(r,c).numFmt='@';
    sheet.getCell(r,10).numFmt='#,##0.00';
    sheet.getCell(r,11).font={underline:true,color:{argb:'FF354BB1'}};
    for (const c of [3,5,6]) sheet.getCell(r,c).alignment={wrapText:true};
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

export function registerOrderRoutes(app, defaultOrigin) {
  if (temporary) {
    const closed = (_req,res) => res.status(503).json({ error:'Orders are closed until persistent storage is connected.' });
    app.get('/api/jersey-payment', (_req,res) => res.set('Cache-Control','no-store').json(null));
    app.get('/api/jersey-payment/qr', (_req,res) => res.sendStatus(404));
    app.put('/api/admin/jersey-payment', adminOnly, closed);
    app.post('/api/jersey-orders', closed);
  }
  const json = express.json({ limit:'7mb' });
  app.get('/api/jersey-payment', (_req,res) => {
    res.set('Cache-Control','no-store');
    const cfg = config();
    res.json(cfg ? { ...cfg, qr:'/api/jersey-payment/qr?v='+cfg.quote } : null);
  });
  app.get('/api/jersey-payment/qr',(req,res) => {
    const cfg = config();
    if (!cfg || cfg.quote !== req.query.v) return res.sendStatus(404);
    res.type('image/webp').send(Buffer.from(cfg.qr,'base64'));
  });
  app.put('/api/admin/jersey-payment',adminOnly,json,handle(async (req,res) => {
    const input = settings.parse(req.body);
    const qr = input.qr ? (await image(input.qr,true)).toString('base64') : config()?.qr;
    if (!qr) fail('Upload the payment QR.');
    run("INSERT OR REPLACE INTO site_settings(key,value) VALUES('jersey_payment',?)",
      [JSON.stringify({ ...input, qr, quote:randomUUID() })]);
    res.sendStatus(204);
  }));
  app.delete('/api/admin/jersey-payment',adminOnly,(_req,res) => {
    run("DELETE FROM site_settings WHERE key='jersey_payment'");
    res.sendStatus(204);
  });
  app.post('/api/jersey-orders', rateLimit({ windowMs:600000, limit:20, legacyHeaders:false,
    message:{ error:'Too many submissions. Please retry later.' } }), json, handle(async (req,res) => {
    const input = order.parse(req.body);
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const proof = await image(input.proof);
    res.set('Cache-Control','no-store').status(201).json(transaction(() => submit(input,fingerprint,proof)));
  }));
  app.get('/api/admin/orders',adminOnly,handle((req,res) => res.json(orders(req.query))));
  app.get('/api/admin/orders.xlsx',adminOnly,handle(async (req,res) => {
    const data = await spreadsheet(orders(req.query),new URL(process.env.PUBLIC_ORIGIN || defaultOrigin).origin);
    res.attachment('MPL-Jersey-Orders.xlsx').send(data);
  }));
  app.get('/api/admin/orders/:id/receipt',adminOnly,(req,res) => {
    const row = one('SELECT proof FROM jersey_orders WHERE id=?',[req.params.id]);
    if (!row) return res.status(404).json({ error:'Order not found.' });
    res.type('image/webp').send(Buffer.from(row.proof));
  });
  app.get('/api/admin/orders/:id/history',adminOnly,(req,res) => res.json(
    all('SELECT * FROM payment_history WHERE order_id=? ORDER BY id DESC',[req.params.id])));
  app.patch('/api/admin/orders/:id',adminOnly,express.json({limit:'4kb'}),handle((req,res) => {
    const { previous, decision, note, reviewer } = z.object({ previous:status,decision:status,
      note:label.max(240),reviewer:label }).parse(req.body);
    transaction(() => {
      if (previous === decision || !run('UPDATE jersey_orders SET status=? WHERE id=? AND status=?',
        [decision,req.params.id,previous]).changes) fail('Check the latest payment status before changing it.',409);
      run('INSERT INTO payment_history(order_id,previous,decision,note,reviewer,decided_at) VALUES(?,?,?,?,?,?)',
        [req.params.id,previous,decision,note,reviewer,new Date().toISOString()]);
    });
    res.sendStatus(204);
  }));
}
