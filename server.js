import { Http3Server } from '@fails-components/webtransport';
import express from 'express';
import { createServer } from 'node:http';
import { webcrypto, X509Certificate, createHash, createPrivateKey } from 'node:crypto';
import * as x509 from '@peculiar/x509';

x509.cryptoProvider.set(webcrypto);

// ─── Certificate generation ───────────────────────────────────────────────────
// Chrome accepts self-signed certs via serverCertificateHashes when:
//   1. validity ≤ 14 days
//   2. fingerprint is passed by the client

async function generateCertificate() {
  // Chrome serverCertificateHashes ONLY accepts ECDSA P-256 certificates.
  const alg = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
  const keys = await webcrypto.subtle.generateKey(alg, true, ['sign', 'verify']);

  const notBefore = new Date();
  const notAfter = new Date(notBefore.getTime() + 13 * 24 * 60 * 60 * 1000);

  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: '01',
    name: 'CN=localhost',
    notBefore,
    notAfter,
    signingAlgorithm: alg,
    keys,
    extensions: [
      new x509.BasicConstraintsExtension(false),
      new x509.ExtendedKeyUsageExtension(['1.3.6.1.5.5.7.3.1']),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
    ],
  });

  const certPem = cert.toString('pem');

  // Export private key in SEC1 format (-----BEGIN EC PRIVATE KEY-----)
  // which quiche/BoringSSL accepts most reliably.
  const pkcs8Der = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', keys.privateKey));
  const keyPem = createPrivateKey({ key: pkcs8Der, format: 'der', type: 'pkcs8' })
    .export({ type: 'sec1', format: 'pem' });

  // Use Node.js native X509Certificate to compute the fingerprint — most reliable.
  const certObj = new X509Certificate(certPem);
  const fingerprint = Array.from(createHash('sha256').update(certObj.raw).digest());

  console.log('Cert fingerprint SHA-256:', fingerprint.map(b => b.toString(16).padStart(2,'0')).join(':'));
  return { cert: certPem, key: keyPem, fingerprint };
}

// ─── Session management ───────────────────────────────────────────────────────

const sessions = new Map(); // id → { session, dgWriter }
let nextId = 1;
const enc = new TextEncoder();
const dec = new TextDecoder();

function sendJson(session, obj) {
  return session
    .createUnidirectionalStream()
    .then(async (stream) => {
      const w = stream.getWriter();
      await w.write(enc.encode(JSON.stringify(obj)));
      await w.close();
    })
    .catch(() => {});
}

function broadcast(obj) {
  for (const [, { session }] of sessions) {
    sendJson(session, obj);
  }
}

function broadcastDatagram(payload, fromId) {
  // Wire format: [4 bytes big-endian sender id][...payload]
  const buf = new Uint8Array(4 + payload.length);
  new DataView(buf.buffer).setUint32(0, fromId, false);
  buf.set(payload, 4);

  for (const [, { dgWriter }] of sessions) {
    dgWriter.write(buf).catch(() => {});
  }
}

async function handleSession(id, session) {
  const dgWriter = session.datagrams.writable.getWriter();
  sessions.set(id, { session, dgWriter });
  console.log(`[+] Client ${id}  (total: ${sessions.size})`);

  await sendJson(session, { type: 'welcome', id, count: sessions.size });
  broadcast({ type: 'join', id, count: sessions.size });

  // ── Datagrams ──────────────────────────────────────────────────────────────
  (async () => {
    const reader = session.datagrams.readable.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        broadcastDatagram(value, id);
      }
    } catch { /* closed */ }

    sessions.delete(id);
    dgWriter.close().catch(() => {});
    console.log(`[-] Client ${id}  (total: ${sessions.size})`);
    broadcast({ type: 'leave', id, count: sessions.size });
  })();

  // ── Incoming unidirectional streams (text messages) ───────────────────────
  (async () => {
    const reader = session.incomingUnidirectionalStreams.getReader();
    try {
      for (;;) {
        const { done, value: stream } = await reader.read();
        if (done) break;

        (async () => {
          const chunks = [];
          const r = stream.getReader();
          try {
            for (;;) {
              const { done, value } = await r.read();
              if (done) break;
              chunks.push(value);
            }
          } catch {}

          const total = chunks.reduce((s, c) => s + c.length, 0);
          const buf = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) { buf.set(c, off); off += c.length; }

          const text = dec.decode(buf);
          console.log(`[msg] Client ${id}: ${text.slice(0, 120)}`);
          broadcast({ type: 'message', from: id, text });
        })();
      }
    } catch {}
  })();
}

// ─── Startup ──────────────────────────────────────────────────────────────────

async function main() {
  console.log('Generating self-signed certificate…');
  const { cert, key, fingerprint } = await generateCertificate();

  const wtServer = new Http3Server({
    port: 4433,
    host: '0.0.0.0',
    secret: 'wt-demo-' + Date.now(),
    cert,
    privKey: key,
  });

  wtServer.startServer();

  // Verify the QUIC server actually bound to the port
  wtServer.ready
    .then(() => console.log('QUIC server listening on port', wtServer.address()?.port))
    .catch(err => console.error('QUIC server failed to start:', err));

  (async () => {
    const stream = wtServer.sessionStream('/wt');
    const reader = stream.getReader();
    for (;;) {
      const { done, value: session } = await reader.read();
      if (done) break;
      handleSession(nextId++, session).catch(console.error);
    }
  })().catch(console.error);

  const app = express();
  app.get('/config', (_req, res) => res.json({ fingerprint, port: 4433 }));

  createServer(app).listen(3000, () => {
    console.log('\nWebTransport Demo running');
    console.log('  UI    → http://localhost:5173');
    console.log('  QUIC  → localhost:4433/wt  (WebTransport)');
    console.log('\nOpen http://localhost:5173 in 2–3 Chrome/Edge tabs.\n');
  });
}

main().catch(console.error);
