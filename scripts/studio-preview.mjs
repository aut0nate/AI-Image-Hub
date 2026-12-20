// Local-only identity fixture for exercising the normal sign-in flow on a copied library.
import { createServer } from "node:http";
import { randomBytes, createHash, generateKeyPairSync } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SignJWT } from "jose";
import path from "node:path";
import { existsSync } from "node:fs";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
if (!existsSync("data/.studio-preview") || !existsSync("data/gallery.sqlite"))
  throw Error("Prepare a private preview copy first.");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const host = "127.0.0.1",
  issuer = "http://" + host + ":3474",
  app = "http://" + host + ":3473";
const client = "local-studio",
  email = "owner@example.invalid";
const secret = () => randomBytes(48).toString("base64url");
const password = secret();
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const codes = new Map();
const fixture = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const fail = () => res.writeHead(403).end();
  if (req.headers.host !== new URL(issuer).host) return fail();
  const { pathname, searchParams: q } = new URL(req.url, issuer);
  const send = (obj) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(obj));
  if (pathname === "/.well-known/openid-configuration")
    return send({
      issuer,
      authorization_endpoint: issuer + "/authorise",
      token_endpoint: issuer + "/token",
      jwks_uri: issuer + "/keys",
    });
  if (pathname === "/keys") return send({ keys: [publicKey.export({ format: "jwk" })] });
  if (
    pathname === "/authorise" &&
    q.get("client_id") === client &&
    q.get("redirect_uri") === app + "/auth/callback" &&
    q.get("code_challenge")
  ) {
    const code = secret();
    codes.set(code, { nonce: q.get("nonce"), challenge: q.get("code_challenge") });
    setTimeout(() => codes.delete(code), 60000).unref();
    return res
      .writeHead(302, {
        Location: app + "/auth/callback?" + new URLSearchParams({ code, state: q.get("state") }),
      })
      .end();
  }
  if (
    pathname !== "/token" ||
    req.headers.authorization !== "Basic " + Buffer.from(client + ":" + password).toString("base64")
  )
    return fail();
  let body = "";
  for await (const chunk of req) body += chunk;
  const form = new URLSearchParams(body),
    record = codes.get(form.get("code"));
  codes.delete(form.get("code"));
  if (
    !record ||
    createHash("sha256")
      .update(form.get("code_verifier") || "")
      .digest("base64url") !== record.challenge
  )
    return fail();
  const id_token = await new SignJWT({ email, email_verified: true, nonce: record.nonce })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(issuer)
    .setAudience(client)
    .setExpirationTime("2m")
    .sign(privateKey);
  send({ id_token });
});
fixture.listen(3474, host, () => {
  const env = {
    ...process.env,
    HOSTNAME: host,
    PORT: "3473",
    APP_URL: app,
    AUTHENTIK_ISSUER: issuer,
    AUTHENTIK_REDIRECT_URI: app + "/auth/callback",
    AUTHENTIK_CLIENT_ID: client,
    AUTHENTIK_CLIENT_SECRET: password,
    AUTHENTIK_ADMIN_EMAIL: email,
    STUDIO_LOCAL: "1",
    SESSION_SECRET: secret(),
    DATABASE_URL: "file:" + path.join(root, "data/gallery.sqlite"),
    UPLOAD_DIR: path.join(root, "uploads"),
  };
  const child = spawn(process.execPath, [".next/standalone/server.js"], { env, stdio: "inherit" });
  child.on("exit", (code) => process.exit(code ?? 0));
  for (const event of ["SIGINT", "SIGTERM"]) process.on(event, () => child.kill(event));
  console.log("Local test identity only. Open " + app + "/admin");
});
