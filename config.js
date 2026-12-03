// ===== ตั้งค่าระบบ =====
// ใส่ URL และ anon key ของ Supabase (โปรเจกต์เดียวกับแอปอื่นได้ เพราะตารางขึ้นต้นด้วย duty_)
// ถ้าเว้นว่างไว้ ระบบจะทำงานแบบ "โหมดทดลอง" เก็บข้อมูลในเบราว์เซอร์เครื่องนี้เท่านั้น
window.APP_CONFIG = {
  SUPABASE_URL: "https://ilmseajjmcnfukbggybv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_j5dAF3aJAkjQcmXRU6rYUg_EEeXsaKp",
  // รหัสเข้าหน้า กอร.สั่งการ (เว้นว่าง = ไม่ต้องใส่รหัส)
  COMMAND_PIN: "1111",
  // ชื่อหน่วย/ภารกิจ แสดงบนหัวแอป
  MISSION_NAME: "จิตอาสาบรรยาย พื้นที่รับเสด็จฯ 16 ธ.ค.69",
};
