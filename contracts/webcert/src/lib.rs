//! Reads the certificate that proves who runs a website, and checks who signed it.
//!
//! Only what a contract needs, and only the kind that Let's Encrypt gives to elliptic-curve keys: a P-256 key for the
//! site, signed with ECDSA over P-384 and SHA-384. Anything unusual is refused, not guessed.
#![no_std]

pub mod der;
pub mod p384;

use der::{Der, Read};
use sha2::{Digest, Sha384};

/// Largest certificate read. A site's own is under 1 KB, one with a hundred names under 4 KB.
pub const MOST: usize = 4096;

/// `SubjectPublicKeyInfo` of a P-256 key, up to the point.
const P256: &[u8] = &[
    0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03,
    0x01, 0x07, 0x03, 0x42, 0x00, 0x04,
];
/// The same for P-384.
const P384: &[u8] = &[
    0x30, 0x10, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x22, 0x03,
    0x62, 0x00, 0x04,
];
/// ecdsa-with-SHA384
const ECDSA_SHA384: &[u8] = &[0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x03];

const KEY_USAGE: &[u8] = &[0x55, 0x1d, 0x0f];
const ALT_NAME: &[u8] = &[0x55, 0x1d, 0x11];
const BASIC: &[u8] = &[0x55, 0x1d, 0x13];
const EXT_USAGE: &[u8] = &[0x55, 0x1d, 0x25];
/// id-kp-serverAuth
const SERVER: &[u8] = &[0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x01];

pub struct Cert<'a> {
    signed: &'a [u8],
    signature: &'a [u8],
    /// Valid from and until, in seconds since 1970. Both ends count.
    pub from: u64,
    pub until: u64,
    key: &'a [u8],
    authority: bool,
    /// How many more authorities may stand below this one. Nothing is no limit.
    below: Option<u8>,
    may_sign_certs: bool,
    may_sign: bool,
    /// Whether the uses it is limited to include websites. Nothing means that it is not limited.
    server: Option<bool>,
    names: Option<&'a [u8]>,
}

impl<'a> Cert<'a> {
    pub fn read(bytes: &'a [u8]) -> Read<Self> {
        let mut outer = Der(bytes);
        let mut c = Der(outer.tag(0x30)?);
        let (tag, body, signed) = c.any()?;
        let alg = c.tag(0x30)?;
        let signature = c.tag(3)?.strip_prefix(&[0])?;
        if tag != 0x30 || !c.end() || !outer.end() || alg != ECDSA_SHA384 {
            return None;
        }

        let mut t = Der(body);
        if t.tag(0xa0)? != [2, 1, 2] {
            return None; // version 3
        }
        t.tag(2)?; // serial number
        if t.tag(0x30)? != ECDSA_SHA384 {
            return None; // inside and outside must name the same algorithm
        }
        t.tag(0x30)?; // issuer: the caller checks the issuer's key instead of its name
        let mut v = Der(t.tag(0x30)?);
        let mut when = || v.any().and_then(|(tag, b, _)| der::time(tag, b));
        let (from, until) = (when()?, when()?);
        t.tag(0x30)?; // subject: browsers ignore it, and so does this
        let key = t.tag(0x30)?;

        let mut cert = Cert {
            signed,
            signature,
            from,
            until,
            key,
            authority: false,
            below: None,
            may_sign_certs: false,
            may_sign: false,
            server: None,
            names: None,
        };
        let mut list = Der(t.tag(0xa3)?);
        let mut ext = Der(list.tag(0x30)?);
        if !t.end() || !list.end() {
            return None;
        }
        let mut seen = 0u8;
        while !ext.end() {
            let mut e = Der(ext.tag(0x30)?);
            let id = e.tag(6)?;
            let critical = e.yes()?;
            let mut value = Der(e.tag(4)?);
            if !e.end() {
                return None;
            }
            let bit = match id {
                KEY_USAGE => {
                    let b = value.tag(3)?;
                    cert.may_sign = b.get(1)? & 0x80 != 0;
                    cert.may_sign_certs = b[1] & 0x04 != 0;
                    1
                }
                ALT_NAME => {
                    cert.names = Some(value.tag(0x30)?);
                    2
                }
                BASIC => {
                    let mut b = Der(value.tag(0x30)?);
                    cert.authority = b.yes()?;
                    if !b.end() {
                        let [n @ 0..=127] = b.tag(2)? else { return None };
                        cert.below = Some(*n);
                    }
                    if !b.end() {
                        return None;
                    }
                    4
                }
                EXT_USAGE => {
                    let mut u = Der(value.tag(0x30)?);
                    let mut server = false;
                    while !u.end() {
                        server |= u.tag(6)? == SERVER;
                    }
                    cert.server = Some(server);
                    8
                }
                // A rule marked as critical that this reader does not know. This also stops the drafts that
                // authorities publish before the real certificate.
                _ if critical => return None,
                _ => 0,
            };
            if seen & bit != 0 || bit != 0 && !value.end() {
                return None; // said twice, or with something behind it
            }
            seen |= bit;
        }
        Some(cert)
    }

    /// Whether `table`'s owner signed this certificate. `w` is 1/s mod n of the signature, found outside.
    pub fn signed_by(&self, table: &[u8; p384::TABLE], w: &[u8; 48]) -> bool {
        let Some((r, s)) = der::ecdsa(self.signature) else {
            return false;
        };
        let e = Sha384::digest(self.signed);
        p384::verify(table, &p384::from_be(&e), &p384::from_be(&r), &p384::from_be(&s), &p384::from_be(w))
    }

    /// The P-384 key of an authority that may sign websites' certificates, and how many more authorities may stand below
    /// it.
    pub fn authority(&self) -> Read<(&'a [u8; 96], Option<u8>)> {
        if !self.authority || !self.may_sign_certs || self.server == Some(false) {
            return None;
        }
        Some((self.key.strip_prefix(P384)?.try_into().ok()?, self.below))
    }

    /// The site's P-256 key, if this certificate is for a website with this address.
    ///
    /// The address has to stand there as it is. A wildcard such as `*.example.com` counts for nothing: whoever runs
    /// `example.com` need not be the one who runs `shop.example.com`.
    pub fn site(&self, name: &[u8]) -> Read<&'a [u8; 64]> {
        if self.authority || !self.may_sign || self.server != Some(true) {
            return None;
        }
        let mut names = Der(self.names?);
        let mut found = false;
        while !names.end() {
            let (tag, n, _) = names.any()?;
            found |= tag == 0x82 && n == name;
        }
        if !found {
            return None;
        }
        self.key.strip_prefix(P256)?.try_into().ok()
    }
}
