//! Checks the certificate that every browser trusts, inside a contract.
//!
//! The contract knows one root key from the day it is deployed. Anyone may show it a certificate that the root, or an
//! authority it already knows, has signed. After that any contract can ask: which web address is this certificate for,
//! and which key belongs to it? Nobody owns this contract and nobody can add an authority by hand.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Bytes,
    BytesN, Env, String,
};
use webcert::{p384, Cert, MOST};

#[cfg(test)]
mod maker;
#[cfg(test)]
mod test;

const DAY: u32 = 17_280; // ledgers

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// This is not a certificate of the kind that can be checked here.
    Unreadable = 1,
    /// The authority that should have signed it is not known here.
    UnknownAuthority = 2,
    /// The authority did not sign this.
    BadSignature = 3,
    /// It is not valid yet, or not any more.
    OutOfDate = 4,
    /// It belongs to a website, not to an authority.
    NotAnAuthority = 5,
    /// It is not for exactly one web address.
    NotOneSite = 6,
}

/// What a certificate says, after it was checked.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Site {
    /// The web address, in small letters.
    pub name: String,
    /// The site's P-256 key.
    pub key: BytesN<65>,
    /// When the certificate starts and ends, in seconds since 1970.
    pub from: u64,
    pub until: u64,
}

#[contracttype]
#[derive(Clone)]
struct Authority {
    until: u64,
    table: Bytes,
}

#[contracttype]
enum Key {
    Authority(BytesN<32>),
}

/// An authority was shown to this contract and accepted.
#[contractevent]
pub struct Learned {
    #[topic]
    pub id: BytesN<32>,
    pub by: BytesN<32>,
    pub until: u64,
}

#[contract]
pub struct Clerk;

#[contractimpl]
impl Clerk {
    /// `root` is the root authority's P-384 key, x then y.
    pub fn __constructor(env: Env, root: BytesN<96>, until: u64) {
        keep(&env, &root.to_array(), until);
    }

    /// Learns an authority from its certificate. `by` is the id of the authority that signed it. Anyone may call this.
    pub fn learn(
        env: Env,
        cert: Bytes,
        by: BytesN<32>,
        w: BytesN<48>,
    ) -> Result<BytesN<32>, Error> {
        let mut room = [0u8; MOST];
        let c = open(&cert, &mut room)?;
        let parent = check(&env, &c, &by, &w)?;
        let key = c.authority().ok_or(Error::NotAnAuthority)?;
        // An authority never outlives the one that vouched for it.
        let until = c.until.min(parent);
        let id = keep(&env, key, until);
        Learned {
            id: id.clone(),
            by,
            until,
        }
        .publish(&env);
        Ok(id)
    }

    /// Until when an authority is good, if it is known. Its id is the SHA-256 of its key.
    pub fn authority(env: Env, id: BytesN<32>) -> Option<u64> {
        env.storage()
            .persistent()
            .get::<_, Authority>(&Key::Authority(id))
            .map(|a| a.until)
    }

    /// Checks a website's certificate and says what is in it.
    pub fn read(env: Env, cert: Bytes, by: BytesN<32>, w: BytesN<48>) -> Result<Site, Error> {
        let mut room = [0u8; MOST];
        let c = open(&cert, &mut room)?;
        check(&env, &c, &by, &w)?;
        let (name, key) = c.site().ok_or(Error::NotOneSite)?;
        let mut point = [4u8; 65];
        point[1..].copy_from_slice(key);
        Ok(Site {
            name: String::from_bytes(&env, name),
            key: BytesN::from_array(&env, &point),
            from: c.from,
            until: c.until,
        })
    }
}

fn open<'a>(cert: &Bytes, room: &'a mut [u8; MOST]) -> Result<Cert<'a>, Error> {
    let n = cert.len() as usize;
    if n > MOST {
        return Err(Error::Unreadable);
    }
    cert.copy_into_slice(&mut room[..n]);
    Cert::read(&room[..n]).ok_or(Error::Unreadable)
}

/// Checks the dates and the authority's signature. Returns until when that authority is good.
fn check(env: &Env, c: &Cert, by: &BytesN<32>, w: &BytesN<48>) -> Result<u64, Error> {
    let slot = Key::Authority(by.clone());
    let store = env.storage().persistent();
    let a: Authority = store.get(&slot).ok_or(Error::UnknownAuthority)?;
    let now = env.ledger().timestamp();
    if now < c.from || now > c.until || now > a.until {
        return Err(Error::OutOfDate);
    }
    let mut table = [0u8; p384::TABLE];
    a.table.copy_into_slice(&mut table);
    if !c.signed_by(&table, &w.to_array()) {
        return Err(Error::BadSignature);
    }
    store.extend_ttl(&slot, 30 * DAY, 120 * DAY);
    Ok(a.until)
}

fn keep(env: &Env, key: &[u8; 96], until: u64) -> BytesN<32> {
    let id: BytesN<32> = env.crypto().sha256(&Bytes::from_slice(env, key)).into();
    let slot = Key::Authority(id.clone());
    let store = env.storage().persistent();
    if !store.has(&slot) {
        let point = p384::on_curve(&p384::from_be(&key[..48]), &p384::from_be(&key[48..]))
            .unwrap_or_else(|| panic_with_error!(env, Error::Unreadable));
        let mut table = [0u8; p384::TABLE];
        p384::table(&point, &mut table);
        store.set(
            &slot,
            &Authority {
                until,
                table: Bytes::from_slice(env, &table),
            },
        );
        store.extend_ttl(&slot, 30 * DAY, 120 * DAY);
    }
    id
}
