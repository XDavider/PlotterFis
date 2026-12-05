import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { FishingMark, FishingMarkInput } from '../types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    'Faltan variables de entorno VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY.'
  );
}

const client: SupabaseClient | null =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

function requireClient(): SupabaseClient {
  if (!client) {
    throw new Error(
      'Configuración de Supabase incompleta. Revisa las variables de entorno.'
    );
  }
  return client;
}

export async function fetchAllMarks(): Promise<FishingMark[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('fishing_marks')
    .select('id, name, category, lat, lng, raw_lat, raw_lng, depth, notes, created_at')
    .order('lat', { ascending: false });

  if (error) {
    throw new Error(`Error al cargar marcas: ${error.message}`);
  }
  return (data ?? []) as FishingMark[];
}

export async function createMark(input: FishingMarkInput): Promise<FishingMark> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('fishing_marks')
    .insert(input)
    .select('id, name, category, lat, lng, raw_lat, raw_lng, depth, notes, created_at')
    .single();

  if (error) {
    throw new Error(`No se pudo guardar la marca: ${error.message}`);
  }
  return data as FishingMark;
}

export async function createMarksBatch(
  inputs: FishingMarkInput[]
): Promise<FishingMark[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('fishing_marks')
    .insert(inputs)
    .select('id, name, category, lat, lng, raw_lat, raw_lng, depth, notes, created_at');

  if (error) {
    throw new Error(`Error en importación masiva: ${error.message}`);
  }
  return (data ?? []) as FishingMark[];
}

export async function updateMark(
  id: string,
  input: Partial<FishingMarkInput>
): Promise<FishingMark> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('fishing_marks')
    .update(input)
    .eq('id', id)
    .select('id, name, category, lat, lng, raw_lat, raw_lng, depth, notes, created_at')
    .single();

  if (error) {
    throw new Error(`No se pudo actualizar la marca: ${error.message}`);
  }
  return data as FishingMark;
}

export async function deleteMark(id: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('fishing_marks').delete().eq('id', id);

  if (error) {
    throw new Error(`No se pudo eliminar la marca: ${error.message}`);
  }
}

export async function signIn(email: string, password: string): Promise<Session> {
  const sb = requireClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });

  if (error || !data.session) {
    throw new Error(error?.message ?? 'Credenciales incorrectas.');
  }
  return data.session;
}

export async function signOut(): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.auth.signOut();
  if (error) {
    throw new Error(`Error al cerrar sesión: ${error.message}`);
  }
}

export async function getCurrentSession(): Promise<Session | null> {
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ?? null;
}

export function onAuthChange(cb: (session: Session | null) => void): () => void {
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    cb(session);
  });
  return () => data.subscription.unsubscribe();
}
