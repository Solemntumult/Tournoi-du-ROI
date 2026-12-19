import { NextResponse } from "next/server";
import { getAdminCookieOptions } from "@/lib/auth";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({ ...getAdminCookieOptions(), value: "", maxAge: 0 });
  return response;
}
