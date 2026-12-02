#!/usr/bin/env node
/**
 * scripts/generate-ssl-cert.mjs — Development TLS certificate generator using OpenSSL.
 *
 * Generates a self-signed X.509 certificate and RSA-2048 private key in ./certs/
 * for Kong's native HTTPS termination (KONG_SSL_CERT / KONG_SSL_CERT_KEY).
 * Private keys and certs are gitignored and must never be committed.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const gatewayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const certsDir = path.join(gatewayDir, "certs");
const certPath = path.join(certsDir, "kong.crt");
const keyPath = path.join(certsDir, "kong.key");
const confPath = path.join(certsDir, "openssl-san.cnf");

fs.mkdirSync(certsDir, { recursive: true });

const extraIp = process.env.KONG_TS_IP ? `,IP:${process.env.KONG_TS_IP}` : "";
const sanConf = `[req]
default_bits = 2048
prompt = no
default_md = sha256
x509_extensions = v3_req
distinguished_name = dn

[dn]
C = TN
O = NaruProf
CN = localhost

[v3_req]
subjectAltName = DNS:localhost,DNS:kong,DNS:kong-node-1,DNS:kong-node-2,DNS:kong-box,IP:127.0.0.1${extraIp}
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
`;

fs.writeFileSync(confPath, sanConf, "utf8");

const force = process.argv.includes("--force");
if (!force && fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  console.log(`[certs] Existing TLS certificate found at ${certPath} (use --force to regenerate).`);
  process.exit(0);
}

const opensslArgs = [
  "req", "-x509", "-nodes", "-days", "365",
  "-newkey", "rsa:2048",
  "-keyout", keyPath,
  "-out", certPath,
  "-config", confPath
];

const gitOpenSsl = "C:\\Program Files\\Git\\usr\\bin\\openssl.exe";
const opensslBin = fs.existsSync(gitOpenSsl) ? gitOpenSsl : "openssl";

let res = spawnSync(opensslBin, opensslArgs, { stdio: "inherit" });
if (res.error || res.status !== 0) {
  // Fallback: run OpenSSL via alpine container if host lacks openssl on PATH
  console.log("[certs] Host openssl unavailable; trying Docker alpine/openssl...");
  res = spawnSync("docker", [
    "run", "--rm", "-v", `${certsDir}:/certs`,
    "alpine:3.20", "sh", "-c",
    "apk add --no-cache openssl >/dev/null && openssl req -x509 -nodes -days 365 -newkey rsa:2048 -keyout /certs/kong.key -out /certs/kong.crt -config /certs/openssl-san.cnf"
  ], { stdio: "inherit" });
}

if (res.status !== 0) {
  console.error("[certs] Failed to generate TLS certificate. Ensure OpenSSL or Docker is available.");
  process.exit(1);
}

console.log(`[certs] Generated self-signed certificate: ${certPath}`);
console.log(`[certs] Generated private key:            ${keyPath}`);
