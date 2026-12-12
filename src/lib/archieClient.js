export async function streamArchieResponse(payload, onToken) {
  const response = await fetch("/api/archie", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "AI Archie could not respond. Try again later.");
  }
  if (!response.body) throw new Error("The AI response stream is unavailable in this browser.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer = "";
  let finished = false;

  while (!finished) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      if (data === "[DONE]") { finished = true; break; }
      let chunk;
      try { chunk = JSON.parse(data); } catch { continue; }
      if (chunk.error?.message) throw new Error(chunk.error.message);
      const token = (chunk.candidates?.[0]?.content?.parts || []).map((part) => typeof part.text === "string" ? part.text : "").join("");
      if (token) {
        answer += token;
        onToken(token);
      }
    }
    if (done) finished = true;
  }

  if (!answer.trim()) throw new Error("Gemini returned an empty response.");
  return answer;
}
