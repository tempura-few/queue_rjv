"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader.js";
import SiteFooter from "@/components/SiteFooter.js";
import ThDatePicker from "@/components/ThDatePicker.js";
import { api, toISO, phoneOk, emailOk, useEmbed, svcDays, fmtDays } from "@/lib/client.js";
import { CONFIG } from "@/lib/config.js";
import { useLang, fmtFull, tErr, pickSvc } from "@/lib/i18n.js";
import { IconLock, IconWarn, IconPhone, IconMail, SvcIcon, ZoomIcon } from "@/components/Icon.js";

// ---------- จัดรูปแบบ "รายละเอียดแพ็กเกจ" (ลิสต์รายการตรวจตามเว็บโรงพยาบาล) ----------
// โครงสร้างข้อความ: บรรทัดแรก = กลุ่มเป้าหมาย · ที่เหลือ = รายการเรียงเลข "1. …"
// ส่วน "การเตรียมตัวก่อนตรวจ" เป็นฟิลด์แยก (prep) ตั้งค่ารายแพ็กเกจจากหลังบ้าน
function parseDetail(detail) {
  const lines = String(detail || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const items = lines.filter((l) => /^\d+[.)]\s/.test(l)).map((l) => l.replace(/^\d+[.)]\s*/, ""));
  if (!items.length) return { text: lines.join("\n") };
  return {
    target: !/^\d+[.)]\s/.test(lines[0]) ? lines[0] : null,
    items,
  };
}

// บนการ์ด/กล่องสรุป: เป้าหมาย + ลิสต์ ✓ 5 ข้อแรก + "+ อีก N รายการ" (ดูครบใน lightbox)
function DetailPreview({ detail, moreLabel }) {
  const d = parseDetail(detail);
  if (d.text) return <p className="pkg-detail">{d.text}</p>;
  const shown = d.items.slice(0, 5);
  return (
    <div className="pkg-detail-list">
      {d.target && <p className="pdl-target">{d.target}</p>}
      <ul className="pdl-items">
        {shown.map((it) => <li key={it}><span className="pdl-check">✓</span><span>{it}</span></li>)}
      </ul>
      {d.items.length > shown.length && <p className="pdl-more">{moreLabel(d.items.length - shown.length)}</p>}
    </div>
  );
}

// ใน lightbox: ลิสต์ครบทุกข้อสูงตามรูป + กล่องเตือนการเตรียมตัวก่อนตรวจ (ถ้าแพ็กเกจนั้นตั้งไว้)
function DetailFull({ detail, prep, prepTitle }) {
  const d = parseDetail(detail);
  if (d.text) return <p className="pkg-detail">{d.text}</p>;
  return (
    <div className="lb-detail">
      {d.target && <p className="pdl-target">{d.target}</p>}
      <ul className="pdl-items lb-grid">
        {d.items.map((it) => <li key={it}><span className="pdl-check">✓</span><span>{it}</span></li>)}
      </ul>
      {prep && <div className="pdl-prep"><b>{prepTitle}: </b>{prep}</div>}
    </div>
  );
}

// ในกล่อง "แพ็กเกจที่เลือก" (ขั้น 2-3): ย่อไว้ กด "รายละเอียดการตรวจ" ค่อยกางลิสต์ครบทุกข้อ + กล่องเตือนเตรียมตัว
function DetailFlow({ detail, prep, prepTitle, openLabel, closeLabel }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pkg-detail-coll">
      <button type="button" className="pkg-detail-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{open ? closeLabel : openLabel}</span>
        <span className="pdt-chev">{open ? "▾" : "▸"}</span>
      </button>
      {open && <DetailFlowBody detail={detail} prep={prep} prepTitle={prepTitle} />}
    </div>
  );
}

function DetailFlowBody({ detail, prep, prepTitle }) {
  const d = parseDetail(detail);
  if (d.text) return <p className="pkg-detail">{d.text}</p>;
  return (
    <div className="pkg-detail-list">
      {d.target && <p className="pdl-target">{d.target}</p>}
      <ul className="pdl-items pdl-flow">
        {d.items.map((it) => <li key={it}><span className="pdl-check">✓</span><span>{it}</span></li>)}
      </ul>
      {prep && <div className="pdl-prep"><b>{prepTitle}: </b>{prep}</div>}
    </div>
  );
}

// ข้อความหน้าจอง 3 ภาษา — สลับได้จากปุ่มบนหัวเว็บ (จำค่าไว้ในเครื่องของผู้ใช้)
const T = {
  th: {
    title: "จองคิว — " + CONFIG.hospitalName,
    stepsSlot: ["เลือกบริการ", "เลือกวัน–เวลา", "ข้อมูลผู้จอง"],
    stepsCallback: ["เลือกบริการ", "ข้อมูลผู้ขอ (รอ รพ. ติดต่อกลับ)"],
    h1Callback: "ขอให้โรงพยาบาลติดต่อกลับ", h1Slot: "บริการจองคิว/นัดหมาย",
    subCallback: "เลือกบริการ กรอกข้อมูลติดต่อ แล้วรอเจ้าหน้าที่โทรกลับนัดวัน–เวลาให้",
    subSlot: "นัดหมายผ่านระบบออนไลน์ใน 3 ขั้นตอน โดยใช้เวลาไม่ถึง 1 นาที",
    s1h2: "เลือกบริการที่ต้องการ", s1hint: "กดการ์ดเพื่อดูรายละเอียด · กดปุ่ม \"เลือก\" เพื่อจองคิว", itemLabel: "รายการ",
    catAll: "ทั้งหมด", pkgCount: (n) => `รวม ${n} รายการ`, zoomHint: "ดูรูปใหญ่", select: "เลือก",
    moreItems: (n) => `+ อีก ${n} รายการ (กดดูรูปใหญ่)`, prepTitle: "การเตรียมตัวก่อนตรวจ", detailOpen: "ดูรายละเอียดการตรวจ", detailClose: "ซ่อนรายละเอียดการตรวจ",
    s2h2: "เลือกวันและเวลานัดหมาย", s2hint: "โปรดเลือกวันที่สะดวก จากนั้นเลือกช่วงเวลาที่เปิดให้จอง", dateLabel: "เลือกวันที่นัดหมาย", selPkg: "แพ็กเกจที่เลือก",
    datePicked: "วันที่เลือก: ",
    openDaysHint: (d) => <>📅 บริการนี้เปิดให้บริการเฉพาะวัน <b>{d}</b> — วันอื่นจะเลือกในปฏิทินไม่ได้</>,
    slotPrompt: "โปรดเลือกวันที่นัดหมาย ระบบจะแสดงช่วงเวลาที่เปิดให้จองในวันดังกล่าว",
    full: "เต็ม", left: (n) => "เหลือ " + n + " ที่", summary: (svc, date, time) => `สรุป: ${svc} · ${date} เวลา ${time} น.`,
    errRange: (n) => "เลือกวันที่ในช่วงที่เปิดให้จองเท่านั้น (วันนี้ – อีก " + n + " วัน)",
    errDays: (d) => "บริการนี้เปิดให้จองเฉพาะวัน " + d + " เท่านั้น",
    s3h2Callback: "ข้อมูลผู้ขอให้ติดต่อกลับ", s3h2: "ข้อมูลผู้จอง",
    s3hintCallback: "โรงพยาบาลจะโทรกลับเพื่อนัดวัน–เวลาให้ในช่วงที่สะดวก",
    s3hint: "ข้อมูลจะใช้เพื่อยืนยันตัวตนที่เคาน์เตอร์ลงทะเบียนเท่านั้น",
    fName: "ชื่อ–นามสกุล / ชื่อรอง (ชาวต่างชาติใส่ชื่อตามหนังสือเดินทาง)", fNamePh: "เช่น สมหญิง ใจดี หรือ Aye Chan", fNameErr: "กรุณากรอกชื่อ",
    fContact: "ช่องทางการติดต่อ", fContactPh: "0812345678 / +959… หรือ name@email.com",
    fContactErr: "กรุณากรอกเบอร์โทรหรืออีเมลให้ถูกต้อง เช่น 0812345678, +959… หรือ name@email.com",
    fContactHint: "โปรดระบุหมายเลขโทรศัพท์หรืออีเมลที่สามารถติดต่อได้ เพื่อให้โรงพยาบาลติดต่อกลับและยืนยันการนัดหมาย",
    fNote: "รายละเอียดเพิ่มเติม (ถ้ามี)", fNotePh: "เช่น ต้องการล่ามภาษาพม่า",
    fNoteHint: "ระบุข้อมูลเพิ่มเติมเกี่ยวกับการนัดหมาย",
    consent: <>ข้าพเจ้ายินยอมให้ทางโรงพยาบาลเก็บและใช้ข้อมูลข้างต้น เพื่อการจัดคิวรับบริการและการติดต่อยืนยันนัดเท่านั้น ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล (PDPA){" "}</>,
    readMore: "อ่านต่อ", consentErr: "โปรดทำเครื่องหมายในช่องแสดงความยินยอมก่อนส่งคำขอนัดหมาย",
    back: "← ย้อนกลับ", next: "ถัดไป", busy: "กำลังบันทึก…", confirm: "ยืนยันการจอง ✓", sendCb: "ส่งคำขอ ✓",
    pdpaTitle: "การคุ้มครองข้อมูลส่วนบุคคล (PDPA)", pdpaSub: "รายละเอียดการเก็บและใช้ข้อมูลของท่านในระบบจองคิวนี้", pdpaClose: "เข้าใจแล้ว ปิดหน้าต่าง",
    pdpa: [
      ["1. ผู้ควบคุมข้อมูล: ", null],
      ["2. ข้อมูลที่เก็บ: ", "ชื่อ–นามสกุล เบอร์โทรศัพท์ อีเมล (ถ้ากรอก) บริการและวัน–เวลาที่เลือก และหมายเหตุที่ท่านแจ้ง"],
      ["3. วัตถุประสงค์: ", "เพื่อการจัดคิวการรับบริการและการติดต่อยืนยันนัดเท่านั้น"],
      ["4. ระยะเวลาเก็บรักษา: ", "เท่าที่จำเป็นเพื่อวัตถุประสงค์ข้างต้น"],
      ["5. การเปิดเผยข้อมูล: ", "เข้าถึงได้เฉพาะเจ้าหน้าที่ที่เกี่ยวข้องกับการจัดคิวเท่านั้น และจะไม่เปิดเผยแก่บุคคลภายนอก เว้นแต่ตามที่กฎหมายกำหนด"],
      ["6. สิทธิของท่าน: ", `ท่านมีสิทธิขอดูหรือขอสำเนาข้อมูล ขอให้แก้ไข ขอให้ลบ และเพิกถอนความยินยอมได้ โดยติดต่อที่เคาน์เตอร์บริการของโรงพยาบาล หรือโทร ${CONFIG.phone} — หากไม่ให้ความยินยอม ระบบจะไม่สามารถจัดคิวการรับบริการให้ท่านได้`],
    ],
  },
  en: {
    title: "Booking — " + CONFIG.en.hospitalName,
    stepsSlot: ["Choose service", "Date & time", "Your details"],
    stepsCallback: ["Choose service", "Your details (awaiting call back)"],
    h1Callback: "Request a call back", h1Slot: "Book an appointment",
    subCallback: "Choose a service and leave your contact details — our staff will call you back to arrange a date and time",
    subSlot: "Book online in 3 steps in under a minute",
    s1h2: "Choose a service", s1hint: "Tap a card to view details · press \"Select\" to book", itemLabel: "Item",
    catAll: "All", pkgCount: (n) => `${n} items included`, zoomHint: "View larger", select: "Select",
    moreItems: (n) => `+ ${n} more items (tap to view)`, prepTitle: "Preparation", detailOpen: "View check details", detailClose: "Hide check details",
    s2h2: "Choose an appointment date and time", s2hint: "Choose a convenient date, then select an available time", dateLabel: "Appointment date", selPkg: "Selected package",
    datePicked: "Selected: ",
    openDaysHint: (d) => <>📅 This service is available only on <b>{d}</b> — other days are disabled in the calendar</>,
    slotPrompt: "Select an appointment date to see the times available on that day",
    full: "Full", left: (n) => n + " left", summary: (svc, date, time) => `Summary: ${svc} · ${date} at ${time}`,
    errRange: (n) => "Please pick a date within the booking window (today – " + n + " days ahead)",
    errDays: (d) => "This service accepts bookings on " + d + " only",
    s3h2Callback: "Contact details", s3h2: "Your details",
    s3hintCallback: "The hospital will call you back to arrange a date and time that suits you",
    s3hint: "Your details are used only to identify you at the registration counter",
    fName: "Full name / nickname (foreigners: name as in passport)", fNamePh: "e.g. Somchai Jaidee or Aye Chan", fNameErr: "Please enter your name",
    fContact: "Contact", fContactPh: "0812345678 / +959… or name@email.com",
    fContactErr: "Please enter a valid phone number or email, e.g. 0812345678, +959… or name@email.com",
    fContactHint: "Enter a phone number or email address where the hospital can reach you to confirm your appointment",
    fNote: "Additional details (optional)", fNotePh: "e.g. need a Burmese interpreter",
    fNoteHint: "Share any additional information about your appointment",
    consent: <>I consent to the hospital collecting and using the information above solely for queue management and appointment confirmation, in accordance with the Personal Data Protection Act (PDPA).{" "}</>,
    readMore: "Read more", consentErr: "Please tick the consent box before submitting your appointment request",
    back: "← Back", next: "Next", busy: "Saving…", confirm: "Confirm booking ✓", sendCb: "Send request ✓",
    pdpaTitle: "Personal Data Protection (PDPA)", pdpaSub: "How your data is collected and used in this booking system", pdpaClose: "I understand — close",
    pdpa: [
      ["1. Data controller: ", null],
      ["2. Data collected: ", "full name, phone number, email (if provided), chosen service, date and time, and any note you provide"],
      ["3. Purpose: ", "queue management and appointment confirmation only"],
      ["4. Retention: ", "as long as necessary for the purposes above"],
      ["5. Disclosure: ", "accessible only to staff involved in queue management; not disclosed to outside parties except as required by law"],
      ["6. Your rights: ", `you may request access to or a copy of your data, request correction or deletion, and withdraw consent at the hospital service counter or by calling ${CONFIG.phone} — without consent the system cannot arrange a queue for you`],
    ],
  },
  my: {
    title: "စာရင်းသွင်းခြင်း — " + CONFIG.my.hospitalName,
    stepsSlot: ["ဝန်ဆောင်မှု ရွေးပါ", "ရက်စွဲ–အချိန်", "သင့်အချက်အလက်"],
    stepsCallback: ["ဝန်ဆောင်မှု ရွေးပါ", "သင့်အချက်အလက် (ပြန်ခေါ်ရန် စောင့်ဆိုင်း)"],
    h1Callback: "ဆေးရုံမှ ပြန်ခေါ်ရန် တောင်းဆိုပါ", h1Slot: "ရက်ချိန်းယူရန်",
    subCallback: "ဝန်ဆောင်မှု ရွေးပြီး ဆက်သွယ်ရန် အချက်အလက် ဖြည့်ပါ — ဝန်ထမ်းမှ ပြန်ခေါ်၍ ရက်စွဲ–အချိန် သတ်မှတ်ပေးမည်",
    subSlot: "အွန်လိုင်းမှ အဆင့် ၃ ဆင့်ဖြင့် ၁ မိနစ်မပြည့်မီ ရက်ချိန်းယူနိုင်ပါသည်",
    s1h2: "လိုအပ်သော ဝန်ဆောင်မှုကို ရွေးပါ", s1hint: "ကတ်ကို နှိပ်၍ အသေးစိတ်ကြည့်ပါ · \"ရွေးရန်\" ခလုတ်ဖြင့် စာရင်းသွင်းပါ", itemLabel: "အကြောင်းအရာ",
    catAll: "အားလုံး", pkgCount: (n) => `${n} များ ပါဝင်သည်`, zoomHint: "ပုံကြီးကြည့်ရန်", select: "ရွေးရန်",
    moreItems: (n) => `+ နောက်ထပ် ${n} များ`, prepTitle: "ပြင်ဆင်ရန်", detailOpen: "စစ်ဆေးမှုအသေးစိတ်ကို ကြည့်ရန်", detailClose: "ဝှက်ရန်",
    s2h2: "ရက်ချိန်းရက်နှင့် အချိန်ကို ရွေးပါ", s2hint: "အဆင်ပြေသည့်ရက်ကို ရွေးပြီး ကြိုတင်စာရင်းသွင်းနိုင်သည့် အချိန်ကို ရွေးပါ", dateLabel: "ရက်ချိန်းရက်ကို ရွေးပါ", selPkg: "ရွေးထားသော ပက်ကေ့ချ်",
    datePicked: "ရွေးချယ်ထားသော ရက်စွဲ: ",
    openDaysHint: (d) => <>📅 ဤဝန်ဆောင်မှုသည် <b>{d}</b> သာ ဖွင့်ပေးသည် — အခြားရက်များကို ပြက္ခဒိန်တွင် ရွေး၍ မရပါ</>,
    slotPrompt: "ရက်ချိန်းရက်ကို ရွေးပါ။ ထိုနေ့အတွက် စာရင်းသွင်းနိုင်သည့် အချိန်များကို ပြသပေးပါမည်",
    full: "ပြည့်နေပါပြီ", left: (n) => n + " နေရာ ကျန်သည်", summary: (svc, date, time) => `အနှစ်ချုပ်: ${svc} · ${date} · ${time} နာရီ`,
    errRange: (n) => "စာရင်းသွင်းနိုင်သော ကာလအတွင်းရှိ ရက်စွဲကိုသာ ရွေးပါ (ယနေ့ – နောက်ထပ် " + n + " ရက်)",
    errDays: (d) => "ဤဝန်ဆောင်မှုသည် " + d + " သာ စာရင်းပေးနိုင်သည်",
    s3h2Callback: "ပြန်လည်ဆက်သွယ်ရန် အချက်အလက်", s3h2: "သင့်အချက်အလက်",
    s3hintCallback: "ဆေးရုံမှ သင့်အဆင်ပြေသော ရက်စွဲ–အချိန် သတ်မှတ်ပေးရန် ပြန်ခေါ်ပါမည်",
    s3hint: "အချက်အလက်ကို မှတ်ပုံတင်ကောင်တာတွင် သင့်ကိုယ်သင် အတည်ပြုရန်သာ အသုံးပြုပါမည်",
    fName: "အမည် (နိုင်ငံခြားသားများ — ပါစပေါ့ပေါ်ရှိ အမည်အတိုင်း ဖြည့်ပါ)", fNamePh: "ဥပမာ Aye Chan သို့ မော်ဝင်း", fNameErr: "ကျေးဇူးပြု၍ အမည်ကို ဖြည့်ပါ",
    fContact: "ဆက်သွယ်ရန်", fContactPh: "0812345678 / +959… သို့ name@email.com",
    fContactErr: "ဖုန်းနံပါတ် သို့မဟုတ် အီးမေးလ် မှန်ကန်စွာ ရိုက်ထည့်ပါ — ဥပမာ 0812345678, +959… သို့ name@email.com",
    fContactHint: "ဆေးရုံမှ ပြန်လည်ဆက်သွယ်၍ ရက်ချိန်းအတည်ပြုနိုင်ရန် ဆက်သွယ်၍ရသည့် ဖုန်းနံပါတ် သို့မဟုတ် အီးမေးလ်ကို ဖြည့်ပါ",
    fNote: "ထပ်ဆောင်းအချက်အလက် (ရှိလျှင်)", fNotePh: "ဥပမာ မြန်မာစကားပြန် လိုအပ်သည်",
    fNoteHint: "ရက်ချိန်းနှင့်ပတ်သက်သည့် ထပ်ဆောင်းအချက်အလက်ကို ဖြည့်ပါ",
    consent: <>ကျွန်ုပ်သည် အထက်ပါ အချက်အလက်များကို အမှတ်စဉ် စီမံခန့်ခွဲမှုနှင့် ရက်ချိန်းအတည်ပြုခြင်းအတွက်သာ ဆေးရုံမှ စုဆောင်း အသုံးပြုခွင့်ပြုသည် — ပုဂ္ဂလိကအချက်အလက် ကာကွယ်ရေး ဥပဒေ (PDPA) အရ{" "}</>,
    readMore: "ပိုမိုဖတ်ရှိရန်", consentErr: "ရက်ချိန်းတောင်းဆိုချက် မပို့မီ သဘောတူညီမှုအကွက်ကို အမှန်ခြစ်ပါ",
    back: "← နောက်သို့", next: "ရှေ့သို့", busy: "သိမ်းဆည်းနေသည်…", confirm: "စာရင်းသွင်းမှု အတည်ပြုပါ ✓", sendCb: "တောင်းဆိုမှု ပို့ပါ ✓",
    pdpaTitle: "ပုဂ္ဂလိကအချက်အလက် ကာကွယ်ရေး (PDPA)", pdpaSub: "ဤစာရင်းသွင်းမှုစနစ်တွင် သင့်အချက်အလက်ကို မည်သို့ စုဆောင်း၍ အသုံးပြုသည်ကို ဖော်ပြထားသည်", pdpaClose: "နားလည်ပါပြီ — ပိတ်ပါ",
    pdpa: [
      ["၁။ အချက်အလက် စီမံခန့်ခွဲသူ: ", null],
      ["၂။ စုဆောင်းသော အချက်အလက်: ", "အမည်၊ ဖုန်းနံပါတ်၊ အီးမေးလ် (ဖြည့်ထားပါက)، ကုသခံခွင့် အမျိုးအစား၊ ရွေးချယ်သော ဝန်ဆောင်မှုနှင့် ရက်စွဲ–အချိန်၊ သင်ပေးထားသော မှတ်ချက်"],
      ["၃။ ရည်ရွယ်ချက်: ", "အမှတ်စဉ် စီမံခန့်ခွဲခြင်းနှင့် ရက်ချိန်း အတည်ပြုခြင်းအတွက်သာ"],
      ["၄။ သိမ်းဆည်းချိန်: ", "အထက်ပါ ရည်ရွယ်ချက်များအတွက် လိုအပ်သည့် ကာလအတွင်းသာ"],
      ["၅။ ထုတ်ဖော်ပြသမှု: ", "အမှတ်စဉ်စီမံခန့်ခွဲမှုနှင့် ဆက်စပ်သော ဝန်ထမ်းများသာ ကြည့်နိုင်သည် — ဥပဒေဖြင့် သတ်မှတ်ထားသည်မှအပ ပြင်ပပုဂ္ဂိုလ်များထံ မထုတ်ပြပါ"],
      ["၆။ သင့်အခွင့်အရေး: ", `သင့်အချက်အလက်ကို ကြည့်ရှုခွင့်/မိတ္တူယူခွင့်၊ ပြင်ဆင်ပေးရန်၊ ဖျက်ပေးရန်နှင့် သဘောတူညီမှု ပြန်ရုပ်သိမ်းရန် တောင်းဆိုနိုင်သည် — ဆေးရုံ ဝန်ဆောင်မှုကောင်တာတွင်ဖြစ်စေ၊ ${CONFIG.phone} သို့ ဖုန်းဆက်၍ဖြစ်စေ ဆက်သွယ်ပါ — သဘောမတူပါက စနစ်က သင့်အတွက် အမှတ်စဉ် စီစဉ်ပေး၍ မရပါ`],
    ],
  },
};

// วันให้บริการแบบย่อภาษาอังกฤษ เช่น Mon–Fri (โครงสร้างเดียวกับ fmtDays ของฝั่งไทย)
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABELS_EN = { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat", 0: "Sun" };
function fmtDaysEn(days) {
  const sorted = DAY_ORDER.filter((d) => days.includes(d));
  if (sorted.length === 7) return "every day";
  const runs = [];
  for (const d of sorted) {
    const last = runs[runs.length - 1];
    if (last && DAY_ORDER[(DAY_ORDER.indexOf(last[last.length - 1]) + 1) % 7] === d) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${DAY_LABELS_EN[r[0]]}–${DAY_LABELS_EN[r[r.length - 1]]}` : r.map((x) => DAY_LABELS_EN[x]).join(" "))).join(", ");
}

// แบบเดียวกันในภาษาพม่า — ใช้ชื่อวันเต็มเพราะภาษาพม่าไม่มีรูปย่อที่คนทั่วไปคุ้นเคย
const DAY_LABELS_MY = { 1: "တနင်္လာ", 2: "အင်္ဂါ", 3: "ဗုဒ္ဓဟူး", 4: "ကြာသပတေး", 5: "သောကြာ", 6: "စနေ", 0: "တနင်္ဂနွေ" };
function fmtDaysMy(days) {
  const sorted = DAY_ORDER.filter((d) => days.includes(d));
  if (sorted.length === 7) return "နေ့တိုင်း";
  const runs = [];
  for (const d of sorted) {
    const last = runs[runs.length - 1];
    if (last && DAY_ORDER[(DAY_ORDER.indexOf(last[last.length - 1]) + 1) % 7] === d) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${DAY_LABELS_MY[r[0]]}–${DAY_LABELS_MY[r[r.length - 1]]}` : r.map((x) => DAY_LABELS_MY[x]).join(" "))).join(", ");
}

export default function BookingPage() {
  const router = useRouter();
  const embed = useEmbed();
  const [lang] = useLang();
  const L = T[lang];
  const [services, setServices] = useState([]);
  const [daysAheadCfg, setDaysAheadCfg] = useState(CONFIG.daysAhead || 14);
  const [errMsg, setErrMsg] = useState("");
  const [showPdpa, setShowPdpa] = useState(false); // popup รายละเอียดการคุ้มครองข้อมูล (PDPA มาตรา 23)
  const [step, setStep] = useState(1);
  const [serviceId, setServiceId] = useState(null);
  const [itemId, setItemId] = useState(null);
  const [catFilter, setCatFilter] = useState(""); // แท็บกรองหมวดหมู่ ("" = ทั้งหมด)
  const [lightbox, setLightbox] = useState(null); // {src, name, detail} — รูปที่เปิดดูแบบเต็มจอ (lightbox)
  const [dateISO, setDateISO] = useState("");
  const [time, setTime] = useState(null);
  const [availability, setAvailability] = useState({});
  const availabilityRequest = useRef(0);
  // ฟอร์มขั้นตอน 3
  const [form, setForm] = useState({ name: "", contact: "", note: "", consent: false });
  const [touched, setTouched] = useState({});
  const [busy, setBusy] = useState(false);

  const service = services.find((s) => s.id === serviceId);
  const item = service && service.items.find((i) => i.id === itemId);
  // วันที่บริการนี้เปิดรับจอง (จ อ พ พฤ ศ ส อา) — ตั้งในหลังบ้าน ไม่ตั้ง = ทุกวัน
  const openDays = svcDays(service);
  // บริการประเภท "ให้ รพ. ติดต่อกลับ" — ไม่ต้องเลือกวัน/เวลา กรอกข้อมูลแล้วรอโทรกลับ (2 ขั้นตอน)
  const isCallback = !!(service && service.bookingMode === "callback");
  const STEP_LABELS = isCallback ? L.stepsCallback : L.stepsSlot;
  const svcName = (s) => pickSvc(lang, s && s.name, s && s.nameEn, s && s.nameMy);
  const dayList = () => (lang === "en" ? fmtDaysEn(openDays) : lang === "my" ? fmtDaysMy(openDays) : fmtDays(openDays));
  const C = lang === "th" ? CONFIG : CONFIG[lang]; // ชื่อ รพ. ฯลฯ ตามภาษาที่เลือก

  useEffect(() => {
    document.title = L.title;
  }, [lang]);

  // Lightbox: กด ESC เพื่อปิด + ล็อก scroll ของ body ขณะเปิดรูปใหญ่
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e) => { if (e.key === "Escape") setLightbox(null); };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [lightbox]);

  useEffect(() => {
    api("/api/config").then(({ daysAhead }) => {
      setDaysAheadCfg(daysAhead);
    }).catch(() => {});
    api("/api/services").then(({ services }) => { // default = มุมมองผู้ป่วย public (กรอง frontHidden, ไม่ขึ้นกับ role)
      setServices(services);
      // ลิงก์จากหน้าแรกส่ง ?service=<id> มา — เลือกบริการ+รายการแรก และตั้งแท็บ filter ตามหมวดหมู่ของบริการนั้นด้วย
      const preset = new URLSearchParams(window.location.search).get("service");
      const pre = preset && services.find((s) => s.id === preset && s.active !== false);
      if (pre) {
        setServiceId(pre.id);
        setItemId(pre.items && pre.items.length ? pre.items[0].id : null);
        const cat = String(pre.category || "").trim();
        if (cat) setCatFilter(cat); // filter ทำงานตามจุดที่เข้ามา (ไม่ใช่ค้างที่ "ทั้งหมด")
      }
    }).catch((e) => setErrMsg(e.message));
  }, []);

  // แสดง error — ถ้าอยู่โหมด EN แปลข้อความจาก server (ที่ส่งเป็นไทย) ให้อัตโนมัติ
  const showErr = (msg) => { const m = tErr(msg, lang); setErrMsg(m); if (m) window.scrollTo({ top: 0, behavior: "smooth" }); };
  // ขั้นที่ 1 ไปต่อได้เมื่อเลือกบริการแล้ว (บริการที่ไม่มีรายการย่อยไม่ต้องเลือกรายการ)
  const noItems = !!(service && (!service.items || !service.items.length));
  const canProceed = step === 1 ? !!(serviceId && (noItems || itemId)) : (step === 2 && !isCallback) ? !!(dateISO && time) : true;
  const nextLabel = (isCallback ? step === 2 : step === 3) ? (busy ? L.busy : isCallback ? L.sendCb : L.confirm) : L.next;

  // หมวดหมู่ที่ไม่ซ้ำ เรียงตามลำดับที่พบ พร้อมคำแปล (categoryEn/My — บริการเดียวกันหลายตัวใช้หมวดเดียว = เอาค่าแรกที่ไม่ว่าง)
  // ใช้สร้างแท็บกรอง (บริการไม่ตั้งหมวดจะอยู่ใต้ "ทั้งหมด" อย่างเดียว) — ค่ากรองยังใช้ชื่อไทยเป็น key, แสดงตามภาษา
  const categories = useMemo(() => {
    const seen = new Map();
    for (const s of services) {
      if (s.active === false) continue;
      const c = (s.category || "").trim();
      if (!c) continue;
      const e = seen.get(c) || { th: c, en: "", my: "" };
      if (!e.en && s.categoryEn) e.en = String(s.categoryEn).trim();
      if (!e.my && s.categoryMy) e.my = String(s.categoryMy).trim();
      seen.set(c, e);
    }
    return [...seen.values()];
  }, [services]);
  // การ์ด = "รายการย่อย" แต่ละใบมีรูปของตัวเอง (ตรงตามแบบที่ต้องการ) —
  // บริการที่ไม่มีรายการย่อยจะแสดงเป็น 1 การ์ด (ใช้รูป/ชื่อบริการ) เพื่อให้ยังจองได้
  const itemCards = (() => {
    const cards = [];
    for (const s of services) {
      if (s.active === false) continue;
      const cat = (s.category || "").trim();
      const items = Array.isArray(s.items) ? s.items : [];
      if (items.length) {
        for (const it of items) {
          cards.push({
            key: s.id + ":" + it.id, serviceId: s.id, itemId: it.id,
            svcName: svcName(s), cat, name: pickSvc(lang, it.name, it.nameEn, it.nameMy),
            price: it.price, hasImage: !!it.hasImage, image: it.image, detail: pickSvc(lang, it.detail, it.detailEn, it.detailMy) || "", prep: pickSvc(lang, it.prep, it.prepEn, it.prepMy) || "", icon: s.icon,
          });
        }
      } else {
        cards.push({
          key: s.id, serviceId: s.id, itemId: null,
          svcName: svcName(s), cat, name: svcName(s),
          price: null, hasImage: !!s.hasImage, image: s.image, icon: s.icon, noItems: true,
        });
      }
    }
    return cards;
  })();
  const visibleCards = catFilter ? itemCards.filter((c) => c.cat === catFilter) : itemCards;

  function pickService(id) {
    const s = services.find((x) => x.id === id);
    availabilityRequest.current++;
    setServiceId(id);
    setItemId(s.items && s.items.length ? s.items[0].id : null); // บริการไม่มีรายการย่อย (optional) — ข้ามไปเลย
    setDateISO(""); setTime(null); setAvailability({});
  }
  // คลิกเช็กลิสต์รายการในการ์ด — เลือกรายการนั้น (ถ้าเปลี่ยนบริการด้วยให้รีเซ็ตวัน/เวลาเหมือน pickService)
  function pickItem(sid, iid) {
    if (sid !== serviceId) {
      availabilityRequest.current++;
      setDateISO(""); setTime(null); setAvailability({});
    }
    setServiceId(sid);
    setItemId(iid);
  }

  async function pickDate(iso) {
    const request = ++availabilityRequest.current;
    setTime(null);
    setAvailability({});
    const min = toISO(new Date());
    const max = toISO(new Date(Date.now() + daysAheadCfg * 864e5));
    if (!iso || iso < min || iso > max) {
      setDateISO("");
      if (iso) showErr(L.errRange(daysAheadCfg));
      return;
    }
    if (!openDays.includes(new Date(iso + "T00:00:00").getDay())) {
      setDateISO("");
      showErr(L.errDays(dayList()));
      return;
    }
    showErr("");
    setDateISO(iso);
    try {
      const { slots } = await api(`/api/availability?service=${serviceId}&date=${iso}`);
      if (request === availabilityRequest.current) {
        setAvailability(Object.fromEntries(slots.map((x) => [x.time, x.remaining])));
      }
    } catch (e) {
      if (request === availabilityRequest.current) showErr(e.message);
    }
  }

  // ช่องทางติดต่อช่องเดียว — ผู้ป่วยใส่เบอร์หรืออีเมลก็ได้ ตรวจฟอร์แมตรวมกัน แล้วแยกเก็บให้ถูกฟิลด์ตอนส่ง
  const contactVal = form.contact.trim();
  const contactOkVal = phoneOk(contactVal) || emailOk(contactVal);
  const formValid = form.name.trim() && contactOkVal && form.consent;
  const contactFieldInvalid = touched.contact && !contactOkVal;

  async function next() {
    if (step === 1 && canProceed) { setStep(2); window.scrollTo({ top: 0, behavior: "smooth" }); }
    else if (step === 2 && !isCallback && canProceed) { setStep(3); window.scrollTo({ top: 0, behavior: "smooth" }); }
    else if ((isCallback && step === 2) || step === 3) {
      setTouched({ name: true, contact: true, consent: true });
      if (!formValid) return;
      setBusy(true); showErr("");
      try {
        const r = await api("/api/bookings", { method: "POST", body: JSON.stringify({
          serviceId, itemId: itemId || undefined,
          ...(isCallback ? {} : { date: dateISO, time }),
          name: form.name.trim(),
          ...(emailOk(contactVal) ? { email: contactVal } : { phone: contactVal }),
          note: form.note.trim(), consent: true,
        })});
        router.push("/success?code=" + encodeURIComponent(r.code));
      } catch (e) {
        showErr(e.message);
        setBusy(false);
      }
    }
  }

  const slotTimes = useMemo(() => Object.keys(availability).sort(), [availability]);
  const isToday = dateISO === toISO(new Date());
  const nowHHMM = String(new Date().getHours()).padStart(2, "0") + String(new Date().getMinutes()).padStart(2, "0");

  // สรุปแพ็กเกจที่เลือก — แสดงค้างไว้ในขั้น 2 และ 3 ให้ผู้ป่วยเห็นตลอดว่ากำลังจองอะไร
  // (รูป: path ใช้ตรง ๆ / base64 ถูกตัดออกจาก payload ผู้ป่วยแล้วจึงดึงผ่าน endpoint)
  const sumIsItem = !!item;
  const sumObj = item || service;
  const sumImg = sumObj && sumObj.image && String(sumObj.image).startsWith("/")
    ? sumObj.image
    : (sumObj && sumObj.hasImage
      ? (sumIsItem ? `/api/service-image/${serviceId}?item=${itemId}` : `/api/service-image/${serviceId}`)
      : null);
  const sumName = item ? pickSvc(lang, item.name, item.nameEn, item.nameMy) : (service ? svcName(service) : "");
  const sumPrice = item ? item.price : null;
  const sumDetail = (item && pickSvc(lang, item.detail, item.detailEn, item.detailMy)) || "";
  const sumPrep = (item && pickSvc(lang, item.prep, item.prepEn, item.prepMy)) || "";
  const selectedSummary = service ? (
    <div className="sel-summary-wrap">
      <span className="sel-summary-label">{L.selPkg}</span>
      <div className="sel-summary">
        <div className="sel-summary-media">
          {sumImg ? <img src={sumImg} alt={sumName} /> : <span className="sel-summary-fb"><SvcIcon icon={service.icon} size="2em" /></span>}
        </div>
        <div className="sel-summary-body">
          <span className="pkg-tag">{svcName(service)}</span>
          <h4>{sumName}</h4>
          {sumPrice != null && Number(sumPrice) > 0 && <span className="pkg-price">฿{Number(sumPrice).toLocaleString("th-TH")}</span>}
          {sumDetail && <DetailFlow detail={sumDetail} prep={sumPrep} prepTitle={L.prepTitle} openLabel={L.detailOpen} closeLabel={L.detailClose} />}
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      {!embed && <SiteHeader activePage="booking" />}
      <main className="container">
        <div className="wizard-head">
          <h1>{isCallback ? L.h1Callback : L.h1Slot}</h1>
          <p>{isCallback ? L.subCallback : L.subSlot}</p>
        </div>

        <div className="progress-steps">
          {STEP_LABELS.map((label, i) => {
            const n = i + 1;
            const cls = n === step ? "active" : n < step ? "done" : "";
            return (
              <span key={i} style={{ display: "contents" }}>
                <div className={"pstep " + cls}><span className="dot">{n < step ? "✓" : n}</span><span className="pstep-text">{label}</span></div>
                {n < STEP_LABELS.length && <div className="pstep-line"></div>}
              </span>
            );
          })}
        </div>
        {errMsg && <div className="err-box" style={{ display: "block" }}><IconWarn /> {errMsg}</div>}

        {step === 1 && (
          <section className="wizard-card">
            <h2>{L.s1h2}</h2>
            <p className="hint">{L.s1hint}</p>
            {categories.length > 0 && (
              <div className="cat-tabs" role="tablist" aria-label={L.s1h2}>
                <button type="button" role="tab" aria-selected={catFilter === ""} className={"cat-tab" + (catFilter === "" ? " active" : "")} onClick={() => setCatFilter("")}>{L.catAll}</button>
                {categories.map((c) => (
                  <button type="button" role="tab" key={c.th} aria-selected={catFilter === c.th} className={"cat-tab" + (catFilter === c.th ? " active" : "")} onClick={() => setCatFilter(c.th)}>{pickSvc(lang, c.th, c.en, c.my)}</button>
                ))}
              </div>
            )}
            <div className="pkg-grid">
              {visibleCards.map((c) => {
                // รูป path (public/) ใช้ตรง ๆ — รูป base64 (ถูกตัดออกจาก payload ผู้ป่วย) ดึงผ่าน endpoint
                const imgSrc = (c.image && c.image.startsWith("/"))
                  ? c.image
                  : (c.itemId != null ? `/api/service-image/${c.serviceId}?item=${c.itemId}` : `/api/service-image/${c.serviceId}`);
                // กดการ์ด = ดูรูปใหญ่+รายละเอียด (เหมือนปุ่มแว่นขยาย) · กดปุ่ม "เลือก" = เลือกแล้วไปขั้นถัดไป
                // (การ์ดไม่มีรูป — กดการ์ดเลือกไปต่อแทน ไม่ให้กดแล้วเงียบ)
                const doSelect = () => {
                  if (c.itemId != null) pickItem(c.serviceId, c.itemId); else pickService(c.serviceId);
                  setStep(2); window.scrollTo({ top: 0, behavior: "smooth" });
                };
                const openDetail = () => setLightbox({ src: imgSrc, name: c.name, detail: c.detail, prep: c.prep });
                const onCard = c.hasImage ? openDetail : doSelect;
                return (
                  <div key={c.key} role="button" tabIndex={0}
                    className="pkg-card"
                    onClick={onCard}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCard(); } }}>
                    <div className="pkg-media">
                      {c.hasImage
                        ? <img src={imgSrc} alt={c.name} />
                        : <span className="pkg-media-fallback"><SvcIcon icon={c.icon} size="3em" /></span>}
                      {c.hasImage && (
                        <button type="button" className="pkg-zoom" title={L.zoomHint} aria-label={L.zoomHint}
                          onClick={(e) => { e.stopPropagation(); openDetail(); }}>
                          <ZoomIcon />
                        </button>
                      )}
                    </div>
                    <div className="pkg-body">
                      <span className="pkg-tag">{c.svcName}</span>
                      <h4>{c.name}</h4>
                      {c.price != null && Number(c.price) > 0 && <span className="pkg-price">฿{Number(c.price).toLocaleString("th-TH")}</span>}
                      {c.detail && <DetailPreview detail={c.detail} moreLabel={L.moreItems} />}
                    </div>
                    <div className="pkg-foot">
                      <button type="button" className="pkg-select"
                        onClick={(e) => { e.stopPropagation(); doSelect(); }}>
                        {L.select}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {step === 2 && !isCallback && (
          <section className="wizard-card">
            <h2>{L.s2h2}</h2>
            <p className="hint">{L.s2hint}</p>
            {selectedSummary}
            <div className="date-pick">
              <ThDatePicker
                label={L.dateLabel}
                value={dateISO}
                onChange={pickDate}
                minDate={new Date()}
                maxDate={new Date(Date.now() + daysAheadCfg * 864e5)}
                shouldDisableDate={(d) => !openDays.includes(d.getDay())}
                size="medium"
                sx={{ width: 240 }}
              />
              {dateISO && <span className="hint">{L.datePicked + fmtFull(dateISO, lang)}</span>}
            </div>
            {openDays.length < 7 && (
              <p className="hint" style={{ margin: "0 0 10px" }}>{L.openDaysHint(dayList())}</p>
            )}
            <div className="slot-grid">
              {!dateISO ? (
                <p style={{ color: "var(--muted)", gridColumn: "1/-1", margin: "6px 0" }}>{L.slotPrompt}</p>
              ) : slotTimes.map((t) => {
                const left = availability[t];
                const disabled = left <= 0 || (isToday && t.replace(":", "") <= nowHHMM);
                return (
                  <button type="button" key={t} className={"slot-btn" + (t === time ? " selected" : "")} disabled={disabled} onClick={() => setTime(t)}>
                    <span className="t">{t}</span>
                    <span className="r">{left <= 0 ? L.full : L.left(left)}</span>
                  </button>
                );
              })}
            </div>
            {dateISO && time && (
              <div className="summary-box show">{L.summary(svcName(service), fmtFull(dateISO, lang), time)}</div>
            )}
          </section>
        )}

        {((isCallback && step === 2) || step === 3) && service && (!service.items.length || item) && (
          <section className="wizard-card">
            <h2>{isCallback ? L.s3h2Callback : L.s3h2}</h2>
            <p className="hint">{isCallback ? L.s3hintCallback : L.s3hint}</p>
            {selectedSummary}
            <div className="form-grid">
              <div className={"form-field full" + (touched.name && !form.name.trim() ? " invalid" : "")}>
                <label htmlFor="fName">{L.fName}</label>
                <input className="form-input" id="fName" type="text" placeholder={L.fNamePh} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <span className="err">{L.fNameErr}</span>
              </div>
              <div className={"form-field" + (contactFieldInvalid ? " invalid" : "")}>
                <label htmlFor="fContact">{L.fContact}</label>
                <input className="form-input" id="fContact" type="text" placeholder={L.fContactPh} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} onBlur={() => setTouched({ ...touched, contact: true })} />
                <span className="hint" style={{ color: "var(--muted)" }}><IconPhone /> <IconMail /> {L.fContactHint}</span>
                <span className="err">{L.fContactErr}</span>
              </div>
              <div className="form-field full">
                <label htmlFor="fNote">{L.fNote}</label>
                <span className="hint" id="fNoteHint">{L.fNoteHint}</span>
                <input className="form-input" id="fNote" type="text" aria-describedby="fNoteHint" placeholder={L.fNotePh} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </div>
              <div className={"form-field full" + (touched.consent && !form.consent ? " invalid" : "")}>
                <label className="consent-box">
                  <input type="checkbox" aria-required="true" aria-describedby={form.consent ? undefined : "consentHint"} checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} />
                  <span>{L.consent}
                    <button type="button" className="pdpa-link" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowPdpa(true); }}>{L.readMore}</button>
                  </span>
                </label>
                {!form.consent && <span id="consentHint" className={touched.consent ? "err" : "hint"}>{L.consentErr}</span>}
              </div>
            </div>
          </section>
        )}

        {/* แถบปุ่มล่าง: ขั้น 1 ไม่แสดง (ปุ่ม "เลือก" บนการ์ดทำหน้าที่เลือก+ไปต่อแล้ว) — แสดงตั้งแต่ขั้น 2 เป็นต้นไป */}
        {step > 1 && (
          <div className="wizard-nav">
            <button className="btn btn-ghost" type="button" onClick={() => setStep(step - 1)}>{L.back}</button>
            <button className="btn btn-primary" type="button" disabled={!canProceed || busy} onClick={next}>{nextLabel}</button>
          </div>
        )}
      </main>

      {/* Lightbox — กดปุ่มแว่นขยายบนรูปเพื่อเปิดดูภาพใหญ่เต็มจอ + รายละเอียด (ปิด: คลิกนอก / ESC / ปุ่ม ✕) */}
      {lightbox && (
        <div className="lightbox-overlay" role="dialog" aria-modal="true" aria-label={L.zoomHint}
          onClick={(e) => { if (e.target === e.currentTarget) setLightbox(null); }}>
          <button type="button" className="lightbox-close" aria-label={L.pdpaClose} onClick={() => setLightbox(null)}>✕</button>
          <div className="lightbox-box" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.src} alt={lightbox.name || ""} />
            {(lightbox.name || lightbox.detail) && (
              <div className="lightbox-info">
                {lightbox.name && <h3>{lightbox.name}</h3>}
                {lightbox.detail && <DetailFull detail={lightbox.detail} prep={lightbox.prep} prepTitle={L.prepTitle} />}
              </div>
            )}
          </div>
        </div>
      )}

      {/* popup รายละเอียดการคุ้มครองข้อมูลส่วนบุคคล — ครบองค์ประกอบการแจ้งตาม PDPA มาตรา 23 */}
      {showPdpa && (
        <div className="modal-overlay show" onClick={(e) => { if (e.target === e.currentTarget) setShowPdpa(false); }}>
          <div className="modal-box pdpa-modal">
            <h2><IconLock /> {L.pdpaTitle}</h2>
            <p className="hint">{L.pdpaSub}</p>
            <div className="pdpa-body">
              {L.pdpa.map(([h, body], i) => (
                <p key={i}><b>{h}</b>{i === 0 ? C.hospitalName : " " + body}</p>
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-primary btn-sm" type="button" onClick={() => setShowPdpa(false)}>{L.pdpaClose}</button>
            </div>
          </div>
        </div>
      )}
      {!embed && <SiteFooter />}
    </>
  );
}
