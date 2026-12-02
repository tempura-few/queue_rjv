import { NextResponse } from "next/server";
import core from "@/lib/core.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// รูปบริการ/รายการย่อยเก็บได้ 2 แบบ:
//   1) base64 data-URL (อัปโหลดจากหลังบ้าน) → ตัดออกจาก payload ผู้ป่วย (บวม) ดึงแยกที่ /api/service-image/<id>[?item=]
//   2) path รูปใน public/ (เช่น /pkg-images/x.jpg — รูปโปรโมทจริงที่มากับเว็บ) → คงไว้ใน payload (เล็ก โหลด static ได้)
// เติม hasImage ให้ทุก response เสมอ (หน้าผู้ป่วยใช้ตัดสินใจแสดงรูป)
const isDataImg = (v) => typeof v === "string" && /^data:image\//.test(v);
const isPathImg = (v) => typeof v === "string" && v.startsWith("/") && /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(v);
const hasImg = (v) => isDataImg(v) || isPathImg(v);
export async function GET(request) {
  await core.ensureInit();
  const version = Number(core.db.settings.svcVersion) || 0; // ฝั่งหลังบ้านส่งกลับตอน PUT กันบันทึกทับ
  const strip = (v) => {
    const hasImage = hasImg(v.image);
    if (isDataImg(v.image)) { const { image, ...rest } = v; return { ...rest, hasImage }; } // ตัดเฉพาะ base64 (คง path)
    return { ...v, hasImage };
  };
  const view = request.nextUrl.searchParams.get("view");
  // role ใช้ "authorize การดึงชุดเต็ม" เท่านั้น — NOT ใช้ filter การแสดงผล
  // ?view=admin: ชุดเต็มสำหรับหลังบ้าน (ทุกรวมตัวซ่อน + คง base64 ไว้แก้ไข) — ต้องมีสิทธิ์ services.manage
  if (view === "admin") {
    const user = core.userFromRequest(request);
    if (!user || !core.can(user.role, "services.manage"))
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const list = core.db.services.map((s) => ({
      ...s,
      items: Array.isArray(s.items) ? s.items.map((it) => ({ ...it, hasImage: hasImg(it.image) })) : s.items,
      hasImage: hasImg(s.image),
    }));
    return NextResponse.json({ services: list, version });
  }
  // ?view=staff: ชุดสำหรับเจ้าหน้าที่รับคิว (cs/sale/agency) — ครบทุกบริการรวมปิดจอง/ซ่อนหน้าบ้าน
  // (หน้าเว็บกรอง active เองตอนรับคิว + ต้องเห็นชื่อบริการเก่าเพื่อกรองตาราง) — ล็อกอินแล้วดึงได้ ไม่ต้อง services.manage
  // ตัด base64 (มีไว้แก้ไขในแท็บจัดการบริการของ admin เท่านั้น) คง path รูป + hasImage
  if (view === "staff") {
    const user = core.userFromRequest(request);
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const list = core.db.services.map((s) => ({ ...strip(s), items: Array.isArray(s.items) ? s.items.map(strip) : s.items }));
    return NextResponse.json({ services: list, version });
  }
  // ค่าเริ่มต้น = มุมมองผู้ป่วย (public ไม่ต้องล็อกอิน): กรองบริการปิดจอง (active=false) / ซ่อนหน้าบ้าน (frontHidden) + ตัด base64
  // ไม่ขึ้นกับ role — ใครเรียกก็ได้ชุดเดียวกัน (admin เปิดหน้าบ้านใน browser ที่ล็อกอินค้าง ก็เห็นเท่าที่ผู้ป่วยเห็น)
  const list = core.db.services
    .filter((s) => s.active !== false && !s.frontHidden)
    .map((s) => ({ ...strip(s), items: Array.isArray(s.items) ? s.items.map(strip) : s.items }));
  return NextResponse.json({ services: list, version });
}

export async function PUT(request) {
  await core.ensureInit();
  const user = core.userFromRequest(request);
  if (!user || !core.can(user.role, "services.manage")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  if (!Array.isArray(body.services) || !body.services.length)
    return NextResponse.json({ error: "รายการบริการไม่ถูกต้อง" }, { status: 400 });
  for (const s of body.services) {
    if (!s.id || !String(s.name || "").trim())
      return NextResponse.json({ error: `ข้อมูลบริการ "${s.name || s.id}" ไม่ครบ (ต้องมีชื่อ)` }, { status: 400 });
    const le = lengthError(s); // ตรวจความยาวก่อนเขียน — กัน "Data too long" จาก DB (500) ให้เป็น 400 ที่อ่านรู้เรื่อง
    if (le) return NextResponse.json({ error: `บริการ "${String(s.name || s.id).slice(0, 30)}": ${le}` }, { status: 400 });
    if (s.items != null && !Array.isArray(s.items))
      return NextResponse.json({ error: "รายการย่อยต้องเป็นรายการ (array)" }, { status: 400 }); // ไม่มีรายการย่อย (0 รายการ) ก็ได้ — optional
    // รูปของรายการย่อย (optional): เป็น base64 data-URL หรือ path รูปใน public/ (เช่น /pkg-images/x.jpg)
    if (Array.isArray(s.items) && s.items.some((it) => it.image != null && it.image !== "" && !hasImg(it.image)))
      return NextResponse.json({ error: `รูปของรายการย่อยใน "${s.name}" ไม่ถูกต้อง (ต้องเป็นไฟล์รูป)` }, { status: 400 });
    if (s.bookingMode != null && !["slot", "callback"].includes(s.bookingMode))
      return NextResponse.json({ error: "ประเภทบริการไม่ถูกต้อง (slot = เลือกวัน–เวลา / callback = ไม่มีเวลานัด)" }, { status: 400 });
    if (s.frontHidden != null && typeof s.frontHidden !== "boolean")
      return NextResponse.json({ error: "ค่าซ่อนหน้าบ้านไม่ถูกต้อง (ต้องเป็น true/false)" }, { status: 400 });
    if (s.slots && (!Array.isArray(s.slots) || !s.slots.length || s.slots.some((t) => !/^\d{2}:\d{2}$/.test(t))))
      return NextResponse.json({ error: "รูปแบบช่วงเวลาของบริการไม่ถูกต้อง" }, { status: 400 });
    // เวลารายวัน (optional): { "1": ["08:00", ...], ... } คีย์ 0–6 ตาม getDay() — วันที่เว้นไว้/รายการว่าง = ไม่ให้บริการวันนั้น
    if (s.slotsByDay != null) {
      const okByDay = s.slotsByDay && typeof s.slotsByDay === "object" && !Array.isArray(s.slotsByDay) &&
        Object.keys(s.slotsByDay).every((k) => /^[0-6]$/.test(k)) &&
        Object.values(s.slotsByDay).every((arr) => Array.isArray(arr) && arr.every((t) => /^\d{2}:\d{2}$/.test(t)));
      if (!okByDay) return NextResponse.json({ error: "รูปแบบเวลารายวันไม่ถูกต้อง (คีย์ 0–6 ค่าเป็นรายการเวลา HH:MM)" }, { status: 400 });
      const anyOpen = Object.values(s.slotsByDay).some((arr) => arr.length);
      if (!anyOpen) return NextResponse.json({ error: "ต้องตั้งเวลาอย่างน้อย 1 วัน (รายวัน)" }, { status: 400 });
    }
    if (s.capacity != null && (!(Number(s.capacity) >= 1) || Number(s.capacity) > 99))
      return NextResponse.json({ error: "ความจุต่อช่วงเวลาต้องเป็น 1–99" }, { status: 400 });
    // วันให้บริการ (optional): รับ 0–6 ตาม getDay() — ไม่ส่งมา = เปิดทุกวัน
    if (s.days != null) {
      const okDays = Array.isArray(s.days) && s.days.length >= 1 && s.days.length <= 7 &&
        s.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && new Set(s.days).size === s.days.length;
      if (!okDays) return NextResponse.json({ error: "วันให้บริการไม่ถูกต้อง (เลือกวัน อา–ส อย่างน้อย 1 วัน)" }, { status: 400 });
    }
    // รูปบริการ (optional): เป็น base64 data-URL หรือ path รูปใน public/ (อย่างอื่นไม่รับ กันข้อมูลแปลก/XSS)
    if (s.image != null && s.image !== "" && !hasImg(s.image))
      return NextResponse.json({ error: "รูปบริการไม่ถูกต้อง (ต้องเป็นไฟล์รูป)" }, { status: 400 });
    if (s.category != null && typeof s.category !== "string")
      return NextResponse.json({ error: "หมวดหมู่ต้องเป็นข้อความ" }, { status: 400 });
  }
  // ---------- กันบันทึกทับ (optimistic concurrency) ----------
  // PUT ส่งทับทั้งชุด: แท็บเก่าที่ค้างไว้ (หรืออีกคน) กดบันทึก = ทับงานที่คนอื่นแก้ไปก่อน
  // ทุกคำขอต้องอ้าง version ที่โหลดมา — ไม่ตรง/ไม่ส่ง = ปฏิเสธ (409) ให้ refresh ก่อน
  const cur = Number(core.db.settings.svcVersion) || 0;
  if (!Number.isInteger(body.version) || body.version !== cur)
    return NextResponse.json({ error: "ข้อมูลบริการถูกแก้ไขโดยผู้อื่นหรือแท็บอื่นก่อนหน้า — ระบบไม่บันทึกทับ กรุณาปิดหน้าต่างนี้แล้วเปิดใหม่ (หรือกดบันทึกอีกครั้งหลังระบบโหลดข้อมูลล่าสุด) เพื่อตรวจทานก่อนบันทึก", version: cur }, { status: 409 });
  const summary = diffServices(core.db.services, body.services); // diff ก่อนทับของเดิม — log ต้องบอกว่า "แก้อะไร จากอะไร เป็นอะไร"
  core.db.settings.svcVersion = cur + 1; // จองเวอร์ชันทันที (sync ไม่มี await คั่น) — กันสองคำขอผ่านด่านตรวจพร้อมกัน
  await core.store.saveSettings(); // persist เวอร์ชันก่อน (ก้อนเล็ก เชื่อถือได้) — แยกจาก tx ของบริการ
  const prev = core.db.services;
  core.db.services = body.services;
  try {
    await core.store.replaceServices(); // atomic (tx): ล้มเหลว → DB rollback ทั้งก้อน
  } catch (e) {
    core.db.services = prev; // คืน memory ให้ตรงกับ DB ที่ rollback แล้ว — GET ต้องไม่โชว์ข้อมูลที่ไม่ได้ persist
    throw e;
  }
  await core.audit(user, "services_update", summary + ` (ip ${core.ipOf(request)})`);
  return NextResponse.json({ services: core.db.services, version: cur + 1 });
}

// ---------- ตรวจความยาวฟิลด์ (กัน "Data too long") ----------
// เพดานตรงคอลัมน์ DB หลังขยาย: name/category 255 ตัวอักษร · icon 16 · desc เป็น TEXT (ตรวจเป็นไบต์เผื่อ packet)
const LEN_LIMITS = { name: 255, nameEn: 255, nameMy: 255, category: 255, categoryEn: 255, categoryMy: 255, icon: 16 };
const LEN_LABELS = { name: "ชื่อบริการ", nameEn: "ชื่อบริการ (EN)", nameMy: "ชื่อบริการ (MY)", category: "หมวดหมู่", categoryEn: "หมวดหมู่ (EN)", categoryMy: "หมวดหมู่ (MY)", icon: "ไอคอน" };
const DESC_MAX_BYTES = 60000; // TEXT จุ 65535 ไบต์ — เผื่อเหลือ
function lengthError(s) {
  for (const [k, max] of Object.entries(LEN_LIMITS)) {
    const v = s[k];
    if (typeof v === "string" && v.length > max)
      return `${LEN_LABELS[k]}ยาวเกิน ${max} ตัวอักษร (ปัจจุบัน ${v.length}) — กรุณาตัดให้สั้นลง`;
  }
  for (const [k, lab] of [["desc", "คำอธิบาย"], ["descEn", "คำอธิบาย (EN)"], ["descMy", "คำอธิบาย (MY)"]]) {
    const v = s[k];
    if (typeof v === "string" && Buffer.byteLength(v, "utf8") > DESC_MAX_BYTES)
      return `${lab}ยาวเกินไป (${Buffer.byteLength(v, "utf8")} ไบต์, สูงสุด ${DESC_MAX_BYTES}) — กรุณาตัดให้สั้นลง`;
  }
  return null;
}

// ---------- diff สำหรับ audit log ----------
// บันทึก "สิ่งที่เปลี่ยน" รายฟิลด์ต่อบริการ — เอาไว้ไล่ย้อนว่าใครทับข้อมูลอะไรตอนไหน
// (PUT ส่งทับทั้งชุด: แท็บเก่าที่ค้างไว้กดบันทึก = ทับงานคนอื่น — ไม่มี diff จะหาต้นเหตุไม่เจอเลย)
// รูปเก็บเป็น base64 ก้อนใหญ่ → จดแค่ว่า "เปลี่ยนรูป" ไม่จดเนื้อรูป
const clip = (s, n = 30) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : (t || "(ว่าง)"); };
const imgDesc = (v) => (!v ? "ไม่มี" : isDataImg(v) ? "รูปอัปโหลด" : String(v));
const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// audit.detail เป็น VARBINARY(2048) และถูกเข้ารหัส (base64 ขยาย ~4/3 + ส่วนหัว) — ตัดตามไบต์เผื่อเหลือ
const clipBytes = (s, max = 1100) => {
  if (Buffer.byteLength(s, "utf8") <= max) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (Buffer.byteLength(s.slice(0, mid), "utf8") <= max) lo = mid; else hi = mid - 1; }
  return s.slice(0, lo) + "…";
};

function diffOne(o, n) {
  const c = [];
  const txt = (label, a, b) => { if (String(a ?? "") !== String(b ?? "")) c.push(`${label} "${clip(a)}"→"${clip(b)}"`); };
  txt("ชื่อ", o.name, n.name);
  txt("รายละเอียด", o.desc, n.desc);
  txt("ชื่อ EN", o.nameEn, n.nameEn);
  txt("รายละเอียด EN", o.descEn, n.descEn);
  txt("ชื่อ MY", o.nameMy, n.nameMy);
  txt("รายละเอียด MY", o.descMy, n.descMy);
  txt("หมวดหมู่", o.category, n.category);
  if ((o.capacity || 4) !== (n.capacity || 4)) c.push(`ความจุ ${o.capacity || 4}→${n.capacity || 4}`);
  if ((o.bookingMode || "slot") !== (n.bookingMode || "slot")) c.push(`ประเภท ${o.bookingMode || "slot"}→${n.bookingMode || "slot"}`);
  if ((o.active !== false) !== (n.active !== false)) c.push(n.active === false ? "ปิดรับจอง" : "เปิดรับจอง");
  if (!!o.frontHidden !== !!n.frontHidden) c.push(n.frontHidden ? "ซ่อนหน้าบ้าน" : "โชว์หน้าบ้าน");
  if (String(o.image || "") !== String(n.image || ""))
    c.push(isDataImg(o.image) && isDataImg(n.image) ? "เปลี่ยนรูปบริการ" : `รูปบริการ ${imgDesc(o.image)}→${imgDesc(n.image)}`);
  if (!sameJson(o.slots, n.slots) || !sameJson(o.slotsByDay, n.slotsByDay) || !sameJson(o.days, n.days)) c.push("เปลี่ยนวัน/เวลาให้บริการ");
  // รายการย่อย — จับคู่ด้วย id (หน้าหลังบ้านคง id เดิมของแถวที่ไม่ได้เพิ่ม)
  const oi = Array.isArray(o.items) ? o.items : [], ni = Array.isArray(n.items) ? n.items : [];
  const om = new Map(oi.map((x) => [x.id, x]));
  for (const it of ni) {
    const p = om.get(it.id);
    if (!p) { c.push(`+รายการใหม่ "${clip(it.name)}"`); continue; }
    if (String(p.name || "") !== String(it.name || "")) c.push(`รายการ "${clip(p.name)}"→"${clip(it.name)}"`);
    if ((p.price || 0) !== (it.price || 0)) c.push(`"${clip(it.name, 15)}" ราคา ${p.price || 0}→${it.price || 0}`);
    if (String(p.image || "") !== String(it.image || "")) c.push(`"${clip(it.name, 15)}" เปลี่ยนรูป`);
    if (["detail", "detailEn", "detailMy", "prep", "prepEn", "prepMy"].some((k) => String(p[k] ?? "") !== String(it[k] ?? "")))
      c.push(`"${clip(it.name, 15)}" เปลี่ยนรายละเอียด/เตรียมตัว`);
  }
  const nset = new Set(ni.map((x) => x.id));
  for (const p of oi) if (!nset.has(p.id)) c.push(`−ลบรายการ "${clip(p.name)}"`);
  return c;
}

function diffServices(oldList, newList) {
  const parts = [];
  const om = new Map(oldList.map((s) => [s.id, s]));
  for (const n of newList) {
    const o = om.get(n.id);
    if (!o) { parts.push(`+เพิ่มบริการใหม่ "${clip(n.name)}"`); continue; }
    const c = diffOne(o, n);
    if (c.length) parts.push(`[${clip(o.name, 20)}] ${c.join(", ")}`);
  }
  for (const o of oldList) if (!newList.some((n) => n.id === o.id)) parts.push(`−ลบบริการ "${clip(o.name)}"`);
  return clipBytes(parts.join(" · ")) || "บันทึกโดยไม่มีการเปลี่ยนแปลง";
}
