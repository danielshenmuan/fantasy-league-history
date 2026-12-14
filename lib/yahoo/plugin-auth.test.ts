import { describe, expect, test } from "bun:test";
import { cleanHandoff, cleanToken, loopbackUrl, parsePluginState, pluginCodePage, pluginState, rateLimited } from "./plugin-auth";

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

describe("WEB-16 hand-off to the plugin on this computer", () => {
  const n = "abcDEF0123456789xyz";
  test("only a sane port and check value are accepted", () => {
    expect(cleanHandoff("53682", n)).toEqual({ port: 53682, n });
    expect(cleanHandoff("80", n)).toBeNull();
    expect(cleanHandoff("70000", n)).toBeNull();
    expect(cleanHandoff("53682", "short")).toBeNull();
    expect(cleanHandoff("53682", "has.dot.in.it.xxxxxxx")).toBeNull();
    expect(cleanHandoff(null, null)).toBeNull();
  });
  test("state round-trips; old states (no hand-off) still read", () => {
    expect(parsePluginState(pluginState("nonce1", { port: 53682, n }))).toEqual({ nonce: "nonce1", handoff: { port: 53682, n } });
    expect(parsePluginState(pluginState("nonce1", null))).toEqual({ nonce: "nonce1", handoff: null });
    expect(parsePluginState("plugin.nonce1.99.x")).toEqual({ nonce: "nonce1", handoff: null });
    expect(parsePluginState("other")).toBeNull();
  });
  test("the hand-off always goes to 127.0.0.1", () => {
    const u = new URL(loopbackUrl({ port: 53682, n }, "co de&x"));
    expect(u.hostname).toBe("127.0.0.1");
    expect(u.port).toBe("53682");
    expect(u.searchParams.get("code")).toBe("co de&x");
    expect(u.searchParams.get("n")).toBe(n);
  });
  test("the code page sends the browser on, and keeps the code to paste", async () => {
    const html = await pluginCodePage("abc123", undefined, { port: 53682, n }).text();
    expect(html).toContain("Sending it back to your AI chat on this computer");
    expect(html).toContain("location.assign(\"http://127.0.0.1:53682/yahoo/callback?code=abc123&n=" + n + "\")");
    // WEB-18: never replace, so Back brings the code back when the plugin is not listening.
    expect(html).not.toContain("location.replace");
    expect(html).toContain("press Back, copy the code below and paste it into your AI chat");
    expect(html).toContain("abc123</code>");
    const plain = await pluginCodePage("abc123").text();
    expect(plain).not.toContain("location.");
    // WEB-20: the plugin may run in any AI chat, so the pages never say Claude.
    expect(html).not.toContain("Claude");
    expect(plain).not.toContain("Claude");
    expect(plain).toContain("Copy this code and paste it back into your AI chat");
  });
});
