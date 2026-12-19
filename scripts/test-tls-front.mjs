/**
 * Test-only https front for an isolated T3 server, so two servers on one computer can link: T3 links
 * only over https or a Tailscale address, and refuses loopback as "this machine". Example:
 *
 *   openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 2 -subj /CN=t3-test -addext subjectAltName=IP:172.17.0.1
 *   node scripts/test-tls-front.mjs <cert dir> 172.17.0.1:47953 172.17.0.1:47952
 *
 * Start the linking server with NODE_EXTRA_CA_CERTS=<cert dir>/cert.pem; certificate checks stay on.
 */
import { createServer } from "node:https";
import { request } from "node:http";
import { connect } from "node:net";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [certDir, listen, upstreamAddress] = process.argv.slice(2);
if (!certDir || !listen || !upstreamAddress) throw new Error("Usage: node scripts/test-tls-front.mjs <cert dir> <listen host:port> <upstream host:port>");
const split = (address) => { const at = address.lastIndexOf(":"); return { host: address.slice(0, at), port: Number(address.slice(at + 1)) }; };
const target = split(upstreamAddress), front = split(listen);
// The server builds its own URLs (OAuth resource, pairing) from these, so they must name the https front.
const forwarded = (headers) => ({ ...headers, "x-forwarded-proto": "https", "x-forwarded-host": headers.host });
const server = createServer({ key: readFileSync(join(certDir, "key.pem")), cert: readFileSync(join(certDir, "cert.pem")) }, (req, res) => {
  const upstream = request({ ...target, method: req.method, path: req.url, headers: forwarded(req.headers) }, (reply) => { res.writeHead(reply.statusCode ?? 502, reply.headers); reply.pipe(res); });
  upstream.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(upstream);
});
server.on("upgrade", (req, socket, head) => {
  const upstream = connect(target.port, target.host, () => {
    upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(forwarded(req.headers)).map(([key, value]) => `${key}: ${value}`).join("\r\n")}\r\n\r\n`);
    if (head.length) upstream.write(head);
    upstream.pipe(socket); socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy()); socket.on("error", () => upstream.destroy());
});
server.listen(front.port, front.host, () => console.log(`https://${listen} -> http://${upstreamAddress}`));
