import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { execute } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

export async function GET() {
  const database = process.env.DB_NAME || "MMALI";
  const container = process.env.SQL_CONTAINER || "chickenhouse-sql";
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    return NextResponse.json({ ok: false, error: "Invalid database name." }, { status: 500 });
  }

  const containerFile = "/var/opt/mssql/backup/database_backup.bak";
  const tempDir = await mkdtemp(path.join(tmpdir(), "database-backup-"));
  const hostFile = path.join(tempDir, "database_backup.bak");

  try {
    await execute(
      `BACKUP DATABASE [${database}] TO DISK = @file WITH INIT, COMPRESSION, STATS = 10`,
      { file: containerFile }
    );
    await execFileAsync("docker", ["cp", `${container}:${containerFile}`, hostFile], {
      windowsHide: true,
      timeout: 120_000,
    });
    const backup = await readFile(hostFile);

    return new NextResponse(backup, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="database_backup.bak"',
        "Content-Length": String(backup.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
