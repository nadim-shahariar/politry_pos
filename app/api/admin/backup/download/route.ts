import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

type BackupPathRow = { backupPath: string | null };
type BackupBlobRow = { BackupData: Buffer };

function quoteSqlLiteral(value: string): string {
  return value.replace(/'/g, "''");
}

export async function POST() {
  const database = process.env.DB_NAME || "MMALI";
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    return NextResponse.json({ ok: false, error: "Invalid database name." }, { status: 500 });
  }

  try {
    const pathRow = await queryOne<BackupPathRow>(
      `SELECT CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS nvarchar(4000)) AS backupPath`
    );
    const basePath = String(pathRow?.backupPath ?? "").trim();
    if (!basePath) {
      throw new Error("SQL Server default backup directory is not configured.");
    }

    const separator = basePath.includes("\\") ? "\\" : "/";
    const backupFile = `${basePath.replace(/[\\/]+$/, "")}${separator}database_backup.bak`;

    await execute(
      `BACKUP DATABASE [${database}] TO DISK = @file
       WITH COPY_ONLY, INIT, COMPRESSION, CHECKSUM, STATS = 5`,
      { file: backupFile }
    );
    await execute(`RESTORE VERIFYONLY FROM DISK = @file WITH CHECKSUM`, { file: backupFile });

    const escapedFile = quoteSqlLiteral(backupFile);
    const row = await queryOne<BackupBlobRow>(
      `SELECT BulkColumn AS BackupData
       FROM OPENROWSET(BULK N'${escapedFile}', SINGLE_BLOB) AS backup_file`
    );
    if (!row?.BackupData?.byteLength) {
      throw new Error("SQL Server created an empty backup file.");
    }

    const body = new Uint8Array(row.BackupData);
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="database_backup.bak"',
        "Content-Length": String(body.byteLength),
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Backup-Verified": "true",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}