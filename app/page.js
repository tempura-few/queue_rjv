"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader.js";
import { StethoscopeIcon, IconSearch, SvcIcon, ZoomIcon } from "@/components/Icon.js";
import SiteFooter from "@/components/SiteFooter.js";
import { api } from "@/lib/client.js";
import { CONFIG } from "@/lib/config.js";
import { useLang, pickSvc } from "@/lib/i18n.js";

const T = {
  th: {
    title: "จองคิวออนไลน์ — " + CONFIG.hospitalName,
    eyebrow: "ระบบจองคิวล่วงหน้า",
    h1a: "จองคิวก่อนถึงโรงพยาบาล",
    h1b: "ไม่ต้องยืนรอ เลือกเวลาเองได้",
    cta: "จองคิว/นัดหมาย",
    svcTitle: "บริการจองคิว/นัดหมาย",
    svcSub: "เลือกบริการหรือแพ็กเกจที่ท่านต้องการรับบริการ",
    loading: "กำลังโหลดบริการ…",
    loadErr: "โหลดบริการไม่สำเร็จ ลองรีเฟรชอีกครั้ง",
    empty: "ขณะนี้ยังไม่เปิดให้จองออนไลน์", zoomHint: "ดูรูปใหญ่",
    book: "จองคิว →",
    lookupLabel: "ตรวจสอบการจอง",
    lookupPh: "รหัสการจอง เช่น RV-261015-257",
    lookupBtn: "ดูรายละเอียด",
  },
  en: {
    title: "Online Booking — " + CONFIG.en.hospitalName,
    eyebrow: "Online Appointment System",
    h1a: "Book your visit before you arrive",
    h1b: "Skip the queue — pick your own time",
    cta: "Book an appointment",
    svcTitle: "Appointments and services",
    svcSub: "Choose the service or package you would like to book",
    loading: "Loading services…",
    loadErr: "Could not load services. Please refresh and try again.",
    empty: "Online booking is not available at the moment.", zoomHint: "View larger",
    book: "Book now →",
    lookupLabel: "Check my booking",
    lookupPh: "Booking code e.g. RV-261015-257",
    lookupBtn: "View",
  },
  my: {
    title: "အွန်လိုင်း ကြိုတင်စာရင်းသွင်းခြင်း — " + CONFIG.my.hospitalName,
    eyebrow: "အွန်လိုင်း ကြိုတင်စာရင်းသွင်းသည့် စနစ်",
    h1a: "ဆေးရုံမရောက်မီ ကြိုတင်စာရင်းသွင်းပါ",
    h1b: "စောင့်စရာမလို — သင့်အချိန်ကိုယ်တိုင် ရွေးနိုင်သည်",
    cta: "ရက်ချိန်းယူရန်",
    svcTitle: "ရက်ချိန်းယူနိုင်သော ဝန်ဆောင်မှုများ",
    svcSub: "သင်လိုအပ်သော ဝန်ဆောင်မှု သို့မဟုတ် ပက်ကေ့ချ်ကို ရွေးပါ",
    loading: "ဝန်ဆောင်မှုများ ရယူနေသည်…",
    loadErr: "ဝန်ဆောင်မှုများ ရယူမရနိုင်ပါ — ပြန်လည်ဖွင့်၍ ထပ်စမ်းကြည့်ပါ",
    empty: "လက်ရှိတွင် အွန်လိုင်းဖြင့် စာရင်းသွင်းခြင်း မဖွင့်ရသေးပါ", zoomHint: "ပုံကြီးကြည့်ရန်",
    book: "စာရင်းသွင်းရန် →",
    lookupLabel: "ကျွန်ုပ်၏ စာရင်းသွင်းမှုကို စစ်ကြည့်ရန်",
    lookupPh: "စာရင်းသွင်းမှုကုဒ် ဥပမာ RV-261015-257",
    lookupBtn: "ကြည့်ရန်",
  },
};

export default function HomePage() {
  const [lang] = useLang();
  const L = T[lang];
  const C = lang === "th" ? CONFIG : CONFIG[lang];
  const router = useRouter();
  const [services, setServices] = useState(null);
  const [error, setError] = useState("");
  const [lookup, setLookup] = useState("");
  const [lightbox, setLightbox] = useState(null); // {src, name, detail} — รูปที่เปิดดูแบบเต็มจอ

  // Lightbox: กด ESC เพื่อปิด + ล็อก scroll ของ body ขณะเปิดรูปใหญ่
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e) => { if (e.key === "Escape") setLightbox(null); };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [lightbox]);

  function checkBooking(e) {
    e.preventDefault();
    const code = lookup.trim().toUpperCase();
    if (code) router.push("/success?code=" + encodeURIComponent(code));
  }

  useEffect(() => {
    document.title = L.title;
    api("/api/services") // default = มุมมองผู้ป่วย public (ไม่ขึ้นกับ role) — admin ล็อกอินค้างก็เห็นเท่าผู้ป่วย
      .then(({ services }) => setServices(services))
      .catch(() => setError(L.loadErr));
  }, [lang]);

  return (
    <>
      <SiteHeader activePage="home" />
      <section className="hero">
        <div className="container">
          <span className="hero-eyebrow"><StethoscopeIcon /> {L.eyebrow}</span>
          <h1>{L.h1a}<br />{L.h1b}</h1>
          <p>{C.tagline}</p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href="/booking">{L.cta}</Link>
          </div>
          {/* กลับมาดูการจองอีกครั้งด้วยรหัส — เผื่อผู้จองปิด/รีเฟรชหน้าสำเร็จไปแล้ว */}
          <form className="lookup-box" onSubmit={checkBooking}>
            <div className="lookup-fields">
              <label className="lookup-label" htmlFor="booking-lookup"><IconSearch /> {L.lookupLabel}</label>
              <input id="booking-lookup" className="lookup-input" value={lookup} onChange={(e) => setLookup(e.target.value)}
                placeholder={L.lookupPh} />
            </div>
            <button className="btn btn-primary btn-sm" type="submit">{L.lookupBtn}</button>
          </form>
        </div>
      </section>

      <main className="container">
        <h2 className="section-title" id="services">{L.svcTitle}</h2>
        <p className="section-sub">{L.svcSub}</p>
        <div className="service-grid">
          {services === null && !error && <p className="hint">{L.loading}</p>}
          {error && <p className="hint">{error}</p>}
          {services && services.length === 0 && <p className="hint">{L.empty}</p>}
          {services && services.map((s) => {
            const imgSrc = (s.image && s.image.startsWith("/")) ? s.image : `/api/service-image/${s.id}`;
            return (
            <Link className="service-card" key={s.id} href={`/booking?service=${s.id}`}>
              <span className="svc-media">
                {s.hasImage
                  ? <img src={imgSrc} alt={pickSvc(lang, s.name, s.nameEn, s.nameMy)} />
                  : <span className="svc-media-fallback"><SvcIcon icon={s.icon} /></span>}
                {s.hasImage && (
                  <button type="button" className="pkg-zoom" title={L.zoomHint} aria-label={L.zoomHint}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLightbox({ src: imgSrc, name: pickSvc(lang, s.name, s.nameEn, s.nameMy), detail: pickSvc(lang, s.desc, s.descEn, s.descMy) }); }}>
                    <ZoomIcon />
                  </button>
                )}
              </span>
              <h3>{pickSvc(lang, s.name, s.nameEn, s.nameMy)}</h3>
              <p>{pickSvc(lang, s.desc, s.descEn, s.descMy)}</p>
              <span className="service-cta">{L.book}</span>
            </Link>
            );
          })}
        </div>
      </main>

      {/* Lightbox — กดปุ่มแว่นขยายบนรูปบริการเพื่อเปิดดูภาพใหญ่เต็มจอ (ปิด: คลิกนอก / ESC / ปุ่ม ✕) */}
      {lightbox && (
        <div className="lightbox-overlay" role="dialog" aria-modal="true" aria-label={L.zoomHint}
          onClick={(e) => { if (e.target === e.currentTarget) setLightbox(null); }}>
          <button type="button" className="lightbox-close" aria-label="Close" onClick={() => setLightbox(null)}>✕</button>
          <div className="lightbox-box" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.src} alt={lightbox.name || ""} />
            {(lightbox.name || lightbox.detail) && (
              <div className="lightbox-info">
                {lightbox.name && <h3>{lightbox.name}</h3>}
                {lightbox.detail && <p>{lightbox.detail}</p>}
              </div>
            )}
          </div>
        </div>
      )}

      <SiteFooter withContact />
    </>
  );
}
