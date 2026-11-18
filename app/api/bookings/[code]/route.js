import { NextResponse } from "next/server";
import core from "@/lib/core.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request, { params }) {
  await core.ensureInit();
  const user = core.userFromRequest(request);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  if (core.isAgency(user)) return NextResponse.json({ error: "บัญชีตัวแทนดูและจองได้อย่างเดียว — แก้ไข/เลื่อน/ยกเลิกติดต่อเจ้าหน้าที่โรงพยาบาล" }, { status: 403 });
  const { code } = await params;
  const b = core.db.bookings.find((x) => x.code === code);
  if (!b) return NextResponse.json({ error: "ไม่พบคิวนี้" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  if (body.status) {
    if (!["pending", "confirmed", "cancelled", "noshow"].includes(body.status))
      return NextResponse.json({ error: "สถานะไม่ถูกต้อง" }, { status: 400 });
    b.status = body.status;
    await core.audit(user, "status_change", `${b.code} → ${b.status}`);
  }
  // เปลี่ยนแพ็กเกจ (รายการย่อย) ได้ทั้งเดี่ยว ๆ และพร้อมกับการเลื่อนวัน–เวลา — ตรวจก่อน แล้วค่อยเขียนค่าเมื่อทั้ง request ผ่าน
  const svcNow = core.svc(b.serviceId);
  const itemsNow = (svcNow && svcNow.items) || [];
  const itemName = (id) => (itemsNow.find((i) => i.id === id) || {}).name || "—";
  const wantItem = body.itemId !== undefined && body.itemId !== null && body.itemId !== "" && body.itemId !== b.itemId;
  if (wantItem && !itemsNow.some((i) => i.id === body.itemId))
    return NextResponse.json({ error: "รายการบริการไม่ถูกต้อง" }, { status: 400 });

  // แก้ "หมายเหตุ" ของคิวที่จองมาแล้ว (เขียนทับ) — เจ้าหน้าที่ทุกบทบาทที่แก้คิวได้ · normalize เหมือน createBooking
  const wantNote = body.note !== undefined && body.note !== null && String(body.note) !== String(b.note ?? "");
  if (wantNote && b.erasedAt)
    return NextResponse.json({ error: "คิวนี้ลบข้อมูลส่วนบุคคล (PDPA) แล้ว — ไม่บันทึกหมายเหตุใหม่ทับ" }, { status: 400 });

  if (body.date || body.time) { // = เลื่อนนัด
    const nd = body.date || b.date, nt = body.time || b.time;
    if (!core.isDateOk(nd)) return NextResponse.json({ error: "วันที่เลื่อนไม่ถูกต้อง" }, { status: 400 });
    if (!core.dayOpenOn(core.svc(b.serviceId), nd))
      return NextResponse.json({ error: `วันที่เลื่อนไปไม่ใช่วันให้บริการของ "${core.svc(b.serviceId).name}" (เปิดเฉพาะวัน ${core.daysLabel(core.svc(b.serviceId))})` }, { status: 400 });
    if (!core.slotsForDate(b.serviceId, nd).includes(nt)) return NextResponse.json({ error: "ช่วงเวลาไม่ถูกต้องสำหรับบริการนี้" }, { status: 400 });
    if (b.status !== "cancelled" && core.remaining(b.serviceId, nd, nt, b.code) <= 0)
      return NextResponse.json({ error: "ช่วงเวลาที่เลื่อนไปเต็มแล้ว" }, { status: 409 });
    await core.audit(user, "reschedule", `${b.code} ${b.date} ${b.time} → ${nd} ${nt}${wantItem ? ` · แพ็กเกจ ${itemName(b.itemId)} → ${itemName(body.itemId)}` : ""}`);
    b.date = nd; b.time = nt;
    if (wantItem) b.itemId = body.itemId;
  } else if (wantItem) {
    await core.audit(user, "reschedule", `${b.code} เปลี่ยนแพ็กเกจ ${itemName(b.itemId)} → ${itemName(body.itemId)}`);
    b.itemId = body.itemId;
  }
  if (wantNote) {
    const clean = String(body.note || "").trim().slice(0, 200).replace(/[<>]/g, "");
    await core.audit(user, "note_edit", `${b.code} · ${(b.note || "—").slice(0, 40)} → ${clean.slice(0, 40) || "(ว่าง)"}`);
    b.note = clean;
  }
  await core.store.updateBooking(b);
  return NextResponse.json({ booking: core.publicBooking(b) }, { headers: { "Cache-Control": "no-store" } }); // PDPA: คืนแบบปิดบังเบอร์/อีเมล
}

export async function DELETE(request, { params }) {
  await core.ensureInit();
  const user = core.userFromRequest(request);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  if (core.isAgency(user)) return NextResponse.json({ error: "บัญชีตัวแทนดูและจองได้อย่างเดียว" }, { status: 403 });
  const { code } = await params;
  const b = core.db.bookings.find((x) => x.code === code);
  if (!b) return NextResponse.json({ error: "ไม่พบคิวนี้" }, { status: 404 });
  if (b.status === "cancelled") return NextResponse.json({ error: "คิวนี้ยกเลิกไปแล้ว" }, { status: 400 });
  b.status = "cancelled";
  await core.store.updateBooking(b);
  await core.audit(user, "status_change", `${b.code} → cancelled`);
  return NextResponse.json({ ok: true });
}
