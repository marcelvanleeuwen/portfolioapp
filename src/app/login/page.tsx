import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm">
        <h1 className="mb-1 text-lg font-semibold">Portfolio</h1>
        <p className="mb-5 text-sm text-zinc-500">Log in om je beleggingen te zien.</p>
        <LoginForm />
      </div>
    </main>
  );
}
