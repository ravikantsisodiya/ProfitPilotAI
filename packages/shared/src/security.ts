const privateHosts = new Set(["localhost", "0.0.0.0", "127.0.0.1", "::1"]);
export function validateExternalUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("Only HTTPS external URLs are allowed");
  if (privateHosts.has(url.hostname) || /^10\.|^127\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(url.hostname)) throw new Error("Private network targets are not allowed");
  if (url.username || url.password) throw new Error("Credentialed URLs are not allowed");
  return url;
}
export function redactSecrets(message: string) { return message.replace(/(sk-[\w-]+|shpss_[\w-]+|postgres(?:ql)?:\/\/[^\s]+)/g, "[REDACTED]"); }
