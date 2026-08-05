// auth.js — ระบบล็อกอินอย่างง่ายด้วยรหัสผ่านร้านค้าเดียว (เหมาะกับร้านเล็กที่มีคนคุมระบบคนเดียว)
// ถ้าจะให้พนักงานหลายคนล็อกอินแยกบัญชีกัน ค่อยขยายเป็นระบบ user/password รายคนภายหลัง

const crypto = require('crypto');

const sessions = new Map(); // token -> expiry timestamp
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 ชั่วโมง

function getShopPassword(){
  return process.env.SHOP_PASSWORD || 'changeme123';
}

function createSession(){
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function isValidSession(token){
  if(!token) return false;
  const expiry = sessions.get(token);
  if(!expiry) return false;
  if(Date.now() > expiry){ sessions.delete(token); return false; }
  return true;
}

function parseCookies(req){
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if(idx === -1) return;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

module.exports = { getShopPassword, createSession, isValidSession, parseCookies };
