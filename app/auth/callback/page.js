// app/auth/callback/page.js
import { Suspense } from "react";
import CallbackClient from "./CallbackClient";

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
          <div className="rounded-xl border bg-white p-6 text-slate-700">
            Iniciando sesión...
          </div>
        </div>
      }
    >
      <CallbackClient />
    </Suspense>
  );
}
