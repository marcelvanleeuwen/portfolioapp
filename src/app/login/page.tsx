import { Logo } from "@/components/logo";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm">
        <h1 className="mb-1 flex items-center gap-2 text-lg font-semibold"><Logo size={28} /> Portfolio</h1>
        <p className="mb-5 text-sm text-zinc-500">Log in to see your investments.</p>
        <LoginForm />
      </div>
    </main>
  );
}
