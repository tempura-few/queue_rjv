"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader.js";
import SiteFooter from "@/components/SiteFooter.js";
import { api, STATUS_META, useEmbed } from "@/lib/client.js";
import { CONFIG } from "@/lib/config.js";
import { useLang, fmtFull, tErr, pickSvc } from "@/lib/i18n.js";
import { IconFrown, IconCheck, IconCamera, IconPhone, IconQueue, IconSearch, IconDownload, SvcIcon } from "@/components/Icon.js";

const T = {
  th: {
    title: "จองคิวสำเร็จ — ",
    notFound: "ไม่พบข้อมูลการจอง",
    loading: "กำลังโหลดข้อมูลการจอง…",
    ok: "จองคิวสำเร็จ",
    saveHint: "กรุณาบันทึกรหัสด้านล่างนี้ไว้ และเมื่อมารับบริการให้ยื่นรหัสที่เคาน์เตอร์ลงทะเบียน ชั้น 1",
    qno: (n) => "คิวที่ " + n,
    req: (n) => "คำขอที่ " + n,
    waitCall: "รอโรงพยาบาลติดต่อกลับเพื่อนัดวัน–เวลา",
    at: (d, t) => d + " · เวลา " + t + " น.",
    ref: "รหัสอ้างอิง: ",
    viaAgency: "จองผ่านตัวแทน: ",
    status: "สถานะ: ",
    stPending: "รอติดต่อกลับ", stConfirmed: "ติดต่อ/นัดแล้ว", stCancelled: "ยกเลิก",
    changeHint: "หากต้องการเลื่อนนัดหรือยกเลิก กรุณาติดต่อทาง",
    tipWait: (p) => <>เจ้าหน้าที่จะติดต่อกลับตามเบอร์ที่กรอกไว้ — หากมีข้อสงสัยโทร {p}</>,
    home: "กลับหน้าแรก",
    keepBanner: "กรุณาแคปหน้าจอนี้ (หรือกดคัดลอกด้านล่าง) เก็บไว้แสดงเจ้าหน้าที่ในวันรับบริการ — หน้านี้คือหลักฐานการจองของท่าน",
    copyCode: "คัดลอกรหัสการจอง", copyAll: "คัดลอกสรุปทั้งหมด", copied: "คัดลอกแล้ว ✓",
    saveImg: "ดาวน์โหลดรูป", saving: "กำลังสร้างรูป…", saveFail: "บันทึกรูปไม่สำเร็จ กรุณาลองใหม่หรือแคปหน้าจอแทน",
    sumSvc: "บริการ", sumDate: "วัน–เวลา", sumStatus: "สถานะ", sumQ: "คิวที่",
    lookupHint: "ท่านสามารถตรวจสอบสถานะการนัดหมายได้ที่เมนู “ตรวจสอบการจอง” บนหน้าแรกของระบบ",
  },
  en: {
    title: "Booking confirmed — ",
    notFound: "Booking not found",
    loading: "Loading your booking…",
    ok: "Booking confirmed",
    saveHint: "Save the code below and show it at the first-floor registration counter when you arrive",
    qno: (n) => "Queue no. " + n,
    req: (n) => "Request no. " + n,
    waitCall: "The hospital will call you back to arrange date & time",
    at: (d, t) => d + " · " + t,
    ref: "Reference code: ",
    viaAgency: "Booked via agency: ",
    status: "Status: ",
    stPending: "Awaiting call back", stConfirmed: "Appointment made", stCancelled: "Cancelled",
    changeHint: "To reschedule or cancel your appointment, contact us on",
    tipWait: (p) => <>Our staff will call you back on the number you provided — for any questions call {p}</>,
    home: "Back to home",
    keepBanner: "Please screenshot this page (or use the copy buttons below) and show it to staff on your visit — this page is your booking proof",
    copyCode: "Copy booking code", copyAll: "Copy full details", copied: "Copied ✓",
    saveImg: "Save as image", saving: "Creating…", saveFail: "Could not save the image — please try again or take a screenshot instead",
    sumSvc: "Service", sumDate: "Date & time", sumStatus: "Status", sumQ: "Queue no.",
    lookupHint: "Check your appointment status using “Check my booking” on the home page",
  },
  my: {
    title: "စာရင်းသွင်းမှု အတည်ဖြစ်ပြီး — ",
    notFound: "စာရင်းသွင်းမှုကို မတွေ့ရှိပါ",
    loading: "သင့်စာရင်းသွင်းမှုကို ရယူနေသည်…",
    ok: "စာရင်းသွင်းမှု အတည်ဖြစ်ပါပြီ",
    saveHint: "အောက်ပါကုဒ်ကို သိမ်းထားပြီး ဆေးရုံရောက်သည့်အခါ ပထမထပ် မှတ်ပုံတင်ကောင်တာတွင် ပြပါ",
    qno: (n) => "အမှတ်စဉ် " + n,
    req: (n) => "တောင်းဆိုမှု အမှတ် " + n,
    waitCall: "ဆေးရုံမှ ရက်စွဲ–အချိန် သတ်မှတ်ပေးရန် ပြန်ခေါ်ပါမည်",
    at: (d, t) => d + " · အချိန် " + t + " နာရီ",
    ref: "ရည်ညွှန်းကုဒ်: ",
    viaAgency: "ကိုယ်စားလှယ်ဖြင့် စာရင်းသွင်းခြင်း: ",
    status: "အခြေအနေ: ",
    stPending: "ပြန်ခေါ်ရန် စောင့်ဆိုင်းနေ", stConfirmed: "ရက်ချိန်းပြုလုပ်ပြီး", stCancelled: "ပယ်ဖျက်ပြီး",
    changeHint: "ရက်ချိန်းရွှေ့ရန် သို့မဟုတ် ပယ်ဖျက်ရန် ဆက်သွယ်ပါ",
    tipWait: (p) => <>ဝန်ထမ်းများက သင်ဖြည့်ထားသော နံပါတ်သို့ ပြန်ခေါ်ပါမည် — မေးခွန်းရှိပါက {p} သို့ ဖုန်းဆက်ပါ</>,
    home: "ပင်မစာမျက်နှာသို့",
    keepBanner: "ဤစာမျက်နှာကို စကရင်ရှော့ ရိုက်ထားပါ (သို့မဟုတ် အောက်ရှိ ကူးယူခလုတ်ကို နှိပ်ပါ) — ဝန်ဆောင်မှုခံယူမည့်နေ့တွင် ဝန်ထမ်းအား ပြပါ။ ဤစာမျက်နှာသည် သင့်စာရင်းသွင်းမှု၏ အထောက်အထား ဖြစ်သည်",
    copyCode: "စာရင်းသွင်းမှုကုဒ် ကူးယူပါ", copyAll: "အားလုံးကို ကူးယူပါ", copied: "ကူးယူပြီးပါပြီ ✓",
    saveImg: "ပုံရိပ် ဒေါင်းလုဒ်", saving: "ဖန်တီးနေသည်…", saveFail: "ပုံရိပ် မသိမ်းနိုင်ပါ — ထပ်ကြိုးစားပါ သို့မဟုတ် စကရင်ရှော့ ရိုက်ပါ",
    sumSvc: "ဝန်ဆောင်မှု", sumDate: "ရက်စွဲ–အချိန်", sumStatus: "အခြေအနေ", sumQ: "အမှတ်စဉ်",
    lookupHint: "ပင်မစာမျက်နှာရှိ “ကျွန်ုပ်၏ စာရင်းသွင်းမှုကို စစ်ကြည့်ရန်” တွင် ရက်ချိန်းအခြေအနေကို စစ်ကြည့်နိုင်ပါသည်",
  },
};

// ป้ายสถานะของการจองที่มีวันที่ — ไทยดึงจาก STATUS_META (หลังบ้าน), en/my แปลไว้ที่นี่
const ST_EN = { pending: "Pending", confirmed: "Confirmed", cancelled: "Cancelled", noshow: "No show" };
const ST_MY = { pending: "စောင့်ဆိုင်းနေ", confirmed: "အတည်ပြုပြီး", cancelled: "ပယ်ဖျက်ပြီး", noshow: "မလာခဲ့ပါ" };
const stDated = (status, lang) =>
  STATUS_META[status] ? (lang === "en" ? ST_EN[status] || status : lang === "my" ? ST_MY[status] || status : STATUS_META[status].label) : status;

export default function SuccessPage() {
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(""); // แจ้งผลการกดคัดลอก: "code" | "all" | ""
  const [saving, setSaving] = useState(false); // กำลังสร้างรูปหลักฐานการจอง
  const [saveErr, setSaveErr] = useState("");
  const cardRef = useRef(null); // โหนดการ์ดที่จะเรนเดอร์เป็นรูป PNG
  const embed = useEmbed();
  const [lang] = useLang();
  const L = T[lang];
  const C = lang === "th" ? CONFIG : CONFIG[lang];

  // ดาวน์โหลดการ์ดการจองเป็นไฟล์รูป PNG — ผู้ป่วยเก็บไว้แสดงเจ้าหน้าที่ได้โดยไม่ต้องแคปหน้าจอ
  async function saveImage() {
    if (!cardRef.current || saving) return;
    setSaving(true);
    setSaveErr("");
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(cardRef.current, {
        scale: 2, // รูปคมชัด 2 เท่า
        backgroundColor: "#ffffff",
        useCORS: true,
        // ตัดส่วนที่เป็นปุ่ม/ลิงก์/คำแนะนำการแคป — เหลือเฉพาะเนื้อหาหลักฐานการจอง
        ignoreElements: (el) => el.classList && el.classList.contains("no-capture"),
      });
      const a = document.createElement("a");
      a.download = `booking-${booking.code}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    } catch {
      setSaveErr(L.saveFail);
    } finally {
      setSaving(false);
    }
  }

  async function copyText(text, which) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // เบราว์เซอร์เก่า/ไม่มี clipboard API — พุ่งผ่าน textarea ชั่วคราว
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(which);
    setTimeout(() => setCopied(""), 2500);
  }
  function summaryText(b) {
    const statusText = b.date ? stDated(b.status, lang)
      : (b.status === "pending" ? L.stPending : b.status === "confirmed" ? L.stConfirmed : b.status);
    const lines = [
      C.hospitalName,
      `${L.ref}${b.code}`,
      `${L.sumSvc}: ${pickSvc(lang, b.service, b.serviceEn, b.serviceMy)}`,
    ];
    if (b.date) lines.push(`${L.sumDate}: ${fmtFull(b.date, lang)} ${b.time}`);
    else lines.push(L.waitCall);
    lines.push(`${L.sumStatus}: ${statusText}`);
    return lines.join("\n");
  }

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code") || "";
    api("/api/booking/" + encodeURIComponent(code))
      .then(({ booking: b }) => { setBooking(b); document.title = L.title + b.code; })
      .catch((e) => setError(e.message));  }, []);

  return (
    <>
      {!embed && <SiteHeader activePage="booking" />}
      <main className="container">
        <div className="wizard-card success-card" ref={cardRef}>
          {error ? (
            <>
              <div className="ok-emoji"><IconFrown /></div>
              <h2>{L.notFound}</h2>
              <p className="hint">{tErr(error, lang)}</p>
              <Link className="btn btn-ghost" href="/">{L.home}</Link>
            </>
          ) : !booking ? (
            <p className="hint">{L.loading}</p>
          ) : (
            <>
              <div className="ok-emoji"><IconCheck /></div>
              <h2 style={{ margin: "0 0 2px", color: "var(--ink)" }}>{L.ok}</h2>
              {booking.date && <p className="hint">{L.saveHint}</p>}
              <div className="keep-banner no-capture"><IconCamera /> {L.keepBanner}</div>
              <div className="code-box">
                {booking.date ? (
                  <>
                    {/* ไม่แสดงเลขคิว (ลำดับคิว) ให้ผู้ป่วย — ใช้รหัสอ้างอิงยืนยันตัวที่เคาน์เตอร์แทน */}
                    <div className="dt-line">{L.at(fmtFull(booking.date, lang), booking.time)}</div>
                  </>
                ) : (
                  <>
                    <div className="qno-big">{L.req(booking.qno)}</div>
                    <div className="dt-line"><IconPhone /> {L.waitCall}</div>
                  </>
                )}
                <div className="svc-line"><SvcIcon icon={booking.icon} /> {pickSvc(lang, booking.service, booking.serviceEn, booking.serviceMy)}</div>
                <div className="ref">{L.ref}<b>{booking.code}</b></div>
                {booking.agencyCode ? <div className="ref">{L.viaAgency}<b>{booking.agencyCode}</b></div> : null}
                <div className="ref">{L.status}<b>{booking.date
                  ? stDated(booking.status, lang)
                  : (booking.status === "pending" ? L.stPending : booking.status === "confirmed" ? L.stConfirmed : booking.status === "cancelled" ? L.stCancelled : booking.status)}</b></div>
              </div>
              {!booking.date && <p className="hint" style={{ marginTop: 14 }}>{L.tipWait(CONFIG.phone)}</p>}
              <div className="copy-actions no-capture">
                <button className="btn btn-primary" type="button" onClick={() => copyText(booking.code, "code")}>
                  {copied === "code" ? L.copied : <><IconQueue /> {L.copyCode}</>}
                </button>
                <button className="btn btn-ghost" type="button" onClick={() => copyText(summaryText(booking), "all")}>
                  {copied === "all" ? L.copied : <><IconQueue /> {L.copyAll}</>}
                </button>
                <button className="btn btn-ghost" type="button" onClick={saveImage} disabled={saving}>
                  {saving ? L.saving : <><IconDownload /> {L.saveImg}</>}
                </button>
              </div>
              {saveErr ? <p className="hint" style={{ marginTop: 8, color: "var(--danger)" }}>{saveErr}</p> : null}
              <p className="hint no-capture" style={{ marginTop: 10 }}><IconSearch /> {L.lookupHint}</p>
              <Link className="btn btn-ghost no-capture" href="/" style={{ marginTop: 6 }}>{L.home}</Link>
            </>
          )}
        </div>
        {booking?.date && (
          <p className="booking-change hint">{L.changeHint} <a href={CONFIG.lineUrl}>LINE {CONFIG.lineId}</a></p>
        )}
      </main>
      {!embed && <SiteFooter />}
    </>
  );
}
