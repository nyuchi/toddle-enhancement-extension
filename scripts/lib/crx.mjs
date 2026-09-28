/**
 * CRX3 packer and extension-ID derivation.
 *
 * A self-hosted rollout (Google Admin console force-install) needs a signed
 * `.crx` and an update manifest, and both need the extension ID — which is
 * derived from the signing key, not chosen. Rather than depend on a packer,
 * the CRX3 container is written here directly; it is a short, stable format:
 *
 *   "Cr24" | uint32 version(3) | uint32 headerLength | CrxFileHeader | zip
 *
 * where CrxFileHeader is protobuf:
 *   field 2  repeated AsymmetricKeyProof sha256_with_rsa { 1: public_key, 2: signature }
 *   field 10000       bytes signed_header_data  (a SignedData with 1: crx_id)
 *
 * and the signature covers:
 *   "CRX3 SignedData\0" | uint32 len(signed_header_data) | signed_header_data | zip
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  createSign,
} from "node:crypto";

/** Protobuf varint. */
function varint(value) {
  const out = [];
  let v = value;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return Buffer.from(out);
}

/** A length-delimited protobuf field (wire type 2). */
function field(fieldNumber, payload) {
  return Buffer.concat([
    varint((fieldNumber << 3) | 2),
    varint(payload.length),
    payload,
  ]);
}

/** The DER-encoded SubjectPublicKeyInfo for a private key. */
export function publicKeyDer(privateKeyPem) {
  const key = createPublicKey(createPrivateKey(privateKeyPem));
  return key.export({ type: "spki", format: "der" });
}

/**
 * Chrome's extension ID: the first 16 bytes of SHA-256 over the public key,
 * with each hex nibble mapped onto a-p ("mpdecimal").
 */
export function extensionId(privateKeyPem) {
  const digest = createHash("sha256")
    .update(publicKeyDer(privateKeyPem))
    .digest();
  let id = "";
  for (let i = 0; i < 16; i++) {
    id += String.fromCharCode(97 + (digest[i] >> 4));
    id += String.fromCharCode(97 + (digest[i] & 0x0f));
  }
  return id;
}

/**
 * @param {Buffer} zipBuffer The packaged extension.
 * @param {string} privateKeyPem An RSA private key in PEM form.
 * @returns {{crx: Buffer, id: string}}
 */
export function makeCrx(zipBuffer, privateKeyPem) {
  const pubDer = publicKeyDer(privateKeyPem);
  const crxId = createHash("sha256").update(pubDer).digest().subarray(0, 16);

  // SignedData { 1: crx_id }
  const signedHeaderData = field(1, crxId);

  const lengthPrefix = Buffer.alloc(4);
  lengthPrefix.writeUInt32LE(signedHeaderData.length, 0);

  const signer = createSign("sha256");
  signer.update(Buffer.from("CRX3 SignedData\0", "binary"));
  signer.update(lengthPrefix);
  signer.update(signedHeaderData);
  signer.update(zipBuffer);
  const signature = signer.sign(privateKeyPem);

  // AsymmetricKeyProof { 1: public_key, 2: signature }
  const proof = Buffer.concat([field(1, pubDer), field(2, signature)]);
  // CrxFileHeader { 2: sha256_with_rsa, 10000: signed_header_data }
  const header = Buffer.concat([
    field(2, proof),
    field(10000, signedHeaderData),
  ]);

  const preamble = Buffer.alloc(12);
  preamble.write("Cr24", 0, "ascii");
  preamble.writeUInt32LE(3, 4); // CRX version
  preamble.writeUInt32LE(header.length, 8);

  return {
    crx: Buffer.concat([preamble, header, zipBuffer]),
    id: extensionId(privateKeyPem),
  };
}

/**
 * The Omaha update manifest Chrome polls for a self-hosted extension.
 * `codebase` must be an absolute HTTPS URL to the .crx itself.
 */
export function updateManifest({ id, version, codebase }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">
  <app appid="${id}">
    <updatecheck codebase="${codebase}" version="${version}" />
  </app>
</gupdate>
`;
}
