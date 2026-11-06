import { NextResponse } from "next/server";
import { execute } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = `/var/opt/mssql/backup/MMALI_${stamp}.bak`;
  try {
    await execute(
      `BACKUP DATABASE [MMALI] TO DISK = @file WITH INIT, COMPRESSION, STATS = 10`,
      { file }
    );
    return NextResponse.json({ ok: true, file });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
