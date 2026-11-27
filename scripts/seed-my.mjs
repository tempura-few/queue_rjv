// seed-my.mjs — เติมข้อมูลภาษาพม่า (detailMy ของแพ็กเกจตรวจสุขภาพ) + คำแปลหมวดหมู่ (categoryEn/My) ผ่าน API
// ใช้หลัง deploy บนเครื่องใหม่ (MySQL/JSON mode ได้หมด — ไม่ต้องแตะ DB ตรง) รันซ้ำได้ (idempotent: ทับค่าเดิมด้วยชุดคำเดียวกัน)
//   วิธีใช้:  BASE=http://127.0.0.1:8124 ADMIN_USER=admin ADMIN_PASSWORD=*** node scripts/seed-my.mjs
//   ค่า default: BASE=http://127.0.0.1:8124, admin/admin — เปลี่ยนตาม .env ของเครื่องจริง
// คำแปล: 12 รายการหลักมาจากไฟล์ "โปรแกรมตรวจสุขภาพ นัดหมาย.xlsx" (ฝ่ายทะเบียนยืนยันแล้ว)
//         ส่วนที่ *ไม่มีในไฟล์* (ECG/HDL/LDL/tumor markers/ultrasound ฯลฯ) เป็นคำแปลเบื้องต้น — staff เมียนมาแก้ในหลังบ้านได้
const BASE = process.env.BASE || "http://127.0.0.1:8124";
const USER = process.env.ADMIN_USER || "admin";
const PASS = process.env.ADMIN_PASSWORD || "admin";

// ---- พจนานุกรม รายการตรวจ (ไทย → พม่า) — 12 ข้อจากไฟล์ + ส่วนเติม ----
const ITEM_MM = {
  "ซักประวัติ": "အကြမ်းဖျင်းစစ်ဆေးခြင်း",
  "ตรวจร่างกายโดยแพทย์": "ရုပ်ပိုင်းဆိုင်ရာ စစ်ဆေးခြင်း",
  "ชั่งน้ำหนัก วัดส่วนสูง วัดความดันโลหิต": "ခန္ဓာကိုယ်၏အခြေခံလက္ခဏာ စစ်ဆေးခြင်း",
  "หาค่าดัชนีมวลกาย": "ကိုယ်အလေးချိန်အရပ်တိုင်းခြင်း",
  "การเอกซเรย์ปอด": "ရင်ဘတ်ဓာတ်မှန်ရိုက်ခြင်း",
  "ตรวจปัสสาวะ": "ဆီးစစ်ဆေးခြင်း",
  "ตรวจความสมบูรณ์เม็ดเลือด": "သွေးအားလုံးစစ်ဆေးခြင်း(သွေးနီဥ၊သွေးဖြူဥ၊သွေးဥမွှား)",
  "การตรวจระดับน้ำตาลในเลือด": "အစားမစားမှီသွေးတွင်းသကြားဓာတ် စစ်ဆေးခြင်း",
  "ไขมันชนิดคอเลสเตอรอล (รวม)": "သွေးတွင်း အဆီဓာတ်စစ်ဆေးခြင်း",
  "ไขมันชนิดไตรกลีเซอไรด์": "အဆီဓာတ် စစ်ဆေးခြင်း",
  "ค่าการทำงานของไต (Creatinine)": "ကျောက်ကပ်စစ်ဆေးခြင်း(ခရီအေတနင်းဓာတ်)",
  "ค่าการทำงานของตับ (SGPT)": "အသည်းစစ်ဆေးခြင်း(အေအယ်လ်တီဓာတ်)",
  // — นอกไฟล์ (แปลเพิ่ม, คงอักษรละตินที่ lab ใช้กันทั่วไป) —
  "ตรวจวิเคราะห์องค์ประกอบร่างกาย": "ခန္ဓာကိုယ်ဖွဲ့စည်းပုံ စစ်ဆေးခြင်း",
  "ตรวจคลื่นไฟฟ้าหัวใจ": "နှလုံးလျှပ်စစ်ဓာတ် (ECG) စစ်ဆေးခြင်း",
  "คอเลสเตอรอล (ชนิดดี)": "သွေးတွင်းအဆီဓာတ် (HDL)",
  "คอเลสเตอรอล (ชนิดไม่ดี)": "သွေးတွင်းအဆီဓာတ် (LDL)",
  "ตรวจกรดยูริกในเลือด": "သွေးတွင်း ယူရစ်အက်ဆစ် စစ်ဆေးခြင်း",
  "ค่าการทำงานของไต (BUN)": "ကျောက်ကပ်စစ်ဆေးခြင်း (BUN)",
  "ค่าการทำงานของตับ (SGOT)": "အသည်းစစ်ဆေးခြင်း (SGOT)",
  "ค่าการทำงานของตับ (ALP)": "အသည်းစစ်ဆေးခြင်း (ALP)",
  "ค่าการทำงานของตับ (Total Protein)": "အသည်းစစ်ဆေးခြင်း (Total Protein)",
  "ค่าการทำงานของตับ (Albumin)": "အသည်းစစ်ဆေးခြင်း (Albumin)",
  "ค่าการทำงานของตับ (Globulin)": "အသည်းစစ်ဆေးခြင်း (Globulin)",
  "ตรวจอัลตร้าซาวด์ช่องท้อง": "ဝမ်းဗိုက် အာလ်ထရာဆောင်း စစ်ဆေးခြင်း",
  "ตรวจแมมโมแกรม": "ရင်သား မမိုဂရမ် စစ်ဆေးခြင်း",
  "ตรวจคัดกรองมะเร็งปากมดลูก (Thin Prep)": "သားအိတ်ခေါင်းကင်ဆာ စစ်ဆေးခြင်း (Thin Prep)",
  "ค่าบ่งชี้มะเร็งต่อมลูกหมาก (PSA)": "ပရိုစတိတ်ကင်ဆာ ညွှန်းကိန်း (PSA)",
  "ค่าบ่งชี้มะเร็งลำไส้ใหญ่ (CEA)": "အူကြီးကင်ဆာ ညွှန်းကိန်း (CEA)",
  "ค่าบ่งชี้มะเร็งตับ (AFP)": "အသည်းကင်ဆာ ညွှန်းကိန်း (AFP)",
};
// ---- บรรทัดกลุ่มเป้าหมาย ----
const TARGET_MM = {
  "อายุ 18-30 ปี · ชาย/หญิง": "အသက် ၁၈-၃၀ နှစ် · အမျိုးသား/အမျိုးသမီး",
  "อายุ 31-40 ปี · ชาย/หญิง": "အသက် ၃၁-၄၀ နှစ် · အမျိုးသား/အမျိုးသမီး",
  "อายุ 40 ปีขึ้นไป · ผู้ชาย": "အသက် ၄၀ နှစ်အထက် · အမျိုးသား",
  "อายุ 40 ปีขึ้นไป · ผู้หญิง": "အသက် ၄၀ နှစ်အထက် · အမျိုးသမီး",
};
// ---- ชื่อบริการ (ป้ายสีฟ้าบนการ์ด/แท็บ) — ไทย → [en, my] ----
const SERVICE_MM = {
  "ตรวจสุขภาพ": ["Health Check-up", "ကျန်းမာရေး စစ်ဆေးမှု"],
  "ทันตกรรม": ["Dental", "သွားကုသမှု"],
  "คลินิกผิวพรรณ": ["Dermatology & Aesthetics", "အရေပြားနှင့် အလှကုန်"],
  "วัคซีน": ["Vaccination", "ကာကွယ်ဆေး"],
  "แพทย์แผนจีน": ["Traditional Chinese Medicine", "တရုတ်ရိုးရာဆေးပညာ"],
};
// ---- ชื่อรายการย่อยที่ยังไม่มี EN/MY (ทันตกรรม·ผิวพรรณ·วัคซีน·การแพทย์แผนจีน) ----
const ITEM_NAME_MM = {
  "ตรวจสุขภาพช่องปาก": ["Oral Check-up", "ပါးစပ်နှင့်သွား စစ်ဆေးခြင်း"],
  "ขูดหินปูน": ["Dental Scaling", "သွားကျောက်တည် ဖယ်ရှားခြင်း"],
  "อุดฟัน": ["Dental Filling", "သွားဖြုတ်ခြင်း"],
  "ฟอกสีฟัน": ["Teeth Whitening", "သွားအဖြူဖွယ် ပြုလုပ်ခြင်း"],
  "ปรึกษาแพทย์ผิวหนัง": ["Dermatology Consultation", "အရေပြားဆရာဝန်နှင့် တိုင်ပင်ခြင်း"],
  "เลเซอร์กำจัดขน": ["Laser Hair Removal", "လေဆာဖြင့် အမွေးဖယ်ရှားခြင်း"],
  "โบท็อกซ์ (เริ่มต้น)": ["Botox (from)", "ဘိုတောက် (စတင်)"],
  "ฟิลเลอร์ (เริ่มต้น)": ["Filler (from)", "ဖီလာ (စတင်)"],
  "ไข้หวัดใหญ่ (ต่อเข็ม)": ["Influenza Vaccine (per dose)", "တုပ်ကွေး ကာကွယ်ဆေး (တစ်ကြိမ်)"],
  "ตับอักเสบบี (ต่อเข็ม)": ["Hepatitis B Vaccine (per dose)", "အသည်းရောင်အသားဝါ B ကာကွယ်ဆေး (တစ်ကြိမ်)"],
  "HPV (ต่อเข็ม)": ["HPV Vaccine (per dose)", "HPV ကာကွယ်ဆေး (တစ်ကြိမ်)"],
  "ปรึกษาแพทย์แผนจีน": ["TCM Consultation", "တရုတ်ရိုးရာဆေး တိုင်ပင်ခြင်း"],
  "ฝังเข็ม": ["Acupuncture", "အပ်စက် ထိုးကုသခြင်း"],
  "นวทราพย์": ["Herbal Compress Massage", "ဆေးဖက်ထုပ် ညှစ်ကုသခြင်း"],
};
// ---- หมวดหมู่ (ไทย → [en, my]) ----
const CAT_MM = {
  "ตรวจสุขภาพ": ["Health Check-up", "ကျန်းမာရေး စစ်ဆေးမှု"],
  "ทันตกรรม": ["Dental", "သွားကုသမှု"],
  "ความงาม": ["Aesthetics", "အလှအပ"],
  "วัคซีน": ["Vaccination", "ကာကွယ်ဆေး"],
  "แพทย์ทางเลือก": ["Alternative Medicine", "အစားထိုးကုသမှု"],
  "บริการภายใน": ["Internal Services", "အတွင်းဝန်ဆောင်မှု"],
};

const api = async (path, opts = {}, token) => {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...(opts.headers || {}) },
  });
  if (!res.ok) throw new Error(path + " → HTTP " + res.status + " " + (await res.text()).slice(0, 200));
  return res.json();
};

const { token } = await api("/api/login", { method: "POST", body: JSON.stringify({ username: USER, password: PASS }) });
const { services, version } = await api("/api/services?view=admin", {}, token); // ชุดเต็ม (ต้องสิทธิ์ admin)

let nCat = 0, nDetail = 0, nSvc = 0, nItem = 0;
const unknown = new Set();
for (const s of services) {
  const cat = (s.category || "").trim();
  if (CAT_MM[cat]) { s.categoryEn = CAT_MM[cat][0]; s.categoryMy = CAT_MM[cat][1]; nCat++; }
  const sv = SERVICE_MM[(s.name || "").trim()];
  if (sv) { s.nameEn = sv[0]; s.nameMy = sv[1]; nSvc++; }
  for (const it of s.items || []) {
    const nm = ITEM_NAME_MM[(it.name || "").trim()];
    if (nm) { it.nameEn = nm[0]; it.nameMy = nm[1]; nItem++; }
  }
  const enLines = String(s.items?.[0]?.detailEn || "").split("\n").map((l) => l.trim());
  for (const it of s.items || []) {
    const lines = String(it.detail || "").split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const my = lines.map((ln) => {
      const m = ln.match(/^(\d+)\.\s*(.+)$/);
      const key = (m ? m[2] : ln).trim();
      const val = TARGET_MM[key] || ITEM_MM[key];
      if (val) return (m ? m[1] + ". " : "") + val;
      unknown.add(key);
      return null; // ไม่รู้จัก → ใช้บรรทัด EN ที่ตำแหน่งเดียวกันแทน (fallback)
    }).map((v, i) => v ?? (enLines[i] || lines[i]));
    it.detailMy = my.join("\n");
    nDetail++;
  }
}

await api("/api/services", { method: "PUT", body: JSON.stringify({ services, version }) }, token); // version: กันบันทึกทับ (API บังคับ)
console.log(`✓ หมวดหมู่ ${nCat} บริการ · ชื่อ+detailMy แพ็กเกจ ${nDetail} · ชื่อบริการ ${nSvc} · ชื่อรายการย่อย ${nItem}`);
if (unknown.size) console.log("⚠ ใช้บรรทัดอังกฤษแทน (ไม่พบในพจนานุกรม):", [...unknown].join(" | "));
