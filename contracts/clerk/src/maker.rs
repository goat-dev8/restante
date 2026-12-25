//! Makes certificates for the tests, right ones and wrong ones.
extern crate std;

use p384::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha384};
use soroban_sdk::{BytesN, Env};
use std::{vec, vec::Vec};

pub const NOW: u64 = 1_798_150_000; // 24 December 2026

pub fn tlv(tag: u8, parts: &[&[u8]]) -> Vec<u8> {
    let body = parts.concat();
    let n = body.len();
    let mut o = vec![tag];
    match n {
        0..=127 => o.push(n as u8),
        128..=255 => o.extend([0x81, n as u8]),
        _ => o.extend([0x82, (n >> 8) as u8, n as u8]),
    }
    o.extend(body);
    o
}
const SHA384: &[u8] = &[0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x03];
const EC: &[u8] = &[0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01];
const C256: &[u8] = &[0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07];
const C384: &[u8] = &[0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x22];

pub fn ext(id: &[u8], critical: bool, value: &[u8]) -> Vec<u8> {
    let yes = tlv(1, &[&[0xff]]);
    tlv(
        0x30,
        &[
            &tlv(6, &[id]),
            if critical { &yes } else { &[] },
            &tlv(4, &[value]),
        ],
    )
}
pub fn names(n: &[&str]) -> Vec<u8> {
    let all: Vec<Vec<u8>> = n.iter().map(|x| tlv(0x82, &[x.as_bytes()])).collect();
    ext(
        &[0x55, 0x1d, 0x11],
        false,
        &tlv(0x30, &all.iter().map(|v| v.as_slice()).collect::<Vec<_>>()),
    )
}
pub fn usage(bits: u8) -> Vec<u8> {
    ext(
        &[0x55, 0x1d, 0x0f],
        true,
        &tlv(3, &[&[bits.trailing_zeros() as u8, bits]]),
    )
}
pub fn basic(ca: bool) -> Vec<u8> {
    let yes = tlv(1, &[&[0xff]]);
    ext(
        &[0x55, 0x1d, 0x13],
        true,
        &tlv(0x30, &[if ca { &yes } else { &[] }]),
    )
}
pub fn server(id: u8) -> Vec<u8> {
    ext(
        &[0x55, 0x1d, 0x25],
        false,
        &tlv(0x30, &[&tlv(6, &[&[0x2b, 6, 1, 5, 5, 7, 3, id]])]),
    )
}

fn date(t: u64) -> Vec<u8> {
    // The civil calendar, counting years from March.
    let z = t / 86_400 + 719_468;
    let (era, doe) = (z / 146_097, z % 146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (
        doy - (153 * mp + 2) / 5 + 1,
        if mp < 10 { mp + 3 } else { mp - 9 },
    );
    let y = yoe + era * 400 + (m <= 2) as u64;
    let s = t % 86_400;
    let text = std::format!(
        "{:02}{m:02}{d:02}{:02}{:02}{:02}Z",
        y % 100,
        s / 3600,
        s / 60 % 60,
        s % 60
    );
    tlv(0x17, &[text.as_bytes()])
}

pub fn key(n: u8) -> SigningKey {
    SigningKey::from_slice(&[n; 48]).unwrap()
}
pub fn point(k: &SigningKey) -> Vec<u8> {
    k.verifying_key()
        .to_encoded_point(false)
        .as_bytes()
        .to_vec()
}
pub fn site_key(n: u8) -> Vec<u8> {
    let k = p256::ecdsa::SigningKey::from_slice(&[n; 32]).unwrap();
    k.verifying_key()
        .to_encoded_point(false)
        .as_bytes()
        .to_vec()
}

/// A certificate for `subject` (a P-256 or P-384 point) with these extensions, signed by `by`.
pub fn cert(by: &SigningKey, subject: &[u8], from: u64, until: u64, ext: &[Vec<u8>]) -> Vec<u8> {
    let alg = tlv(0x30, &[SHA384]);
    let curve = if subject.len() == 65 { C256 } else { C384 };
    let list = tlv(0x30, &ext.iter().map(|v| v.as_slice()).collect::<Vec<_>>());
    let body = tlv(
        0x30,
        &[
            &[0xa0, 3, 2, 1, 2],
            &tlv(2, &[&[7]]),
            &alg,
            &tlv(0x30, &[]),
            &tlv(0x30, &[&date(from), &date(until)]),
            &tlv(0x30, &[]),
            &tlv(0x30, &[&tlv(0x30, &[EC, curve]), &tlv(3, &[&[0], subject])]),
            &tlv(0xa3, &[&list]),
        ],
    );
    let sig: Signature = by.sign_prehash(&Sha384::digest(&body)).unwrap();
    tlv(
        0x30,
        &[&body, &alg, &tlv(3, &[&[0], sig.to_der().as_bytes()])],
    )
}
pub fn site(by: &SigningKey, name: &str) -> Vec<u8> {
    cert(
        by,
        &site_key(9),
        NOW - 3600,
        NOW + 86_400,
        &[usage(0x80), server(1), basic(false), names(&[name])],
    )
}
pub fn authority(by: &SigningKey, k: &SigningKey, until: u64) -> Vec<u8> {
    cert(
        by,
        &point(k),
        NOW - 86_400,
        until,
        &[usage(0x86), basic(true)],
    )
}

/// 1/s of the signature at the end of a certificate.
pub fn hint(env: &Env, cert: &[u8]) -> BytesN<48> {
    use p384::elliptic_curve::PrimeField;
    let (_, s) = webcert::der::Der(cert)
        .tag(0x30)
        .and_then(|c| {
            let mut d = webcert::der::Der(c);
            d.any()?;
            d.any()?;
            webcert::der::ecdsa(&d.tag(3)?[1..])
        })
        .unwrap();
    let s = Option::<p384::Scalar>::from(p384::Scalar::from_repr(s.into())).unwrap();
    let w: [u8; 48] = s.invert().unwrap().to_repr().into();
    BytesN::from_array(env, &w)
}
