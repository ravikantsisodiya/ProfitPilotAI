import { describe, expect, it } from "vitest";
import { redactSecrets, validateExternalUrl } from "./security.js";
describe("external URL safety", () => it("rejects SSRF targets and redacts secrets", () => { expect(() => validateExternalUrl("http://example.com")).toThrow("HTTPS"); expect(() => validateExternalUrl("https://127.0.0.1")).toThrow("Private"); expect(redactSecrets("key sk-secret")).toContain("[REDACTED]"); }));
