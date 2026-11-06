import { NextResponse } from "next/server";
import { execute } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const file: string = body?.file || "/var/opt/mssql/backup/MMALI.bak";
  if (!file.startsWith("/var/opt/mssql/backup/")) {
    return NextResponse.json(
      { ok: false, error: "Backup file must live under /var/opt/mssql/backup/" },
      { status: 400 }
    );
  }
  try {
    await execute(
      `ALTER DATABASE [MMALI] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
       RESTORE DATABASE [MMALI] FROM DISK = @file WITH REPLACE,
         MOVE 'dbPetrocam_Data' TO '/var/opt/mssql/data/MMALI.mdf',
         MOVE 'dbPetrocam_Log' TO '/var/opt/mssql/data/MMALI_log.ldf';
       ALTER DATABASE [MMALI] SET MULTI_USER;`,
      { file }
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
