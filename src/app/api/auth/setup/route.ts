import { NextResponse } from "next/server";
import { apiError, parseBody } from "@/lib/api";
import { accountInputSchema, createFirstAdmin } from "@/lib/auth/accounts";

// 静态路由优先于 [...nextauth] 捕获路由，Auth.js 收不到这个请求。
/** 首次运行：还没有任何账号时创建第一个超级管理员（之后返回 409 already_setup）。 */
export async function POST(req: Request) {
  try {
    const input = await parseBody(req, accountInputSchema);
    const user = await createFirstAdmin(input);
    return NextResponse.json({ user: { id: user.id } }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
