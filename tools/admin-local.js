#!/usr/bin/env node
/**
 * เครื่องมือ Admin แบบรันเฉพาะในเครื่องเจ้าของ (Local-Only Admin CLI)
 * ไม่เปิดผ่านเว็บหรือ URL /admin เด็ดขาด เพื่อความปลอดภัยสูงสุด (ข้อ 66)
 *
 * วิธีใช้งาน: npm run admin
 */
const fs = require('fs');
const { db, DB_PATH } = require('../lib/db');

function printHeader(title) {
  console.log('\n==================================================');
  console.log(`  ${title}`);
  console.log('==================================================');
}

function main() {
  printHeader('คิดถึง (KidTeung) — Local-Only Owner Admin');

  const dbSizeKb = fs.existsSync(DB_PATH)
    ? (fs.statSync(DB_PATH).size / 1024).toFixed(1)
    : '0';

  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const personaCount = db.prepare('SELECT COUNT(*) AS c FROM personas').get().c;
  const messageCount = db.prepare('SELECT COUNT(*) AS c FROM messages').get().c;
  const feedbackCount = db.prepare('SELECT COUNT(*) AS c FROM feedbacks').get().c;
  const reportCount = db.prepare('SELECT COUNT(*) AS c FROM reports').get().c;

  console.log(`ฐานข้อมูล:     ${DB_PATH} (${dbSizeKb} KB)`);
  console.log(`ผู้ใช้ทั้งหมด:   ${userCount} คน`);
  console.log(`ห้องแชททั้งหมด: ${personaCount} ห้อง`);
  console.log(`ข้อความทั้งหมด: ${messageCount} ข้อความ (เข้ารหัส AES-256-GCM)`);
  console.log(`ข้อเสนอแนะ:    ${feedbackCount} รายการ`);
  console.log(`แจ้งรายงาน:    ${reportCount} รายการ`);

  const recentUsers = db
    .prepare('SELECT id, username, nickname, ai_engine, created_at FROM users ORDER BY id DESC LIMIT 10')
    .all();
  if (recentUsers.length) {
    printHeader('ผู้ใช้ล่าสุด (สูงสุด 10 คน)');
    for (const u of recentUsers) {
      console.log(`  #${u.id} | ${u.username} (${u.nickname || '-'}) | Engine: ${u.ai_engine} | สมัครเมื่อ: ${u.created_at}`);
    }
  }

  const feedbacks = db
    .prepare(
      `SELECT f.id, f.message, f.created_at, u.username
       FROM feedbacks f LEFT JOIN users u ON f.user_id = u.id
       ORDER BY f.id DESC LIMIT 10`
    )
    .all();
  if (feedbacks.length) {
    printHeader('ข้อเสนอแนะจากผู้ใช้ (ล่าสุด 10 รายการ)');
    for (const f of feedbacks) {
      console.log(`  #${f.id} [${f.created_at}] (${f.username || 'guest'}): ${f.message}`);
    }
  }

  const reports = db
    .prepare(
      `SELECT r.id, r.reason, r.message_id, r.created_at, u.username
       FROM reports r LEFT JOIN users u ON r.user_id = u.id
       ORDER BY r.id DESC LIMIT 10`
    )
    .all();
  if (reports.length) {
    printHeader('รายการแจ้งปัญหา / ข้อความไม่เหมาะสม (ล่าสุด 10 รายการ)');
    for (const r of reports) {
      console.log(`  #${r.id} [${r.created_at}] โดย ${r.username || 'unknown'} (msg #${r.message_id || '-'}): ${r.reason}`);
    }
  }

  console.log('\nหมายเหตุ: ระบบนี้รันเฉพาะในเครื่องของคุณเท่านั้น ไม่มีหน้า /admin บนเว็บครับ\n');
  db.close();
}

main();
