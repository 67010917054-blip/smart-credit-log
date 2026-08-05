// line.js — ส่งข้อความจริงผ่าน LINE Messaging API (Push Message)
// ต้องมี LINE Official Account + Channel Access Token ก่อนถึงจะส่งได้จริง
// สมัคร/สร้าง Channel ได้ที่ https://developers.line.biz/console/
// เมื่อได้ Channel Access Token แล้ว ใส่ในไฟล์ .env เป็น LINE_CHANNEL_ACCESS_TOKEN=xxxxx

const https = require('https');

function isConfigured(){
  return Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN);
}

function pushMessage(lineUserId, text){
  return new Promise((resolve, reject) => {
    if(!isConfigured()){
      // ยังไม่ได้ตั้งค่า token จริง — ส่งกลับสถานะ "จำลอง" แทนการยิง API จริง
      resolve({ simulated: true, reason: 'LINE_CHANNEL_ACCESS_TOKEN ยังไม่ได้ตั้งค่าใน .env' });
      return;
    }
    if(!lineUserId){
      resolve({ simulated: true, reason: 'ลูกค้ารายนี้ยังไม่ได้เชื่อมบัญชี LINE (ไม่มี lineUserId)' });
      return;
    }

    const payload = JSON.stringify({
      to: lineUserId,
      messages: [{ type: 'text', text }]
    });

    const req = https.request({
      hostname: 'api.line.me',
      path: '/v2/bot/message/push',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'Authorization': `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if(res.statusCode >= 200 && res.statusCode < 300){
          resolve({ simulated: false, ok: true });
        } else {
          resolve({ simulated: false, ok: false, status: res.statusCode, body });
        }
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

module.exports = { pushMessage, isConfigured };
