import { NextResponse } from "next/server";
import core from "@/lib/core.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  await core.ensureInit();
  return NextResponse.json({ slots: core.db.slots });
}

export async function PUT(request) {
  await core.ensureInit();
  const user = core.userFromRequest(request);
  if (!user || !core.can(user.role, "services.manage")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  if (!Array.isArray(body.slots) || !body.slots.length || body.slots.some((t) => !/^\d{2}:\d{2}$/.test(t)))
    return NextResponse.json({ error: "รูปแบบช่วงเวลาไม่ถูกต้อง" }, { status: 400 });
  const before = core.db.slots.join(","); // log เก่า→ใหม่ — ไล่ย้อนได้ว่าใครเปลี่ยนช่วงเวลาตอนไหน
  core.db.slots = [...new Set(body.slots)].sort();
  await core.store.replaceSlots();
  const after = core.db.slots.join(",");
  await core.audit(user, "slots_update", before === after ? after : `${before} → ${after}`);
  return NextResponse.json({ slots: core.db.slots });
}
