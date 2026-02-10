// app/auth/callback/CallbackClient.jsx
"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";

export default function CallbackClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const supabase = createClient();

  useEffect(() => {
    let alive = true;

    async function run() {
      try {
        // Si supabase manda error en la URL
        const errorParam = searchParams.get("error");
        if (errorParam) {
          if (alive) setError(errorParam);
          return;
        }

        // Espera un tick para que supabase hidrate la sesión (ayuda en prod)
        await new Promise((r) => setTimeout(r, 150));

        const { data, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;

        const user = data?.user;
        if (!user) throw new Error("No se pudo autenticar (sesión vacía).");

        // ✅ ya hay sesión -> dashboard
        router.replace("/dashboard");
      } catch (err) {
        console.error("Error en callback:", err);
        if (alive) setError(err?.message || "Error en callback");
      }
    }

    run();
    return () => {
      alive = false;
    };
  }, [router, searchParams]); // ✅ no pongas supabase aquí

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Error de autenticación</CardTitle>
            <CardDescription>Hubo un problema al iniciar sesión</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-red-600 mb-4">{error}</p>
            <a href="/login" className="text-blue-600 hover:underline">
              Volver a intentar
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Loader2 className="w-12 h-12 animate-spin mx-auto mb-4 text-blue-600" />
          <CardTitle>Iniciando sesión...</CardTitle>
          <CardDescription>Por favor espera un momento</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
