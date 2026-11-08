import { NextResponse } from "next/server";
import { AUTH_COOKIE, createSessionToken, SESSION_DURATION_SECONDS, type AuthSession } from "@/lib/auth";
import { assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { loginTransport } from "@/lib/authTransport";
import { queryOne } from "@/lib/db";

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const transport = loginTransport(req);
    if (!transport.allowed) {
      return NextResponse.json({ ok: false, error: "Production login requires HTTPS. Open the secure application address." }, { status: 400 });
    }
    const body = await req.json().catch(() => ({}));
    const userType = String(body?.userType ?? "").trim();
    const userName = String(body?.userName ?? "").trim();
    const password = String(body?.password ?? "");
    if (!userType || !userName || !password) {
      return NextResponse.json({ ok: false, error: "Type, name and password are required." }, { status: 400 });
    }

    const user = await queryOne<{ Acc_Emp_ID: number; E_Name: string; User_Type_Name: string }>(
      `SELECT TOP 1 E.Acc_Emp_ID, E.E_Name, T.User_Type_Name
       FROM [Login] L
       JOIN Employee E ON E.E_Name = L.User_name
       JOIN Security_User_Type T ON T.User_Type_Name = L.User_type
       JOIN Security_Access_Define A ON A.Acc_Emp_ID = E.Acc_Emp_ID AND A.User_Type_ID = T.User_Type_ID
       WHERE L.User_type = @userType AND L.User_name = @userName AND L.Password = @password
         AND E.E_Name = 'Mr. Mamun' AND T.User_Type_Name = 'Administrator'
         AND ISNULL(A.Access_Type_Status, '') = 'Yes'`,
      { userType, userName, password }
    );
    if (!user) {
      return NextResponse.json({ ok: false, error: "Invalid administrator login." }, { status: 401 });
    }

    const session: AuthSession = {
      userName: user.E_Name,
      userType: user.User_Type_Name,
      employeeId: Number(user.Acc_Emp_ID),
      expiresAt: Date.now() + SESSION_DURATION_SECONDS * 1000,
    };
    const response = NextResponse.json({ ok: true, session });
    response.cookies.set(AUTH_COOKIE, createSessionToken(session), {
      httpOnly: true,
      sameSite: "lax",
      secure: transport.secureCookie,
      path: "/",
      maxAge: SESSION_DURATION_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("Login failed:", error);
    if (error instanceof Error && error.name === "ApiAuthError") return apiErrorResponse(error);
    return NextResponse.json(
      { ok: false, error: "Login is temporarily unavailable. Please try again later." },
      { status: 500 }
    );
  }
}
