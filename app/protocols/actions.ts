"use server";

import { parseTags } from "@/lib/ideas";
import { MAX_PROTOCOL_BYTES, PROTOCOL_BUCKET, resolveMimeType } from "@/lib/protocols";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type ProtocolFormState = { message?: string; error?: string };

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return { supabase, userId: data.claims.sub as string };
}

/** Called after the browser has uploaded the file to storage. Saves the protocol record. */
export async function createProtocol(input: {
  title: string;
  description: string;
  tags: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}): Promise<{ id?: string; error?: string }> {
  const { supabase, userId } = await requireUser();

  const title = String(input.title ?? "").trim().slice(0, 200);
  const filePath = String(input.filePath ?? "");
  const fileName = String(input.fileName ?? "").slice(0, 255);
  const mimeType = resolveMimeType(fileName, String(input.mimeType ?? ""));
  const fileSize = Number(input.fileSize);

  if (!title) return { error: "Give the protocol a title." };
  if (!filePath.startsWith(`${userId}/`)) return { error: "Invalid file location." };
  if (!mimeType) return { error: "That file type isn't supported." };
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_PROTOCOL_BYTES) {
    return { error: "File is empty or larger than 50 MB." };
  }

  const { data, error } = await supabase
    .from("protocols")
    .insert({
      title,
      description: String(input.description ?? "").slice(0, 5000),
      tags: parseTags(input.tags),
      file_path: filePath,
      file_name: fileName,
      file_size: fileSize,
      mime_type: mimeType,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  revalidatePath("/protocols");
  return { id: data.id };
}

export async function updateProtocol(
  id: string,
  _prev: ProtocolFormState,
  formData: FormData,
): Promise<ProtocolFormState> {
  const { supabase } = await requireUser();
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  if (!title) return { error: "The title can't be empty." };

  const { error, count } = await supabase
    .from("protocols")
    .update(
      {
        title,
        description: String(formData.get("description") ?? "").slice(0, 5000),
        tags: parseTags(formData.get("tags")),
      },
      { count: "exact" },
    )
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Protocol not found." };

  revalidatePath("/protocols");
  revalidatePath(`/protocols/${id}`);
  return {
    message: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
  };
}

export async function deleteProtocol(id: string) {
  const { supabase } = await requireUser();
  const { data: protocol } = await supabase
    .from("protocols")
    .select("file_path")
    .eq("id", id)
    .maybeSingle();
  if (protocol) {
    await supabase.storage.from(PROTOCOL_BUCKET).remove([protocol.file_path]);
    await supabase.from("protocols").delete().eq("id", id);
  }
  revalidatePath("/protocols");
  redirect("/protocols");
}

export async function linkProtocol(entryId: string, formData: FormData) {
  const { supabase } = await requireUser();
  const protocolId = String(formData.get("protocol_id") ?? "");
  if (!protocolId) return;
  // Row Level Security checks that both the entry and the protocol belong to you.
  await supabase
    .from("entry_protocols")
    .upsert({ entry_id: entryId, protocol_id: protocolId }, { ignoreDuplicates: true });
  revalidatePath(`/notebook/${entryId}`);
  revalidatePath(`/protocols/${protocolId}`);
}

export async function unlinkProtocol(entryId: string, protocolId: string) {
  const { supabase } = await requireUser();
  await supabase.from("entry_protocols").delete().eq("entry_id", entryId).eq("protocol_id", protocolId);
  revalidatePath(`/notebook/${entryId}`);
  revalidatePath(`/protocols/${protocolId}`);
}
