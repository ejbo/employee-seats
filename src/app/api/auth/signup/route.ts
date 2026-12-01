import { NextResponse } from "next/server";
import { apiError, parseBody } from "@/lib/api";
import { accountInputSchema, signUp } from "@/lib/auth/accounts";

/** 自助注册本地账号（AUTH_ALLOW_SIGNUP=true 时开放）。 */
export async function POST(req: Request) {
  try {
    const input = await parseBody(req, accountInputSchema.omit({ employeeNo: true }));
    const user = await signUp(input);
    return NextResponse.json({ user: { id: user.id } }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
