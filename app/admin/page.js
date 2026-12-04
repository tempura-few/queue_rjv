"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, authClear, toISO, fmtFullTh, fmtDayShort, fmtDateShort, STATUS_META, svcDays, fmtDays, DAY_ORDER, DAY_LABELS, ALL_DAYS, emailOk } from "@/lib/client.js";
import { CONFIG } from "@/lib/config.js";
import { ROLES, can } from "@/lib/roles.js";
import ThDatePicker from "@/components/ThDatePicker.js";

const PAGE_SIZES = [10, 20, 50, 100];
const ACT = {
  login_ok: "เข้าสู่ระบบ", login_fail: "ล็อกอินไม่สำเร็จ", booking_online: "จองออนไลน์", booking_walkin: "รับคิว walk-in",
  booking_batch: "รับคิวชุด", status_change: "เปลี่ยนสถานะ", reschedule: "เลื่อนนัด", call_marked: "ทำเครื่องหมายโทรแล้ว",
  export_csv: "ส่งออก CSV", services_update: "แก้ไขบริการ", slots_update: "แก้ไขช่วงเวลากลาง",
  agency_import: "นำเข้าคิวจากไฟล์ (ตัวแทน)", agency_import_parse: "ตรวจไฟล์นำเข้า", settings_update: "แก้ไขค่าตั้ง",
  user_create: "เพิ่มผู้ใช้", user_update: "แก้ไขผู้ใช้", user_delete: "ลบผู้ใช้",
  callback_request: "คำขอรอนัดหมาย", pii_reveal: "เปิดดูเบอร์/อีเมลผู้ป่วย", booking_erase: "ลบข้อมูลผู้ป่วย (PDPA)",
  note_edit: "แก้ไขหมายเหตุ",
  retention_purge: "ล้างข้อมูลเก่าอัตโนมัติ", agencies_update: "แก้ไข master data ตัวแทน", agencies_seed: "สร้าง master data ตัวแทน",
};
const roleLabel = (r) => (ROLES[r] ? ROLES[r].label : r);
import {
  SvcIcon, SVC_ICONS, StethoscopeIcon, IconQueue, IconCalendar, IconPhone, IconPhoneAlt, IconAgency,
  IconReport, IconHistory, IconSettings, IconUsers, IconBox, IconImport, IconPlus, IconLogout,
  IconUser, IconCsv, IconGlobe, IconWalkin, IconFolder, IconCheck, IconSearch, IconRefresh,
  IconKey, IconClock, IconTrash, IconMegaphone, IconTrend, IconFire, IconWarn,
  IconInfo, IconPencil, IconExcel, IconNote, IconEye,
} from "@/components/Icon.js";
const DAY_LABELS_FULL = { 1: "จันทร์", 2: "อังคาร", 3: "พุธ", 4: "พฤหัสบดี", 5: "ศุกร์", 6: "เสาร์", 0: "อาทิตย์" };
const getService = (list, id) => list.find((s) => s.id === id);
const slotsFor = (list, id) => { const s = getService(list, id); return s && Array.isArray(s.slots) && s.slots.length ? s.slots : null; };
const nowHHMM = () => String(new Date().getHours()).padStart(2, "0") + String(new Date().getMinutes()).padStart(2, "0");
const chBadge = (source, agencyCode) => {
  const ch = CONFIG.channels[source] || CONFIG.channels.online;
  return <span className={"ch-badge " + ch.cls}><SvcIcon icon={ch.icon} /> {ch.label}{agencyCode ? " · " + agencyCode : ""}</span>;
};
// ช่องทางติดต่อของคิว — เบอร์ว่าง/เป็นขีด (ไม่ทราบเบอร์) ใช้อีเมลแสดงแทน
const contactOf = (b) => (b.phone && b.phone !== "-" ? b.phone : b.email ? "✉ " + b.email : "ไม่มีช่องทางติดต่อ");

function Pager({ view, kind, onPage, onSize }) {
  if (!view.total) return null;
  const totalPages = Math.max(1, Math.ceil(view.total / view.size));
  const from = (view.page - 1) * view.size + 1;
  const to = Math.min(view.total, view.page * view.size);
  const nums = [...new Set([1, totalPages, view.page - 1, view.page, view.page + 1])].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const btns = [];
  let prev = 0;
  for (const p of nums) {
    if (p - prev > 1) btns.push(<span key={"gap" + p} className="pg-gap">…</span>);
    btns.push(<button type="button" key={p} className={"pg-btn" + (p === view.page ? " cur" : "")} onClick={() => onPage(p)}>{p}</button>);
    prev = p;
  }
  return (
    <div className="pager">
      <span className="pg-info">แสดง {from}–{to} จาก {view.total.toLocaleString("th-TH")} แถว</span>
      <span className="pg-controls">
        <button type="button" className="pg-btn" disabled={view.page <= 1} onClick={() => onPage(view.page - 1)}>‹</button>
        {btns}
        <button type="button" className="pg-btn" disabled={view.page >= totalPages} onClick={() => onPage(view.page + 1)}>›</button>
        <select className="pg-size" value={view.size} onChange={(e) => onSize(Number(e.target.value))} title="แถวต่อหน้า">
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <span className="pg-per">แถว/หน้า</span>
      </span>
    </div>
  );
}

function Modal({ show, children, onClose, wide }) {
  if (!show) return null;
  return (
    <div className={"modal-overlay" + (show ? " show" : "")} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={"modal-box" + (wide ? " modal-wide" : "")}>{children}</div>
    </div>
  );
}

function QueueServiceFilter({ services, selectedIds, onChange }) {
  const detailsRef = useRef(null);
  const selectedName = services.find((service) => service.id === selectedIds[0])?.name;
  const summary = selectedIds.length === 0 ? "ทุกบริการ"
    : selectedIds.length === 1 && selectedName ? selectedName : `เลือก ${selectedIds.length} บริการ`;
  useEffect(() => {
    const details = detailsRef.current;
    function closeOutside(event) {
      if (!details.contains(event.target)) details.open = false;
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  return (
    <details ref={detailsRef} className="queue-service-filter"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !e.currentTarget.open) return;
        e.currentTarget.open = false;
        e.currentTarget.querySelector("summary").focus();
      }}>
      <summary className="date-input" aria-label={`กรองบริการ: ${summary}`}>{summary}</summary>
      <div className="queue-service-options" role="group" aria-label="เลือกบริการ">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([])}>ล้างตัวกรองบริการ</button>
        {services.map((service) => (
          <label key={service.id}>
            <input type="checkbox" checked={selectedIds.includes(service.id)}
              onChange={(e) => {
                const checked = e.target.checked;
                onChange((ids) => checked ? [...ids, service.id] : ids.filter((id) => id !== service.id));
              }} />
            {service.name}
          </label>
        ))}
      </div>
    </details>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const [me, setMe] = useState(null);
  const [services, setServices] = useState([]);
  const [svcVersion, setSvcVersion] = useState(0); // เวอร์ชันชุดบริการที่โหลดมา — ส่งกลับตอน PUT กันบันทึกทับข้อมูลที่ถูกแก้ไปก่อน
  const [globalSlots, setGlobalSlots] = useState([]);
  const [tab, setTab] = useState("queue");
  // ตัวกรองวันที่ 2 โหมด: "single" = วันเดียว / "range" = ช่วงจาก–ถึง
  const [dateF, setDateF] = useState({
    mode: "all", // เปิดมาแล้วเห็นคิวทุกวันตามค่าเริ่มต้น — กด "วัน"/"ช่วงวันที่" เพื่อกรองเฉพาะวัน
    date: toISO(new Date()),
    from: toISO(new Date()),
    to: toISO(new Date(Date.now() + 6 * 864e5)),
  });
  const [serviceFilter, setServiceFilter] = useState("all");
  const [queueServiceIds, setQueueServiceIds] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all"); // กรองสถานะในตารางคิวรายวัน
  const [agencyFilter, setAgencyFilter] = useState("all"); // กรองตามตัวแทน (ใช้ร่วมกับตัวกรองวันที่/บริการ/สถานะได้)
  const [channelFilter, setChannelFilter] = useState("all"); // กรองตามช่องทางผู้ป่วย (master data) — none = ไม่ระบุ
  const [sourceFilter, setSourceFilter] = useState("all"); // กรองตามแหล่งจอง (Website/Online/ตัวแทน/รอนัดหมาย)
  const [agencyCodesLive, setAgencyCodesLive] = useState([]); // โค้ดตัวแทนจริงจากฐานข้อมูล (รวมตัวที่พิมพ์เองนอกลิสต์ config)
  const [qSearch, setQSearch] = useState("");
  const [queue, setQueue] = useState({ rows: [], stats: null, page: 1, size: 20, total: 0 });
  const [upcoming, setUpcoming] = useState({ rows: [], calls: {}, page: 1, size: 20, total: 0 });
  const [upBadge, setUpBadge] = useState(0); // ตัวเลขป้ายแดงเมนู "นัดที่กำลังจะถึง" — นับเฉพาะที่ยังไม่ได้โทร
  // ตัวกรองเฉพาะแท็บ "นัดที่กำลังจะถึง" — เวลาสัมพัทธ์ (วันนี้/พรุ่งนี้/7 วัน) + สถานะโทร ไม่ใช่ตัวกรองวันที่แบบตารางคิว
  const [upWhen, setUpWhen] = useState("all");
  const [upCall, setUpCall] = useState("all");
  const [cb, setCb] = useState({ rows: [], page: 1, size: 20, total: 0 }); // คำขอรอนัดหมาย (บริการไม่มีเวลานัด)
  const [reports, setReports] = useState(null);
  const [logs, setLogs] = useState([]);
  // ตัวกรองของเมนู "ประวัติการใช้งาน" (แท็บแยกสำหรับ admin) — กรอง/แบ่งหน้าฝั่ง client จาก audit ที่โหลดมาทั้งก้อน
  const [logF, setLogF] = useState({ action: "all", user: "all", range: "all", q: "" });
  const [logPage, setLogPage] = useState(1);
  const [logSize, setLogSize] = useState(20);
  const [daysAheadVal, setDaysAheadVal] = useState(14);
  const [daysAheadOrig, setDaysAheadOrig] = useState(14);
  const [daysAheadMsg, setDaysAheadMsg] = useState("");
  // PDPA: จำนวนวันที่เก็บข้อมูลการจองก่อนลบอัตโนมัติ (retention)
  const [retentionVal, setRetentionVal] = useState(365);
  const [retentionOrig, setRetentionOrig] = useState(365);
  const [retentionMsg, setRetentionMsg] = useState("");
  // ช่องทางผู้ป่วย (master data) — chCfg = ที่ใช้จริง, chEdit = ฉบับแก้ไขในหน้าตั้งค่า
  const [chCfg, setChCfg] = useState([]);
  const [chEdit, setChEdit] = useState([]);
  const [chMsg, setChMsg] = useState("");
  // เงื่อนไขแท็บ "นัดที่กำลังจะถึง" (โหลดจาก /api/config — บันทึกผ่าน /api/settings)
  const [upCfg, setUpCfg] = useState({ days: 7, includeToday: false, includeNoshow: true });
  const [upCfgOrig, setUpCfgOrig] = useState({ days: 7, includeToday: false, includeNoshow: true });
  const [upCfgMsg, setUpCfgMsg] = useState("");
  // ขั้นยืนยันก่อนเอาค่าตั้งใหม่ไปใช้จริง: { title, changes: [{label, from, to}], action }
  const [confirmSet, setConfirmSet] = useState(null);
  // โมดัลต่าง ๆ
  const [walkin, setWalkin] = useState(null); // {name,phone,service,time,times,note,agency,loading}
  const [batch, setBatch] = useState(null); // {agency,service,date,time,times,note,names}
  const [imp, setImp] = useState(null); // {agency, rows, busy}
  const [resched, setResched] = useState(null); // {code,info,date,time,times,err}
  const [cbSched, setCbSched] = useState(null); // นัดเวลาให้คำขอรอนัดหมาย: {code,info,slots,date,time,err}
  // ผลการโทรจากแท็บนัดที่กำลังจะถึง: {code,serviceId,info,mode:""|"resched",date,time,origDate,origTime,times,err,busy}
  const [callResult, setCallResult] = useState(null);
  const [svcModal, setSvcModal] = useState(null); // {id,icon,name,desc,cap,items,slotsWorking,days}
  // popup รายละเอียดผู้จอง — เปิดจากการคลิกแถวในตารางคิวรายวัน (นอกคอลัมน์ "จัดการ")
  const [detail, setDetail] = useState(null);
  // แก้ "หมายเหตุ" ของคิวที่จองมาแล้วใน popup — { value, busy, err } (null = แสดงข้อความอย่างเดียว)
  const [noteEdit, setNoteEdit] = useState(null);
  // PDPA: เบอร์/อีเมลที่ "เปิดดูค่าเต็ม" รายรายการ — server ส่งค่าปิดบังมาทุกรายการ
  // เจ้าหน้าที่กด 👁 เพื่อ reveal → เรียก /api/bookings/[code]/reveal ซึ่งบันทึก audit ทุกครั้งที่เปิดดู
  const [revealed, setRevealed] = useState({});
  // โมดัลตัวแทนจองคิวลูกค้าเอง (role agency) — {name,contact,service,date,time,times,note}
  // แท็บ "ปฏิทินว่าง" — ภาพรวมที่นั่งคงเหลือรายเดือนของทุกบริการ
  const [calMonth, setCalMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [calData, setCalData] = useState(null);
  const [calSvc, setCalSvc] = useState("all"); // กรองดูเฉพาะบริการ (all = ทุกบริการ)
  const [calDay, setCalDay] = useState(null); // วันที่คลิกเพื่อเจาะดูรายช่วงเวลา (ข้อมูลมาจาก /api/calendar ชุดเดียวกับชิปในช่องวัน)
  // แท็บจัดการผู้ใช้ (admin) — {id,name,username,role} + โมดัลเพิ่ม/แก้ไข {id?,name,username,role,password,invalid}
  const [staff, setStaff] = useState([]);
  const [userModal, setUserModal] = useState(null);
  // Master data ตัวแทน — {id, code, name, contact?, active?, bookings} (bookings = จำนวนคิวที่อ้างรหัสนี้)
  const [agencies, setAgencies] = useState([]);
  const [agencyModal, setAgencyModal] = useState(null);
  // บัญชีที่เพิ่ง gen ให้ตัวแทน [{code, username, password}] — โชว์ครั้งเดียวให้แอดมินเก็บรหัสไปส่งตัวแทน
  const [creds, setCreds] = useState(null);
  // โมดัลสร้างบัญชีให้ตัวแทนเดิม (ปุ่ม 🔑) — {code, name, password}
  const [genAcct, setGenAcct] = useState(null);
  const impFileRef = useRef(null);
  const queueRequest = useRef(0);

  const svc = useCallback((id) => getService(services, id) || { icon: "❓", name: "บริการที่ถูกลบ", items: [] }, [services]);

  // ---------- PDPA: reveal ข้อมูลติดต่อรายรายการ ----------
  // ค่าที่แสดง = ค่าเต็มที่ reveal แล้ว (ถ้ามี) มิฉะนั้นใช้ค่าปิดบังที่ server ส่งมา (เช่น 08x-xxx-234 / s***@mail.com)
  const phoneShow = (b) => (revealed[b.code] ? (revealed[b.code].phone || "") : (b.phone || ""));
  const emailShow = (b) => (revealed[b.code] ? (revealed[b.code].email || "") : (b.email || ""));
  const contactShow = (b) => { const p = phoneShow(b); return p && p !== "-" ? p : emailShow(b) ? "✉ " + emailShow(b) : "ไม่มีช่องทางติดต่อ"; };
  // คอลัมน์หมายเหตุ (แทน "สิทธิ์" ที่ถอดออกทั้งระบบ) — ตัดสั้นในตาราง, hover/สัมผัสเห็นเต็มผ่าน title
  const noteCell = (note) => {
    const n = String(note || "").trim();
    if (!n) return <span className="note-cell-empty">—</span>;
    const short = n.length > 30 ? n.slice(0, 30) + "…" : n;
    return <span title={n} className="note-cell"><IconNote /> {short}</span>;
  };
  // dropdown "แพ็กเกจ" (รายการย่อย) ที่ใช้ร่วมกันทุกโมดัลที่ลงคิว/กำหนดเวลาใหม่
  // บริการที่ไม่มีรายการย่อย → คืน null (จองได้เลยตามพฤติกรรมเดิม) · ค่าเริ่มต้น = รายการแรก
  const itemSelect = (serviceId, value, set) => {
    const items = (svc(serviceId).items || []);
    if (!items.length) return null;
    return (
      <div className="form-field"><label>แพ็กเกจ *</label>
        <select className="form-select" value={value || items[0].id} onChange={(e) => set(e.target.value)}>
          {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
      </div>
    );
  };
  async function revealContact(code) {
    if (revealed[code]) return;
    try { const r = await api(`/api/bookings/${code}/reveal`); setRevealed((m) => ({ ...m, [code]: r })); }
    catch (e) { alert(e.message); }
  }
  // ปุ่ม 👁 — แสดงเฉพาะรายการที่มีค่าจริงและยังไม่ reveal (กดแล้ว server บันทึกประวัติการเข้าถึง)
  function RevealBtn({ b }) {
    if (revealed[b.code] || !(b.phoneMasked || b.emailMasked)) return null;
    return <button type="button" className="btn btn-ghost btn-sm" title="เปิดดูเบอร์/อีเมล (มีการบันทึกประวัติการเข้าถึง)" onClick={(e) => { e.stopPropagation(); revealContact(b.code); }}><IconEye /></button>;
  }
  // ลบข้อมูลส่วนบุคคลของ 1 คิวตามคำขอผู้ป่วย (right to erasure) — admin เท่านั้น
  async function eraseBooking(code) {
    if (!confirm(`ลบข้อมูลส่วนบุคคลของคิว ${code} ตามคำขอ PDPA?\nชื่อ/เบอร์/อีเมล/หมายเหตุ จะถูกลบถาวร (คงเลขคิวและสถานะไว้เพื่อสถิติ) — ระบบบันทึก audit ทุกครั้ง`)) return;
    try {
      await api(`/api/bookings/${code}/erase`, { method: "POST" });
      setDetail(null);
      setRevealed((m) => { const n = { ...m }; delete n[code]; return n; });
      fetchQueuePage(queue.page, queue.size);
      if (tab === "upcoming") fetchUpcomingPage(upcoming.page, upcoming.size);
      alert("ลบข้อมูลส่วนบุคคลแล้ว ✓ (ดูรายละเอียดในประวัติการใช้งาน)");
    } catch (e) { alert(e.message); }
  }

  // แก้หมายเหตุของคิวที่จองมาแล้ว (เขียนทับ) — บันทึกแล้วปรับทั้ง popup และตารางให้เห็นผลทันที
  async function saveNote() {
    if (!detail || !noteEdit) return;
    setNoteEdit((v) => ({ ...v, busy: true, err: "" }));
    try {
      const { booking } = await api("/api/bookings/" + detail.code, { method: "PATCH", body: JSON.stringify({ note: noteEdit.value.trim() }) });
      setDetail((d) => (d && d.code === booking.code ? { ...d, note: booking.note || "" } : d));
      setNoteEdit(null);
      fetchQueuePage(queue.page, queue.size);
      fetchUpcomingPage(upcoming.page, upcoming.size);
    } catch (e) {
      setNoteEdit((v) => (v ? { ...v, busy: false, err: e.message } : v));
    }
  }
  // ปฏิทินในโมดัลเจ้าหน้าที่ (คิวชุด/เลื่อนนัด/นัดคำขอรอนัดหมาย) ปิดวันที่บริการนั้นไม่เปิด
  const dayDisabled = useCallback((serviceId) => (d) => !svcDays(getService(services, serviceId)).includes(d.getDay()), [services]);

  // ปฏิทินว่าง — โหลดข้อมูลที่นั่งคงเหลือของทั้งเดือน (รวมช่องว่างเกินเดือนที่ปฏิทิน 6 สัปดาห์แสดง)
  const loadCalendar = useCallback(async (monthDate) => {
    const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    start.setDate(1 - ((start.getDay() + 6) % 7)); // ถอยไปวันจันทร์ก่อนหน้าวันที่ 1 (สัปดาห์ไทยเริ่มจันทร์)
    const end = new Date(start);
    end.setDate(start.getDate() + 41);
    try {
      setCalData(await api(`/api/calendar?from=${toISO(start)}&to=${toISO(end)}`));
    } catch (e) { alert(e.message); }
  }, []);
  useEffect(() => { if (tab === "calendar") loadCalendar(calMonth); }, [tab, calMonth, loadCalendar]);

  // ---------- เริ่มระบบ ----------
  useEffect(() => {
    (async () => {
      let user;
      try {
        ({ user } = await api("/api/me"));
        setMe(user);
        document.title = "หน้าเจ้าหน้าที่ — " + CONFIG.hospitalName;
      } catch { router.replace("/login"); return; }
      try {
        // admin ดึงชุดเต็มไว้แก้ไข (view=admin ต้อง services.manage) — เจ้าหน้าที่อื่น (cs/sale/agency)
        // ดึงชุดรับคิว view=staff (ครบทุกบริการ ตัด base64) ไม่งั้นโดน 403 แล้วทั้งหน้าโหลดไม่ได้
        const [a, b] = await Promise.all([
          api(can(user.role, "services.manage") ? "/api/services?view=admin" : "/api/services?view=staff"),
          api("/api/slots"),
        ]);
        setServices(a.services);
        setSvcVersion(a.version ?? 0);
        setGlobalSlots(b.slots);
      } catch (e) {
        if (e && e.status === 401) router.replace("/login");
        else alert("โหลดข้อมูลไม่สำเร็จ: " + (e && e.message ? e.message : e));
        return;
      }
      api("/api/agencies").then(({ agencies: ag }) => setAgencies(ag)).catch(() => {}); // ครั้งแรกจะ seed จาก config + โค้ดที่พบในคิวให้อัตโนมัติ
      api("/api/config").then(({ daysAhead, upcoming, channels, retentionDays }) => {
        setDaysAheadVal(daysAhead);
        setDaysAheadOrig(daysAhead);
        if (retentionDays) { setRetentionVal(retentionDays); setRetentionOrig(retentionDays); }
        if (upcoming) { setUpCfg(upcoming); setUpCfgOrig(upcoming); }
        if (Array.isArray(channels) && channels.length) { setChCfg(channels); setChEdit([...channels]); }
      }).catch(() => {});
    })();
  }, [router]);

  // โหลดข้อมูลไม่ได้ (เช่น token หมดอายุเพราะ server restart) ต้องแจ้งให้เห็น ไม่ปล่อยเงียบ
  // ให้ปุ่มกดแล้ว "ไม่มีอะไรเกิดขึ้น" — 401 เด้งไปหน้าล็อกอิน, error อื่นเด้งข้อความ
  const handleLoadError = useCallback((e) => {
    if (e && e.status === 401) router.replace("/login");
    else alert("โหลดข้อมูลไม่สำเร็จ: " + (e && e.message ? e.message : e));
  }, [router]);

  const fetchQueuePage = useCallback(async (page, size, filters) => {
    const request = ++queueRequest.current;
    // กรองบางส่วนที่ผู้เรียกส่งมา (เช่นหลังบันทึก walk-in อยากกระโดดไปดูวันนั้น) ยังคงค่าตัวกรองอื่นจาก state เดิม
    const f = Object.assign({ mode: dateF.mode, date: dateF.date, from: dateF.from, to: dateF.to, services: queueServiceIds, status: statusFilter, agency: agencyFilter, channel: channelFilter, source: sourceFilter, q: qSearch }, filters || {});
    const params = new URLSearchParams();
    if (f.q) params.set("q", f.q);
    else if (f.mode === "all") { /* ทุกวัน — ไม่ส่งเงื่อนไขวันที่ */ }
    else if (f.mode === "range") {
      if (f.from) params.set("from", f.from);
      if (f.to) params.set("to", f.to);
    } else if (f.date) params.set("date", f.date);
    for (const id of f.services) params.append("service", id);
    if (f.status && f.status !== "all") params.set("status", f.status);
    if (f.agency && f.agency !== "all") params.set("agency", f.agency);
    if (f.channel && f.channel !== "all") params.set("channel", f.channel);
    if (f.source && f.source !== "all") params.set("source", f.source);
    params.set("page", page); params.set("pageSize", size);
    let rows, stats, pagination, agencyCodes;
    try {
      ({ bookings: rows, stats, pagination, agencyCodes } = await api("/api/bookings?" + params));
    } catch (e) {
      if (request === queueRequest.current) handleLoadError(e);
      return;
    }
    if (request !== queueRequest.current) return;
    if (Array.isArray(agencyCodes)) setAgencyCodesLive(agencyCodes);
    const total = pagination ? pagination.total : (stats ? stats.total : rows.length);
    const totalPages = pagination ? pagination.totalPages : Math.max(1, Math.ceil(total / size));
    const p = Math.min(page, totalPages);
    if (!rows.length && page > totalPages) return fetchQueuePage(totalPages, size, filters);
    setQueue((v) => ({ rows, stats, page: p, size, total }));
  }, [dateF, queueServiceIds, statusFilter, agencyFilter, channelFilter, sourceFilter, qSearch, handleLoadError]);

  const fetchUpcomingPage = useCallback(async (page, size, service) => {
    const params = new URLSearchParams();
    const svcF = service !== undefined ? service : serviceFilter;
    if (svcF !== "all") params.set("service", svcF);
    if (upWhen !== "all") params.set("when", upWhen);
    if (upCall !== "all") params.set("call", upCall);
    params.set("page", page); params.set("pageSize", size);
    let list, calls, pagination;
    try {
      ({ bookings: list, calls, pagination } = await api("/api/upcoming?" + params));
    } catch (e) { handleLoadError(e); return; }
    const total = pagination ? pagination.total : 0;
    const totalPages = pagination ? pagination.totalPages : Math.max(1, Math.ceil(total / size));
    const p = Math.min(page, totalPages);
    if (!list.length && page > totalPages) return fetchUpcomingPage(totalPages, size, service);
    setUpcoming((v) => ({ rows: list, calls, page: p, size, total }));
  }, [serviceFilter, upWhen, upCall, handleLoadError]);

  // ป้ายแดงเมนู "นัดที่กำลังจะถึง": นับเฉพาะนัดที่ยังไม่ได้โทรยืนยัน (กด "โทรแล้ว" แล้วตัวเลขต้องลดลง)
  const fetchUpBadge = useCallback(async () => {
    try {
      const { pagination } = await api("/api/upcoming?call=pending&pageSize=1");
      setUpBadge(pagination ? pagination.total : 0);
    } catch { /* ป้ายเป็นตัวเลขเสริม — โหลดพลาดก็เงียบ ๆ ไม่ต้องรบกวนผู้ใช้ */ }
  }, []);

  // แท็บรอนัดหมาย: โชว์เฉพาะที่ยัง "รอนัดหมาย" เป็นค่าเริ่มต้น — นัดเสร็จ (confirmed) หายจากลิสต์งานทันที จะดูย้อนหลังได้ผ่านตัวกรอง
  const [cbStatus, setCbStatus] = useState("pending");
  const fetchCallbacksPage = useCallback(async (page, size) => {
    const params = new URLSearchParams();
    params.set("callback", "1");
    if (serviceFilter !== "all") params.set("service", serviceFilter);
    if (cbStatus !== "all") params.set("status", cbStatus);
    params.set("page", page); params.set("pageSize", size);
    let rows, pagination;
    try {
      ({ bookings: rows, pagination } = await api("/api/bookings?" + params));
    } catch (e) { handleLoadError(e); return; }
    const total = pagination ? pagination.total : 0;
    const totalPages = pagination ? pagination.totalPages : Math.max(1, Math.ceil(total / size));
    const p = Math.min(page, totalPages);
    if (!rows.length && page > totalPages) return fetchCallbacksPage(totalPages, size);
    setCb({ rows, page: p, size, total });
  }, [serviceFilter, cbStatus, handleLoadError]);
  // สลับตัวกรองสถานะในแท็บรอนัดหมาย → โหลดหน้า 1 ใหม่ทันที (effect บูตหลักกันซ้ำด้วย bootedRef)
  useEffect(() => { if (me) fetchCallbacksPage(1, 20); }, [cbStatus]);

  // หน้ารายงาน — เลือกช่วงได้: 7/30/90 วันล่าสุด, ทั้งหมด (repDays) หรือระบุช่วงวันที่เอง (repCustom: กรอกครบทั้งคู่จึงใช้)
  const [repDays, setRepDays] = useState("30");
  const [repCustom, setRepCustom] = useState({ from: "", to: "" });
  // tooltip ลอยติดเมาส์บนกราฟแนวโน้มรายวัน — { date, x, y } เก็บวันที่ของแท่ง + พิกัดเคอร์เซอร์
  const [repHover, setRepHover] = useState(null);
  function repMove(e) {
    const col = e.target && e.target.closest ? e.target.closest(".rep-bar-col") : null;
    if (!col || !col.dataset.date) { setRepHover(null); return; }
    setRepHover({ date: col.dataset.date, x: e.clientX, y: e.clientY });
  }
  const loadReports = useCallback(async () => {
    if (!me || !can(me.role, "report.view")) return; // รายงานเป็นสิทธิ์แอดมิน — ผู้ไม่มีสิทธิ์ข้ามการโหลดเงียบ ๆ (กัน 403 ตอน action อื่นเรียกตาม)
    let rep;
    try {
      rep = repCustom.from && repCustom.to
        ? await api(`/api/report?from=${repCustom.from}&to=${repCustom.to}`)
        : await api("/api/report?days=" + repDays);
    } catch (e) { handleLoadError(e); return; }
    setReports(rep);
  }, [me, repDays, repCustom, handleLoadError]);
  useEffect(() => { if (tab === "report") loadReports(); }, [tab, loadReports]);

  // ประวัติการใช้งาน (เมนูแยก — admin เท่านั้น) โหลด audit ทั้งก้อน (เก็บสูงสุด 5,000 รายการ) มากรองฝั่ง client
  const loadLogs = useCallback(async () => {
    try {
      const { logs: l } = await api("/api/logs");
      setLogs(l);
    } catch (e) { handleLoadError(e); }
  }, [handleLoadError]);

  // แท็บจัดการผู้ใช้ (admin เท่านั้น)
  const fetchUsers = useCallback(async () => {
    try {
      const { users } = await api("/api/users");
      setStaff(users);
    } catch (e) { handleLoadError(e); }
  }, [handleLoadError]);

  // โหลดครั้งแรกเมื่อ services/me พร้อม
  const bootedRef = useRef(false);
  useEffect(() => {
    if (bootedRef.current || !services.length || !me) return;
    bootedRef.current = true;
    fetchQueuePage(1, 20);
    if (me.role === "agency") return; // บัญชีตัวแทน: โหลดแค่ตารางคิวของตัวเอง — ที่เหลือเป็นเมนูเจ้าหน้าที่ (API จะตอบ 403)
    fetchUpcomingPage(1, 20);
    fetchUpBadge();
    fetchCallbacksPage(1, 20);
    loadReports();
    if (can(me.role, "logs.view")) loadLogs();
  }, [services, me, fetchQueuePage, fetchUpcomingPage, fetchUpBadge, fetchCallbacksPage, loadReports, loadLogs]);

  // ฟิลเตอร์เปลี่ยน → กลับหน้า 1
  useEffect(() => {
    if (!bootedRef.current) return;
    fetchQueuePage(1, queue.size);
  }, [dateF, queueServiceIds, statusFilter, agencyFilter, channelFilter, sourceFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!bootedRef.current) return;
    fetchUpcomingPage(1, upcoming.size);
  }, [serviceFilter, upWhen, upCall]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!bootedRef.current) return;
    fetchCallbacksPage(1, cb.size);
  }, [serviceFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // ค้นหาแบบ debounce
  useEffect(() => {
    if (!bootedRef.current) return;
    const t = setTimeout(() => fetchQueuePage(1, queue.size), 300);
    return () => clearTimeout(t);
  }, [qSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  // เข้าเมนูประวัติการใช้งาน / จัดการผู้ใช้ → ดึงข้อมูลใหม่ให้สด / ตัวกรองเปลี่ยน → กลับไปหน้า 1
  useEffect(() => {
    if (tab === "history" && me && can(me.role, "logs.view")) loadLogs();
    if (tab === "users" && me && can(me.role, "users.manage")) fetchUsers();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLogPage(1); }, [logF]);
  // สลับ popup รายละเอียดคิว (เปิด/ปิด/เปลี่ยนคิว) → ปิดโหมดแก้หมายเหตุเสมอ กันข้อความค้างจากคิวก่อนหน้า
  useEffect(() => { setNoteEdit(null); }, [detail && detail.code]); // eslint-disable-line react-hooks/exhaustive-deps

  // ตัวเลือกตัวกรองประวัติใช้ข้อมูลจริง — มีกิจกรรม/ผู้ใช้แบบไหนใน audit จึงมีให้เลือกแบบนั้น (เรียงตามชื่อไทยที่แสดง)
  const logActions = useMemo(() => [...new Set(logs.map((l) => l.action))].sort((a, b) => (ACT[a] || a).localeCompare(ACT[b] || b, "th")), [logs]);
  const logUsers = useMemo(() => [...new Set(logs.map((l) => l.user))].sort(), [logs]);
  const filteredLogs = useMemo(() => {
    const q = logF.q.trim().toLowerCase();
    return logs.filter((l) => {
      if (logF.action !== "all" && l.action !== logF.action) return false;
      if (logF.user !== "all" && l.user !== logF.user) return false;
      if (logF.range !== "all") {
        const at = new Date(l.at);
        if (logF.range === "today") { if (at.toDateString() !== new Date().toDateString()) return false; }
        else if (Date.now() - at.getTime() > Number(logF.range) * 864e5) return false;
      }
      if (q && !((l.detail || "").toLowerCase().includes(q) || l.user.toLowerCase().includes(q) || (ACT[l.action] || l.action).toLowerCase().includes(q))) return false;
      return true;
    });
  }, [logs, logF]);

  // ---------- ปุ่มจัดการในแถว ----------
  async function rowAction(code, act) {
    try {
      await api("/api/bookings/" + code, { method: "PATCH", body: JSON.stringify({ status: act }) });
      fetchQueuePage(queue.page, queue.size); // รีเฟรชหน้าเดิมที่ดูอยู่
      fetchUpcomingPage(upcoming.page, upcoming.size); // ตัวเลขนัดที่กำลังจะถึงบนเมนูเปลี่ยนตาม
      fetchUpBadge();
      loadReports();
    } catch (e) { alert(e.message); }
  }

  async function openResched(code) {
    try {
      const { bookings } = await api("/api/bookings?q=" + code);
      const b = bookings.find((x) => x.code === code);
      if (!b) return;
      const curItem = (svc(b.serviceId).items || []).find((i) => i.id === b.itemId);
      setResched({
        code, serviceId: b.serviceId, itemId: b.itemId || "",
        info: `${b.name} · ${svc(b.serviceId).name}${curItem ? " · " + curItem.name : ""} · ปัจจุบัน ${b.date ? fmtFullTh(b.date) + " " + b.time + " น." : "รอนัดหมาย (ยังไม่มีวัน–เวลา)"}`,
        date: b.date, time: b.time, times: [], err: "",
      });
      // เติมช่วงเวลาของวันเดิมเฉพาะกรณีที่วันนั้นยังอยู่ในช่วงจอง (คิวเก่า/คิวรอนัดหมาย = วันว่างหรือผ่านไปแล้ว —
      // API จะตอบ 400 "bad request" ทำให้เด้ง alert ทุกครั้งที่กด "เลื่อน" · เลื่อนไปวันใหม่แล้วระบบจะโหลดช่วงเอง)
      if (b.date && b.date >= toISO(new Date())) {
        try {
          const { slots } = await api(`/api/availability?service=${b.serviceId}&date=${b.date}`);
          setResched((r) => r && { ...r, times: slots });
        } catch { /* ไม่มีช่วงเวลาเดิมให้เทียบ — ปล่อยให้ผู้ใช้เลือกวันใหม่ */ }
      }
    } catch (e) { alert(e.message); }
  }

  async function reschedFill(date) {
    const b = { ...resched, date };
    setResched(b);
    const { bookings } = await api("/api/bookings?q=" + b.code);
    const bk = bookings.find((x) => x.code === b.code);
    if (!bk || !date) return;
    try {
      const { slots } = await api(`/api/availability?service=${bk.serviceId}&date=${date}`);
      setResched((r) => r && { ...r, times: slots, time: date === bk.date ? bk.time : "", err: "" });
    } catch (e) {
      // วันนอกช่วงจอง (เช่นพิมพ์ย้อนหลัง) — แสดงเตือนในโมดัลแทน popup เด้งใส่หน้า
      setResched((r) => r && { ...r, times: [], time: "", err: e.message });
    }
  }

  async function submitResched(e) {
    e.preventDefault();
    try {
      await api("/api/bookings/" + resched.code, { method: "PATCH", body: JSON.stringify({ date: resched.date, time: resched.time, itemId: resched.itemId || undefined }) });
      setResched(null);
      fetchQueuePage(queue.page, queue.size);
      fetchUpcomingPage(upcoming.page, upcoming.size);
      fetchUpBadge(); // เลื่อนออกนอกช่วง → ป้ายลด
    } catch (err) {
      setResched((r) => r && { ...r, err: err.message });
    }
  }

  // ---------- walk-in (รับ prefill จากคำขอรอนัดหมายได้) ----------
  async function openWalkin(prefill) {
    const active = services.filter((s) => s.active !== false);
    const serviceId = (prefill && prefill.service) || (active[0] ? active[0].id : "");
    setWalkin({
      name: prefill ? (prefill.name || "") : "",
      phone: prefill ? (prefill.phone || "") : "",
      email: prefill ? (prefill.email || "") : "",
      service: serviceId, itemId: (prefill && prefill.itemId) || "", date: toISO(new Date()), time: "", times: [],
      note: prefill ? (prefill.note || "") : "", agency: "", channel: "",
      cbCode: prefill ? prefill.cbCode : undefined,
    });
    await fillWalkinTimes(serviceId, toISO(new Date()));
  }
  async function fillWalkinTimes(serviceId, date) {
    const day = date || toISO(new Date());
    const { slots } = await api(`/api/availability?service=${serviceId}&date=${day}`);
    // วันนี้: walk-in รับได้ทุกช่วง (แม้ออนไลน์เต็มหรือเวลาผ่านแล้ว) — คนมาแล้วต้องรับ เริ่มที่ช่วงถัดไป
    // วันอื่น: เริ่มที่ช่วงแรกที่ยังว่างตามปกติ
    let def = "";
    if (day === toISO(new Date())) {
      const hhmm = nowHHMM();
      const upcoming = slots.filter((x) => x.time.replace(":", "") > hhmm);
      def = upcoming[0] ? upcoming[0].time : (slots.length ? slots[slots.length - 1].time : "");
    } else {
      const open = slots.filter((x) => x.remaining > 0);
      def = open[0] ? open[0].time : (slots.length ? slots[0].time : "");
    }
    setWalkin((w) => w && { ...w, times: slots, time: def, date: day });
  }
  async function submitWalkin(e) {
    e.preventDefault();
    const w = walkin;
    if (!w.name.trim()) return setWalkin({ ...w, touched: { ...w.touched, name: true } });
    try {
      const r = await api("/api/walkin", { method: "POST", body: JSON.stringify({
        serviceId: w.service, itemId: w.itemId || undefined, date: w.date || toISO(new Date()), time: w.time, name: w.name.trim(), phone: w.phone.trim(),
        email: w.email.trim() || undefined, note: (w.note || "").trim() || undefined, agencyCode: w.agency.trim().toUpperCase() || undefined, channel: w.channel || undefined,
      })});
      setWalkin(null);
      const day = w.date || toISO(new Date());
      setDateF((v) => ({ ...v, mode: "single", date: day }));
      setQSearch("");
      fetchQueuePage(1, queue.size, { mode: "single", date: day, q: "" });
      loadReports();
      alert("บันทึกคิวแล้ว: " + r.code + " (คิวที่ " + r.qno + ")");
      // ถ้าจองจากคำขอรอนัดหมาย — ทำเครื่องหมายคำขอนั้นว่านัดแล้ว
      if (w.cbCode) {
        try {
          await api("/api/bookings/" + w.cbCode, { method: "PATCH", body: JSON.stringify({ status: "confirmed" }) });
        } catch {}
        fetchCallbacksPage(1, cb.size);
      }
    } catch (err) { alert(err.message); }
  }

  // ---------- คำขอรอนัดหมาย ----------
  // โทรแล้วได้เวลาแน่นอน → นัดเวลาตรง ๆ บนคำขอ (เซฟวัน+เวลา คำขอกลายเป็นนัดจริง ไม่สร้างคิวซ้ำ)
  function openCbSched(b) {
    const s = svc(b.serviceId);
    const slots = (s.slots && s.slots.length ? s.slots : globalSlots);
    setCbSched({ code: b.code, serviceId: b.serviceId, itemId: b.itemId || "", info: `${b.name} · ${s.name} · ${contactShow(b)}`, slots, date: b.date || toISO(new Date()), time: b.time || "", err: "" });
  }
  async function submitCbSched(e) {
    e.preventDefault();
    const m = cbSched;
    if (!m.date) { setCbSched({ ...m, err: "เลือกวันที่นัดก่อน" }); return; }
    if (!m.time) { setCbSched({ ...m, err: "เลือกเวลานัดก่อน" }); return; }
    try {
      await api("/api/bookings/" + m.code, { method: "PATCH", body: JSON.stringify({ status: "confirmed", date: m.date, time: m.time, itemId: m.itemId || undefined }) });
      setCbSched(null);
      fetchCallbacksPage(cb.page, cb.size);
      fetchQueuePage(1, queue.size);      // คำขอที่มีวันนัดแล้วจะโผล่ในตารางคิวของวันนั้น
      fetchUpcomingPage(1, upcoming.size); // และในแท็บนัดที่กำลังจะถึง
      fetchUpBadge();
      loadReports();
    } catch (err) { setCbSched({ ...m, err: err.message }); }
  }
  async function cbAction(code, act) {
    try {
      await api("/api/bookings/" + code, { method: "PATCH", body: JSON.stringify({ status: act }) });
      fetchCallbacksPage(cb.page, cb.size);
      fetchUpBadge(); // คำขอกลายเป็นนัดจริง → ป้ายเพิ่ม
      loadReports();
    } catch (e) { alert(e.message); }
  }

  // ---------- รับคิวเป็นชุด ----------
  async function openBatch() {
    const active = services.filter((s) => s.active !== false);
    setBatch({
      agency: "", service: active[0] ? active[0].id : "", date: toISO(new Date(Date.now() + 864e5)),
      itemId: "", time: "", times: [], note: "", people: [{ name: "", contact: "", note: "" }],
    });
    await fillBatchTimes(active[0] ? active[0].id : "", toISO(new Date(Date.now() + 864e5)));
  }
  async function fillBatchTimes(serviceId, date) {
    const { slots } = await api(`/api/availability?service=${serviceId}&date=${date}`);
    const hhmm = nowHHMM();
    const isToday = date === toISO(new Date());
    const ok = slots.filter((x) => x.remaining > 0 && !(isToday && x.time.replace(":", "") <= hhmm));
    setBatch((b) => b && { ...b, times: ok, time: ok[0] ? ok[0].time : "" });
  }
  async function submitBatch(e) {
    e.preventDefault();
    const b = batch;
    // แถวรายชื่อทีละคน: ช่องติดต่อใส่เบอร์หรืออีเมลก็ได้ (ระบบแยกให้เองตามรูปแบบ)
    const rows = (b.people || [])
      .map((p) => {
        const contact = String(p.contact || "").trim();
        const isEmail = emailOk(contact);
        return { name: String(p.name || "").trim(), phone: isEmail ? "" : contact, email: isEmail ? contact : "", note: String(p.note || "").trim() };
      })
      .filter((r) => r.name);
    if ((!isAg && !b.agency.trim()) || !rows.length) { setBatch({ ...b, invalid: (!isAg && !b.agency.trim()) || !rows.length }); return; }
    try {
      const r = await api("/api/batch", { method: "POST", body: JSON.stringify({
        agencyCode: isAg ? undefined : b.agency.trim(), serviceId: b.service, itemId: b.itemId || undefined, date: b.date, time: b.time,
        note: (b.note || "").trim() || undefined, rows,
      })});
      setBatch(null);
      setDateF((v) => ({ ...v, mode: "single", date: b.date }));
      setQSearch("");
      fetchQueuePage(1, queue.size, { mode: "single", date: b.date, q: "" });
      loadReports();
      alert(`บันทึก ${r.count} คิวจากตัวแทน ${(isAg ? me.agencyCode : b.agency.trim().toUpperCase())} เรียบร้อย`);
    } catch (err) { alert(err.message); }
  }

  // ---------- นำเข้า Excel/CSV ----------
  async function onImportFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 3e6) { alert("ไฟล์ใหญ่เกินไป (รับสูงสุด ~3 MB)"); e.target.value = ""; return; }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const r = await api("/api/agency-import/parse", { method: "POST", body: JSON.stringify({ filename: f.name, data: btoa(bin) }) });
      setImp((v) => ({ ...v, rows: r.rows }));
    } catch (err) { alert(err.message); e.target.value = ""; }
  }
  async function submitImport(e) {
    e.preventDefault();
    const okRows = imp.rows.filter((r) => r.ok).map((r) => r.raw);
    if ((!isAg && !imp.agency.trim()) || !okRows.length) { setImp({ ...imp, invalid: !isAg && !imp.agency.trim() }); return; }
    try {
      const r = await api("/api/agency-import", { method: "POST", body: JSON.stringify({ agencyCode: isAg ? undefined : imp.agency.trim(), rows: okRows }) });
      setImp(null);
      if (impFileRef.current) impFileRef.current.value = "";
      if (r.firstDate) { setDateF((v) => ({ ...v, mode: "single", date: r.firstDate })); setQSearch(""); fetchQueuePage(1, queue.size, { mode: "single", date: r.firstDate, q: "" }); }
      else fetchQueuePage(queue.page, queue.size);
      loadReports();
      let msg = `นำเข้าสำเร็จ ${r.count} คิวจากตัวแทน ${(isAg ? me.agencyCode : imp.agency.trim().toUpperCase())}`;
      if (r.skipped && r.skipped.length) {
        msg += `\n\nข้าม ${r.skipped.length} แถว:\n` + r.skipped.slice(0, 10).map((s) => `• แถวที่ ${s.row} ${s.name || ""}: ${s.error}`).join("\n");
        if (r.skipped.length > 10) msg += `\n… และอีก ${r.skipped.length - 10} แถว`;
      }
      alert(msg);
    } catch (err) { alert(err.message); }
  }

  // ---------- ส่งออก CSV (admin เท่านั้น — PDPA) ผ่าน fetch + blob แนบ httpOnly cookie อัตโนมัติ ----------
  async function exportCsv() {
    try {
      const qs = new URLSearchParams(dateF.mode === "range"
        ? `?from=${encodeURIComponent(dateF.from || "")}&to=${encodeURIComponent(dateF.to || "")}`
        : dateF.mode === "all" ? "?all=1"
        : `?date=${encodeURIComponent(dateF.date || "")}`);
      for (const id of queueServiceIds) qs.append("service", id);
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (agencyFilter !== "all") qs.set("agency", agencyFilter);
      if (channelFilter !== "all") qs.set("channel", channelFilter);
      if (sourceFilter !== "all") qs.set("source", sourceFilter);
      const res = await fetch("/api/export.csv?" + qs, { credentials: "same-origin" });
      if (res.status === 403) { alert("ส่งออกไฟล์ได้เฉพาะผู้ดูแลระบบ (admin) — PDPA จำกัดการนำข้อมูลผู้ป่วยออกนอกระบบ"); return; }
      if (!res.ok) { alert("ส่งออกไม่สำเร็จ (HTTP " + res.status + ")"); return; }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = dateF.mode === "range"
        ? `queue-${dateF.from || "start"}-to-${dateF.to || "now"}.csv`
        : `queue-${dateF.date || "today"}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
      loadReports();
    } catch (e) { alert(e.message); }
  }

  // ---------- จัดการบริการ ----------
  async function saveServicesList(list) {
    try {
      const res = await api("/api/services", { method: "PUT", body: JSON.stringify({ services: list, version: svcVersion }) });
      setServices(res.services);
      setSvcVersion(res.version ?? svcVersion);
      fetchQueuePage(queue.page, queue.size);
      return true;
    } catch (err) {
      if (err.status === 409) {
        // ข้อมูลถูกแก้โดยผู้อื่น/แท็บอื่นก่อนหน้า — โหลดของล่าสุดมาแทนทันที (กันถือข้อมูลเก่าค้างไว้)
        // แล้วให้ผู้ใช้ตรวจทาน/กดบันทึกใหม่ บนฐานข้อมูลล่าสุดแทนของเก่า
        alert(err.message);
        try { const a = await api("/api/services?view=admin"); setServices(a.services); setSvcVersion(a.version ?? 0); } catch {}
      } else alert(err.message);
      return false;
    }
  }
  // ---------- จัดการตัวแทน (master data) ----------
  async function saveAgenciesList(list, genFor) {
    try {
      const res = await api("/api/agencies", { method: "PUT", body: JSON.stringify(Object.assign({ agencies: list }, Array.isArray(genFor) ? { genFor } : {})) });
      setAgencies(res.agencies);
      if (Array.isArray(res.credentials) && res.credentials.length) setCreds(res.credentials); // รหัสผ่านโผล่ครั้งเดียวหลังสร้างบัญชี
    } catch (err) { alert(err.message); }
  }
  function openAgencyModal(a) {
    setAgencyModal({ id: a ? a.id : null, code: a ? a.code : "", name: a ? a.name : "", contact: a ? (a.contact || "") : "", password: "", invalid: false });
  }
  async function submitAgency(e) {
    e.preventDefault();
    const m = agencyModal;
    const code = m.code.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
    const pw = m.password.trim();
    if (!/^[A-Z0-9-]{2,20}$/.test(code) || !m.name.trim() || (pw && pw.length < 6)) { setAgencyModal({ ...m, code, invalid: true }); return; }
    const list = agencies.map((x) => ({ id: x.id, code: x.code, name: x.name, contact: x.contact, active: x.active }));
    if (m.id) {
      const t = list.find((x) => x.id === m.id);
      t.name = m.name.trim(); t.contact = m.contact.trim() || undefined;
    } else {
      if (list.some((x) => x.code === code)) { alert(`มีรหัสตัวแทน ${code} อยู่แล้ว`); setAgencyModal({ ...m, code, invalid: true }); return; }
      list.push({ code, name: m.name.trim(), contact: m.contact.trim() || undefined, password: pw || undefined }); // password = ตั้งเอง (เว้นว่างให้ระบบสุ่ม)
    }
    await saveAgenciesList(list);
    setAgencyModal(null);
  }
  async function agencyAction(act, a) {
    const list = agencies.map((x) => ({ id: x.id, code: x.code, name: x.name, contact: x.contact, active: x.active }));
    const t = list.find((x) => x.id === a.id);
    if (!t) return;
    if (act === "edit") return openAgencyModal(a);
    if (act === "toggle") t.active = t.active === false ? undefined : false;
    if (act === "genAccount") return setGenAcct({ code: a.code, name: a.name, password: "", invalid: false });
    if (act === "delete") {
      const msg = a.bookings ? `ตัวแทน "${a.code}" มีคิวอ้างถึง ${a.bookings} รายการ — ลบข้อมูลหลักแล้วคิวเหล่านั้นยังอยู่ครบ แต่จะแสดงเป็นรหัสโดยไม่มีชื่อ\nยืนยันการลบ?` : `ลบตัวแทน "${a.code} — ${a.name}"?`;
      if (!confirm(msg)) return;
      return saveAgenciesList(list.filter((x) => x.id !== a.id));
    }
    saveAgenciesList(list);
  }
  // ยืนยันสร้างบัญชีจากโมดัล 🔑 — รหัสผ่านเว้นว่าง = ระบบสุ่ม
  async function submitGenAcct(e) {
    e.preventDefault();
    const m = genAcct;
    const pw = m.password.trim();
    if (pw && pw.length < 6) { setGenAcct({ ...m, invalid: true }); return; }
    const list = agencies.map((x) => ({ id: x.id, code: x.code, name: x.name, contact: x.contact, active: x.active }));
    setGenAcct(null);
    await saveAgenciesList(list, [{ code: m.code, password: pw || undefined }]);
  }
  function openSvcModal(s) {
    if (!can(me.role, "services.manage")) { alert("เฉพาะผู้ดูแลระบบที่แก้ไขบริการได้"); return; }
    setSvcModal({
      id: s ? s.id : null,
      mode: s ? (s.bookingMode || "slot") : "slot",
      icon: s ? s.icon : "🩺", name: s ? s.name : "", desc: s ? s.desc : "", cap: s ? (s.capacity || 4) : 4,
      nameEn: s ? (s.nameEn || "") : "", descEn: s ? (s.descEn || "") : "",
      nameMy: s ? (s.nameMy || "") : "", descMy: s ? (s.descMy || "") : "",
      image: s ? (s.image || "") : "", category: s ? (s.category || "") : "",
      categoryEn: s ? (s.categoryEn || "") : "", categoryMy: s ? (s.categoryMy || "") : "",
      items: s ? s.items.map((i) => ({ name: i.name, nameEn: i.nameEn || "", nameMy: i.nameMy || "", price: i.price, image: i.image || "", detail: i.detail || "", detailEn: i.detailEn || "", detailMy: i.detailMy || "", prep: i.prep || "", prepEn: i.prepEn || "", prepMy: i.prepMy || "" })) : [{ name: "", nameEn: "", nameMy: "", price: 0, image: "", detail: "", detailEn: "", detailMy: "", prep: "", prepEn: "", prepMy: "" }],
      slotsWorking: s && Array.isArray(s.slots) ? [...s.slots] : null,
      slotMode: s && s.slotsByDay && Object.keys(s.slotsByDay).length ? "perDay" : "uniform",
      perDay: (() => { const base = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 0: [] };
        if (s && s.slotsByDay) for (const [k, v] of Object.entries(s.slotsByDay)) base[k] = Array.isArray(v) ? [...v] : [];
        return base; })(),
      days: svcDays(s), // วันที่ให้บริการ — ค่าเริ่มต้นทุกวัน (จ อ พ พฤ ศ ส อา)
    });
  }
  async function submitSvc(e) {
    e.preventDefault();
    const m = svcModal;
    const rows = m.items.filter((r) => r.name.trim()); // รายการย่อย optional — ไม่มีก็ได้
    if (!m.name.trim()) { setSvcModal({ ...m, invalid: true }); return; }
    const list = services.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) }));
    const icon = m.icon.trim() || "🩺";
    const mode = m.mode === "callback" ? "callback" : "slot";
    const nameEn = (m.nameEn || "").trim() || undefined, descEn = (m.descEn || "").trim() || undefined;
    const nameMy = (m.nameMy || "").trim() || undefined, descMy = (m.descMy || "").trim() || undefined;
    const image = (m.image || "").trim() || undefined, category = (m.category || "").trim() || undefined;
    const categoryEn = (m.categoryEn || "").trim() || undefined, categoryMy = (m.categoryMy || "").trim() || undefined;
    // เวลาให้บริการ: perDay = ตั้งรายวัน (วันที่ไม่มีเวลา = ปิด) / uniform = วันเปิด + ชุดเวลาเดียวทุกวัน
    const perDay = mode !== "callback" && m.slotMode === "perDay";
    const perDayObj = {};
    if (perDay) for (const d of DAY_ORDER) perDayObj[String(d)] = [...(m.perDay && m.perDay[String(d)] ? m.perDay[String(d)] : [])].sort();
    // เลือกครบ 7 วัน = เก็บเป็นไม่มีค่า days (เปิดทุกวัน) ให้ข้อมูลเบาและเข้ากับบริการเดิม
    let dayList = DAY_ORDER.filter((d) => (Array.isArray(m.days) ? m.days : ALL_DAYS).includes(d));
    if (perDay) dayList = DAY_ORDER.filter((d) => perDayObj[String(d)].length);
    if (mode !== "callback" && !dayList.length) { alert(perDay ? "ต้องตั้งเวลาอย่างน้อย 1 วัน (โหมดรายวัน)" : "ต้องเลือกวันให้บริการอย่างน้อย 1 วัน"); return; }
    if (m.id) {
      const s = list.find((x) => x.id === m.id);
      if (!s) { alert("บริการนี้ถูกลบโดยผู้อื่นแล้ว — กรุณาปิดหน้าต่างแก้ไขแล้วตรวจทานรายการบริการใหม่"); setSvcModal(null); return; }
      Object.assign(s, { icon, name: m.name.trim(), desc: m.desc.trim(), nameEn, descEn, nameMy, descMy, image, category, categoryEn, categoryMy, capacity: Math.min(99, Math.max(1, parseInt(m.cap, 10) || 4)), bookingMode: mode });
      s.items = rows.map((r, idx) => ({ id: s.items[idx] ? s.items[idx].id : `${s.id}-it${idx}-${Date.now().toString(36)}`, name: r.name.trim(), nameEn: (r.nameEn || "").trim() || undefined, nameMy: (r.nameMy || "").trim() || undefined, image: (r.image || "").trim() || undefined, detail: (r.detail || "").trim() || undefined, detailEn: (r.detailEn || "").trim() || undefined, detailMy: (r.detailMy || "").trim() || undefined, prep: (r.prep || "").trim() || undefined, prepEn: (r.prepEn || "").trim() || undefined, prepMy: (r.prepMy || "").trim() || undefined, price: Math.max(0, Math.trunc(Number(r.price)) || 0) }));
      if (mode !== "callback") {
        if (perDay) { s.slotsByDay = perDayObj; delete s.slots; }
        else { if (m.slotsWorking !== null) s.slots = [...m.slotsWorking]; else delete s.slots; delete s.slotsByDay; }
        if (dayList.length < 7) s.days = dayList; else delete s.days;
      } else { delete s.slots; delete s.slotsByDay; delete s.days; } // บริการไม่มีเวลานัดไม่ใช้ช่วงเวลา/วัน
    } else {
      const id = "svc-" + Date.now().toString(36);
      list.push({
        id, icon, name: m.name.trim(), desc: m.desc.trim(), nameEn, descEn, nameMy, descMy, image, category, categoryEn, categoryMy, capacity: Math.min(99, Math.max(1, parseInt(m.cap, 10) || 4)), bookingMode: mode,
        items: rows.map((r, idx) => ({ id: `${id}-${idx}`, name: r.name.trim(), nameEn: (r.nameEn || "").trim() || undefined, nameMy: (r.nameMy || "").trim() || undefined, image: (r.image || "").trim() || undefined, detail: (r.detail || "").trim() || undefined, detailEn: (r.detailEn || "").trim() || undefined, detailMy: (r.detailMy || "").trim() || undefined, prep: (r.prep || "").trim() || undefined, prepEn: (r.prepEn || "").trim() || undefined, prepMy: (r.prepMy || "").trim() || undefined, price: Math.max(0, Math.trunc(Number(r.price)) || 0) })),
        ...(mode !== "callback"
          ? (perDay
            ? { slotsByDay: perDayObj }
            : (m.slotsWorking !== null ? { slots: [...m.slotsWorking] } : {}))
          : {}),
        ...(mode !== "callback" && dayList.length < 7 ? { days: dayList } : {}),
      });
    }
    const ok = await saveServicesList(list);
    if (ok) setSvcModal(null); // บันทึกไม่สำเร็จ (เช่น ชนกับคนอื่น — 409) คงหน้าต่างไว้ให้ตรวจทานแล้วบันทึกใหม่บนข้อมูลล่าสุด
  }
  // อ่านไฟล์รูป → ย่อให้กว้างไม่เกิน MAX_W แล้ว export เป็น JPEG base64 data-URL
  // (กันข้อมูลบวมในฐานข้อมูล — รูปใหญ่หลาย MB จะเหลือหลัก ~100KB)
  function readImageAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("อ่านไฟล์ไม่สำเร็จ"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("ไฟล์ไม่ใช่รูปที่รองรับ (ใช้ JPG/PNG/WebP)"));
        img.onload = () => {
          const MAX_W = 900;
          const scale = Math.min(1, MAX_W / (img.width || 1));
          const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // พื้นขาว — กัน PNG โปร่งใสกลายเป็นดำตอนแปลง JPEG
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  async function onSvcImagePick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // reset ให้เลือกไฟล์เดิมซ้ำได้
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setSvcModal((m) => ({ ...m, image: dataUrl }));
    } catch (err) { alert(err.message); }
  }
  // รูปรายการย่อย — ย่อ/แปลงเหมือนรูปบริการ แล้วเก็บลง item.image ของแถวที่ idx
  async function onItemImagePick(idx, e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setSvcModal((m) => ({ ...m, items: m.items.map((x, i) => (i === idx ? { ...x, image: dataUrl } : x)) }));
    } catch (err) { alert(err.message); }
  }
  async function svcAction(act, id) {
    const s = getService(services, id);
    const list = services.map((x) => ({ ...x, items: x.items.map((i) => ({ ...i })) }));
    const target = list.find((x) => x.id === id);
    if (act === "edit") return openSvcModal(s);
    if (act === "toggle") target.active = target.active === false ? true : false;
    if (act === "toggleFront") target.frontHidden = target.frontHidden ? undefined : true; // ซ่อนเฉพาะหน้าบ้าน — admin ยังเลือกจองได้
    if (act === "delete") {
      const used = (await api("/api/bookings?service=" + id)).stats.total;
      if (!confirm(used ? `มีคิว ${used} รายการอ้างถึงบริการนี้ — ยืนยันการลบ?` : `ลบบริการ "${s.name}"?`)) return;
      return saveServicesList(list.filter((x) => x.id !== id));
    }
    saveServicesList(list);
  }
  async function saveSlots(next) {
    try {
      const { slots } = await api("/api/slots", { method: "PUT", body: JSON.stringify({ slots: next }) });
      setGlobalSlots(slots);
    } catch (err) { alert(err.message); }
  }
  // ทุกการแก้ค่าตั้งต้องผ่านหน้ายืนยันก่อน (เปรียบเทียบค่าเดิม → ค่าใหม่) ค่อยเอาไปใช้จริง
  const thBool = (v) => (v ? "รวม" : "ไม่รวม");
  function saveDaysAhead() {
    setDaysAheadMsg("");
    const n = Number(daysAheadVal);
    if (!(Number.isInteger(n) && n >= 1 && n <= 90)) { alert("ระยะเวลาเปิดจองล่วงหน้าต้องเป็นจำนวนเต็ม 1–90 วัน"); return; }
    if (n === Number(daysAheadOrig)) { setDaysAheadMsg("ค่าเดิม — ยังไม่มีการเปลี่ยนแปลง"); return; }
    setConfirmSet({
      title: <><IconCalendar /> แก้ไขระยะเวลาเปิดจองล่วงหน้า</>,
      changes: [{ label: "เปิดจองล่วงหน้า (วัน)", from: daysAheadOrig, to: n }],
      action: async () => {
        const { settings } = await api("/api/settings", { method: "PUT", body: JSON.stringify({ daysAhead: n }) });
        setDaysAheadOrig(settings.daysAhead);
        setDaysAheadMsg("บันทึกแล้ว ✓ เปิดจองล่วงหน้า " + settings.daysAhead + " วัน");
      },
    });
  }
  function saveRetention() {
    setRetentionMsg("");
    const n = Number(retentionVal);
    if (!(Number.isInteger(n) && n >= 30 && n <= 3650)) { alert("ระยะเวลาเก็บข้อมูลต้องเป็นจำนวนเต็ม 30–3650 วัน"); return; }
    if (n === Number(retentionOrig)) { setRetentionMsg("ค่าเดิม — ยังไม่มีการเปลี่ยนแปลง"); return; }
    setConfirmSet({
      title: <><IconTrash /> แก้ไขระยะเวลาเก็บข้อมูลก่อนลบอัตโนมัติ (PDPA)</>,
      changes: [{ label: "ระยะเวลาเก็บข้อมูลการจอง (วัน)", from: retentionOrig, to: n }],
      action: async () => {
        const { settings } = await api("/api/settings", { method: "PUT", body: JSON.stringify({ retentionDays: n }) });
        setRetentionOrig(settings.retentionDays);
        setRetentionMsg("บันทึกแล้ว ✓ เก็บข้อมูล " + settings.retentionDays + " วัน");
      },
    });
  }
  function saveUpCfg() {
    setUpCfgMsg("");
    const n = Number(upCfg.days);
    if (!(Number.isInteger(n) && n >= 1 && n <= 90)) { alert("จำนวนวันต้องเป็นจำนวนเต็ม 1–90 วัน"); return; }
    const next = { days: n, includeToday: !!upCfg.includeToday, includeNoshow: !!upCfg.includeNoshow };
    const changes = [];
    if (next.days !== Number(upCfgOrig.days)) changes.push({ label: "จำนวนวันข้างหน้า", from: upCfgOrig.days, to: next.days });
    if (!!next.includeToday !== !!upCfgOrig.includeToday) changes.push({ label: "รวมวันนี้", from: thBool(upCfgOrig.includeToday), to: thBool(next.includeToday) });
    if (!!next.includeNoshow !== !!upCfgOrig.includeNoshow) changes.push({ label: "รวมสถานะไม่มาตามนัด", from: thBool(upCfgOrig.includeNoshow), to: thBool(next.includeNoshow) });
    if (!changes.length) { setUpCfgMsg("ค่าเดิม — ยังไม่มีการเปลี่ยนแปลง"); return; }
    setConfirmSet({
      title: <><IconPhone /> แก้ไขเงื่อนไขแท็บ "นัดที่กำลังจะถึง"</>,
      changes,
      action: async () => {
        await api("/api/settings", { method: "PUT", body: JSON.stringify({ upcomingDays: next.days, upcomingIncludeToday: next.includeToday, upcomingIncludeNoshow: next.includeNoshow }) });
        setUpCfgOrig(next);
        setUpCfgMsg("บันทึกแล้ว ✓");
        fetchUpcomingPage(upcoming.page, upcoming.size); // รีเฟรชแท็บนัดที่กำลังจะถึงให้เห็นผลทันที
        fetchUpBadge(); // ช่วงวันที่นับเปลี่ยน → ตัวเลขป้ายเปลี่ยนตาม
      },
    });
  }
  function saveChannels() {
    setChMsg("");
    const rows = chEdit.map((c) => String(c || "").trim()).filter(Boolean);
    if (new Set(rows).size !== rows.length) { alert("ชื่อช่องทางซ้ำกัน กรุณาตรวจอีกครั้ง"); return; }
    if (rows.join(", ") === chCfg.join(", ")) { setChMsg("ค่าเดิม — ยังไม่มีการเปลี่ยนแปลง"); return; }
    setConfirmSet({
      title: <><IconMegaphone /> แก้ไขช่องทางผู้ป่วย (master data)</>,
      changes: [{ label: "รายการช่องทาง", from: chCfg.join(", ") || "—", to: rows.join(", ") || "—" }],
      note: "คิวเดิมที่บันทึกช่องทางเก่าไว้จะแสดงชื่อเดิมตามที่บันทึก — รายการที่ถูกลบจะไม่ให้เลือกใหม่",
      action: async () => {
        const { settings } = await api("/api/settings", { method: "PUT", body: JSON.stringify({ channels: rows }) });
        const saved = Array.isArray(settings.channels) && settings.channels.length ? settings.channels : rows;
        setChCfg(saved);
        setChEdit([...saved]);
        setChMsg("บันทึกแล้ว ✓ " + saved.length + " รายการ");
      },
    });
  }
  async function applyConfirmSet() {
    if (!confirmSet) return;
    try {
      await confirmSet.action();
      setConfirmSet(null);
    } catch (err) { alert(err.message); }
  }

  async function logout(e) {
    e.preventDefault();
    authClear();
    await api("/api/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
  }

  // ---------- ผลการโทร (ปุ่ม "โทรแล้ว" ในแท็บนัดที่กำลังจะถึง) ----------
  // โทรแล้วผลลัพธ์เป็นได้หลายแบบ — เปิดป็อปอัปให้เลือก: ยืนยัน / เลื่อนนัด / ยกเลิก / เก็บแค่ประวัติโทร
  function openCallResult(b) {
    const s = svc(b.serviceId);
    setCallResult({
      code: b.code, serviceId: b.serviceId,
      info: `${b.name} · ${s.name} · นัดปัจจุบัน ${fmtDateShort(b.date)} ${b.time} น. · ${contactShow(b)}`,
      itemId: b.itemId || "", mode: "", date: b.date, time: b.time, origDate: b.date, origTime: b.time,
      times: [], err: "", busy: false,
    });
  }
  async function enterCallResched() {
    setCallResult((r) => r && { ...r, mode: "resched", err: "" });
    try {
      const { slots } = await api(`/api/availability?service=${callResult.serviceId}&date=${callResult.date}`);
      setCallResult((r) => r && { ...r, times: slots, time: r.date === r.origDate ? r.origTime : "" });
    } catch (e) { setCallResult((r) => r && { ...r, err: e.message }); }
  }
  async function callReschedFill(date) {
    setCallResult((r) => r && { ...r, date, err: "" });
    if (!date) return;
    try {
      const { slots } = await api(`/api/availability?service=${callResult.serviceId}&date=${date}`);
      setCallResult((r) => r && { ...r, times: slots, time: date === r.origDate ? r.origTime : "" });
    } catch (e) { setCallResult((r) => r && { ...r, err: e.message }); }
  }
  async function submitCallResult(kind) {
    const m = callResult;
    if (kind === "resched" && (!m.date || !m.time)) { setCallResult({ ...m, err: "เลือกวันที่และเวลานัดใหม่ก่อน" }); return; }
    setCallResult({ ...m, busy: true, err: "" });
    try {
      if (kind === "confirmed") {
        await api("/api/bookings/" + m.code, { method: "PATCH", body: JSON.stringify({ status: "confirmed" }) });
      } else if (kind === "cancelled") {
        await api("/api/bookings/" + m.code, { method: "PATCH", body: JSON.stringify({ status: "cancelled" }) });
      } else if (kind === "resched") {
        await api("/api/bookings/" + m.code, { method: "PATCH", body: JSON.stringify({ date: m.date, time: m.time, itemId: m.itemId || undefined }) });
      }
      await api("/api/calls", { method: "POST", body: JSON.stringify({ code: m.code }) }); // ทุกผลลัพธ์บันทึกประวัติว่าโทรแล้ว
      setUpcoming((u) => ({ ...u, calls: { ...u.calls, [m.code]: Date.now() } }));
      setCallResult(null);
      fetchUpcomingPage(upcoming.page, upcoming.size); // ยกเลิก/เลื่อนออกนอกช่วง → หายจากลิสต์ทันที
      fetchUpBadge(); // โทรแล้ว → ตัวเลขป้ายแดงลดทันที
      fetchQueuePage(queue.page, queue.size);          // สถานะ/เวลาใหม่ต้องสะท้อนในตารางคิวด้วย
      loadReports();
    } catch (err) {
      setCallResult((r) => r && { ...r, busy: false, err: err.message });
    }
  }

  // ---------- จัดการผู้ใช้ (admin) ----------
  function openUserModal(u) {
    setUserModal({
      id: u ? u.id : null,
      name: u ? u.name : "",
      username: u ? u.username : "",
      role: u ? u.role : "cs",
      agency: u ? (u.agencyCode || "") : "",
      password: "",
      invalid: false,
    });
  }
  async function submitUser(e) {
    e.preventDefault();
    const m = userModal;
    const username = m.username.trim();
    const password = m.password;
    // ตรวจฝั่งหน้าก่อน — ที่เหลือ (ชื่อซ้ำ/สิทธิ์ admin คนสุดท้าย ฯลฯ) server ตรวจอีกชั้น
    if (!m.name.trim() || !/^[a-zA-Z0-9_.-]{3,50}$/.test(username) || (!m.id && password.length < 6) || (password && password.length < 6) ||
        (m.role === "agency" && !m.agency)) {
      setUserModal({ ...m, invalid: true });
      return;
    }
    try {
      const agencyField = m.role === "agency" ? { agencyCode: m.agency } : {};
      if (m.id)
        await api("/api/users", { method: "PATCH", body: JSON.stringify({ id: m.id, name: m.name.trim(), username, role: m.role, password: password || undefined, ...agencyField }) });
      else
        await api("/api/users", { method: "POST", body: JSON.stringify({ name: m.name.trim(), username, role: m.role, password, ...agencyField }) });
      setUserModal(null);
      fetchUsers();
    } catch (err) { alert(err.message); }
  }
  async function delUser(u) {
    if (!confirm(`ลบผู้ใช้ "${u.name}" (${u.username})?\nการลบไม่กระทบประวัติการใช้งานเดิมที่บันทึกไว้`)) return;
    try {
      await api("/api/users?id=" + encodeURIComponent(u.id), { method: "DELETE" });
      fetchUsers();
    } catch (e) { alert(e.message); }
  }

  if (!me) return <main className="container"><p className="hint" style={{ padding: 40 }}>กำลังโหลด…</p></main>;

  const isAg = me.role === "agency"; // บัญชีตัวแทน — ดูคิวตัวเอง + จองเองได้อย่างเดียว
  const q = qSearch.trim();
  // ป้ายช่วงเวลาของแท็บนัดที่กำลังจะถึง ตามตัวกรองเวลาสัมพัทธ์ที่เลือกอยู่
  const upWhenLabel = upWhen === "today" ? "วันนี้" : upWhen === "tomorrow" ? "พรุ่งนี้" : upWhen === "week" ? "7 วันข้างหน้า" : `${upCfg.includeToday ? "วันนี้" : "พรุ่งนี้"}–${upCfg.days} วันข้างหน้า`;
  // markCall อัปเดตสถานะโทรใน state ทันที — กรองแถวซ้ำฝั่ง client ให้ตรงตัวกรอง "ยังไม่โทร" โดยไม่ต้องรอรีเฟรช
  const upVisible = upcoming.rows.filter((b) => upCall === "all" || (upCall === "called") === !!upcoming.calls[b.code]);
  const impOk = imp ? imp.rows.filter((r) => r.ok) : [];
  // มุมมองแบ่งหน้าของประวัติการใช้งาน (กันหน้าเกินจำนวนหน้าจริงหลังกรอง)
  const logView = { page: Math.min(logPage, Math.max(1, Math.ceil(filteredLogs.length / logSize))), size: logSize, total: filteredLogs.length };
  const logRows = filteredLogs.slice((logView.page - 1) * logSize, logView.page * logSize);
  const logFilterOn = logF.action !== "all" || logF.user !== "all" || logF.range !== "all" || logF.q.trim() !== "";

  return (
    <>
      <div className="admin-shell">
        {/* sidebar เดียวจบ: แบรนด์ + เมนู + ปุ่มรับคิว + ผู้ใช้ (มือถือกลายเป็นแถบบน) */}
        <aside className="admin-sidebar">
          <div className="side-brand">
            {/* logo จริงจากเว็บหลัก รพ. บนชิปขาวให้เห็นชัดบนพื้นน้ำเงินเข้ม */}
            <span className="brand-logo"><img src="/rajavej-logo.png" alt={CONFIG.hospitalName} /></span>
            <span>
              <b>{CONFIG.hospitalName}</b>
              <span className="si-sub">ระบบคิวกลาง — ทุกช่องทางในที่เดียว</span>
            </span>
          </div>
          <nav className="side-nav">
            {[
              ["queue", <IconQueue />, "ตารางคิวรายวัน", "คิวรายวัน + ค้นหา"],
              ["calendar", <IconCalendar />, "ปฏิทินว่าง", "ที่นั่งคงเหลือรายเดือน"],
              ["upcoming", <IconPhone />, "นัดที่กำลังจะถึง", (upCfg.includeToday ? "วันนี้" : "พรุ่งนี้") + " – " + upCfg.days + " วัน"],
              ["callbacks", <IconPhoneAlt />, "รอนัดหมาย", "ไม่มีเวลานัด · คำขอจากผู้ป่วย"],
              ["agencies", <IconAgency />, "ตัวแทน", "Master data · รหัส/ชื่อ"],
              ["report", <IconReport />, "รายงาน", "ภาพรวม · แนวโน้ม · ตัวแทน", "report.view"],
              ["history", <IconHistory />, "ประวัติการใช้งาน", "ใคร ทำอะไร เมื่อไหร่", "logs.view"],
              ["services", <IconSettings />, "จัดการบริการ", "บริการ · เวลา · ระยะจอง", "services.manage"],
              ["users", <IconUsers />, "จัดการผู้ใช้", "บัญชี · สิทธิ์ 3 ระดับ", "users.manage"],
            ].filter(([, , , , perm]) => !perm || can(me.role, perm))
             .filter(([k]) => !isAg || k === "queue") // บัญชีตัวแทน: เห็นเฉพาะตารางคิวของตัวเอง
            .map(([k, ico, label, sub]) => (
              <button key={k} type="button" className={"side-item" + (tab === k ? " active" : "")} onClick={() => setTab(k)}>
                <span className="si-ico">{ico}</span>
                <span>{label}{isAg && k === "queue" ? <span className="si-sub">เฉพาะคิวของ {me.agencyCode}</span> : <span className="si-sub">{sub}</span>}</span>
                {k === "upcoming" && upBadge > 0 && <span className="side-badge" title={"มีนัดที่ยังไม่ได้โทรยืนยัน " + upBadge + " คิว"}>{upBadge > 99 ? "99+" : upBadge}</span>}
              </button>
            ))}
          </nav>
          <div className="side-sep" />
          <div className="side-actions">
            {isAg ? (
              <>
                <button type="button" className="side-btn" onClick={openBatch}><IconBox /> รับคิวเป็นชุด</button>
                <button type="button" className="side-btn" onClick={() => { setImp({ agency: "", rows: [] }); }}><IconImport /> นำเข้า Excel</button>
              </>
            ) : (
              <>
                <button type="button" className="side-btn" onClick={() => openWalkin()}><IconPlus /> จองคิว</button>
                {can(me.role, "agency.manage") && <button type="button" className="side-btn" onClick={openBatch}><IconBox /> รับคิวเป็นชุด (ตัวแทน)</button>}
                {can(me.role, "agency.manage") && <button type="button" className="side-btn" onClick={() => { setImp({ agency: "", rows: [] }); }}><IconImport /> นำเข้า Excel (ตัวแทน)</button>}
              </>
            )}
          </div>
          <div className="side-user">
            <div className="side-who">
              <b><IconUser /> {me.name}</b>
              <span className="si-sub">{roleLabel(me.role)}</span>
            </div>
            <button type="button" className="side-logout" onClick={logout}><IconLogout /> ออกจากระบบ</button>
          </div>
        </aside>

        <main className="admin-main">
          {/* แถบตัวกรองนี้เป็นของตารางคิวรายวันเท่านั้น — แท็บอื่น (นัดที่กำลังจะถึง/รอนัดหมาย ฯลฯ) มีตัวกรองเฉพาะของหน้านั้นอยู่ในตัวหน้า */}
          {tab === "queue" && (
          <div className="admin-top">
            <div className="admin-tools">
              <div className="date-mode" role="group" aria-label="โหมดตัวกรองวันที่">
                <button type="button" className={"dm-btn" + (dateF.mode === "single" ? " active" : "")}
                  onClick={() => setDateF((v) => ({ ...v, mode: "single" }))}>วัน</button>
                <button type="button" className={"dm-btn" + (dateF.mode === "range" ? " active" : "")}
                  onClick={() => setDateF((v) => ({ ...v, mode: "range" }))}>ช่วงวันที่</button>
                <button type="button" className={"dm-btn" + (dateF.mode === "all" ? " active" : "")}
                  onClick={() => setDateF((v) => ({ ...v, mode: "all" }))}>ทุกวัน</button>
              </div>
              {dateF.mode === "single" ? (
                <ThDatePicker label="วันที่" value={dateF.date} onChange={(v) => setDateF((p) => ({ ...p, date: v }))} />
              ) : dateF.mode === "range" ? (
                <>
                  <ThDatePicker label="ตั้งแต่" value={dateF.from} onChange={(v) => setDateF((p) => ({ ...p, from: v }))} />
                  <span className="range-sep">ถึง</span>
                  <ThDatePicker label="ถึง" value={dateF.to} onChange={(v) => setDateF((p) => ({ ...p, to: v }))} />
                </>
              ) : (
                <span className="range-sep" style={{ padding: "0 4px" }}>แสดงคิวทุกวัน</span>
              )}
              <QueueServiceFilter services={services} selectedIds={queueServiceIds} onChange={setQueueServiceIds} />
              <select className="date-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">ทุกสถานะ</option>
                <option value="pending">รอยืนยัน</option>
                <option value="confirmed">ยืนยันแล้ว</option>
                <option value="noshow">ไม่มาตามนัด</option>
                <option value="cancelled">ยกเลิก</option>
              </select>
              <select className="date-input" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} title="กรองตามแหล่งจอง (Website/Online/ตัวแทน/รอนัดหมาย) — ใช้ร่วมกับตัวกรองอื่นได้ และออกกับไฟล์ CSV">
                <option value="all">ทุกแหล่งจอง</option>
                {Object.entries(CONFIG.channels).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
              </select>
              {!isAg && (
              <select className="date-input" value={agencyFilter} onChange={(e) => setAgencyFilter(e.target.value)} title="กรองตามตัวแทน — ใช้ร่วมกับตัวกรองอื่นได้ และออกกับไฟล์ CSV">
                <option value="all">ทุกตัวแทน</option>
                {/* master data ตัวแทน + โค้ดที่พบจริงในคิวแต่ยังไม่ได้ลงทะเบียน */}
                {[...agencies.map((a) => ({ code: a.code, name: a.name, closed: a.active === false })),
                  ...agencyCodesLive.filter((c) => !agencies.some((a) => a.code === c)).map((c) => ({ code: c, name: null, closed: false }))]
                  .sort((x, y) => x.code.localeCompare(y.code))
                  .map((a) => <option key={a.code} value={a.code}>{a.code}{a.name ? " — " + a.name : " (ยังไม่ลงทะเบียน)"}{a.closed ? " (ปิด)" : ""}</option>)}
              </select>
              )}
              <select className="date-input" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} title="กรองตามช่องทางที่ผู้ป่วยรู้จัก/มาจาก — ใช้ร่วมกับตัวกรองอื่นได้ และออกกับไฟล์ CSV">
                <option value="all">ทุกช่องทาง</option>
                {chCfg.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="none">— ไม่ระบุ —</option>
              </select>
              <input type="search" className="date-input search-input" placeholder="ค้นหา ชื่อ/เบอร์/อีเมล/รหัส (ทุกวัน)" value={qSearch} onChange={(e) => setQSearch(e.target.value)} />
              {/* PDPA: ส่งออก CSV (ข้อมูลผู้ป่วยทั้งชุดออกนอกระบบ) — เฉพาะ admin */}
              {!isAg && can(me.role, "data.export") && <button className="btn btn-ghost btn-sm" type="button" onClick={exportCsv} title="ส่งออก CSV — เฉพาะผู้ดูแลระบบ"><IconCsv /> CSV</button>}
            </div>
          </div>
          )}
          <div className="admin-content">

        {tab === "queue" && (
          <section className="admin-pane active">
            <div className="stat-grid">
              {queue.stats && [
                [queue.stats.total, q ? "ผลการค้นหา" : dateF.mode === "range" ? "คิวช่วงที่เลือก" : "คิววันที่เลือก", ""],
                [queue.stats.online, <><IconGlobe /> Website</>, "c-online"],
                [queue.stats.walkin, <><IconWalkin /> Online</>, "c-walkin"],
                [queue.stats.agency, <><IconAgency /> ตัวแทน</>, "c-agency"],
                [queue.stats.pending, "รอยืนยัน", "c-pending"],
                [queue.stats.confirmed, "ยืนยันแล้ว", "c-confirmed"],
              ].map(([num, lbl, cls]) => (
                <div className={"stat-card " + cls} key={cls}><div className="num">{num}</div><div className="lbl">{lbl}</div></div>
              ))}
            </div>
            <div className="table-card">
              <div className="table-scroll">
                {!queue.total ? (
                  <div className="empty-state"><div style={{ marginBottom: 8 }}><IconFolder size={40} /></div>{q ? <>ไม่พบคิวที่ตรงกับ &quot;{q}&quot;</> : dateF.mode === "all" ? <>ไม่มีคิว <b>ทุกวัน</b> เลย</> : dateF.mode === "range" ? <>ไม่มีคิวช่วง <b>{dateF.from ? fmtDateShort(dateF.from) : "เริ่ม"} – {dateF.to ? fmtDateShort(dateF.to) : "ปัจจุบัน"}</b></> : <>ไม่มีคิววันที่ <b>{dateF.date ? fmtFullTh(dateF.date) : "ทุกวัน (ยังไม่ได้เลือกวันที่)"}</b></>}</div>
                ) : (
                  <>
                    <table className="booking-table">
                      <thead><tr>
                        <th>#</th>
                        {(q || dateF.mode === "all") && <th>วันที่</th>}
                        <th>เวลา</th><th>จองเมื่อ</th><th>คิวที่</th><th>ผู้จอง</th><th>ช่องทาง</th><th>บริการ</th><th>หมายเหตุ</th><th>สถานะ</th>{!isAg && <th>จัดการ</th>}
                      </tr></thead>
                      <tbody>
                        {queue.rows.map((b, idx) => {
                          const s = svc(b.serviceId);
                          const item = s.items.find((i) => i.id === b.itemId);
                          const meta = STATUS_META[b.status] || { label: b.status, cls: "" };
                          return (
                            <tr key={b.code} className="tr-click" title="คลิกเพื่อดูรายละเอียดผู้จอง" onClick={() => setDetail(b)}>
                              <td className="td-seq">{(queue.page - 1) * queue.size + idx + 1}</td>
                              {(q || dateF.mode === "all") && (
                                <td className="td-time">
                                  {b.date
                                    ? <>{fmtDateShort(b.date)}<span className="td-sub">{fmtDayShort(b.date)}</span></>
                                    : <span className="td-sub"><IconPhone /> รอนัดหมาย (ยังไม่มีวัน–เวลา)</span>}
                                </td>
                              )}
                              <td className="td-time">{b.time || "—"}</td>
                              {/* วันที่ "ทำการจอง" (สร้างรายการ) — คนละอย่างกับวันที่นัดด้านบน */}
                              <td className="td-time">
                                {b.createdAt
                                  ? (() => { const cd = toISO(new Date(b.createdAt)); return <>{fmtDateShort(cd)}<span className="td-sub">{fmtDayShort(cd)} · {new Date(b.createdAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span></>; })()
                                  : "—"}
                              </td>
                              <td className="td-qno"><b>{b.qno}</b></td>
                              {/* PDPA: เบอร์/อีเมลแสดงแบบปิดบัง — กด 👁 เพื่อเปิดดูค่าเต็ม (server บันทึก audit ทุกครั้ง) */}
                              <td className="td-name"><b><IconUser /> {b.name}</b><span>{[phoneShow(b) && phoneShow(b) !== "-" ? phoneShow(b) : null, emailShow(b) ? "✉ " + emailShow(b) : null, b.code].filter(Boolean).join(" · ")} <RevealBtn b={b} /></span></td>
                              <td>{chBadge(b.source, b.agencyCode)}</td>
                              <td><SvcIcon icon={s.icon} /> {s.name}<span className="td-sub">{item ? item.name : ""}</span></td>
                              <td>{noteCell(b.note)}</td>
                              <td><span className={"badge " + meta.cls}>{meta.label}</span></td>
                              {!isAg && (
                              <td onClick={(e) => e.stopPropagation()}><div className="row-actions">
                                {b.status === "pending" && <button className="btn-confirm" onClick={() => rowAction(b.code, "confirmed")}>ยืนยัน</button>}
                                {b.status !== "cancelled" && <button className="btn-confirm" onClick={() => openResched(b.code)}>เลื่อน</button>}
                                {b.status === "confirmed" && <button className="btn-cancel-row" onClick={() => rowAction(b.code, "noshow")}>ไม่มา</button>}
                                {b.status !== "cancelled" && <button className="btn-cancel-row" onClick={() => rowAction(b.code, "cancelled")}>ยกเลิก</button>}
                              </div></td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <Pager view={queue} kind="queue" onPage={(p) => fetchQueuePage(p, queue.size)} onSize={(sz) => fetchQueuePage(1, sz)} />
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {tab === "calendar" && (
          <section className="admin-pane active">
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconCalendar /> ปฏิทินว่าง</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>
                ตัวเลขคือ <b>ที่นั่งว่างรวมทั้งวัน</b> และ <b>เวลาหลัง ·</b> คือช่วงเร็วสุดที่ยังจองได้ · เหลือง = ใกล้เต็ม (เหลือ ≤ ¼ ของความจุ) · เทา = วันที่บริการไม่เปิด · คลิกที่วันเพื่อดูรายช่วงเวลา
              </p>
              <div className="cal-toolbar">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}>‹</button>
                <span className="cal-month-label">{new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric" }).format(calMonth)}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}>›</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { const n = new Date(); setCalMonth(new Date(n.getFullYear(), n.getMonth(), 1)); }}>เดือนนี้</button>
                <span style={{ flex: 1 }} />
                <select className="form-select" style={{ width: "auto" }} value={calSvc} onChange={(e) => setCalSvc(e.target.value)}>
                  <option value="all">ทุกบริการ</option>
                  {(calData ? calData.services : []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              {!calData ? (
                <div className="empty-state"><div style={{ marginBottom: 8 }}><IconCalendar size={40} /></div>กำลังโหลดปฏิทิน…</div>
              ) : (
                (() => {
                  const todayStr = toISO(new Date());
                  const start = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1);
                  start.setDate(1 - ((start.getDay() + 6) % 7)); // เริ่มสัปดาห์วันจันทร์ — ตรงกับหัวคอลัมน์ จ อ พ พฤ ศ ส อา
                  const svcList = calSvc === "all" ? calData.services : calData.services.filter((s) => s.id === calSvc);
                  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
                  return (
                    <div className="cal-grid">
                      {["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"].map((w) => <div key={w} className="cal-dow">{w}</div>)}
                      {cells.map((d) => {
                        const iso = toISO(d);
                        const info = calData.days[iso] || {};
                        const past = iso < todayStr;
                        return (
                          <div key={iso}
                            className={"cal-cell" + (d.getMonth() === calMonth.getMonth() ? "" : " out") + (past ? " past" : "") + (iso === todayStr ? " today" : "")}
                            onClick={() => { if (!past) setCalDay(iso); }}>
                            <span className="cal-date">{d.getDate()}</span>
                            <span className="cal-chips">
                              {svcList.map((s) => {
                                const v = info[s.id];
                                if (!v) return null;
                                const cls = !v.open ? "closed" : v.left === 0 ? "full" : v.left <= Math.ceil(v.total * 0.25) ? "few" : "free";
                                const label = !v.open ? "–" : v.left === 0 ? "เต็ม" : v.next ? v.left + " · " + v.next : v.left + " · หมดวัน";
                                const tip = !v.open
                                  ? `${s.name}: ไม่เปิดบริการวันนี้`
                                  : v.left === 0
                                    ? `${s.name}: เต็มทั้งวัน (${v.total} ที่)`
                                    : v.next
                                      ? `${s.name}: ว่าง ${v.left}/${v.total} ที่ · ช่วงเร็วสุด ${v.next} น.`
                                      : `${s.name}: เหลือ ${v.left}/${v.total} ที่ แต่ช่วงเวลาของวันนี้ผ่านมาหมดแล้ว`;
                                return <span key={s.id} className={"cal-chip " + cls} title={tip}><SvcIcon icon={s.icon} /> {label}</span>;
                              })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </div>
          </section>
        )}

        {tab === "upcoming" && (
          <section className="admin-pane active">
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconPhone /> นัดที่กำลังจะถึง</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>ช่วงเริ่มต้นตามเงื่อนไขที่ตั้งไว้: {upCfg.includeToday ? "วันนี้" : "พรุ่งนี้"} – {upCfg.days} วันข้างหน้า · กด &quot;โทรแล้ว&quot; เมื่อติดต่อยืนยันเรียบร้อย</p>
              {/* ตัวกรองหน้านี้เป็น "เวลาที่ใกล้จะถึง" แบบสัมพัทธ์ — ต่างจากตัวกรองวันที่แบบเลือกเองของตารางคิวรายวัน */}
              <div className="admin-tools" style={{ marginBottom: 14 }}>
                <div className="date-mode" role="group" aria-label="ช่วงเวลาที่ใกล้จะถึง">
                  <button type="button" className={"dm-btn" + (upWhen === "all" ? " active" : "")} onClick={() => setUpWhen("all")}>ทั้งหมด</button>
                  <button type="button" className={"dm-btn" + (upWhen === "today" ? " active" : "")} onClick={() => setUpWhen("today")}>วันนี้</button>
                  <button type="button" className={"dm-btn" + (upWhen === "tomorrow" ? " active" : "")} onClick={() => setUpWhen("tomorrow")}>พรุ่งนี้</button>
                  <button type="button" className={"dm-btn" + (upWhen === "week" ? " active" : "")} onClick={() => setUpWhen("week")}>7 วันข้างหน้า</button>
                </div>
                <select className="date-input" value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)}>
                  <option value="all">ทุกบริการ</option>
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select className="date-input" value={upCall} onChange={(e) => setUpCall(e.target.value)} title="กรองตามสถานะการโทรยืนยัน">
                  <option value="all">ทุกสถานะโทร</option>
                  <option value="pending">ยังไม่โทร</option>
                  <option value="called">โทรแล้ว</option>
                </select>
              </div>
              {!upcoming.total ? (
                <div className="empty-state">
                  <div style={{ fontSize: 40, marginBottom: 8 }}>📞</div>
                  ไม่มีนัด{upCall === "pending" ? "ที่ยังไม่ได้โทร" : upCall === "called" ? "ที่โทรแล้ว" : ""}ในช่วง <b>{upWhenLabel}</b>
                  {serviceFilter !== "all" && <> ของบริการ <b>{svc(serviceFilter).icon} {svc(serviceFilter).name}</b></>}
                </div>
              ) : !upVisible.length ? (
                <div className="empty-state"><div style={{ marginBottom: 8 }}><IconCheck size={40} /></div>รายการในหน้านี้โทรครบแล้ว — ดูหน้าถัดไป หรือเปลี่ยนตัวกรองช่วงเวลา/สถานะโทร</div>
              ) : (
                <>
                  <div className="upcoming-list">
                    {upVisible.map((b) => {
                      const s = svc(b.serviceId);
                      const called = !!upcoming.calls[b.code];
                      return (
                        <div className="upcoming-item" key={b.code}>
                          <span className="when">{fmtDateShort(b.date)} {b.time} น.</span>
                          <span className="who who-click" title="คลิกเพื่อดูรายละเอียดผู้จอง" onClick={() => setDetail(b)}><b>{b.name}</b><span><SvcIcon icon={s.icon} /> {s.name} · คิวที่ {b.qno} · {contactShow(b)} · {chBadge(b.source, b.agencyCode)} <RevealBtn b={b} /></span></span>
                          <button className={"btn-called" + (called ? " done" : "")} disabled={called}
                            onClick={() => openCallResult(b)}>{called ? "✓ โทรแล้ว" : <><IconPhone /> โทรแล้ว</>}</button>
                        </div>
                      );
                    })}
                  </div>
                  <Pager view={upcoming} kind="upcoming" onPage={(p) => fetchUpcomingPage(p, upcoming.size)} onSize={(sz) => fetchUpcomingPage(1, sz)} />
                </>
              )}
            </div>
          </section>
        )}

        {tab === "callbacks" && (
          <section className="admin-pane active">
            <div className="table-card">
              <div className="admin-tools" style={{ marginBottom: 14, padding: "14px 14px 0" }}>
                <select className="date-input" value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)}>
                  <option value="all">ทุกบริการ</option>
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select className="date-input" value={cbStatus} onChange={(e) => setCbStatus(e.target.value)}>
                  <option value="pending">⏳ รอนัดหมาย (ค้างทำ)</option>
                  <option value="confirmed">✓ นัดแล้ว</option>
                  <option value="cancelled">ยกเลิก</option>
                  <option value="all">ทั้งหมด</option>
                </select>
                <span className="hint" style={{ color: "var(--muted)", alignSelf: "center" }}>นัดเวลาเสร็จคำขอจะย้ายไป "นัดแล้ว" พร้อมแสดงวัน–เวลานัด</span>
              </div>
              <div className="table-scroll">
              {!cb.total ? (
                <div className="empty-state"><div style={{ marginBottom: 8 }}><IconPhoneAlt size={40} /></div>ยังไม่มีคำขอรอนัดหมาย</div>
              ) : (
                <>
                  <table className="booking-table">
                    <thead><tr><th>ส่งเมื่อ</th><th>รหัส</th><th>ผู้ขอ</th><th>บริการ</th><th>นัดหมายที่ตกลงกัน</th><th>หมายเหตุ</th><th>สถานะ</th><th>จัดการ</th></tr></thead>
                    <tbody>
                      {cb.rows.map((b) => {
                        const s = svc(b.serviceId);
                        const item = s.items.find((i) => i.id === b.itemId);
                        const st = { pending: "รอนัดหมาย", cancelled: "ยกเลิก" }[b.status]
                          || (b.date ? "นัดแล้ว" : "ติดต่อแล้ว — ยังไม่นัดเวลา");
                        const stCls = { pending: "badge-pending", confirmed: "badge-confirmed", cancelled: "badge-cancelled" }[b.status] || "";
                        return (
                          <tr key={b.code}>
                            <td className="td-time">{new Date(b.createdAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</td>
                            <td className="td-qno"><b>{b.code}</b><span className="td-sub">คำขอที่ {b.qno}</span></td>
                            <td className="td-name td-name-click" title="คลิกเพื่อดูรายละเอียดผู้ขอ" onClick={() => setDetail(b)}><b>{b.name}</b><span>{phoneShow(b)}{emailShow(b) ? " · ✉ " + emailShow(b) : ""} <RevealBtn b={b} /></span></td>
                            <td><SvcIcon icon={s.icon} /> {s.name}<span className="td-sub">{item ? item.name : ""}</span></td>
                            <td className="td-time">{b.date
                              ? <><b>{fmtDateShort(b.date)}</b><span className="td-sub">{fmtDayShort(b.date)} · เวลา {b.time} น.</span></>
                              : <span className="td-sub">— {b.status === "confirmed" ? "ติดต่อแล้วแต่ยังไม่ได้นัดเวลา" : "ยังไม่ได้นัด"}</span>}</td>
                            <td>{noteCell(b.note)}</td>
                            <td><span className={"badge " + stCls}>{st}</span></td>
                            <td><div className="row-actions">
                              {b.status !== "cancelled" && <button className="btn-confirm" onClick={() => openCbSched(b)}>{b.date ? "ปรับเวลานัด" : <><IconCalendar /> นัดเวลา</>}</button>}
                              {b.status !== "cancelled" && <button className="btn-cancel-row" onClick={() => cbAction(b.code, "cancelled")}>ยกเลิก</button>}
                            </div></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <Pager view={cb} kind="cb" onPage={(p) => fetchCallbacksPage(p, cb.size)} onSize={(sz) => fetchCallbacksPage(1, sz)} />
                </>
              )}
            </div></div>
          </section>
        )}

        {tab === "report" && (
          <section className="admin-pane active">
            <div className="table-card rep-toolbar">
              <div>
                <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconReport /> รายงานภาพรวม</h2>
                <p className="hint" style={{ color: "var(--muted)", margin: 0, fontSize: "0.9rem" }}>
                  {reports ? (reports.mode === "all"
                    ? `ข้อมูลทุกวันตั้งแต่เริ่มใช้ระบบ · แนวโน้มกราฟแสดง 90 วันล่าสุด`
                    : `${reports.mode === "range" ? "ช่วงที่เลือก" : "ช่วง"} ${fmtDateShort(reports.from)} – ${fmtDateShort(reports.to)} · เฉลี่ย ${reports.kpi.avgPerDay} คิว/วัน (นับเฉพาะวันที่มีคิว)`) : "กำลังโหลด…"}
                </p>
              </div>
              <div className="rep-range">
                {[["7", "7 วันล่าสุด"], ["30", "30 วันล่าสุด"], ["90", "90 วันล่าสุด"], ["all", "ทั้งหมด"]].map(([v, l]) => (
                  <button key={v} type="button" className={"rep-range-btn" + (!repCustom.from && !repCustom.to && repDays === v ? " on" : "")} onClick={() => { setRepCustom({ from: "", to: "" }); setRepDays(v); }}>{l}</button>
                ))}
                <span className="rep-range-sep">หรือช่วงวันที่</span>
                <input type="date" className="rep-date-input" aria-label="จากวันที่" value={repCustom.from}
                  onChange={(e) => setRepCustom((c) => ({ ...c, from: e.target.value }))} />
                <span className="rep-range-sep">–</span>
                <input type="date" className="rep-date-input" aria-label="ถึงวันที่" value={repCustom.to}
                  onChange={(e) => setRepCustom((c) => ({ ...c, to: e.target.value }))} />
                {repCustom.from && repCustom.to && (
                  <button type="button" className="rep-range-btn on" onClick={() => setRepCustom({ from: "", to: "" })}>✕ กลับไปใช้ปุ่มช่วงวัน</button>
                )}
              </div>
            </div>
            {reports && (() => {
              const k = reports.kpi;
              const fmtN = (n) => Number(n || 0).toLocaleString("th-TH");
              const pct = (n) => (k.total ? Math.round((n / k.total) * 100) : 0);
              const CH_COLORS = { online: "#2563eb", walkin: "#0d9488", agency: "#f59e0b", callback: "#94a3b8" };
              const maxDaily = Math.max(1, ...reports.daily.map((d) => d.total));
              const maxSlot = Math.max(1, ...reports.bySlot.map((s) => s.total));
              const maxDow = Math.max(1, ...reports.byDow.map((s) => s.total));
              const maxSvc = Math.max(1, ...reports.byService.map((s) => s.total));
              const chTotal = reports.byChannel.reduce((n, c) => n + c.total, 0) || 1;
              let acc = 0;
              const donutSegs = reports.byChannel.filter((c) => c.total > 0).map((c) => {
                const seg = { ch: c.ch, from: acc, to: acc + c.total / chTotal };
                acc += c.total / chTotal;
                return seg;
              });
              const C = 2 * Math.PI * 54; // วงรัศมี 54 (SVG r=54)
              return (
                <>
                  {repHover && (() => {
                    const d = reports.daily.find((x) => x.date === repHover.date);
                    if (!d) return null;
                    // ชิดขอบจอฝั่งไหนก็พลิกกล่องไปอีกฝั่งให้ไม่หลุดนอกจอ
                    const flipX = repHover.x > window.innerWidth - 300;
                    const flipY = repHover.y > window.innerHeight - 130;
                    return (
                      <div className="rep-tip" style={{
                        left: repHover.x + (flipX ? -16 : 16),
                        top: repHover.y + (flipY ? -16 : 16),
                        transform: `translate(${flipX ? "-100%" : "0"}, ${flipY ? "-100%" : "0"})`,
                      }}>
                        <b>{fmtFullTh(d.date)}</b>
                        รวม {d.total} คิว · <IconGlobe /> Website {d.online} · <IconWalkin /> Online {d.walkin} · <IconAgency /> ตัวแทน {d.agency}
                      </div>
                    );
                  })()}
                  <div className="stat-grid">
                    <div className="stat-card c-confirmed"><div className="num">{k.successRate === null ? "—" : k.successRate + "%"}</div><div className="lbl">อัตรานัดสำเร็จ · มา {fmtN(k.successShown)}/ไม่มา {fmtN(k.successMissed)} (ถึงวันนัดแล้ว)</div></div>
                    <div className="stat-card"><div className="num">{fmtN(k.total)}</div><div className="lbl">คิวทั้งหมดในช่วง · วันนี้ {fmtN(k.todayTotal)}</div></div>
                    <div className="stat-card c-confirmed"><div className="num">{fmtN(k.confirmed)}</div><div className="lbl">ยืนยันแล้ว ({pct(k.confirmed)}%)</div></div>
                    <div className="stat-card c-pending"><div className="num">{fmtN(k.pending)}</div><div className="lbl">รอยืนยัน ({pct(k.pending)}%)</div></div>
                    <div className="stat-card c-cancelled"><div className="num">{fmtN(k.noshow)}</div><div className="lbl">ไม่มาตามนัด ({pct(k.noshow)}%)</div></div>
                    <div className="stat-card c-cancelled"><div className="num">{fmtN(k.cancelled)}</div><div className="lbl">ยกเลิก ({pct(k.cancelled)}%)</div></div>
                    <div className="stat-card c-walkin"><div className="num">{fmtN(k.unique)}</div><div className="lbl">ผู้ป่วย (ไม่ซ้ำชื่อ+เบอร์)</div></div>
                    <div className="stat-card c-agency"><div className="num">{fmtN(k.activeDays)}</div><div className="lbl">วันที่มีคิว · เฉลี่ย {k.avgPerDay}/วัน</div></div>
                  </div>

                  <div className="rep-two">
                    <div className="table-card rep-card">
                      <h3><IconTrend /> แนวโน้มคิวรายวัน <span className="rep-sub">(คิวที่ไม่ถูกยกเลิก · แบ่งสีตามช่องทาง)</span></h3>
                      {(() => {
                        const d = repHover && reports.daily.find((x) => x.date === repHover.date);
                        return (
                          <div className="rep-hover-info">
                            {d
                              ? <><b>{fmtFullTh(d.date)}</b> — รวม {d.total} คิว · <IconGlobe /> Website {d.online} · <IconWalkin /> Online {d.walkin} · <IconAgency /> ตัวแทน {d.agency}</>
                              : <span className="hint" style={{ color: "var(--muted)" }}>ชี้เมาส์ (หรือแตะ) ที่แท่งของวันใดก็ได้เพื่อดูรายละเอียด</span>}
                          </div>
                        );
                      })()}
                      <div className="rep-bars" onMouseMove={repMove} onMouseLeave={() => setRepHover(null)}>
                        {reports.daily.map((d) => (
                          <div key={d.date} className="rep-bar-col" data-date={d.date}>
                            <div className="rep-bar" style={{ height: Math.max(3, (d.total / maxDaily) * 100) + "%" }}>
                              {d.online > 0 && <div style={{ flex: d.online, background: CH_COLORS.online }} />}
                              {d.walkin > 0 && <div style={{ flex: d.walkin, background: CH_COLORS.walkin }} />}
                              {d.agency > 0 && <div style={{ flex: d.agency, background: CH_COLORS.agency }} />}
                            </div>
                          </div>
                        ))}
                      </div>
                      {/* แกนวันที่แถบแยก — แต่ละป้ายกว้างเท่ากลุ่มแท่งของมัน (กันป้ายถูกบีบแคบเท่าหนึ่งแท่งแล้วล้นทับกันตอนวันเยอะ ๆ) */}
                      <div className="rep-axis">
                        {(() => {
                          const n = reports.daily.length;
                          const step = Math.ceil(n / 14) || 1;
                          const slots = [];
                          for (let i = 0; i < n; i += step) slots.push({ i, span: Math.min(step, n - i) });
                          return slots.map((s) => (
                            <span key={s.i} style={{ flex: s.span }}>{reports.daily[s.i].date.slice(8)}/{reports.daily[s.i].date.slice(5, 7)}</span>
                          ));
                        })()}
                      </div>
                      <div className="rep-legend">
                        <span><i style={{ background: CH_COLORS.online }} /> Website</span>
                        <span><i style={{ background: CH_COLORS.walkin }} /> Online</span>
                        <span><i style={{ background: CH_COLORS.agency }} /> ตัวแทน</span>
                      </div>
                    </div>

                    <div className="table-card rep-card">
                      <h3><IconReport /> สัดส่วนช่องทาง</h3>
                      <div className="rep-donut-wrap">
                        <svg viewBox="0 0 140 140" className="rep-donut">
                          {donutSegs.map((s) => (
                            <circle key={s.ch} cx="70" cy="70" r="54" fill="none" stroke={CH_COLORS[s.ch]} strokeWidth="18"
                              strokeDasharray={`${(s.to - s.from) * C} ${C}`} strokeDashoffset={-s.from * C}
                              transform="rotate(-90 70 70)" />
                          ))}
                          <text x="70" y="66" textAnchor="middle" className="rep-donut-num">{fmtN(chTotal)}</text>
                          <text x="70" y="82" textAnchor="middle" className="rep-donut-lbl">คิว</text>
                        </svg>
                        <div className="rep-legend rep-legend-col">
                          {reports.byChannel.map((c) => {
                            const ch = CONFIG.channels[c.ch];
                            return (
                              <span key={c.ch}><i style={{ background: CH_COLORS[c.ch] }} /> <SvcIcon icon={ch.icon} /> {ch.label} <b>{fmtN(c.total)}</b> ({Math.round((c.total / chTotal) * 100)}%)</span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rep-two">
                    <div className="table-card rep-card">
                      <h3><StethoscopeIcon /> คิวแยกตามบริการ</h3>
                      {reports.byService.map((s) => (
                        <div key={s.id} className="rep-hrow" title={`${s.name}: ${s.total} คิว · ยืนยันแล้ว ${s.confirmed}`}>
                          <span className="rep-hname"><SvcIcon icon={s.icon} /> {s.name}</span>
                          <div className="rep-hbar"><div style={{ width: (s.total / maxSvc) * 100 + "%" }} /></div>
                          <span className="rep-hval"><b>{fmtN(s.total)}</b> คิว · ยืนยัน {fmtN(s.confirmed)}</span>
                        </div>
                      ))}
                      {!reports.byService.length && <p className="hint" style={{ color: "var(--muted)" }}>ยังไม่มีข้อมูลในช่วงนี้</p>}
                    </div>

                    <div className="table-card rep-card">
                      <h3><IconClock /> ช่วงเวลายอดนิยม</h3>
                      <div className="rep-bars rep-bars-slot">
                        {reports.bySlot.map((s) => (
                          <div key={s.time} className="rep-bar-col" title={`${s.time} น. — ${s.total} คิว`}>
                            <div className="rep-bar" style={{ height: Math.max(3, (s.total / maxSlot) * 100) + "%", background: "var(--primary)" }} />
                            <span className="rep-bar-lbl">{s.time.slice(0, 5)}</span>
                          </div>
                        ))}
                      </div>
                      <h3 style={{ marginTop: 14 }}><IconCalendar /> กระจายตามวันสัปดาห์</h3>
                      <div className="rep-bars rep-bars-slot">
                        {reports.byDow.map((s) => (
                          <div key={s.dow} className="rep-bar-col" title={`${s.label} — ${s.total} คิว`}>
                            <div className="rep-bar" style={{ height: Math.max(3, (s.total / maxDow) * 100) + "%", background: "#0d9488" }} />
                            <span className="rep-bar-lbl">{s.label.slice(0, 3)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rep-two">
                    <div className="table-card rep-card">
                      <h3><IconAgency /> อันดับตัวแทน <span className="rep-sub">(เรียงตามจำนวนคิวที่ส่งมา — เห็นว่าตัวแทนไหนนำลูกค้ามากี่คน มาจริงกี่คน)</span></h3>
                      <table className="mini-table">
                        {reports.agencies.length ? (
                          <>
                            <thead><tr><th>รหัส</th><th>ตัวแทน</th><th>คิว</th><th>มาตามนัด</th><th>ไม่มา</th><th>ยกเลิก</th><th>รอยืนยัน</th><th>มาจริง</th><th>สัดส่วน</th></tr></thead>
                            <tbody>{reports.agencies.map((a) => {
                              const names = Object.fromEntries(agencies.map((x) => [x.code, x.name]));
                              const maxA = reports.agencies[0].total || 1;
                              return (
                                <tr key={a.code}>
                                  <td><b>{a.code}</b></td>
                                  <td>{names[a.code] || "-"}</td>
                                  <td><b>{fmtN(a.total)}</b><div className="rep-hbar" style={{ width: 90, marginTop: 4 }}><div style={{ width: (a.total / maxA) * 100 + "%" }} /></div></td>
                                  <td>{fmtN(a.confirmed)}</td>
                                  <td>{fmtN(a.noshow)}</td>
                                  <td>{fmtN(a.cancelled)}</td>
                                  <td>{fmtN(a.pending)}</td>
                                  <td>{a.successRate === null ? "—" : a.successRate + "%"}</td>
                                  <td>{Math.round((a.total / (reports.agencies.reduce((n, x) => n + x.total, 0) || 1)) * 100)}%</td>
                                </tr>
                              );
                            })}</tbody>
                          </>
                        ) : (
                          <tbody><tr><td className="empty-state" style={{ padding: 24 }}>ยังไม่มีคิวจากตัวแทนในช่วงนี้</td></tr></tbody>
                        )}
                      </table>
                    </div>

                    <div className="table-card rep-card">
                      <h3><IconFire /> รายการย่อยยอดนิยม <span className="rep-sub">(8 อันดับแรก ไม่นับคิวที่ยกเลิก)</span></h3>
                      <table className="mini-table">
                        {reports.topItems.length ? (
                          <>
                            <thead><tr><th>รายการ</th><th>บริการ</th><th>คิว</th></tr></thead>
                            <tbody>{reports.topItems.map((it, i) => (
                              <tr key={i}><td><b>{it.icon} {it.name}</b></td><td>{it.service}</td><td>{fmtN(it.total)}</td></tr>
                            ))}</tbody>
                          </>
                        ) : (
                          <tbody><tr><td className="empty-state" style={{ padding: 24 }}>ยังไม่มีข้อมูลรายการย่อยในช่วงนี้</td></tr></tbody>
                        )}
                      </table>
                    </div>
                  </div>
                </>
              );
            })()}
          </section>
        )}

        {tab === "history" && can(me.role, "logs.view") && (
          <section className="admin-pane active">
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconHistory /> ประวัติการใช้งาน</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>ใคร ทำอะไร เมื่อไหร่ (ตามข้อกำหนด PDPA) — เก็บรายการล่าสุดไม่เกิน 5,000 รายการ</p>
              <div className="admin-tools" style={{ marginBottom: 14 }}>
                <div className="date-mode" role="group" aria-label="ช่วงเวลาของประวัติ">
                  <button type="button" className={"dm-btn" + (logF.range === "all" ? " active" : "")} onClick={() => setLogF((f) => ({ ...f, range: "all" }))}>ทั้งหมด</button>
                  <button type="button" className={"dm-btn" + (logF.range === "today" ? " active" : "")} onClick={() => setLogF((f) => ({ ...f, range: "today" }))}>วันนี้</button>
                  <button type="button" className={"dm-btn" + (logF.range === "7" ? " active" : "")} onClick={() => setLogF((f) => ({ ...f, range: "7" }))}>7 วันล่าสุด</button>
                  <button type="button" className={"dm-btn" + (logF.range === "30" ? " active" : "")} onClick={() => setLogF((f) => ({ ...f, range: "30" }))}>30 วันล่าสุด</button>
                </div>
                <select className="date-input" value={logF.action} onChange={(e) => setLogF((f) => ({ ...f, action: e.target.value }))} title="กรองตามกิจกรรม">
                  <option value="all">ทุกกิจกรรม</option>
                  {logActions.map((a) => <option key={a} value={a}>{ACT[a] || a}</option>)}
                </select>
                <select className="date-input" value={logF.user} onChange={(e) => setLogF((f) => ({ ...f, user: e.target.value }))} title="กรองตามผู้ใช้">
                  <option value="all">ทุกผู้ใช้</option>
                  {logUsers.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <input type="search" className="date-input search-input" placeholder="ค้นหา รายละเอียด/ผู้ใช้" value={logF.q} onChange={(e) => setLogF((f) => ({ ...f, q: e.target.value }))} />
                <button className="btn btn-ghost btn-sm" type="button" onClick={loadLogs}><IconRefresh /> รีเฟรช</button>
              </div>
              <div className="log-meta">
                <span>พบ {filteredLogs.length.toLocaleString("th-TH")} รายการ จาก {logs.length.toLocaleString("th-TH")} รายการที่เก็บไว้</span>
                {logFilterOn && (
                  <button type="button" className="log-clear" onClick={() => setLogF({ action: "all", user: "all", range: "all", q: "" })}>✕ ล้างตัวกรอง</button>
                )}
              </div>
              {!logs.length ? (
                <div className="empty-state"><div style={{ marginBottom: 8 }}><IconHistory size={40} /></div>ยังไม่มีประวัติการใช้งานเลย</div>
              ) : !filteredLogs.length ? (
                <div className="empty-state"><div style={{ marginBottom: 8 }}><IconSearch size={40} /></div>ไม่พบรายการที่ตรงกับตัวกรอง</div>
              ) : (
                <>
                  <div className="audit-list page">
                    {logRows.map((l, i) => (
                      <div className="audit-item" key={(logView.page - 1) * logSize + i}>
                        <span className="a-at">{new Date(l.at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</span>
                        <span className="a-user">{l.user}</span>
                        <span className="a-act">{ACT[l.action] || l.action}</span>
                        <span className="a-det" title={l.detail}>{l.detail}</span>
                      </div>
                    ))}
                  </div>
                  <Pager view={logView} kind="log" onPage={setLogPage} onSize={(sz) => { setLogSize(sz); setLogPage(1); }} />
                </>
              )}
            </div>
          </section>
        )}

        {tab === "agencies" && (
          <section className="admin-pane active">
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconAgency /> ข้อมูลหลักตัวแทน (Master Data)</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>
                รหัส+ชื่อตัวแทนที่ใช้ทั่วระบบ (ตัวกรองตารางคิว · รายงาน · รับคิวชุด · นำเข้าไฟล์) — รหัสสร้างแล้วแก้ไม่ได้เพราะคิวเก่าอ้างอยู่ แต่แก้ชื่อ/ติดต่อได้ตลอด
              </p>
              <div className="admin-tools" style={{ marginBottom: 14 }}>
                <span className="hint" style={{ alignSelf: "center", color: "var(--muted)", fontSize: "0.88rem" }}>
                  {agencies.length} ตัวแทน ({agencies.filter((a) => a.active !== false).length} ที่เปิดใช้) · รวมคิวที่นำมา {agencies.reduce((n, a) => n + (a.bookings || 0), 0).toLocaleString("th-TH")} คิว
                </span>
                {can(me.role, "agency.manage") && <button className="btn btn-primary btn-sm" type="button" onClick={() => openAgencyModal(null)}><IconPlus /> เพิ่มตัวแทน</button>}
              </div>
              <table className="mini-table">
                <thead><tr><th>รหัส</th><th>ชื่อตัวแทน</th><th>ติดต่อ</th><th>คิวในระบบ</th><th>บัญชีล็อกอิน</th><th>สถานะ</th>{can(me.role, "agency.manage") && <th>จัดการ</th>}</tr></thead>
                <tbody>{agencies.map((a) => (
                  <tr key={a.id}>
                    <td><b>{a.code}</b></td>
                    <td>{a.name}</td>
                    <td>{a.contact || <span style={{ color: "var(--muted)" }}>—</span>}</td>
                    <td><b>{(a.bookings || 0).toLocaleString("th-TH")}</b></td>
                    <td>{a.hasAccount
                      ? <span className="badge badge-confirmed">✓ มีบัญชี</span>
                      : (can(me.role, "agency.manage")
                        ? <button className="btn-confirm" onClick={() => agencyAction("genAccount", a)} title="สร้างบัญชีล็อกอินให้ตัวแทนรายนี้ (gen รหัสผ่านให้อัตโนมัติ)"><IconKey /> สร้างบัญชี</button>
                        : <span className="badge badge-cancelled">— ยังไม่มี</span>)}</td>
                    <td>{a.active === false ? <span className="badge badge-cancelled">ปิดใช้</span> : <span className="badge badge-confirmed">ใช้งาน</span>}</td>
                    {can(me.role, "agency.manage") && (
                      <td><div className="row-actions">
                        <button className="btn-confirm" onClick={() => agencyAction("edit", a)}>แก้ไข</button>
                        <button className="btn-cancel-row" onClick={() => agencyAction("toggle", a)}>{a.active === false ? "เปิดใช้" : "ปิด"}</button>
                        <button className="btn-cancel-row" onClick={() => agencyAction("delete", a)}>ลบ</button>
                      </div></td>
                    )}
                  </tr>
                ))}</tbody>
              </table>
              {!agencies.length && <div className="empty-state"><div style={{ marginBottom: 8 }}><IconAgency size={40} /></div>ยังไม่มีตัวแทน — กด "เพิ่มตัวแทน" เพื่อเริ่ม</div>}
            </div>
          </section>
        )}

        {tab === "services" && can(me.role, "services.manage") && (
          <section className="admin-pane active">
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconSettings /> บริการที่เปิดให้จองล่วงหน้า</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>เพิ่ม/แก้ไข/ปิดบริการ รายการย่อย ความจุ และช่วงเวลาเฉพาะ — หน้าจองผู้ป่วยใช้ค่าที่ตั้งไว้ทันที</p>
              <div className="admin-tools" style={{ marginBottom: 14 }}>
                <span className="hint" style={{ alignSelf: "center", color: "var(--muted)", fontSize: "0.88rem" }}>
                  {services.length} บริการ ({services.filter((s) => s.active !== false).length} ที่เปิดให้จอง)
                </span>
                <button className="btn btn-primary btn-sm" type="button" onClick={() => openSvcModal(null)}><IconPlus /> เพิ่มบริการ</button>
              </div>
              <table className="mini-table">
                <thead><tr><th>บริการ</th><th>ประเภท</th><th>วันให้บริการ</th><th>รายการย่อย</th><th>ความจุ/ช่วง</th><th>ช่วงเวลา</th><th>สถานะ</th><th>จัดการ</th></tr></thead>
                <tbody>{services.map((s) => (
                  <tr key={s.id}>
                    <td><b><SvcIcon icon={s.icon} /> {s.name}</b><span className="td-sub">{s.desc}</span></td>
                    <td>{s.bookingMode === "callback" ? <><IconPhoneAlt /> ไม่มีเวลานัด</> : <><IconCalendar /> เลือกวัน–เวลา</>}</td>
                    <td>{s.bookingMode === "callback" ? "—" : fmtDays(svcDays(s))}</td>
                    <td>{s.items.length ? `${s.items.length} รายการ` : "— ไม่มีรายการย่อย"}</td>
                    <td>{s.capacity || 4} คน</td>
                    <td>{s.bookingMode === "callback" ? "—" : s.slotsByDay
                      ? <><b>รายวัน</b><span className="td-sub">{DAY_ORDER.filter((d) => (s.slotsByDay[String(d)] || []).length).map((d) => `${DAY_LABELS[d]} ${s.slotsByDay[String(d)].length} ช่วง`).join(" · ")}</span></>
                      : s.slots ? <><b>{s.slots.length} ช่วง</b> (เฉพาะ)<span className="td-sub">{s.slots[0]}–{s.slots[s.slots.length - 1]}</span></> : <>{globalSlots.length} ช่วง (กลาง)</>}</td>
                    <td>{s.active === false ? <span className="badge badge-cancelled">ปิดชั่วคราว</span> : <span className="badge badge-confirmed">เปิดจองได้</span>}{s.frontHidden ? <span className="badge badge-cancelled" style={{ marginLeft: 4 }}>ซ่อนหน้าบ้าน</span> : null}</td>
                    <td><div className="row-actions">
                      <button className="btn-confirm" onClick={() => svcAction("edit", s.id)}>แก้ไข</button>
                      <button className="btn-cancel-row" onClick={() => svcAction("toggle", s.id)}>{s.active === false ? "เปิดใช้" : "ปิด"}</button>
                      <button className="btn-cancel-row" onClick={() => svcAction("toggleFront", s.id)} title="ซ่อน/โชว์บนหน้าเว็บผู้ป่วย — admin ยังเลือกจองได้">{s.frontHidden ? "โชว์หน้าบ้าน" : "ซ่อนหน้าบ้าน"}</button>
                      <button className="btn-cancel-row" onClick={() => svcAction("delete", s.id)}>ลบ</button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div style={{ height: 16 }} />
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconClock /> ช่วงเวลากลาง</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>ใช้กับบริการที่ไม่ได้ตั้งเวลาเฉพาะ</p>
              <div className="slot-chips">
                {globalSlots.map((t) => (
                  <span className="slot-admin-chip" key={t}>{t}
                    <button type="button" className="chip-x" title="ลบช่วงเวลานี้" onClick={() => {
                      if (globalSlots.length <= 1) { alert("ต้องมีช่วงเวลาอย่างน้อย 1 ช่วง"); return; }
                      saveSlots(globalSlots.filter((x) => x !== t));
                    }}>✕</button>
                  </span>
                ))}
              </div>
              <div className="slot-add">
                <input type="time" className="time-input" onChange={(e) => (e.target.dataset.v = e.target.value)} id="slotTimeInput" />
                <button className="btn btn-primary btn-sm" type="button" onClick={() => {
                  const input = document.getElementById("slotTimeInput");
                  if (!input.value) { alert("เลือกเวลาก่อน"); return; }
                  if (globalSlots.includes(input.value)) { alert(`มีช่วงเวลา ${input.value} อยู่แล้ว`); return; }
                  saveSlots([...globalSlots, input.value].sort());
                  input.value = "";
                }}>+ เพิ่มช่วงเวลา</button>
              </div>
            </div>
            {can(me.role, "settings.manage") && (
              <>
                <div style={{ height: 16 }} />
                <div className="table-card" style={{ padding: 20 }}>
                  <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconCalendar /> ระยะเวลาเปิดจองล่วงหน้า</h2>
                  <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>ผู้ป่วยเลือกวันนัดได้ล่วงหน้าไม่เกินกี่วัน (นับจากวันนี้) — มีผลทันทีทุกช่องทาง</p>
                  <div className="slot-add">
                    <input type="number" className="time-input" min="1" max="90" style={{ width: 90 }} value={daysAheadVal} onChange={(e) => setDaysAheadVal(e.target.value)} />
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>วัน</span>
                    <button className="btn btn-primary btn-sm" type="button" onClick={saveDaysAhead}>บันทึก</button>
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>{daysAheadMsg}</span>
                  </div>
                </div>
                <div style={{ height: 16 }} />
                <div className="table-card" style={{ padding: 20 }}>
                  <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconTrash /> ระยะเวลาเก็บข้อมูล (PDPA)</h2>
                  <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>
                    ข้อมูลการจอง (ชื่อ/เบอร์/อีเมล/หมายเหตุ) ที่เก่ากว่ากำหนดจะถูกลบอัตโนมัติพร้อมประวัติการโทร — ตามหลัก "เก็บเท่าที่จำเป็น" ของ PDPA (แนะนำ 365 วัน) ระบบล้างให้เองวันละครั้ง
                  </p>
                  <div className="slot-add">
                    <input type="number" className="time-input" min="30" max="3650" style={{ width: 110 }} value={retentionVal} onChange={(e) => setRetentionVal(e.target.value)} />
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>วัน</span>
                    <button className="btn btn-primary btn-sm" type="button" onClick={saveRetention}>บันทึก</button>
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>{retentionMsg}</span>
                  </div>
                </div>
                <div style={{ height: 16 }} />
                <div className="table-card" style={{ padding: 20 }}>
                  <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconMegaphone /> ช่องทางผู้ป่วย (master data)</h2>
                  <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>
                    ตัวเลือก "ช่องทาง — ผู้ป่วยรู้จัก/มาจาก" ในหน้ารับคิว walk-in — เช่น Facebook, LINE, Google, เพื่อนแนะนำ
                  </p>
                  {chEdit.map((c, idx) => (
                    <div className="svc-item-row one-field" key={idx}>
                      <input className="form-input" placeholder="ชื่อช่องทาง เช่น Facebook" value={c}
                        onChange={(e) => setChEdit(chEdit.map((x, i) => i === idx ? e.target.value : x))} />
                      <button type="button" className="btn-remove-item" title="ลบรายการนี้"
                        onClick={() => setChEdit(chEdit.filter((_, i) => i !== idx))}>✕</button>
                    </div>
                  ))}
                  <div className="slot-add" style={{ marginTop: 4 }}>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => setChEdit([...chEdit, ""])}>+ เพิ่มช่องทาง</button>
                    <button className="btn btn-primary btn-sm" type="button" onClick={saveChannels}>บันทึก</button>
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>{chMsg}</span>
                  </div>
                </div>
                <div style={{ height: 16 }} />
                <div className="table-card" style={{ padding: 20 }}>
                  <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}>📞 เงื่อนไขแท็บ "นัดที่กำลังจะถึง"</h2>
                  <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>กำหนดว่าแท็บนัดที่กำลังจะถึงจะดึงคิวช่วงไหน — มีผลทันที</p>
                  <div className="slot-add" style={{ flexWrap: "wrap" }}>
                    <input type="number" className="time-input" min="1" max="90" style={{ width: 90 }} value={upCfg.days}
                      onChange={(e) => setUpCfg((v) => ({ ...v, days: e.target.value }))} />
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>วันข้างหน้า</span>
                    <label className="dm-btn" style={{ cursor: "pointer" }}>
                      <input type="checkbox" style={{ marginRight: 6 }} checked={!!upCfg.includeToday}
                        onChange={(e) => setUpCfg((v) => ({ ...v, includeToday: e.target.checked }))} />
                      รวมวันนี้ด้วย
                    </label>
                    <label className="dm-btn" style={{ cursor: "pointer" }}>
                      <input type="checkbox" style={{ marginRight: 6 }} checked={!!upCfg.includeNoshow}
                        onChange={(e) => setUpCfg((v) => ({ ...v, includeNoshow: e.target.checked }))} />
                      รวมสถานะ "ไม่มาตามนัด"
                    </label>
                    <button className="btn btn-primary btn-sm" type="button" onClick={saveUpCfg}>บันทึก</button>
                    <span className="hint" style={{ alignSelf: "center", color: "var(--muted)" }}>{upCfgMsg}</span>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {tab === "users" && can(me.role, "users.manage") && (
          <section className="admin-pane active">
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconUsers /> บัญชีเจ้าหน้าที่</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>เพิ่ม/แก้ไขบัญชีและสิทธิ์การใช้งาน — ตั้งรหัสผ่านใหม่ได้จากปุ่ม "แก้ไข" (เว้นว่างไว้ = คงรหัสเดิม)</p>
              <div className="admin-tools" style={{ marginBottom: 14 }}>
                <span className="hint" style={{ alignSelf: "center", color: "var(--muted)", fontSize: "0.88rem" }}>
                  {staff.length} บัญชี ({staff.filter((u) => u.role === "admin").length} admin · {staff.filter((u) => u.role === "sale").length} sale · {staff.filter((u) => u.role === "cs").length} cs · {staff.filter((u) => u.role === "agency").length} ตัวแทน)
                </span>
                <button className="btn btn-primary btn-sm" type="button" onClick={() => openUserModal(null)}><IconPlus /> เพิ่มผู้ใช้</button>
              </div>
              <table className="mini-table">
                <thead><tr><th>ชื่อ</th><th>ชื่อผู้ใช้</th><th>สิทธิ์</th><th>จัดการ</th></tr></thead>
                <tbody>{staff.map((u) => (
                  <tr key={u.id}>
                    <td><b><IconUser /> {u.name}</b>{u.id === me.id ? <span className="td-sub"> (บัญชีที่ใช้อยู่)</span> : null}</td>
                    <td>{u.username}{u.agencyCode ? <span className="td-sub"><IconAgency /> {u.agencyCode}</span> : null}</td>
                    <td><span className={"badge role-" + u.role}>{roleLabel(u.role)}</span></td>
                    <td><div className="row-actions">
                      <button className="btn-confirm" onClick={() => openUserModal(u)}>แก้ไข</button>
                      <button className="btn-cancel-row" onClick={() => delUser(u)}>ลบ</button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div style={{ height: 16 }} />
            <div className="table-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconKey /> สิทธิ์ของแต่ละบทบาท</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 16px", fontSize: "0.9rem" }}>ทุกบทบาททำงานคิวพื้นฐานได้ (ดู/ค้นหา/ยืนยัน/เลื่อน/ยกเลิก, รับ walk-in, โทรยืนยัน, จัดนัดหมาย) — ต่างกันที่ส่วนเพิ่มด้านล่าง · รายงาน / ประวัติการใช้งาน / จัดการบริการ เป็นสิทธิ์ผู้ดูแลระบบเท่านั้น</p>
              <table className="mini-table">
                <thead><tr><th>บทบาท</th><th>ทำส่วนเพิ่มนี้ได้</th></tr></thead>
                <tbody>
                  <tr><td><span className="badge role-admin">{ROLES.admin.label}</span></td>
                    <td>ทุกอย่าง — รวมถึงจัดการผู้ใช้ จัดการบริการ/ช่วงเวลา ค่าตั้งระบบ และดูประวัติการใช้งาน</td></tr>
                  <tr><td><span className="badge role-sale">{ROLES.sale.label}</span></td>
                    <td>งานตัวแทน: รับคิวเป็นชุด และนำเข้าคิวจากไฟล์ Excel/CSV ของตัวแทน</td></tr>
                  <tr><td><span className="badge role-cs">{ROLES.cs.label}</span></td>
                    <td>งานคิวพื้นฐานอย่างเดียว</td></tr>
                  <tr><td><span className="badge role-agency">{ROLES.agency.label}</span></td>
                    <td>เห็นเฉพาะคิวของตัวแทนที่ผูกกับบัญชี + เพิ่มคิวเองได้ (รายคน/ชุด/นำเข้าไฟล์) — แก้ไข/ยกเลิก และเมนูอื่นทั้งหมดไม่ได้ (ติดต่อเจ้าหน้าที่ รพ.)</td></tr>
                </tbody>
              </table>
            </div>
          </section>
        )}
          </div>
        </main>
      </div>

      {/* โมดัลตัวแทนจองคิวลูกค้าเอง (role agency) — เคารพความจุ ผูกรหัสตัวแทนจากบัญชีอัตโนมัติ */}

      {/* โมดัลรับคิว walk-in — จอกว้าง 2 คอลัมน์ (ชื่อ/หมายเหตุ เต็มแถว) เพื่อลดความสูงต้องเลื่อน */}
      <Modal show={!!walkin} onClose={() => setWalkin(null)} wide>
        {walkin && (
          <>
            <h2><IconWalkin /> จองคิว / รับคิวหน้าเคาน์เตอร์</h2>
            <p className="hint">กรอกสั้นๆ ให้ครบแล้วกดบันทึก — ค่าเริ่มต้นเป็นวันนี้ เลือกวันอื่นได้ถ้าผู้ป่วยนัดมาลงทะเบียนล่วงหน้า</p>
            <form onSubmit={submitWalkin} noValidate>
              <div className="form-grid">
                <div className={"form-field full" + (walkin.touched?.name && !walkin.name.trim() ? " invalid" : "")}>
                  <label>ชื่อ–นามสกุล *</label>
                  <input className="form-input" value={walkin.name} onChange={(e) => setWalkin({ ...walkin, name: e.target.value })} />
                  <span className="err">กรุณากรอกชื่อ</span>
                </div>
                <div className="form-field"><label>เบอร์โทร (ถ้ามี — ไม่มีเบอร์กรอกอีเมลแทนก็ได้)</label>
                  <input className="form-input" type="tel" placeholder="08XXXXXXXX หรือ +95…" value={walkin.phone} onChange={(e) => setWalkin({ ...walkin, phone: e.target.value })} />
                </div>
                <div className="form-field"><label>อีเมล (ถ้ามี)</label>
                  <input className="form-input" type="email" placeholder="name@email.com — ใช้ติดต่อเมื่อโทรไม่ได้" value={walkin.email} onChange={(e) => setWalkin({ ...walkin, email: e.target.value })} />
                </div>
                <div className="form-field"><label>แผนก *</label>
                  {/* เปลี่ยนแผนก = รีเซ็ตแพ็กเกจเป็นรายการแรกของแผนกใหม่ (กัน id ข้ามแผนก) */}
                  <select className="form-select" value={walkin.service} onChange={(e) => { setWalkin({ ...walkin, service: e.target.value, itemId: "" }); fillWalkinTimes(e.target.value, walkin.date); }}>
                    {services.filter((s) => s.active !== false).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                {itemSelect(walkin.service, walkin.itemId, (id) => setWalkin({ ...walkin, itemId: id }))}
                <div className="form-field"><label>วันที่ *</label>
                  <ThDatePicker label="เลือกวันที่" value={walkin.date}
                    onChange={(v) => { if (v) fillWalkinTimes(walkin.service, v); else fillWalkinTimes(walkin.service, toISO(new Date())); }}
                    minDate={new Date()} maxDate={new Date(Date.now() + daysAheadVal * 864e5)}
                    shouldDisableDate={dayDisabled(walkin.service)} sx={{ width: "100%" }} />
                </div>
                <div className="form-field"><label>เวลาคิว *</label>
                  <select className="form-select" value={walkin.time} onChange={(e) => setWalkin({ ...walkin, time: e.target.value })}>
                    {walkin.times.length
                      ? walkin.times.map((x) => (
                          <option key={x.time} value={x.time}>
                            {x.time}{x.remaining > 0 ? ` (เหลือ ${x.remaining} ที่)` : " (ออนไลน์เต็ม — รับ walk-in ได้)"}
                          </option>
                        ))
                      : <option value="">— ไม่มีช่วงเวลาในระบบ —</option>}
                  </select>
                </div>
                <div className="form-field full"><label>หมายเหตุ (ถ้ามี)</label>
                  <input className="form-input" maxLength={200} placeholder="เช่น ต้องการล่ามภาษาพม่า · ขอใบเสร็จ" value={walkin.note || ""}
                    onChange={(e) => setWalkin({ ...walkin, note: e.target.value })} />
                </div>
                <div className="form-field"><label>ตัวแทน — ถ้าผู้ป่วยมาจากตัวแทน</label>
                  <select className="form-select" value={walkin.agency} onChange={(e) => setWalkin({ ...walkin, agency: e.target.value })}>
                    <option value="">ไม่ใช่ — ผู้ป่วยมาเอง</option>
                    {agencies.filter((a) => a.active !== false).map((a) => (
                      <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field"><label>ช่องทาง — ผู้ป่วยรู้จัก/มาจาก</label>
                  <select className="form-select" value={walkin.channel} onChange={(e) => setWalkin({ ...walkin, channel: e.target.value })}>
                    <option value="">— ไม่ระบุ —</option>
                    {(chCfg.length ? chCfg : ["Facebook", "LINE", "อื่น ๆ"]).map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setWalkin(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">บันทึกคิว ✓</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* โมดัลรับคิวเป็นชุด */}
      <Modal show={!!batch} onClose={() => setBatch(null)} wide>
        {batch && (
          <>
            <h2><IconBox /> รับคิวเป็นชุดจากตัวแทน</h2>
            <p className="hint">กรอกรายชื่อทีละคน แล้วกด <b>+ เพิ่มคน</b> สำหรับคนถัดไป (กด Enter ในช่องก็เพิ่มได้) — ช่องติดต่อใส่ <b>เบอร์โทรหรืออีเมล</b>อย่างใดอย่างหนึ่งก็ได้ ไม่ใส่ก็ได้แต่จะติดต่อผู้ป่วยรายนั้นไม่ได้ · <b>หมายเหตุ</b>กรอกได้ทั้งรายคน (ช่องท้ายแถว) และร่วมกันทั้งชุด โดยรายการที่กรอกของตัวเองจะใช้ของรายคน</p>
            <form onSubmit={submitBatch} noValidate>
              <div className="form-grid">
                {isAg ? (
                  <div className="form-field"><label>ตัวแทน (บัญชีของท่าน)</label>
                    <input className="form-input" value={`${me.agencyCode} — ${agencies.find((a) => a.code === me.agencyCode)?.name || ""}`} disabled />
                  </div>
                ) : (
                <div className={"form-field" + (batch.invalid && !batch.agency.trim() ? " invalid" : "")}>
                  <label>รหัสตัวแทน *</label>
                  <input className="form-input" list="agencyList" placeholder="เช่น AG-001" value={batch.agency} onChange={(e) => setBatch({ ...batch, agency: e.target.value })} />
                  <datalist id="agencyList">{agencies.filter((a) => a.active !== false).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
                  <span className="err">กรุณาใส่รหัสตัวแทน</span>
                </div>
                )}
                <div className="form-field"><label>บริการ *</label>
                  <select className="form-select" value={batch.service} onChange={(e) => { setBatch({ ...batch, service: e.target.value, itemId: "" }); fillBatchTimes(e.target.value, batch.date); }}>
                    {services.filter((s) => s.active !== false).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                {itemSelect(batch.service, batch.itemId, (id) => setBatch({ ...batch, itemId: id }))}
                  <div className="form-field"><label>วันที่ *</label>
                    <ThDatePicker label="เลือกวันที่" value={batch.date} shouldDisableDate={dayDisabled(batch.service)} onChange={(v) => { setBatch((b) => ({ ...b, date: v })); fillBatchTimes(batch.service, v); }} sx={{ width: "100%" }} />
                  </div>
                  <div className="form-field"><label>เวลาคิว *</label>
                    <select className="form-select" value={batch.time} onChange={(e) => setBatch({ ...batch, time: e.target.value })}>
                      {batch.times.length
                        ? batch.times.map((x) => <option key={x.time} value={x.time}>{x.time} (เหลือ {x.remaining} ที่)</option>)
                        : <option value="">— ไม่เหลือช่วงเวลาว่าง —</option>}
                    </select>
                  </div>
                <div className="form-field"><label>หมายเหตุร่วมกัน (ทั้งชุด)</label>
                  <input className="form-input" maxLength={200} placeholder={'เว้นว่าง = ระบบบันทึก "รับเป็นชุดจากตัวแทน …" อัตโนมัติ'} value={batch.note || ""}
                    onChange={(e) => setBatch({ ...batch, note: e.target.value })} />
                </div>
                <div className={"form-field full" + (batch.invalid && !(batch.people || []).some((p) => String(p.name || "").trim()) ? " invalid" : "")}>
                  <label>รายชื่อ — กรอกทีละคน กด + เพิ่มคนถัดไป *</label>
                  <div className="batch-people">
                    {(batch.people || []).map((p, i) => (
                      <div className="batch-person" key={i}>
                        <span className="bp-num">{i + 1}</span>
                        <input className="form-input" placeholder="ชื่อ-นามสกุล" value={p.name}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setBatch((b) => ({ ...b, people: [...b.people, { name: "", contact: "", note: "" }] })); } }}
                          onChange={(e) => setBatch((b) => ({ ...b, people: b.people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))} />
                        <input className="form-input" placeholder="เบอร์โทร หรือ อีเมล" value={p.contact}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setBatch((b) => ({ ...b, people: [...b.people, { name: "", contact: "", note: "" }] })); } }}
                          onChange={(e) => setBatch((b) => ({ ...b, people: b.people.map((x, j) => (j === i ? { ...x, contact: e.target.value } : x)) }))} />
                        <input className="form-input bp-note" maxLength={200} placeholder="หมายเหตุรายคน (ถ้ามี)" title="ถ้ากรอกช่องนี้ จะใช้ของรายคนแทนหมายเหตุร่วมกันทั้งชุด" value={p.note || ""}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setBatch((b) => ({ ...b, people: [...b.people, { name: "", contact: "", note: "" }] })); } }}
                          onChange={(e) => setBatch((b) => ({ ...b, people: b.people.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)) }))} />
                        {batch.people.length > 1 && (
                          <button type="button" className="bp-del" aria-label={"ลบรายชื่อคนที่ " + (i + 1)}
                            onClick={() => setBatch((b) => ({ ...b, people: b.people.filter((_, j) => j !== i) }))}>✕</button>
                        )}
                      </div>
                    ))}
                    <button type="button" className="btn btn-ghost btn-sm bp-add"
                      onClick={() => setBatch((b) => ({ ...b, people: [...b.people, { name: "", contact: "", note: "" }] }))}>+ เพิ่มคน</button>
                  </div>
                  {(() => {
                    const rows = (batch.people || [])
                      .map((p) => ({ name: String(p.name || "").trim(), contact: String(p.contact || "").trim() }))
                      .filter((r) => r.name);
                    const noContact = rows.filter((r) => !r.contact).length;
                    if (!rows.length) return null;
                    return (
                      <span className="hint" style={{ display: "block", marginTop: 6, fontSize: "0.85rem", color: noContact ? "#b45309" : "var(--muted)" }}>
                        กรอกแล้ว {rows.length} คน{noContact ? <> — <IconWarn /> มี {noContact} คนที่ยังไม่ได้ใส่ช่องทางติดต่อ (จะติดต่อไม่ได้)</> : " — ทุกคนมีช่องทางติดต่อครบ ✓"}
                      </span>
                    );
                  })()}
                  <span className="err">ต้องมีรายชื่ออย่างน้อย 1 คน (กรอกชื่อ)</span>
                </div>
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setBatch(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">บันทึกทั้งชุด ✓</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* โมดัลนำเข้าไฟล์ Excel/CSV */}
      <Modal show={!!imp} onClose={() => setImp(null)} wide>
        {imp && (
          <>
            <h2><IconImport /> นำเข้าคิวจากไฟล์ Excel / CSV (ตัวแทน)</h2>
            <p className="hint">โหลดเทมเพลต → ตัวแทนกรอกรายชื่อ (ต่างวัน/ต่างเวลา/ต่างบริการในไฟล์เดียวได้) → เลือกไฟล์ → ตรวจดู preview → นำเข้า</p>
            <div className="import-steps">
              <a className="btn btn-ghost btn-sm" href="/api/agency-template" download="agency-queue-template.xlsx"><IconExcel /> ดาวน์โหลดเทมเพลต (.xlsx)</a>
              <span className="hint" style={{ alignSelf: "center" }}>หรือ</span>
              <input type="file" className="form-input" accept=".xlsx,.csv" ref={impFileRef} onChange={onImportFile} />
            </div>
            {imp.rows.length > 0 && (
              <>
                <div className="imp-summary">
                  อ่านได้ <b>{imp.rows.length}</b> แถว · <b style={{ color: "var(--primary-dark)" }}>{impOk.length}</b> แถวพร้อมนำเข้า
                  {impOk.length < imp.rows.length ? <> · <b style={{ color: "var(--danger)" }}>{imp.rows.length - impOk.length}</b> แถวมีปัญหา (จะถูกข้าม)</> : null}
                </div>
                <div className="table-scroll imp-table">
                  <table className="mini-table">
                    <thead><tr><th>แถว</th><th>วันที่</th><th>เวลา</th><th>บริการ</th><th>ชื่อ</th><th>เบอร์โทร</th><th>อีเมล</th><th>หมายเหตุ</th><th>ผลการตรวจ</th></tr></thead>
                    <tbody>{imp.rows.map((r) => {
                      const raw = r.raw || {};
                      return (
                        <tr key={r.row}>
                          <td>{r.row}</td>
                          <td>{r.date || raw.date || "-"}</td>
                          <td>{r.time || raw.time || "-"}</td>
                          <td>{r.service || raw.service || "-"}</td>
                          <td>{r.name || raw.name || "-"}</td>
                          <td>{r.phone || raw.phone || (r.ok ? "-" : "")}</td>
                          <td>{r.email || raw.email || (r.ok ? "-" : "")}</td>
                          <td>{noteCell(r.ok ? r.note : (r.note || raw.note))}</td>
                          <td>{r.ok
                            ? <span className="badge badge-confirmed">✓ พร้อมนำเข้า</span>
                            : <><span className="badge badge-cancelled">✗ ข้าม</span><span className="imp-err">{r.error}</span></>}
                          </td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              </>
            )}
            <form onSubmit={submitImport} noValidate>
              {isAg ? (
                <div className="form-field" style={{ marginTop: 14 }}>
                  <label>ตัวแทนของทั้งไฟล์นี้ (บัญชีของท่าน)</label>
                  <input className="form-input" value={`${me.agencyCode} — ${agencies.find((a) => a.code === me.agencyCode)?.name || ""}`} disabled />
                </div>
              ) : (
              <div className={"form-field" + (imp.invalid && !imp.agency.trim() ? " invalid" : "")} style={{ marginTop: 14 }}>
                <label>รหัสตัวแทนของทั้งไฟล์นี้ *</label>
                <input className="form-input" list="agencyList2" placeholder="เช่น AG-001" value={imp.agency} onChange={(e) => setImp({ ...imp, agency: e.target.value })} />
                <datalist id="agencyList2">{agencies.filter((a) => a.active !== false).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
                <span className="err">กรุณาใส่รหัสตัวแทน</span>
              </div>
              )}
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setImp(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit" disabled={!impOk.length}>
                  {impOk.length ? `นำเข้า ${impOk.length} คิว ✓` : "นำเข้าคิว ✓"}
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* โมดัลเลื่อนนัด */}
      <Modal show={!!resched} onClose={() => setResched(null)} wide>
        {resched && (
          <>
            <h2><IconCalendar /> เลื่อนนัด</h2>
            <p className="hint">{resched.info}</p>
            <form onSubmit={submitResched} noValidate>
              <div className="form-grid">
                {itemSelect(resched.serviceId, resched.itemId, (id) => setResched({ ...resched, itemId: id }))}
                <div className="form-field"><label>วันที่ใหม่ *</label>
                    <ThDatePicker label="เลือกวันที่ใหม่" value={resched.date} onChange={reschedFill} shouldDisableDate={dayDisabled(resched.serviceId)} sx={{ width: "100%" }} />
                  </div>
                <div className="form-field full"><label>เวลาใหม่ *</label>
                  <select className="form-select" value={resched.time} onChange={(e) => setResched({ ...resched, time: e.target.value })}>
                    {resched.times.map((x) => <option key={x.time} value={x.time}>{x.time} (เหลือ {x.remaining} ที่)</option>)}
                  </select>
                  {resched.err && <span className="err" style={{ display: "block" }}>{resched.err}</span>}
                </div>
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setResched(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">บันทึกการเลื่อน ✓</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* โมดัลนัดเวลาให้คำขอรอนัดหมาย — โทรแล้วตกลงเวลาแน่นอน บันทึกที่คำขอเลย ไม่ต้องสร้างคิวใหม่ */}
      <Modal show={!!cbSched} onClose={() => setCbSched(null)} wide>
        {cbSched && (
          <form onSubmit={submitCbSched} noValidate>
            <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconCalendar /> นัดเวลาให้คำขอรอนัดหมาย</h2>
            <p className="hint" style={{ margin: "0 0 14px" }}>{cbSched.info}</p>
            <div className="form-grid">
              {itemSelect(cbSched.serviceId, cbSched.itemId, (id) => setCbSched((m) => ({ ...m, itemId: id })))}
              <div className="form-field"><label>วันที่นัด *</label>
                <ThDatePicker label="เลือกวันที่นัด" value={cbSched.date}
                  onChange={(v) => setCbSched((m) => ({ ...m, date: v }))}
                  minDate={new Date()} maxDate={new Date(Date.now() + 90 * 864e5)} shouldDisableDate={dayDisabled(cbSched.serviceId)} sx={{ width: "100%" }} />
              </div>
              <div className="form-field"><label>เวลานัด *</label>
                <select className="form-select" value={cbSched.time} onChange={(e) => setCbSched((m) => ({ ...m, time: e.target.value }))}>
                  <option value="">— เลือกเวลา —</option>
                  {cbSched.slots.map((t) => <option key={t} value={t}>{t} น.</option>)}
                </select>
              </div>
            </div>
            <p className="hint" style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>บันทึกแล้วคำขอจะกลายเป็นนัดจริง — ขึ้นในตารางคิวของวันนัด และแท็บนัดที่กำลังจะถึงทันที</p>
            {cbSched.err && <div className="err-box" style={{ display: "block" }}><IconWarn /> {cbSched.err}</div>}
            <div className="modal-actions">
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setCbSched(null)}>ยกเลิก</button>
              <button className="btn btn-primary btn-sm" type="submit">บันทึกนัด ✓</button>
            </div>
          </form>
        )}
      </Modal>

      {/* โมดัลผลการโทร — กด "โทรแล้ว" ในแท็บนัดที่กำลังจะถึง แล้วเลือกว่าตกลงกันยังไง */}
      <Modal show={!!callResult} onClose={() => { if (!(callResult && callResult.busy)) setCallResult(null); }} wide={!!callResult && callResult.mode === "resched"}>
        {callResult && callResult.mode !== "resched" && (
          <>
            <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}>📞 ผลการโทรเป็นยังไงบ้าง</h2>
            <p className="hint" style={{ margin: "0 0 6px" }}>{callResult.info}</p>
            <div className="call-opts">
              <button type="button" className="call-opt" disabled={callResult.busy} onClick={() => submitCallResult("confirmed")}>
                <span className="co-ico"><IconCheck /></span>
                <span><b>ยืนยันมาตามนัด</b><span className="co-sub">เปลี่ยนสถานะเป็น "ยืนยันแล้ว"</span></span>
              </button>
              <button type="button" className="call-opt" disabled={callResult.busy} onClick={enterCallResched}>
                <span className="co-ico"><IconCalendar /></span>
                <span><b>เลื่อนนัด</b><span className="co-sub">เลือกวันที่–เวลาใหม่ให้ผู้ป่วย</span></span>
              </button>
              <button type="button" className="call-opt co-danger" disabled={callResult.busy} onClick={() => submitCallResult("cancelled")}>
                <span className="co-ico">✕</span>
                <span><b>ยกเลิกนัด</b><span className="co-sub">เปลี่ยนสถานะเป็น "ยกเลิก"</span></span>
              </button>
              <button type="button" className="call-opt" disabled={callResult.busy} onClick={() => submitCallResult("mark")}>
                <span className="co-ico"><IconPhoneAlt /></span>
                <span><b>บันทึกว่าโทรแล้ว</b><span className="co-sub">ไม่เปลี่ยนสถานะนัด — ใช้ตอนยังติดต่อไม่ได้ จะได้โทรใหม่</span></span>
              </button>
            </div>
            {callResult.err && <p className="err" style={{ margin: "8px 0 0" }}>{callResult.err}</p>}
            <div className="modal-actions">
              <button className="btn btn-ghost btn-sm" type="button" disabled={callResult.busy} onClick={() => setCallResult(null)}>ปิด (ยังไม่บันทึก)</button>
            </div>
          </>
        )}
        {callResult && callResult.mode === "resched" && (
          <form onSubmit={(e) => { e.preventDefault(); submitCallResult("resched"); }} noValidate>
            <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}><IconCalendar /> เลื่อนนัดหลังโทรแล้ว</h2>
            <p className="hint" style={{ margin: "0 0 14px" }}>{callResult.info}</p>
            <div className="form-grid">
              {itemSelect(callResult.serviceId, callResult.itemId, (id) => setCallResult({ ...callResult, itemId: id }))}
              <div className="form-field"><label>วันที่ใหม่ *</label>
                <ThDatePicker label="เลือกวันที่ใหม่" value={callResult.date} onChange={callReschedFill} shouldDisableDate={dayDisabled(callResult.serviceId)} sx={{ width: "100%" }} />
              </div>
              <div className="form-field full"><label>เวลาใหม่ *</label>
                <select className="form-select" value={callResult.time} onChange={(e) => setCallResult({ ...callResult, time: e.target.value })}>
                  {callResult.times.length
                    ? callResult.times.map((x) => <option key={x.time} value={x.time}>{x.time} (เหลือ {x.remaining} ที่)</option>)
                    : <option value="">— เลือกวันที่ก่อน —</option>}
                </select>
                {callResult.err && <span className="err" style={{ display: "block" }}>{callResult.err}</span>}
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost btn-sm" type="button" disabled={callResult.busy} onClick={() => setCallResult({ ...callResult, mode: "", err: "" })}>← กลับ</button>
              <button className="btn btn-primary btn-sm" type="submit" disabled={callResult.busy}>บันทึกการเลื่อน ✓</button>
            </div>
          </form>
        )}
      </Modal>

      {/* โมดัลเพิ่ม/แก้ไขบริการ */}
      <Modal show={!!svcModal} onClose={() => setSvcModal(null)} wide>
        {svcModal && (
          <>
            <h2>{svcModal.id ? <><IconPencil /> แก้ไขบริการ</> : <><IconPlus /> เพิ่มบริการใหม่</>}</h2>
            <p className="hint">ตั้งชื่อหมวดบริการ รายการย่อย ความจุ และช่วงเวลา · ช่อง မြန်မာ (พม่า) ใช้แสดงบนหน้าผู้ป่วยโหมด MY — ถ้าเว้นว่างจะตกกลับภาษาอังกฤษ/ไทยตามที่มี</p>
            <form onSubmit={submitSvc} noValidate>
              <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
                <div className="form-field"><label>ไอคอน</label>
                  <div className="icon-picks">
                    {SVC_ICONS.map((i) => (
                      <button type="button" key={i} className={"icon-chip" + (svcModal.icon === i ? " sel" : "")}
                        onClick={() => setSvcModal({ ...svcModal, icon: i })}><SvcIcon icon={i} /></button>
                    ))}
                  </div>
                  <input className="form-input" type="text" maxLength={4} placeholder="" value={svcModal.icon} onChange={(e) => setSvcModal({ ...svcModal, icon: e.target.value })} />
                </div>
                <div className={"form-field" + (svcModal.invalid && !svcModal.name.trim() ? " invalid" : "")}>
                  <label>ชื่อบริการ *</label>
                  <input className="form-input" maxLength={255} value={svcModal.name} onChange={(e) => setSvcModal({ ...svcModal, name: e.target.value })} />
                  <span className="err">กรุณาใส่ชื่อบริการ</span>
                </div>
                <div className="form-field"><label>ชื่อบริการ — English (แสดงตอนผู้ป่วยสลับภาษา EN)</label>
                  <input className="form-input" maxLength={255} placeholder="เช่น Health Check-up" value={svcModal.nameEn} onChange={(e) => setSvcModal({ ...svcModal, nameEn: e.target.value })} />
                </div>
                <div className="form-field"><label>ชื่อบริการ — မြန်မာ (Burmese)</label>
                  <input className="form-input" maxLength={255} placeholder="ကျန်းမာရေး စစ်ဆေးမှုများ" value={svcModal.nameMy} onChange={(e) => setSvcModal({ ...svcModal, nameMy: e.target.value })} />
                </div>
                <div className="form-field"><label>คำอธิบายสั้น ๆ</label>
                  <input className="form-input" maxLength={20000} value={svcModal.desc} onChange={(e) => setSvcModal({ ...svcModal, desc: e.target.value })} />
                </div>
                <div className="form-field"><label>คำอธิบาย — English</label>
                  <input className="form-input" maxLength={20000} placeholder="Annual health check-up packages…" value={svcModal.descEn} onChange={(e) => setSvcModal({ ...svcModal, descEn: e.target.value })} />
                </div>
                <div className="form-field"><label>คำอธิบาย — မြန်မာ (Burmese)</label>
                  <input className="form-input" maxLength={20000} placeholder="နှစ်စဉ် ကျန်းမာရေး စစ်ဆေးမှု ပက်ကေ့ချ်များ…" value={svcModal.descMy} onChange={(e) => setSvcModal({ ...svcModal, descMy: e.target.value })} />
                </div>
                <div className="form-field"><label>หมวดหมู่ (แสดงเป็นแท็บกรองบนหน้าจอง — เว้นว่างได้)</label>
                  <input className="form-input" maxLength={255} placeholder="เช่น ตรวจสุขภาพ, ทันตกรรม, ความงาม" value={svcModal.category} onChange={(e) => setSvcModal({ ...svcModal, category: e.target.value })} />
                </div>
                <div className="form-field"><label>หมวดหมู่ — English / မြန်မာ (แท็บกรองตามภาษา — เว้นว่างได้)</label>
                  <div className="cat-tr-row">
                    <input className="form-input" maxLength={255} placeholder="Category (English)" value={svcModal.categoryEn} onChange={(e) => setSvcModal({ ...svcModal, categoryEn: e.target.value })} />
                    <input className="form-input" maxLength={255} placeholder="အမျိုးအစား (မြန်မာ)" value={svcModal.categoryMy} onChange={(e) => setSvcModal({ ...svcModal, categoryMy: e.target.value })} />
                  </div>
                </div>
                <div className="form-field"><label>รูปบริการ (แสดงบนการ์ดหน้าแรก/หน้าจอง — ไม่บังคับ)</label>
                  <div className="svc-img-row">
                    <div className="svc-img-preview">
                      {svcModal.image
                        ? <img src={svcModal.image} alt="รูปบริการ" />
                        : <span className="svc-img-empty"><SvcIcon icon={svcModal.icon || "🩺"} size="2.2em" /></span>}
                    </div>
                    <div className="svc-img-actions">
                      <label className="btn btn-ghost btn-sm">เลือกรูป…<input type="file" accept="image/*" hidden onChange={onSvcImagePick} /></label>
                      {svcModal.image && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSvcModal({ ...svcModal, image: "" })}>ลบรูป</button>}
                      <span className="hint" style={{ display: "block", fontSize: "0.8rem" }}>ระบบย่อรูปให้อัตโนมัติ (กว้างไม่เกิน 900px) เพื่อไม่ให้ข้อมูลบวม — ไม่มีรูปจะแสดงพื้นไล่สี+ไอคอนแทน</span>
                    </div>
                  </div>
                </div>
                <div className="form-field"><label>ประเภทการรับคิว *</label>
                  <select className="form-select" value={svcModal.mode} onChange={(e) => setSvcModal({ ...svcModal, mode: e.target.value })}>
                    <option value="slot">เลือกวัน–เวลาเอง (ปกติ)</option>
                    <option value="callback">ไม่มีเวลานัด — โรงพยาบาลติดต่อกลับนัดให้</option>
                  </select>
                  {svcModal.mode === "callback" && (
                    <span className="hint" style={{ display: "block", marginTop: 6, fontSize: "0.82rem" }}>
                      ผู้ป่วยไม่ต้องเลือกวัน–เวลา กรอกข้อมูลติดต่อแล้วรอเจ้าหน้าที่โทรกลับนัด — คำขอจะไปปรากฏในเมนู &quot;รอนัดหมาย&quot;
                    </span>
                  )}
                </div>
                {svcModal.mode !== "callback" && (
                <div className="form-field"><label>ความจุต่อช่วงเวลา (คน) *</label>
                  <input className="form-input" type="number" min="1" max="99" value={svcModal.cap} onChange={(e) => setSvcModal({ ...svcModal, cap: e.target.value })} />
                </div>
                )}
                {svcModal.mode !== "callback" && (
                <div className="form-field">
                  <label><IconClock /> เวลาให้บริการ *</label>
                  <div className="date-mode" role="group" aria-label="โหมดเวลาให้บริการ" style={{ marginBottom: 8 }}>
                    <button type="button" className={"dm-btn" + (svcModal.slotMode !== "perDay" ? " active" : "")}
                      onClick={() => setSvcModal({ ...svcModal, slotMode: "uniform" })}>เวลาเดียวกันทุกวัน</button>
                    <button type="button" className={"dm-btn" + (svcModal.slotMode === "perDay" ? " active" : "")}
                      onClick={() => setSvcModal({ ...svcModal, slotMode: "perDay" })}>ตั้งเวลารายวัน</button>
                  </div>
                  {svcModal.slotMode === "perDay" ? (
                    <>
                      <p className="hint" style={{ margin: "0 0 6px", fontSize: "0.85rem" }}>
                        ตั้งเวลาแยกแต่ละวันได้ — วันที่ไม่มีเวลาเลย = ไม่ให้บริการวันนั้น (หน้าจองจะปิดวันนั้นให้เอง)
                      </p>
                      {DAY_ORDER.map((d) => {
                        const times = svcModal.perDay[d] || [];
                        return (
                          <div key={d} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, padding: "5px 0", borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                            <b style={{ width: 80, fontSize: "0.88rem", color: times.length ? "var(--ink)" : "var(--muted)" }}>{DAY_LABELS_FULL[d]}</b>
                            <div className="slot-chips" style={{ marginBottom: 0, flex: 1, minWidth: 0 }}>
                              {times.map((t) => (
                                <span className="slot-admin-chip" key={t}>{t}
                                  <button type="button" className="chip-x" title="ลบเวลานี้"
                                    onClick={() => setSvcModal({ ...svcModal, perDay: { ...svcModal.perDay, [d]: times.filter((x) => x !== t) } })}>✕</button>
                                </span>
                              ))}
                              {!times.length && <span className="hint" style={{ color: "var(--muted)", fontSize: "0.8rem" }}>— ไม่ให้บริการ —</span>}
                            </div>
                            <input type="time" className="time-input" id={"pd" + d} style={{ width: 88 }} />
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                              const input = document.getElementById("pd" + d);
                              if (!input.value) { alert("เลือกเวลาก่อน"); return; }
                              if (times.includes(input.value)) { alert(`มีเวลา ${input.value} อยู่แล้ว`); return; }
                              setSvcModal({ ...svcModal, perDay: { ...svcModal.perDay, [d]: [...times, input.value].sort() } });
                              input.value = "";
                            }}>+ เพิ่ม</button>
                            <button type="button" className="btn btn-ghost btn-sm" title="ใช้เวลาของวันนี้กับทุกวัน" onClick={() => {
                              if (!times.length) { alert("เพิ่มเวลาของวันนี้ก่อน แล้วค่อยคัดลอก"); return; }
                              const copy = {}; for (const x of DAY_ORDER) copy[x] = [...times];
                              setSvcModal({ ...svcModal, perDay: copy });
                            }}>⧉ ทุกวัน</button>
                          </div>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      <label style={{ fontSize: "0.88rem", margin: "6px 0 4px" }}><IconCalendar /> วันที่ให้บริการ</label>
                      <div className="day-chips">
                        {DAY_ORDER.map((d) => {
                          const on = svcModal.days.includes(d);
                          return (
                            <button type="button" key={d} className={"day-chip" + (on ? " sel" : "")}
                              onClick={() => {
                                if (on && svcModal.days.length <= 1) { alert("ต้องเลือกวันให้บริการอย่างน้อย 1 วัน"); return; }
                                setSvcModal({ ...svcModal, days: on ? svcModal.days.filter((x) => x !== d) : [...svcModal.days, d] });
                              }}>{DAY_LABELS[d]}</button>
                          );
                        })}
                      </div>
                      <span className="hint" style={{ display: "block", marginTop: 6, fontSize: "0.85rem" }}>
                        ผู้ป่วยจองล่วงหน้าได้เฉพาะวันที่เลือก (ปฏิทินหน้าจองจะปิดวันอื่นให้อัตโนมัติ) — {svcModal.days.length === 7 ? "ปัจจุบัน: ทุกวัน" : `ปัจจุบัน: ${fmtDays(svcModal.days)}`}
                      </span>
                      <label style={{ fontSize: "0.88rem", margin: "10px 0 4px" }}>ช่วงเวลา (ใช้ทุกวันที่เปิด)</label>
                      <p className="hint" style={{ margin: "0 0 10px", fontSize: "0.85rem" }}>
                        {svcModal.slotsWorking !== null
                          ? `กำหนดเวลาเฉพาะของบริการนี้ ${svcModal.slotsWorking.length} ช่วง`
                          : `กำลังใช้ค่ากลาง ${globalSlots.length} ช่วง — เพิ่ม/ลบที่นี่เพื่อกำหนดเวลาเฉพาะ`}
                      </p>
                      <div className="slot-chips">
                        {(svcModal.slotsWorking !== null ? svcModal.slotsWorking : globalSlots).map((t) => (
                          <span className="slot-admin-chip" key={t}>{t}
                            <button type="button" className="chip-x" onClick={() => {
                              const base = svcModal.slotsWorking !== null ? svcModal.slotsWorking : [...globalSlots];
                              if (base.length <= 1) { alert("ต้องมีช่วงเวลาอย่างน้อย 1 ช่วง"); return; }
                              setSvcModal({ ...svcModal, slotsWorking: base.filter((x) => x !== t) });
                            }}>✕</button>
                          </span>
                        ))}
                      </div>
                      <div className="slot-add">
                        <input type="time" className="time-input" id="svSlotInput" />
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => {
                          const input = document.getElementById("svSlotInput");
                          if (!input.value) { alert("เลือกเวลาก่อน"); return; }
                          const base = svcModal.slotsWorking !== null ? svcModal.slotsWorking : [...globalSlots];
                          if (base.includes(input.value)) { alert(`มีช่วงเวลา ${input.value} อยู่แล้ว`); return; }
                          setSvcModal({ ...svcModal, slotsWorking: [...base, input.value].sort() });
                          input.value = "";
                        }}>+ เพิ่มเวลา</button>
                        {svcModal.slotsWorking !== null && (
                          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setSvcModal({ ...svcModal, slotsWorking: null })}>↺ ใช้ค่ากลาง</button>
                        )}
                      </div>
                    </>
                  )}
                </div>
                )}
                <div className="form-field">
                  <label>รายการย่อย (ถ้ามี — ไม่ใส่ก็ได้ บริการไม่มีรายการย่อยก็จองได้)</label>
                  <div>
                    {svcModal.items.map((it, idx) => (
                      <div className="svc-item-block" key={idx}>
                        <div className="svc-item-row has-img">
                          <span className="si-img-wrap">
                            <label className="si-img" title={it.image ? "เปลี่ยนรูปรายการ" : "ใส่รูปรายการ (แสดงบนการ์ด)"}>
                              {it.image
                                ? <img src={it.image} alt="" />
                                : <span className="si-img-ph"><SvcIcon icon={svcModal.icon || "🩺"} size="1.2em" /></span>}
                              <input type="file" accept="image/*" hidden onChange={(e) => onItemImagePick(idx, e)} />
                            </label>
                            {it.image && (
                              <button type="button" className="si-img-clear" title="ลบรูป"
                                onClick={() => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => (i === idx ? { ...x, image: "" } : x)) })}>✕</button>
                            )}
                          </span>
                          <input className="form-input si-name" placeholder="ชื่อรายการ เช่น ปรึกษาแพทย์" value={it.name}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, name: e.target.value } : x) })} />
                          <input className="form-input si-en" placeholder="Item name (EN)" value={it.nameEn || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, nameEn: e.target.value } : x) })} />
                          <input className="form-input si-en" placeholder="Item name (မြန်မာ)" value={it.nameMy || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, nameMy: e.target.value } : x) })} />
                          <button type="button" className="btn-remove-item" title="ลบรายการนี้" onClick={() => setSvcModal({ ...svcModal, items: svcModal.items.filter((_, i) => i !== idx) })}>✕</button>
                        </div>
                        <label className="si-price">
                          ราคา (บาท)
                          <input className="form-input" type="number" inputMode="numeric" min="0" max={Number.MAX_SAFE_INTEGER} step="1"
                            value={it.price ?? ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)) })} />
                        </label>
                        <div className="si-detail-row">
                          <textarea className="form-input si-detail" rows={2}
                            placeholder="รายละเอียด (ไทย) เช่น สิ่งที่ได้ · ระยะเวลา · เงื่อนไข"
                            value={it.detail || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, detail: e.target.value } : x) })} />
                          <textarea className="form-input si-detail" rows={2}
                            placeholder="Details (English) — shows for EN (and MY if Burmese empty)"
                            value={it.detailEn || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, detailEn: e.target.value } : x) })} />
                          <textarea className="form-input si-detail" rows={2}
                            placeholder="အသေးစိတ် (မြန်မာ)"
                            value={it.detailMy || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, detailMy: e.target.value } : x) })} />
                        </div>
                        <div className="si-prep-row">
                          <textarea className="form-input si-prep" rows={2} placeholder="การเตรียมตัวก่อนตรวจ (ไทย) เช่น งดน้ำ-อาหาร 8-12 ชม. — เว้นว่างถ้าไม่มี" value={it.prep || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, prep: e.target.value } : x) })} />
                          <textarea className="form-input si-prep" rows={2} placeholder="Preparation (EN)" value={it.prepEn || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, prepEn: e.target.value } : x) })} />
                          <textarea className="form-input si-prep" rows={2} placeholder="ပြင်ဆင်ရန် (မြန်မာ)" value={it.prepMy || ""}
                            onChange={(e) => setSvcModal({ ...svcModal, items: svcModal.items.map((x, i) => i === idx ? { ...x, prepMy: e.target.value } : x) })} />
                        </div>
                      </div>
                    ))}
                    <button className="btn btn-ghost btn-sm" type="button" style={{ marginTop: 4 }} onClick={() => setSvcModal({ ...svcModal, items: [...svcModal.items, { name: "", nameEn: "", nameMy: "", price: 0, image: "", detail: "", detailEn: "", detailMy: "", prep: "", prepEn: "", prepMy: "" }] })}>+ เพิ่มรายการ</button>
                  </div>
                </div>
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setSvcModal(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">บันทึกบริการ ✓</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* popup รายละเอียดผู้จอง — คลิกแถวในตารางคิวรายวัน (นอกคอลัมน์ "จัดการ") */}
      <Modal show={!!detail} onClose={() => setDetail(null)}>
        {detail && (() => {
          const s = svc(detail.serviceId);
          const item = (s.items || []).find((i) => i.id === detail.itemId);
          const meta = STATUS_META[detail.status] || { label: detail.status, cls: "" };
          const rv = revealed[detail.code] || null; // ค่าติดต่อเต็มที่ reveal แล้ว (ถ้ามี)
          return (
            <>
              <h2><IconUser /> รายละเอียดผู้จอง</h2>
              <div className="detail-head">
                <div>
                  <div className="detail-name">{detail.name}</div>
                  <div className="hint" style={{ color: "var(--muted)" }}>
                    {detail.code} · คิวที่ {detail.qno} · <span className={"badge " + meta.cls}>{meta.label}</span>
                  </div>
                </div>
                {chBadge(detail.source, detail.agencyCode)}
              </div>
              <dl className="detail-grid">
                {/* PDPA: แสดงค่าปิดบังจนกว่าจะกด 👁 reveal (ลิงก์ tel:/mailto: ใช้ได้เฉพาะค่าเต็มที่เปิดดูแล้ว) */}
                <div><dt>เบอร์โทรศัพท์</dt><dd>{detail.phone && detail.phone !== "-"
                  ? (rv && rv.phone ? <a href={"tel:" + rv.phone}>{rv.phone}</a> : <>{phoneShow(detail)} <RevealBtn b={detail} /></>)
                  : <span style={{ color: "var(--muted)", fontWeight: 400 }}>ไม่ระบุเบอร์</span>}</dd></div>
                {detail.email ? <div><dt>อีเมล</dt><dd>{rv && rv.email ? <a href={"mailto:" + rv.email}>{rv.email}</a> : <>{emailShow(detail)} <RevealBtn b={detail} /></>}</dd></div> : null}
                <div><dt>บริการ</dt><dd><SvcIcon icon={s.icon} /> {s.name}</dd></div>
                {item && <div><dt>รายการ</dt><dd>{item.name}</dd></div>}
                <div><dt>วัน–เวลานัด</dt><dd>{detail.date ? <>{fmtFullTh(detail.date)} เวลา {detail.time} น.</> : <><IconPhone /> รอนัดหมาย — ยังไม่มีวัน–เวลานัด</>}</dd></div>
                {detail.channel ? <div><dt>ช่องทาง</dt><dd>{detail.channel}</dd></div> : null}
                {detail.agencyCode ? <div><dt>รหัสตัวแทน</dt><dd>{detail.agencyCode}</dd></div> : null}
                <div className="note-row"><dt>หมายเหตุ</dt><dd>
                  {!noteEdit ? (
                    <>
                      {detail.note || <span style={{ color: "var(--muted)" }}>— ยังไม่มีหมายเหตุ —</span>}
                      {!detail.erasedAt && (
                        <button type="button" className="btn btn-ghost btn-sm note-edit-btn" title="เพิ่ม/แก้ไขหมายเหตุของคิวนี้"
                          onClick={() => setNoteEdit({ value: detail.note || "", busy: false, err: "" })}><IconPencil /> แก้ไข</button>
                      )}
                    </>
                  ) : (
                    <div className="note-edit">
                      <textarea className="form-input" rows={2} maxLength={200} placeholder="เช่น ผู้ป่วยขอย้ายเป็นช่วงบ่าย · ขอใบเสร็จในนามบริษัท · โทรไม่รับ 2 ครั้ง"
                        value={noteEdit.value} disabled={noteEdit.busy}
                        onChange={(e) => setNoteEdit((v) => ({ ...v, value: e.target.value }))} />
                      <div className="note-edit-actions">
                        <button type="button" className="btn btn-primary btn-sm" disabled={noteEdit.busy} onClick={saveNote}>{noteEdit.busy ? "กำลังบันทึก…" : "บันทึกหมายเหตุ ✓"}</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={noteEdit.busy} onClick={() => setNoteEdit(null)}>ยกเลิก</button>
                        <span className="hint" style={{ alignSelf: "center", fontSize: "0.78rem", color: "var(--muted)" }}>{noteEdit.value.length}/200</span>
                      </div>
                      {noteEdit.err && <span className="err" style={{ display: "block" }}>{noteEdit.err}</span>}
                    </div>
                  )}
                </dd></div>
                <div><dt>สร้างเมื่อ</dt><dd>{detail.createdAt ? new Date(detail.createdAt).toLocaleString("th-TH", { dateStyle: "full", timeStyle: "short" }) + " น." : "—"}</dd></div>
                {detail.consentAt ? <div><dt>ความยินยอม (PDPA)</dt><dd>{detail.consentVia === "online" ? <><IconCheck /> ผู้ป่วยยินยอมผ่านเว็บไซต์</> : <><IconCheck /> เจ้าหน้าที่รับความยินยอม</>} เมื่อ {new Date(detail.consentAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} น.</dd></div> : null}
                {detail.erasedAt ? <div><dt>การลบข้อมูล</dt><dd><IconTrash /> ลบข้อมูลส่วนบุคคลเมื่อ {new Date(detail.erasedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} น. โดย {detail.erasedBy}</dd></div> : null}
              </dl>
              <div className="modal-actions">
                {/* PDPA (right to erasure): admin ลบข้อมูลส่วนบุคคลของคิวนี้ตามคำขอผู้ป่วย */}
                {me && can(me.role, "data.erase") && !detail.erasedAt && (
                  <button className="btn btn-cancel-row" type="button" style={{ marginRight: "auto" }} title="ลบชื่อ/เบอร์/อีเมล/หมายเหตุ ถาวร ตามคำขอของผู้ป่วย" onClick={() => eraseBooking(detail.code)}><IconTrash /> ลบข้อมูล (PDPA)</button>
                )}
                <button className="btn btn-primary btn-sm" type="button" onClick={() => setDetail(null)}>ปิดหน้าต่าง</button>
              </div>
            </>
          );
        })()}
      </Modal>

      {/* popup เจาะดูที่นั่งรายช่วงเวลาของวันที่คลิกในปฏิทินว่าง — ใช้ข้อมูลชุดเดียวกับชิปในช่องวัน (จาก /api/calendar) */}
      <Modal show={!!calDay} onClose={() => setCalDay(null)}>
        {calDay && calData && (() => {
          const day = calData.days[calDay] || {};
          const svcList = calSvc === "all" ? calData.services : calData.services.filter((s) => s.id === calSvc);
          return (
            <>
              <h2><IconCalendar /> ที่นั่งรายช่วงเวลา — {fmtFullTh(calDay)}</h2>
              <p className="hint" style={{ color: "var(--muted)", margin: "0 0 12px" }}>ตัวเลขคือที่นั่งที่ยังว่างของช่วงเวลานั้น · เหลือง = ใกล้เต็ม (เหลือ ≤ ¼ ของความจุ) · แดง = เต็ม · เทา = เวลาผ่านมาแล้ว</p>
              {calDay > calData.bookUntil && (
                <p className="hint" style={{ margin: "0 0 12px", padding: "8px 12px", background: "var(--primary-softer)", borderRadius: 10, color: "var(--primary-dark)" }}>
                  <IconInfo /> วันนี้ยังไม่เปิดให้จองล่วงหน้า (เปิดจองได้ถึง {fmtDateShort(calData.bookUntil)}) — ตัวเลขนี้เป็นภาพรวมความจุไว้วางแผน
                </p>
              )}
              {svcList.map((s) => {
                const v = day[s.id];
                if (!v) return null;
                return (
                  <div key={s.id} style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
                      <b style={{ color: "var(--ink)" }}><SvcIcon icon={s.icon} /> {s.name}</b>
                      <span className="hint" style={{ color: v.open ? "var(--muted)" : "#9ca3af", fontSize: "0.85rem" }}>
                        {v.open ? `ว่างรวม ${v.left}/${v.total} ที่` : "ไม่เปิดบริการวันนี้"}
                      </span>
                    </div>
                    {v.open ? (
                      <div className="slot-chips" style={{ marginBottom: 0 }}>
                        {v.slots.map((x) => (
                          <span key={x.t} className={"cal-chip " + (x.past ? "closed" : x.left === 0 ? "full" : x.left <= Math.ceil(s.cap * 0.25) ? "few" : "free")}>
                            {x.t} · {x.past ? "ผ่านแล้ว" : x.left > 0 ? `ว่าง ${x.left}` : "เต็ม"}
                          </span>
                        ))}
                        {!v.slots.length && <span className="hint" style={{ color: "var(--muted)" }}>ไม่มีช่วงเวลา</span>}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <div className="modal-actions">
                <button className="btn btn-primary btn-sm" type="button" onClick={() => setCalDay(null)}>ปิดหน้าต่าง</button>
              </div>
            </>
          );
        })()}
      </Modal>

      {/* โมดัลสร้างบัญชีให้ตัวแทนเดิม (ปุ่ม 🔑 ในตาราง) — ตั้งรหัสผ่านเองได้ เว้นว่างให้ระบบสุ่ม */}
      <Modal show={!!genAcct} onClose={() => setGenAcct(null)}>
        {genAcct && (
          <>
            <h2><IconKey /> สร้างบัญชีตัวแทน</h2>
            <p className="hint">{genAcct.code} — {genAcct.name}<br />ชื่อผู้ใช้ระบบ gen จากรหัสให้อัตโนมัติ · รหัสผ่านตั้งเองได้ หรือเว้นว่างให้ระบบสุ่มให้ (แสดงครั้งเดียวหลังบันทึก)</p>
            <form onSubmit={submitGenAcct} noValidate>
              <div className={"form-field" + (genAcct.invalid ? " invalid" : "")}>
                <label>รหัสผ่าน (ถ้ามี)</label>
                <input className="form-input" type="text" autoComplete="off" placeholder="เว้นว่าง = ระบบสุ่มให้ 8 ตัว" value={genAcct.password} onChange={(e) => setGenAcct({ ...genAcct, password: e.target.value })} />
                <span className="err">รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร</span>
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setGenAcct(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">สร้างบัญชี ✓</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* โมดัลแสดงบัญชีที่เพิ่งสร้างให้ตัวแทน — รหัสผ่านแสดงครั้งเดียว ปิดแล้วดูไม่ได้อีก */}
      <Modal show={!!creds} onClose={() => setCreds(null)}>
        {creds && (() => {
          const copyAll = async () => {
            const text = creds.map((c) => `ตัวแทน ${c.code}\nผู้ใช้: ${c.username}\nรหัสผ่าน: ${c.password}`).join("\n\n");
            try { await navigator.clipboard.writeText(text); }
            catch {
              const ta = document.createElement("textarea");
              ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
            }
            alert("คัดลอกแล้ว — นำไปส่งตัวแทนได้เลย");
          };
          return (
            <>
              <h2><IconKey /> บัญชีตัวแทนที่สร้างใหม่</h2>
              <p className="hint"><IconWarn /> รหัสผ่านแสดงครั้งเดียวเท่านั้น — คัดลอกเก็บไว้ส่งให้ตัวแทนก่อนปิดหน้าต่าง (ถ้าหายต้องตั้งรหัสใหม่ที่เมนูจัดการผู้ใช้)</p>
              <table className="mini-table" style={{ width: "100%" }}>
                <thead><tr><th>ตัวแทน</th><th>ผู้ใช้</th><th>รหัสผ่าน</th></tr></thead>
                <tbody>{creds.map((c) => (
                  <tr key={c.code}>
                    <td><b>{c.code}</b></td>
                    <td><b>{c.username}</b></td>
                    <td style={{ fontFamily: "monospace", fontSize: "1.05rem" }}>{c.password}</td>
                  </tr>
                ))}</tbody>
              </table>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={copyAll}><IconQueue /> คัดลอกทั้งหมด</button>
                <button className="btn btn-primary btn-sm" type="button" onClick={() => setCreds(null)}>เก็บรหัสแล้ว ✓</button>
              </div>
            </>
          );
        })()}
      </Modal>

      {/* โมดัลเพิ่ม/แก้ไขตัวแทน (master data) */}
      <Modal show={!!agencyModal} onClose={() => setAgencyModal(null)}>
        {agencyModal && (
          <>
            <h2>{agencyModal.id ? <><IconPencil /> แก้ไขตัวแทน</> : <><IconPlus /> เพิ่มตัวแทน</>}</h2>
            <p className="hint">{agencyModal.id ? "แก้ชื่อ/ช่องทางติดต่อได้ — รหัสห้ามแก้เพราะคิวเก่าอ้างอยู่" : "ตั้งรหัส+ชื่อตัวแทน ใช้ได้ทันทีทั้งระบบ — บันทึกแล้วระบบสร้างบัญชีล็อกอินให้อัตโนมัติ (ตั้งรหัสผ่านเองได้ หรือเว้นว่างให้ระบบสุ่ม — แสดงครั้งเดียว)"}</p>
            <form onSubmit={submitAgency} noValidate>
              <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
                <div className={"form-field" + (agencyModal.invalid && !/^[A-Z0-9-]{2,20}$/.test(agencyModal.code) ? " invalid" : "")}>
                  <label>รหัสตัวแทน *</label>
                  <input className="form-input" value={agencyModal.code} placeholder="เช่น AG-004" disabled={!!agencyModal.id}
                    onChange={(e) => setAgencyModal({ ...agencyModal, code: e.target.value.toUpperCase() })} />
                  <span className="err">ตัวอังกฤษพิมพ์ใหญ่ ตัวเลข ขีดกลาง ยาว 2–20 ตัว ห้ามซ้ำ</span>
                </div>
                <div className={"form-field" + (agencyModal.invalid && !agencyModal.name.trim() ? " invalid" : "")}>
                  <label>ชื่อตัวแทน *</label>
                  <input className="form-input" value={agencyModal.name} placeholder="เช่น บริษัท ตรวจสุขภาพพลัส จำกัด" onChange={(e) => setAgencyModal({ ...agencyModal, name: e.target.value })} />
                  <span className="err">กรุณากรอกชื่อ</span>
                </div>
                <div className="form-field">
                  <label>ช่องทางติดต่อ (ถ้ามี)</label>
                  <input className="form-input" value={agencyModal.contact} placeholder="เบอร์โทร / อีเมล / ไลน์ ID" onChange={(e) => setAgencyModal({ ...agencyModal, contact: e.target.value })} />
                </div>
                {!agencyModal.id && (
                <div className={"form-field" + (agencyModal.invalid && agencyModal.password.trim() && agencyModal.password.trim().length < 6 ? " invalid" : "")}>
                  <label>รหัสผ่านบัญชีตัวแทน (ถ้ามี)</label>
                  <input className="form-input" type="text" autoComplete="off" placeholder="เว้นว่าง = ระบบสุ่มให้ 8 ตัว" value={agencyModal.password} onChange={(e) => setAgencyModal({ ...agencyModal, password: e.target.value })} />
                  <span className="err">รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร</span>
                </div>
                )}
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setAgencyModal(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">{agencyModal.id ? "บันทึก ✓" : "เพิ่มตัวแทน ✓"}</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* โมดัลเพิ่ม/แก้ไขผู้ใช้ (admin) */}
      <Modal show={!!userModal} onClose={() => setUserModal(null)}>
        {userModal && (
          <>
            <h2>{userModal.id ? <><IconPencil /> แก้ไขผู้ใช้</> : <><IconPlus /> เพิ่มผู้ใช้ใหม่</>}</h2>
            <p className="hint">{userModal.id ? "แก้ข้อมูลบัญชี/สิทธิ์ — เว้นช่องรหัสผ่านไว้ = คงรหัสเดิม" : "ตั้งบัญชีใหม่ให้เจ้าหน้าที่เข้าใช้ระบบคิวได้ทันที"}</p>
            <form onSubmit={submitUser} noValidate>
              <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
                <div className={"form-field" + (userModal.invalid && !userModal.name.trim() ? " invalid" : "")}>
                  <label>ชื่อ–นามสกุล *</label>
                  <input className="form-input" value={userModal.name} onChange={(e) => setUserModal({ ...userModal, name: e.target.value })} />
                  <span className="err">กรุณากรอกชื่อ</span>
                </div>
                <div className={"form-field" + (userModal.invalid && !/^[a-zA-Z0-9_.-]{3,50}$/.test(userModal.username.trim()) ? " invalid" : "")}>
                  <label>ชื่อผู้ใช้ (ใช้ล็อกอิน) *</label>
                  <input className="form-input" value={userModal.username} autoComplete="off" onChange={(e) => setUserModal({ ...userModal, username: e.target.value })} />
                  <span className="err">ตัวอังกฤษ ตัวเลข . _ - ยาว 3–50 ตัวอักษร</span>
                </div>
                <div className="form-field">
                  <label>สิทธิ์ *</label>
                  <select className="form-select" value={userModal.role} onChange={(e) => setUserModal({ ...userModal, role: e.target.value })}>
                    {Object.entries(ROLES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}
                  </select>
                </div>
                {userModal.role === "agency" && (
                <div className={"form-field" + (userModal.invalid && !userModal.agency ? " invalid" : "")}>
                  <label>รหัสตัวแทนที่ผูกกับบัญชีนี้ *</label>
                  <select className="form-select" value={userModal.agency} onChange={(e) => setUserModal({ ...userModal, agency: e.target.value })}>
                    <option value="">— เลือกตัวแทน —</option>
                    {agencies.filter((a) => a.active !== false).map((a) => <option key={a.id} value={a.code}>{a.code} — {a.name}</option>)}
                  </select>
                  <span className="err">บัญชีตัวแทนต้องเลือกรหัสตัวแทน (เพิ่มได้ที่เมนู "ตัวแทน")</span>
                </div>
                )}
                <div className={"form-field" + (userModal.invalid && ((!userModal.id && userModal.password.length < 6) || (userModal.password && userModal.password.length < 6)) ? " invalid" : "")}>
                  <label>{userModal.id ? "รหัสผ่านใหม่ (เว้นว่าง = ไม่เปลี่ยน)" : "รหัสผ่าน *"}</label>
                  <input className="form-input" type="password" autoComplete="new-password" value={userModal.password} onChange={(e) => setUserModal({ ...userModal, password: e.target.value })} />
                  <span className="err">รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร</span>
                </div>
              </div>
              <div className="modal-actions">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setUserModal(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-sm" type="submit">{userModal.id ? "บันทึก ✓" : "เพิ่มผู้ใช้ ✓"}</button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* ยืนยันก่อนเอาค่าตั้งใหม่ไปใช้จริง — แสดงเทียบค่าเดิม → ค่าใหม่ทุกฟิลด์ที่เปลี่ยน */}
      <Modal show={!!confirmSet} onClose={() => setConfirmSet(null)}>
        {confirmSet && (
          <>
            <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem", color: "var(--ink)" }}>{confirmSet.title}</h2>
            <p className="hint" style={{ margin: "0 0 14px" }}>ตรวจสอบค่าใหม่ให้ถูกต้อง — กดยืนยันแล้วค่าจะมีผลกับระบบทันที</p>
            <table className="mini-table" style={{ width: "100%" }}>
              <thead><tr><th>รายการ</th><th>ค่าเดิม</th><th>ค่าใหม่</th></tr></thead>
              <tbody>
                {confirmSet.changes.map((c) => (
                  <tr key={c.label}>
                    <td>{c.label}</td>
                    <td style={{ color: "var(--muted)" }}>{String(c.from)}</td>
                    <td><b>{String(c.to)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {confirmSet.note && <p className="hint" style={{ margin: "10px 0 0", color: "#b45309" }}><IconWarn /> {confirmSet.note}</p>}
            <div className="modal-actions">
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setConfirmSet(null)}>ยกเลิก</button>
              <button className="btn btn-primary btn-sm" type="button" onClick={applyConfirmSet}>✓ ยืนยันและบันทึก</button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
