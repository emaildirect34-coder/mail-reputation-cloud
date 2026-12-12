import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
// Intentionally public marketing imagery only, never provider archives or credentials.
export const Route = createFileRoute("/api/public/creative/$offer/$file")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const parsed = z
          .object({
            offer: z.string().uuid(),
            file: z.string().regex(/^[a-f0-9-]{36}\.(jpg|png|gif|webp)$/),
          })
          .safeParse(params);
        if (!parsed.success) return new Response("Image introuvable", { status: 404 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const path = `/api/public/creative/${params.offer}/${params.file}`;
        const offer = await db
          .from("sponsor_offers")
          .select("html")
          .eq("id", params.offer)
          .maybeSingle();
        if (offer.error || !offer.data?.html.includes(path))
          return new Response("Image introuvable", { status: 404 });
        const file = await db.storage
          .from("creative-images")
          .download(`${params.offer}/${params.file}`);
        if (file.error || !file.data || file.data.size > 2_000_000)
          return new Response("Image introuvable", { status: 404 });
        const types: Record<string, string> = {
          jpg: "image/jpeg",
          png: "image/png",
          gif: "image/gif",
          webp: "image/webp",
        };
        return new Response(file.data, {
          headers: {
            "Content-Type": types[params.file.split(".").at(-1)!] ?? "application/octet-stream",
            "Cache-Control": "public, max-age=86400",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
          },
        });
      },
    },
  },
});
