// การตั้งค่าหน้าเว็บ (แก้ครั้งเดียวตอนติดตั้ง)
// หมายเหตุ: บริการ / ราคา / ช่วงเวลา แก้ได้จากหลังบ้าน ไม่ต้องแตะไฟล์นี้
export const CONFIG = {
  hospitalName: "โรงพยาบาลราชเวช เชียงใหม่",
  hospitalShortName: "RV",
  tagline: "จองคิวล่วงหน้าออนไลน์ สะดวก ไม่ต้องรอ",
  phone: "052 011 999", // เบอร์จริงของ รพ.ราชเวช เชียงใหม่
  lineId: "@rajavej.cm",
  lineUrl: "https://line.me/R/ti/p/%40rajavej.cm",
  contactHeading: "ติดต่อสอบถามเพิ่มเติม",
  company: "ดำเนินการภายใต้การบริหารของ บริษัท ศิริเวช เมดิคอล จำกัด",
  address: "316/1 ถ.เชียงใหม่-ลำพูน ต.วัดเกต อ.เมือง จ.เชียงใหม่ 50000",
  website: "https://rajavejchiangmai.com",
  daysAhead: 14,

  // ข้อความอังกฤษสำหรับหน้าเว็บผู้ป่วย (โหมด EN) — ชื่อบริการ/รายการย่อยเป็นข้อมูลในฐานข้อมูล จึงแสดงตามที่กรอกไว้
  en: {
    hospitalName: "Rajavej Chiang Mai Hospital",
    tagline: "Book your appointment online — quick and easy",
    company: "Operated by Siriwej Medical Co., Ltd.",
    address: "316/1 Chiang Mai–Lamphun Rd., Wat Ket, Mueang, Chiang Mai 50000",
    staffPage: "Staff Login",
    privacy: "Privacy Policy",
    cookies: "Cookie Policy",
    tel: "Tel.",
    contactHeading: "For more information",
  },

  // ข้อความภาษาพม่าสำหรับหน้าเว็บผู้ป่วย (โหมด MY) — เนื้อหาบริการ/รายการกรอกได้ที่หลังบ้าน (nameMy ฯลฯ); เว้นว่าง = ตกกลับอังกฤษ→ไทย
  my: {
    hospitalName: "ရာဇေဝတ် ချင်းမိုင်းဆေးရုံ",
    tagline: "အွန်လိုင်းဖြင့် ကြိုတင်အချိန်ယူနိုင် — လွယ်ကူ၍ စောင့်စရာမလို",
    company: "Siriwej Medical Co., Ltd. မှ စီမံခန့်ခွဲသည်",
    address: "၃၁၆/၁ ချင်းမိုင်း–လမ်ပွန်းလမ်း၊ ဝပ်ကက်၊ ချင်းမိုင်းမြို့နယ်၊ ချင်းမိုင်း ၅၀၀၀၀",
    staffPage: "ဆေးရုံဝန်ထမ်း ဝင်ရောက်ရန်",
    privacy: "ကိုယ်ရေးအချက်အလက် လုံခြုံမှု မူဝါဒ",
    cookies: "ကွတ်ကီး မူဝါဒ",
    tel: "ဖုန်း",
    contactHeading: "ထပ်မံမေးမြန်းရန်",
  },

  channels: {
    online: { label: "Website", cls: "ch-online", icon: "🌐" },
    walkin: { label: "Online", cls: "ch-walkin", icon: "🚶" },
    agency: { label: "ตัวแทน", cls: "ch-agency", icon: "🤝" },
    callback: { label: "รอนัดหมาย", cls: "ch-callback", icon: "📞" },
  },

  // ใช้เป็น "ค่า seed ครั้งแรก" เท่านั้น — พอเปิดหน้า "ตัวแทน" ในหลังบ้าน ระบบจะย้ายรายชื่อพวกนี้
  // (รวมโค้ดที่พบจริงในคิว) เข้าตาราง agencies ในฐานข้อมูล แล้วจัดการเพิ่ม/แก้/ลบจากหลังบ้านแทน
  agencyCodes: [
    { code: "AG-001", name: "ตัวแทนประกันสุขภาพดี" },
    { code: "AG-002", name: "บริษัท ตรวจสุขภาพพลัส จำกัด" },
    { code: "AG-003", name: "ทีมตลาดต่างชาติ" },
  ],
};
