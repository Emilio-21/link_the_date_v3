// app/api/guests/route.js
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
export const runtime = "nodejs";

function supaAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Faltan env vars: NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY"
    );
  }

  return createClient(url, key, { auth: { persistSession: false } });
}

function coercePositiveInt(value, fallback = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  return i >= 1 ? i : fallback;
}

function pickMaxGuests(body) {
  // Prioridad: max_guests (real) > passes_allowed > passes > tickets
  if (body && body.max_guests != null) return coercePositiveInt(body.max_guests, 1);
  if (body && body.passes_allowed != null) return coercePositiveInt(body.passes_allowed, 1);
  if (body && body.passes != null) return coercePositiveInt(body.passes, 1);
  if (body && body.tickets != null) return coercePositiveInt(body.tickets, 1);
  return 1;
}

/**
 * Token corto (ej: "k3p9x2q7")
 * - 8 chars base36
 * - usa crypto.getRandomValues (Node 18+)
 */
function makeTokenShort(len = 8) {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);

  let out = "";
  for (let i = 0; i < len; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/**
 * Genera token corto y asegura (best-effort) que no exista ya en guests.token
 */
async function generateUniqueToken(supabase, attempts = 10) {
  for (let i = 0; i < attempts; i++) {
    const token = makeTokenShort(8);

    const { data, error } = await supabase
      .from("guests")
      .select("id")
      .eq("token", token)
      .maybeSingle();

    // Si falla el check, intentamos otro
    if (error) continue;

    if (!data) return token;
  }
  throw new Error("No se pudo generar token único (intenta de nuevo)");
}

// GET /api/guests?event_id=...
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const event_id = searchParams.get("event_id");

    if (!event_id) {
      return NextResponse.json({ error: "Falta event_id" }, { status: 400 });
    }

    const supabase = supaAdmin();

    const { data, error } = await supabase
      .from("guests")
      .select(
        `
        id,
        event_id,
        name,
        email,
        phone,
        max_guests,
        token,
        created_at,
        rsvps (
          attending,
          party_size,
          updated_at
        )
      `
      )
      .eq("event_id", event_id)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const guests = (data || []).map((g) => {
      const r = Array.isArray(g.rsvps) ? g.rsvps[0] : g.rsvps;

      return {
        id: g.id,
        event_id: g.event_id,
        name: g.name,
        email: g.email,
        phone: g.phone,
        max_guests: g.max_guests,
        token: g.token,
        created_at: g.created_at,
        rsvp_status: r ? (r.attending ? "yes" : "no") : null,
        rsvp_count: r ? r.party_size : null,
        rsvp_updated_at: r ? r.updated_at : null,
      };
    });

    return NextResponse.json({ guests });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "Server error" },
      { status: 500 }
    );
  }
}

// POST /api/guests
// body: { event_id, name, max_guests? , email?, phone? }
export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);

    const event_id = body?.event_id;
    const name = (body?.name || "").trim();
    const email = (body?.email || "").trim() || null;
    const phone = (body?.phone || "").trim() || null;

    if (!event_id || !name) {
      return NextResponse.json(
        { error: "Faltan event_id o name" },
        { status: 400 }
      );
    }

    const safeMax = pickMaxGuests(body);

    const supabase = supaAdmin();

    // ✅ token corto
    const token = await generateUniqueToken(supabase);

    const { data, error } = await supabase
      .from("guests")
      .insert({
        event_id,
        name,
        max_guests: safeMax,
        email,
        phone,
        token,
      })
      .select("id,event_id,name,email,phone,max_guests,token,created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ guest: data }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "Server error" },
      { status: 500 }
    );
  }
}

// PATCH /api/guests
// body: { id, name?, email?, phone?, max_guests? }
export async function PATCH(req) {
  try {
    const body = await req.json().catch(() => null);

    const id = body?.id;
    if (!id) {
      return NextResponse.json({ error: "Falta id" }, { status: 400 });
    }

    const patch = {};

    if (body?.name != null) {
      const n = String(body.name).trim();
      if (!n) {
        return NextResponse.json({ error: "name no puede ir vacío" }, { status: 400 });
      }
      patch.name = n;
    }

    // email/phone pueden ser "" -> null
    if (body?.email !== undefined) patch.email = String(body.email).trim() || null;
    if (body?.phone !== undefined) patch.phone = String(body.phone).trim() || null;

    if (body?.max_guests != null) patch.max_guests = coercePositiveInt(body.max_guests, 1);

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Nada que actualizar" }, { status: 400 });
    }

    const supabase = supaAdmin();

    const { data, error } = await supabase
      .from("guests")
      .update(patch)
      .eq("id", id)
      .select("id,event_id,name,email,phone,max_guests,token,created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ guest: data }, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "Server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/guests?id=...
export async function DELETE(req) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Falta id" }, { status: 400 });
    }

    const supabase = supaAdmin();

    const { error } = await supabase.from("guests").delete().eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "Server error" },
      { status: 500 }
    );
  }
}