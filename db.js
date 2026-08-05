// db.js — เก็บข้อมูลจริงลงไฟล์ data/store.json (กัน process รีสตาร์ทแล้วข้อมูลหาย)
// เหมาะกับร้านค้าขนาดเล็ก/เดโมสาธิต ถ้าจะสเกลใหญ่ขึ้นค่อยย้ายไป SQLite/Postgres ภายหลังได้
// (โครงสร้างข้อมูลตั้งใจออกแบบให้ใกล้เคียงตารางฐานข้อมูลจริง เพื่อย้ายง่าย)

const fs = require('fs');
const path = require('path');
const os = require('os');

// กำหนด Path ให้ปลอดภัยสำหรับ Vercel
const DATA_DIR = process.env.VERCEL ? path.join(os.tmpdir(), 'data') : path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

// ฟังก์ชันช่วยสร้างโฟลเดอร์อย่างปลอดภัย
function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (e) {
    console.error("Failed to create dir:", e);
  }
}
function seedData(){
  const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0,10); };
  return {
    settings: {
      shopName: 'ร้านป้าแดงชำ',
      plan: 'free',
      promptpayNumber: '0899999999',
      freeCustomerLimit: 20,
      pdpaConsentUrl: null,
      lastBackup: null
    },
    customers: [
      { id: 'c1', name: 'ยายแจ่ม', phone: '081-234-5678', lastPaidDate: daysAgo(3), lineUserId: null },
      { id: 'c2', name: 'ป้าสมศรี', phone: '089-111-2222', lastPaidDate: daysAgo(20), lineUserId: null },
      { id: 'c3', name: 'ลุงบุญมี', phone: '065-555-9999', lastPaidDate: daysAgo(45), lineUserId: null },
      { id: 'c4', name: 'น้องแนน', phone: '', lastPaidDate: daysAgo(1), lineUserId: null }
    ],
    debts: [
      { id: 'd1', customerId: 'c1', date: daysAgo(4), desc: 'น้ำมันพืช (มรกต)', price: 45, paid: false },
      { id: 'd2', customerId: 'c1', date: daysAgo(4), desc: 'น้ำปลา (ทิพรส)', price: 30, paid: false },
      { id: 'd3', customerId: 'c2', date: daysAgo(8), desc: 'ข้าวสาร 5 กก.', price: 180, paid: false },
      { id: 'd4', customerId: 'c2', date: daysAgo(8), desc: 'ไข่ไก่ x2', price: 90, paid: false },
      { id: 'd5', customerId: 'c3', date: daysAgo(20), desc: 'ปุ๋ยเคมี x2', price: 560, paid: false },
      { id: 'd6', customerId: 'c3', date: daysAgo(18), desc: 'ข้าวสาร', price: 300, paid: false }
    ],
    products: [
      { id: 'p1', name: 'น้ำมันพืช', brand: 'มรกต', unit: 'ขวด', stock: 8, lowThreshold: 5 },
      { id: 'p2', name: 'น้ำปลา', brand: 'ทิพรส', unit: 'ขวด', stock: 15, lowThreshold: 5 },
      { id: 'p3', name: 'ข้าวสาร', brand: 'ตราฉัตร', unit: 'ถุง', stock: 3, lowThreshold: 5 },
      { id: 'p4', name: 'ไข่ไก่', brand: 'CP', unit: 'แผง', stock: 20, lowThreshold: 8 },
      { id: 'p5', name: 'น้ำตาล', brand: 'มิตรผล', unit: 'ถุง', stock: 6, lowThreshold: 5 },
      { id: 'p6', name: 'ปุ๋ยเคมี', brand: 'ตราเรือใบ', unit: 'กระสอบ', stock: 2, lowThreshold: 3 }
    ],
    idSeq: 100
  };
}

function load(){
  ensureDataDir();
  if(!fs.existsSync(DATA_FILE)){
    const seed = seedData();
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2));
    return seed;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}
let state = load();

function save(){
function save(){
  ensureDataDir();
  state.settings.lastBackup = new Date().toISOString();
  fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
}
function nextId(prefix){
  state.idSeq += 1;
  return prefix + state.idSeq;
}

function daysSince(dateStr){
  if(!dateStr) return 999;
  const d = new Date(dateStr);
  if(isNaN(d)) return 999;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

// เกณฑ์เครดิต — 🟢 A จ่ายตรงเวลา | 🟡 B เริ่มค้าง >15 วัน | 🔴 C ค้างสะสมเกินเกณฑ์ (ล็อกไม่ให้บันทึกหนี้เพิ่ม)
function gradeOf(customer){
  const items = state.debts.filter(d => d.customerId === customer.id && !d.paid);
  const balance = items.reduce((s, d) => s + Number(d.price), 0);
  const days = items.length ? daysSince(customer.lastPaidDate) : 0;
  let grade = 'A';
  if(days > 30 || balance >= 700) grade = 'C';
  else if(days > 15 || balance >= 400) grade = 'B';
  return { grade, balance, items };
}

function customerWithGrade(c){
  const { grade, balance, items } = gradeOf(c);
  return { ...c, grade, balance, items };
}

function listCustomers(){
  return state.customers.map(customerWithGrade);
}

function findCustomerByName(name){
  return state.customers.find(c => c.name === name) || null;
}

function findCustomer(id){
  return state.customers.find(c => c.id === id) || null;
}

function createCustomer({ name, phone }){
  if(state.settings.plan === 'free' && state.customers.length >= state.settings.freeCustomerLimit){
    const err = new Error(`แผน Free บันทึกลูกค้าได้ไม่เกิน ${state.settings.freeCustomerLimit} ท่าน กรุณาอัปเกรดเป็น Premium`);
    err.code = 'LIMIT_REACHED';
    throw err;
  }
  const c = { id: nextId('c'), name, phone: phone || '', lastPaidDate: new Date().toISOString().slice(0,10), lineUserId: null };
  state.customers.push(c);
  save();
  return c;
}

// ---------- PromptPay QR payload (มาตรฐาน EMVCo จริง) ----------
function crc16(str){
  let crc = 0xFFFF;
  for(let i = 0; i < str.length; i++){
    crc ^= (str.charCodeAt(i) << 8);
    for(let j = 0; j < 8; j++){
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function tlv(tag, value){ return tag + String(value.length).padStart(2, '0') + value; }
function buildPromptPayPayload(mobile, amount){
  const digits = String(mobile).replace(/\D/g, '');
  const target = '0066' + digits.slice(1);
  const aid = tlv('00', 'A000000677010111');
  const mobileField = tlv('01', target);
  const merchantInfo = tlv('29', aid + mobileField);
  let payload = tlv('00', '01') + tlv('01', '12') + merchantInfo + tlv('53', '764');
  if(amount && amount > 0) payload += tlv('54', Number(amount).toFixed(2));
  payload += tlv('58', 'TH') + '6304';
  return payload + crc16(payload);
}

// ---------- บันทึกหนี้ + ตัดสต๊อก ----------
function recordDebt({ customerName, items }){
  let customer = findCustomerByName(customerName);
  if(!customer) customer = createCustomer({ name: customerName });

  const { grade } = gradeOf(customer);
  if(grade === 'C'){
    const err = new Error('ลูกค้ารายนี้อยู่ในเกรด C (ค้างชำระสะสม) ระบบล็อกไม่ให้บันทึกหนี้เพิ่มจนกว่าจะชำระยอดเก่า');
    err.code = 'CREDIT_LOCKED';
    throw err;
  }

  const today = new Date().toISOString().slice(0,10);
  const lowStockAlerts = [];
  const createdDebts = [];

  items.forEach(it => {
    const label = it.brand ? `${it.desc} (${it.brand})` : it.desc;
    const debt = { id: nextId('d'), customerId: customer.id, date: today, desc: label, price: Number(it.price), paid: false };
    state.debts.push(debt);
    createdDebts.push(debt);

    if(it.productId){
      const prod = state.products.find(p => p.id === it.productId);
      if(prod){
        prod.stock = Math.max(0, prod.stock - (Number(it.qty) || 1));
        if(prod.stock <= prod.lowThreshold) lowStockAlerts.push(prod);
      }
    }
  });

  save();
  return { customer: customerWithGrade(customer), debts: createdDebts, lowStockAlerts };
}

function settleCustomer(customerId){
  const customer = findCustomer(customerId);
  if(!customer) return null;
  state.debts.forEach(d => { if(d.customerId === customerId) d.paid = true; });
  customer.lastPaidDate = new Date().toISOString().slice(0,10);
  save();
  return customerWithGrade(customer);
}

function linkLine(customerId, lineUserId){
  const customer = findCustomer(customerId);
  if(!customer) return null;
  customer.lineUserId = lineUserId;
  save();
  return customer;
}

function restockProduct(productId, qty){
  const prod = state.products.find(p => p.id === productId);
  if(!prod) return null;
  prod.stock += Number(qty) || 0;
  save();
  return prod;
}

function reportRows(){
  return state.debts.map(d => {
    const c = state.customers.find(x => x.id === d.customerId);
    return { customer: c ? c.name : d.customerId, date: d.date, desc: d.desc, price: d.price, paid: d.paid };
  });
}

function updateSettings(patch){
  state.settings = { ...state.settings, ...patch };
  save();
  return state.settings;
}

module.exports = {
  get state(){ return state; },
  save,
  listCustomers,
  findCustomer,
  createCustomer,
  gradeOf,
  buildPromptPayPayload,
  recordDebt,
  settleCustomer,
  linkLine,
  restockProduct,
  reportRows,
  updateSettings
};
