// server.js — Smart Credit Log (สมุดหนี้ดิจิทัลร้านชุมชน)
// รันด้วย Node.js ล้วนๆ ไม่ต้อง npm install ก่อนก็รันได้ทันที: `node server.js`

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const db = require('./db');
const line = require('./line');
const auth = require('./auth');

// ---------- โหลดค่าใน .env แบบไม่พึ่ง npm package ----------
(function loadEnv(){
  const envPath = path.join(__dirname, '.env');
  if(!fs.existsSync(envPath)) return;
  fs.readFileSync(envPath, 'utf8').split('\n').forEach(ln => {
    const trimmed = ln.trim();
    if(!trimmed || trimmed.startsWith('#')) return;
    const idx = trimmed.indexOf('=');
    if(idx === -1) return;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if(!(key in process.env)) process.env[key] = val;
  });
})();

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
function sendJson(res, status, data){
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req){
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if(raw.length > 2_000_000) req.destroy(); });
    req.on('end', () => {
      if(!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch(e){ reject(e); }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res, pathname){
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  if(!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if(err){
      // SPA-style fallback: เส้นทางที่ไม่รู้จักและไม่มีนามสกุลไฟล์ ให้ตกไปที่ index.html
      if(path.extname(pathname) === ''){
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, d2) => {
          if(e2) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(d2);
        });
        return;
      }
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath);
    const contentType = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

function requireAuth(req, res){
  const cookies = auth.parseCookies(req);
  if(auth.isValidSession(cookies.session)) return true;
  sendJson(res, 401, { error: 'unauthorized' });
  return false;
}

async function requestHandler(req, res) {
  const parsed = url.parse(req.url, true);
  ...
  const pathname = parsed.pathname;
  const method = req.method;

  try {
    // ---------- Auth ----------
    if(pathname === '/api/auth/login' && method === 'POST'){
      const body = await readBody(req);
      if(body.password === auth.getShopPassword()){
        const token = auth.createSession();
        res.setHeader('Set-Cookie', `session=${token}; HttpOnly; Path=/; Max-Age=43200; SameSite=Lax`);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 401, { ok: false, error: 'รหัสผ่านไม่ถูกต้อง' });
    }
    if(pathname === '/api/auth/status' && method === 'GET'){
      const cookies = auth.parseCookies(req);
      return sendJson(res, 200, { loggedIn: auth.isValidSession(cookies.session) });
    }
    if(pathname === '/api/auth/logout' && method === 'POST'){
      res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; Max-Age=0');
      return sendJson(res, 200, { ok: true });
    }

    // ---------- ทุกเส้นทางถัดจากนี้ใน /api ต้องล็อกอินก่อน ----------
    if(pathname.startsWith('/api/')){
      if(!requireAuth(req, res)) return;
    }

    // ---------- Customers ----------
    if(pathname === '/api/customers' && method === 'GET'){
      return sendJson(res, 200, db.listCustomers());
    }
    if(pathname === '/api/customers' && method === 'POST'){
      const body = await readBody(req);
      try {
        const c = db.createCustomer({ name: body.name, phone: body.phone });
        return sendJson(res, 200, c);
      } catch(e){
        return sendJson(res, 400, { error: e.message, code: e.code });
      }
    }
    const settleMatch = pathname.match(/^\/api\/customers\/([^/]+)\/settle$/);
    if(settleMatch && method === 'POST'){
      const c = db.settleCustomer(settleMatch[1]);
      if(!c) return sendJson(res, 404, { error: 'ไม่พบลูกค้า' });
      return sendJson(res, 200, c);
    }
    const lineLinkMatch = pathname.match(/^\/api\/customers\/([^/]+)\/line-link$/);
    if(lineLinkMatch && method === 'POST'){
      const body = await readBody(req);
      const c = db.linkLine(lineLinkMatch[1], body.lineUserId);
      if(!c) return sendJson(res, 404, { error: 'ไม่พบลูกค้า' });
      return sendJson(res, 200, c);
    }

    // ---------- Products / Stock ----------
    if(pathname === '/api/products' && method === 'GET'){
      return sendJson(res, 200, db.state.products);
    }
    const restockMatch = pathname.match(/^\/api\/products\/([^/]+)\/restock$/);
    if(restockMatch && method === 'POST'){
      const body = await readBody(req);
      const p = db.restockProduct(restockMatch[1], body.qty);
      if(!p) return sendJson(res, 404, { error: 'ไม่พบสินค้า' });
      return sendJson(res, 200, p);
    }

    // ---------- Debts (บันทึกหนี้ด้วยเสียง/พิมพ์ → ตัดสต๊อกอัตโนมัติ) ----------
    if(pathname === '/api/debts' && method === 'POST'){
      const body = await readBody(req);
      try {
        const result = db.recordDebt({ customerName: body.customerName, items: body.items || [] });
        return sendJson(res, 200, result);
      } catch(e){
        return sendJson(res, 409, { error: e.message, code: e.code });
      }
    }

    // ---------- PromptPay Dynamic QR ----------
    if(pathname === '/api/promptpay/qr' && method === 'GET'){
      const customerId = parsed.query.customerId;
      const c = db.findCustomer(customerId);
      if(!c) return sendJson(res, 404, { error: 'ไม่พบลูกค้า' });
      const { balance } = db.gradeOf(c);
      const mobile = parsed.query.mobile || db.state.settings.promptpayNumber;
      const payload = db.buildPromptPayPayload(mobile, balance);
      return sendJson(res, 200, { payload, amount: balance });
    }

    // ---------- Report ----------
    if(pathname === '/api/report' && method === 'GET'){
      const rows = db.reportRows();
      const outstanding = rows.filter(r => !r.paid).reduce((s,r)=>s+Number(r.price),0);
      const paid = rows.filter(r => r.paid).reduce((s,r)=>s+Number(r.price),0);
      return sendJson(res, 200, { rows, outstanding, paid, customerCount: db.state.customers.length });
    }
    if(pathname === '/api/report.csv' && method === 'GET'){
      const rows = db.reportRows();
      let csv = 'ลูกค้า,วันที่,รายการ,ราคา,สถานะ\n';
      rows.forEach(r => { csv += `"${r.customer}","${r.date}","${r.desc}",${r.price},"${r.paid ? 'ชำระแล้ว' : 'ค้างชำระ'}"\n`; });
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="report.csv"'
      });
      return res.end('\uFEFF' + csv);
    }

    // ---------- Settings (แผน Free/Premium, เบอร์พร้อมเพย์, ชื่อร้าน) ----------
    if(pathname === '/api/settings' && method === 'GET'){
      const s = { ...db.state.settings };
      if(!s.pdpaConsentUrl) s.pdpaConsentUrl = process.env.PDPA_CONSENT_URL || null;
      return sendJson(res, 200, s);
    }
    if(pathname === '/api/settings' && method === 'POST'){
      const body = await readBody(req);
      const s = db.updateSettings(body);
      return sendJson(res, 200, s);
    }

    // ---------- LINE messaging (ส่งจริงถ้าตั้งค่า token ไว้ ไม่งั้นตอบกลับสถานะจำลอง) ----------
    if(pathname === '/api/line/send' && method === 'POST'){
      const body = await readBody(req);
      const c = db.findCustomer(body.customerId);
      if(!c) return sendJson(res, 404, { error: 'ไม่พบลูกค้า' });
      const result = await line.pushMessage(c.lineUserId, body.message);
      return sendJson(res, 200, { configured: line.isConfigured(), ...result });
    }
    if(pathname === '/api/line/status' && method === 'GET'){
      return sendJson(res, 200, { configured: line.isConfigured() });
    }

    // ---------- Static frontend ----------
    if(method === 'GET' && !pathname.startsWith('/api/')){
      return serveStatic(req, res, pathname);
    }

    sendJson(res, 404, { error: 'not found' });
  } catch(err){
    console.error(err);
    sendJson(res, 500, { error: 'internal error', detail: String(err.message || err) });
  }
}
const server = http.createServer(requestHandler);

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`✅ Smart Credit Log กำลังทำงานที่ http://localhost:${PORT}`);
    console.log(`   รหัสผ่านเข้าระบบ (ตั้งค่าใน .env ด้วย SHOP_PASSWORD): ${auth.getShopPassword()}`);
    if(!line.isConfigured()) console.log('⚠️ ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN — การส่ง LINE จะเป็นโหมดจำลอง');
  });
}

module.exports = requestHandler;
