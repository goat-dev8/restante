//! What the contracts say to each other, written down once.
#![no_std]
use soroban_sdk::{contractclient, contracterror, contracttype, Address, Bytes, BytesN, Env, String};

pub mod name;

/// Ledgers in a day.
pub const DAY: u32 = 17_280;

/// How long stored things are kept alive, and how much of the code's rent one call may pay for.
///
/// Storage on Stellar is rented by the byte. What a website has here is small, and four months of it cost less than a
/// tenth of an XLM. The code of the contracts is large and shared by everybody. If one unlucky visitor had to pay for
/// months of it, sending five dollars could cost twenty. So as long as the code has two months left nobody pays for it,
/// and below that a call adds at most a day.
///
/// Somebody has to run `site/tools/keep.mjs` every month all the same. If the code runs out because hardly anybody calls,
/// the network puts it away, nothing is lost, and the next caller has to pay for four months of it at once.
pub const KEEP: u32 = 120 * DAY;
pub const AHEAD: u32 = 60 * DAY;
pub const STEP: u32 = DAY;

/// Keeps the storage of the contract that runs for months, and adds a little time to its code when that runs low.
pub fn stay(env: &Env) {
    let (me, rent) = (env.current_contract_address(), env.deployer());
    rent.extend_ttl_for_contract_instance_with_limits(me.clone(), KEEP, DAY, KEEP);
    rent.extend_ttl_for_code_with_limits(me, AHEAD, STEP / 4, STEP);
}

/// A certificate for one web address, after the clerk has checked it.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Site {
    /// The site's P-256 key.
    pub key: BytesN<65>,
    /// When the certificate starts and ends, in seconds since 1970.
    pub from: u64,
    pub until: u64,
}

/// Why the clerk refuses a certificate.
#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Refusal {
    /// This is not a certificate of the kind that can be checked here.
    Unreadable = 1,
    /// The authority that should have signed it is not known here yet. Anybody can teach it with `learn`.
    UnknownAuthority = 2,
    /// The authority did not sign this.
    BadSignature = 3,
    /// It is not valid yet, or not any more.
    OutOfDate = 4,
    /// It belongs to a website, or to an authority that may not vouch for this.
    NotAnAuthority = 5,
    /// It is not for this web address.
    OtherSite = 6,
}

/// Checks certificates.
#[contractclient(name = "ClerkClient")]
pub trait Clerk {
    /// Whether `cert` is for the website `name`. `by` is the id of the authority that signed it, and `w` helps to check
    /// the signature.
    fn check(env: Env, name: String, cert: Bytes, by: BytesN<32>, w: BytesN<48>) -> Result<Site, Refusal>;
}

/// Knows who runs which website.
#[contractclient(name = "CounterClient")]
pub trait Counter {
    fn resolve(env: Env, name: String) -> Option<Address>;
    fn address(env: Env, name: String) -> Address;
}

/// The account of one website. Only the counter can call these three.
#[contractclient(name = "PoboxClient")]
pub trait Pobox {
    /// Gives the account to somebody until a certain time. If that is not over yet, everything in it is theirs now.
    fn give(env: Env, keeper: Address, until: u64);
    /// Nobody can use the account until it is given again.
    fn lock(env: Env);
    /// Remembers who sent money while nobody kept the account, so that they can recall it.
    /// `mark` makes the number of the letter, together with the sender.
    fn note(env: Env, from: Address, token: Address, amount: i128, note: String, firm: u64, mark: u64) -> Option<u64>;
}
