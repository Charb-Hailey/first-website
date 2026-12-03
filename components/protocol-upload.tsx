"use client";

import { createProtocol } from "@/app/protocols/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatBytes,
  MAX_PROTOCOL_BYTES,
  PROTOCOL_ACCEPT,
  PROTOCOL_BUCKET,
  resolveMimeType,
  safeFileName,
  titleFromFileName,
} from "@/lib/protocols";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

const textareaClass =
  "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-relaxed shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function ProtocolUpload() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  function pick(f: File | null) {
    setError("");
    setDone("");
    if (!f) return setFile(null);
    if (!resolveMimeType(f.name, f.type)) {
      setFile(null);
      return setError("That file type isn't supported. Use PDF, Word, Excel, PowerPoint, text, CSV, or an image.");
    }
    if (f.size > MAX_PROTOCOL_BYTES) {
      setFile(null);
      return setError(`That file is ${formatBytes(f.size)}. The limit is 50 MB.`);
    }
    setFile(f);
    if (!title) setTitle(titleFromFileName(f.name));
  }

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !title.trim()) return;
    setBusy(true);
    setError("");
    setDone("");

    const supabase = createClient();
    const { data: claims } = await supabase.auth.getClaims();
    const userId = claims?.claims?.sub;
    if (!userId) {
      setBusy(false);
      return setError("You've been signed out. Please log in again.");
    }

    const mimeType = resolveMimeType(file.name, file.type)!;
    const path = `${userId}/${crypto.randomUUID()}/${safeFileName(file.name)}`;

    // 1) Upload the file straight from your browser to private storage.
    const { error: uploadError } = await supabase.storage
      .from(PROTOCOL_BUCKET)
      .upload(path, file, { contentType: mimeType, upsert: false });
    if (uploadError) {
      setBusy(false);
      return setError(`Upload failed: ${uploadError.message}`);
    }

    // 2) Save the protocol details.
    const res = await createProtocol({
      title,
      description,
      tags,
      filePath: path,
      fileName: file.name,
      fileSize: file.size,
      mimeType,
    });
    if (res.error) {
      await supabase.storage.from(PROTOCOL_BUCKET).remove([path]); // don't leave an orphaned file
      setBusy(false);
      return setError(res.error);
    }

    setBusy(false);
    setDone(`Uploaded "${title}".`);
    setFile(null);
    setTitle("");
    setDescription("");
    setTags("");
    if (fileInput.current) fileInput.current.value = "";
    router.refresh();
  }

  return (
    <form onSubmit={upload} className="rounded-lg border p-4 flex flex-col gap-3">
      <label
        className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed p-5 text-center text-sm text-foreground/60 hover:bg-accent"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <input
          ref={fileInput}
          type="file"
          accept={PROTOCOL_ACCEPT}
          className="sr-only"
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <>
            <span className="font-medium text-foreground">{file.name}</span>
            <span className="text-xs">{formatBytes(file.size)} · click to choose a different file</span>
          </>
        ) : (
          <>
            <span className="font-medium text-foreground">Choose a protocol file</span>
            <span className="text-xs">or drag it here · PDF, Word, Excel, PowerPoint, text, CSV, images · up to 50 MB</span>
          </>
        )}
      </label>

      {file && (
        <>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title, e.g. Western blot v3"
            maxLength={200}
            required
            aria-label="Title"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Description (optional): what it's for, version notes…"
            className={textareaClass}
            aria-label="Description"
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Tags, comma separated (e.g. protein, imaging)"
              aria-label="Tags"
            />
            <Button type="submit" disabled={busy || !title.trim()}>
              {busy ? "Uploading…" : "Upload protocol"}
            </Button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {done && <p className="text-sm text-foreground/60">{done}</p>}
    </form>
  );
}
