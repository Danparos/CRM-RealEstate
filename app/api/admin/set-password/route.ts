import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { secret, email, password } = await req.json() as { secret: string; email: string; password: string };

  if (secret !== process.env.ADMIN_RESET_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: user, error: findError } = await supabaseAdmin.auth.admin.listUsers();
  if (findError) return NextResponse.json({ error: findError.message }, { status: 500 });

  const target = user.users.find(u => u.email === email);
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const { error } = await supabaseAdmin.auth.admin.updateUserById(target.id, {
    password,
    email_confirm: true,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
