export function getWebAuthnConfig(req: Request) {
  const url = new URL(req.url);
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  const forwardedProto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const hostname = forwardedHost.split(":")[0];
  const origin = `${forwardedProto}://${forwardedHost}`;
  return {
    rpName: "Money Manager",
    rpID: hostname,
    origin,
  };
}
