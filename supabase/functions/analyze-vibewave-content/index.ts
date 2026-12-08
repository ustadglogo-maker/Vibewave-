import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function extractOutputText(payload: any): string {
  if (typeof payload?.output_text === "string") return payload.output_text;
  return (payload?.output || [])
    .filter((item: any) => item.type === "message")
    .flatMap((item: any) => item.content || [])
    .filter((part: any) => part.type === "output_text")
    .map((part: any) => part.text || "")
    .join("\n");
}

function safeSources(payload: any, parsed: any) {
  const found = new Map<string, { title: string; url: string }>();
  for (const item of payload?.output || []) {
    if (item.type !== "web_search_call") continue;
    for (const source of item.action?.sources || []) {
      try {
        const url = new URL(source.url);
        if (url.protocol === "https:" || url.protocol === "http:") {
          found.set(url.href, { title: String(source.title || url.hostname).slice(0, 180), url: url.href });
        }
      } catch {}
    }
  }
  for (const source of Array.isArray(parsed?.sources) ? parsed.sources : []) {
    try {
      const url = new URL(source.url);
      if (url.protocol === "https:" || url.protocol === "http:") {
        found.set(url.href, { title: String(source.title || url.hostname).slice(0, 180), url: url.href });
      }
    } catch {}
  }
  return [...found.values()].slice(0, 5);
}

Deno.serve(async (req: Request) => {
  let authenticatedDb: any = null;
  let ownerId: string | null = null;
  let requestedVideoId: string | null = null;
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return reply({ error: "Sign in required" }, 401);
    const projectUrl = Deno.env.get("SUPABASE_URL") || "";
    let publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!publishableKey) {
      try {
        const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
        publishableKey = String(keys.default || Object.values(keys)[0] || "");
      } catch {}
    }
    if (!projectUrl || !publishableKey) return reply({ error: "Supabase function configuration is incomplete" }, 503);

    const supabase = createClient(projectUrl, publishableKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    authenticatedDb = supabase;
    const token = authHeader.slice("Bearer ".length);
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "A valid signed-in account is required" }, 401);

    const body = await req.json().catch(() => ({}));
    const videoId = typeof body.video_id === "string" ? body.video_id : "";
    requestedVideoId = videoId;
    ownerId = authData.user.id;
    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(videoId)) return reply({ error: "Invalid post ID" }, 400);
    if (!content || content.length > 8000) return reply({ error: "Post text must contain 1–8,000 characters" }, 400);

    const { data: ownedPost, error: postError } = await supabase
      .from("videos").select("id").eq("id", videoId).eq("user_id", authData.user.id).maybeSingle();
    if (postError) return reply({ error: "Could not verify post ownership" }, 403);
    if (!ownedPost) return reply({ error: "You can only analyze your own post" }, 404);

    const openAiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAiKey) {
      await supabase.from("videos").update({
        ai_generated_status: "unavailable",
        fact_check_status: "unavailable",
        fact_check_reason: "Automatic analysis is temporarily unavailable. This post remains public.",
        fact_check_sources: [],
        ai_content_checked_at: new Date().toISOString(),
      }).eq("id", videoId).eq("user_id", authData.user.id);
      return reply({ status: "unavailable", published: true });
    }

    const prompt = [
      "Analyze this public social-media post text for two separate questions. Search the live web for factual claims before judging truthfulness.",
      "Return ONLY valid JSON with keys ai_generated_status, fact_check_status, fact_check_reason, sources.",
      "ai_generated_status must be one of: likely_ai, likely_human, uncertain. Text-only AI-authorship detection is unreliable: use likely_ai only when there is unusually strong evidence or explicit disclosure in the text; otherwise use uncertain. Never claim certainty.",
      "fact_check_status must be one of: likely_false, potential_misinformation, supported, mixed, unverified.",
      "Use likely_false only when at least two credible independent sources directly contradict the central factual claim. Use potential_misinformation only when credible evidence shows a materially misleading framing but certainty is incomplete. Use supported only when credible sources support the central claim. Use mixed when significant claims conflict. Use unverified when there are no checkable factual claims or evidence is insufficient.",
      "Do not treat opinion, satire, fiction, personal experience, predictions, or questions as fake news. Do not infer falsehood from lack of search results. Never invent sources. Provide at most five source objects with title and url. Keep fact_check_reason under 500 characters.",
      "Post text:\n" + content,
    ].join("\n\n");

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-6.2-astra",
        tools: [{ type: "web_search", search_context_size: "medium" }],
        tool_choice: "required",
        include: ["web_search_call.action.sources"],
        input: prompt,
      }),
    });
    if (!response.ok) throw new Error("AI analysis service returned " + response.status);
    const responseBody = await response.json();
    const output = extractOutputText(responseBody);
    const jsonText = output.match(/\{[\s\S]*\}/)?.[0];
    if (!jsonText) throw new Error("AI analysis returned no structured result");
    const result = JSON.parse(jsonText);
    const allowedAi = ["likely_ai", "likely_human", "uncertain"];
    const allowedFact = ["likely_false", "potential_misinformation", "supported", "mixed", "unverified"];
    const aiStatus = allowedAi.includes(result.ai_generated_status) ? result.ai_generated_status : "uncertain";
    const factStatus = allowedFact.includes(result.fact_check_status) ? result.fact_check_status : "unverified";
    const sources = safeSources(responseBody, result);
    const reason = typeof result.fact_check_reason === "string" ? result.fact_check_reason.slice(0, 500) : "";

    const { error: updateError } = await supabase.from("videos").update({
      ai_generated_status: aiStatus,
      fact_check_status: factStatus,
      fact_check_reason: reason || null,
      fact_check_sources: sources,
      ai_content_checked_at: new Date().toISOString(),
    }).eq("id", videoId).eq("user_id", authData.user.id);
    if (updateError) return reply({ error: "Analysis completed but labels could not be saved" }, 500);

    return reply({ status: "completed", published: true, ai_generated_status: aiStatus, fact_check_status: factStatus, fact_check_reason: reason, sources });
  } catch (error) {
    const fallbackMessage = "We could not complete the automatic AI and fact-check analysis for this post. Your post remains public. Please review factual claims before sharing.";
    if (authenticatedDb && ownerId && requestedVideoId) {
      try {
        await authenticatedDb.from("videos").update({ ai_generated_status: "unavailable", fact_check_status: "unavailable", fact_check_reason: fallbackMessage, fact_check_sources: [], ai_content_checked_at: new Date().toISOString() }).eq("id", requestedVideoId).eq("user_id", ownerId);
        return reply({ status: "unavailable", published: true, reason: fallbackMessage });
      } catch {}
    }
    return reply({ error: error instanceof Error ? error.message : "Content analysis failed", published: true }, 503);
  }
});
