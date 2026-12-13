import { describe, expect, test } from "bun:test";
import { cleanToken, pluginCodePage, rateLimited } from "./plugin-auth";

describe("plugin sign-in helpers", () => {
  test("cleanToken accepts codes and tokens, rejects junk", () => {
    expect(cleanToken(" abc123xy ")).toBe("abc123xy");
    expect(cleanToken("AB.cd-ef_gh~ij")).toBe("AB.cd-ef_gh~ij");
    expect(cleanToken("has space")).toBeNull();
    expect(cleanToken("")).toBeNull();
    expect(cleanToken(42)).toBeNull();
    expect(cleanToken("x".repeat(3000))).toBeNull();
  });

  test("code page escapes the code and carries the attribution", async () => {
    const res = pluginCodePage('<script>"x"</script>');
    const html = await res.text();
    expect(html).not.toContain("<script>\"x\"");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Fantasy data provided by");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(pluginCodePage(null, "nope").status).toBe(400);
  });

  test("rate limit trips after the limit", () => {
    const req = new Request("http://x/", { headers: { "x-forwarded-for": "203.0.113.9" } });
    const results = Array.from({ length: 4 }, () => rateLimited(req, 3));
    expect(results).toEqual([false, false, false, true]);
  });
});
