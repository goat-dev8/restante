//! Checks the certificate that every browser trusts, inside a contract.
//!
//! The clerk knows a few root keys from the day it is deployed. Anyone may show it a certificate that one of them, or an
//! authority it already knows, has signed. After that any contract can ask: is this certificate for that website, and
//! which key belongs to it? Nobody owns this contract and nobody can add an authority by hand.
#![no_std]
use common::{name::is_web_address, name::LONGEST, stay, Refusal, Site, DAY, KEEP};
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, panic_with_error, Bytes, BytesN, Env, String, Vec,
};
use webcert::{p384, Cert, MOST};

#[cfg(test)]
mod maker;
#[cfg(test)]
mod test;

/// An authority that may vouch for websites.
#[contracttype]
#[derive(Clone)]
struct Authority {
    until: u64,
    /// How many more authorities may stand below it.
    below: Option<u32>,
    /// The multiples of its key that make a check cheap.
    table: Bytes,
}

/// A root key, x then y, and until when to trust it.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Root {
    pub key: BytesN<96>,
    pub until: u64,
}

#[contracttype]
enum Key {
    Authority(BytesN<32>),
}

/// An authority was shown to this contract and accepted, until this time.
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
    pub fn __constructor(env: Env, roots: Vec<Root>) {
        for root in roots {
            let (id, until) = keep(&env, &root.key.to_array(), root.until, None);
            // A root vouches for itself. This is the only time that somebody could add one, so it is said aloud.
            Learned { id: id.clone(), by: id, until }.publish(&env);
        }
    }

    /// Learns an authority from its certificate, or that it is good for longer than was known. `by` is the id of the one
    /// that signed it. Anyone may call this.
    pub fn learn(env: Env, cert: Bytes, by: BytesN<32>, w: BytesN<48>) -> Result<BytesN<32>, Refusal> {
        let mut room = [0u8; MOST];
        let c = open(&cert, &mut room)?;
        let parent = signed(&env, &c, &by, &w)?;
        let (key, own) = c.authority().ok_or(Refusal::NotAnAuthority)?;
        let left = match parent.below {
            Some(0) => return Err(Refusal::NotAnAuthority),
            Some(n) => Some(n - 1),
            None => None,
        };
        let below = match (left, own.map(u32::from)) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        };
        // An authority never outlives the one that vouched for it.
        let (id, until) = keep(&env, key, c.until.min(parent.until), below);
        Learned { id: id.clone(), by, until }.publish(&env);
        Ok(id)
    }

    /// Until when an authority is good, if it is known. Its id is the SHA-256 of its key.
    pub fn authority(env: Env, id: BytesN<32>) -> Option<u64> {
        find(&env, &id).map(|a| a.until)
    }

    /// Whether `cert` is for the website `name`, and which key belongs to it. `w` is 1/s mod n of the signature. Finding
    /// it is dear and checking it is cheap, so the caller finds it.
    pub fn check(env: Env, name: String, cert: Bytes, by: BytesN<32>, w: BytesN<48>) -> Result<Site, Refusal> {
        stay(&env);
        let mut room = [0u8; MOST];
        let c = open(&cert, &mut room)?;
        signed(&env, &c, &by, &w)?;
        let mut letters = [0u8; LONGEST];
        let n = name.len() as usize;
        if n > LONGEST {
            return Err(Refusal::OtherSite);
        }
        name.copy_into_slice(&mut letters[..n]);
        let name = Some(&letters[..n]).filter(|n| is_web_address(n)).ok_or(Refusal::OtherSite)?;
        let key = c.site(name).ok_or(Refusal::OtherSite)?;
        let mut point = [4u8; 65];
        point[1..].copy_from_slice(key);
        Ok(Site { key: BytesN::from_array(&env, &point), from: c.from, until: c.until })
    }
}

fn open<'a>(cert: &Bytes, room: &'a mut [u8; MOST]) -> Result<Cert<'a>, Refusal> {
    let n = cert.len() as usize;
    if n > MOST {
        return Err(Refusal::Unreadable);
    }
    cert.copy_into_slice(&mut room[..n]);
    Cert::read(&room[..n]).ok_or(Refusal::Unreadable)
}

/// Checks the dates and the signature. Returns the authority that signed.
fn signed(env: &Env, c: &Cert, by: &BytesN<32>, w: &BytesN<48>) -> Result<Authority, Refusal> {
    let a = find(env, by).ok_or(Refusal::UnknownAuthority)?;
    let now = env.ledger().timestamp();
    if now < c.from || now > c.until || now > a.until {
        return Err(Refusal::OutOfDate);
    }
    let mut table = [0u8; p384::TABLE];
    a.table.copy_into_slice(&mut table);
    if !c.signed_by(&table, &w.to_array()) {
        return Err(Refusal::BadSignature);
    }
    env.storage().persistent().extend_ttl_with_limits(&Key::Authority(by.clone()), KEEP, DAY, 7 * DAY);
    Ok(a)
}

fn find(env: &Env, id: &BytesN<32>) -> Option<Authority> {
    env.storage().persistent().get(&Key::Authority(id.clone()))
}

/// Remembers an authority. A certificate that lasts longer takes the place of the one before, with all that it says. One
/// that ends sooner changes nothing.
fn keep(env: &Env, key: &[u8; 96], until: u64, below: Option<u32>) -> (BytesN<32>, u64) {
    let id: BytesN<32> = env.crypto().sha256(&Bytes::from_slice(env, key)).into();
    let next = match find(env, &id) {
        Some(a) if until > a.until => Authority { until, below, ..a },
        Some(a) => a,
        None => {
            let point = p384::on_curve(&p384::from_be(&key[..48]), &p384::from_be(&key[48..]))
                .unwrap_or_else(|| panic_with_error!(env, Refusal::Unreadable));
            let mut table = [0u8; p384::TABLE];
            p384::table(&point, &mut table);
            Authority { until, below, table: Bytes::from_slice(env, &table) }
        }
    };
    let slot = Key::Authority(id.clone());
    env.storage().persistent().set(&slot, &next);
    env.storage().persistent().extend_ttl(&slot, KEEP / 4, KEEP);
    (id, next.until)
}
