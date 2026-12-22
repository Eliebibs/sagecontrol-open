import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchWithOneRetry, isTransientNetworkError } from "./voiceRoutes";

describe("isTransientNetworkError", () => {
    it("classifies undici 'fetch failed' (TypeError) as transient", () => {
        expect(isTransientNetworkError(new TypeError("fetch failed"))).toBe(true);
    });
    it("classifies a bare errno (ECONNRESET) as transient", () => {
        expect(isTransientNetworkError(Object.assign(new Error("reset"), { code: "ECONNRESET" }))).toBe(true);
    });
    it("classifies an error whose .cause carries a socket errno as transient", () => {
        const err = Object.assign(new Error("fetch failed"), {
            cause: Object.assign(new Error("socket"), { code: "UND_ERR_SOCKET" }),
        });
        expect(isTransientNetworkError(err)).toBe(true);
    });
    it("does NOT classify an ordinary error as transient", () => {
        expect(isTransientNetworkError(new Error("nope"))).toBe(false);
        expect(isTransientNetworkError(Object.assign(new Error("x"), { code: "EACCES" }))).toBe(false);
    });
});

describe("fetchWithOneRetry", () => {
    afterEach(() => vi.unstubAllGlobals());

    const noSleep = { sleep: async () => {} };

    it("retries once on a transient failure and returns the second response", async () => {
        const ok = new Response("ok", { status: 200 });
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new TypeError("fetch failed"))
            .mockResolvedValueOnce(ok);
        vi.stubGlobal("fetch", fetchMock);

        const res = await fetchWithOneRetry("https://x", {}, noSleep);
        expect(res).toBe(ok);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("waits the delay before retrying", async () => {
        const sleep = vi.fn(async () => {});
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new TypeError("fetch failed"))
            .mockResolvedValueOnce(new Response("ok"));
        vi.stubGlobal("fetch", fetchMock);

        await fetchWithOneRetry("https://x", {}, { delayMs: 250, sleep });
        expect(sleep).toHaveBeenCalledWith(250);
    });

    it("propagates the error when BOTH attempts fail", async () => {
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new TypeError("fetch failed"))
            .mockRejectedValueOnce(Object.assign(new Error("reset"), { code: "ECONNRESET" }));
        vi.stubGlobal("fetch", fetchMock);

        await expect(fetchWithOneRetry("https://x", {}, noSleep)).rejects.toThrow("reset");
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does NOT retry a non-network error", async () => {
        const fetchMock = vi.fn().mockRejectedValueOnce(new Error("boom"));
        vi.stubGlobal("fetch", fetchMock);

        await expect(fetchWithOneRetry("https://x", {}, noSleep)).rejects.toThrow("boom");
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("returns an HTTP error response as-is (no retry — not our job)", async () => {
        const err500 = new Response("upstream sad", { status: 500 });
        const fetchMock = vi.fn().mockResolvedValueOnce(err500);
        vi.stubGlobal("fetch", fetchMock);

        const res = await fetchWithOneRetry("https://x", {}, noSleep);
        expect(res.status).toBe(500);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
