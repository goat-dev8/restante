//! Who runs which website, and post for all of them.
//!
//! Every web address has a Stellar account of its own, the `pobox`. `address` works out where it is from the name alone.
//! `post` puts money there with a note, and the sender can recall it until somebody claims the website. To claim it, the
//! one who runs the website shows a fresh certificate for the address, which the `clerk` contract checks, and signs with
//! the key inside it. This contract then hands them the account, and with it everything in it.
//!
//! No account has special powers here. The rules cannot be changed after the contract is deployed.
#![no_std]
use common::{name::is_web_address, name::LONGEST, stay, ClerkClient, PoboxClient, Refusal, DAY, KEEP};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token::TokenClient,
    xdr::ToXdr, Address, Bytes, BytesN, ContractExecutable, Env, String, Vec,
};

#[cfg(test)]
mod test;

const HOUR: u64 = 3600;

/// How old a certificate may be when it makes a claim. Let's Encrypt dates its certificates one hour back.
const FRESH: u64 = 2 * HOUR;

/// Longest life of a certificate that counts. The kinds that live up to 45 days are given only to someone who showed
/// control of the address in the last hours. For the older 90-day kind that may have been a month ago, by somebody who
/// has sold the address since.
const SHORT: u64 = 46 * 24 * HOUR;

/// How long a proof lasts. Web addresses are sold and forgotten, so an owner proves it again every quarter. Money that
/// comes in after that waits in the account of the website, and can be recalled, until somebody proves it.
const GOOD: u64 = 90 * 24 * HOUR;

/// How long a sender can promise not to recall a letter.
const FIRM: u64 = 365 * 24 * HOUR;

/// Longest wait that makes sense when a website changes hands.
/// After an objection it is four times as long, and the new owner's proof must still be good then.
const LONGEST_WAIT: u64 = 21 * 24 * HOUR;

const NOTE: u32 = 80;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Not a web address in small letters, such as `example.com`.
    BadName = 1,
    /// The amount must be more than zero.
    BadAmount = 2,
    /// The note is too long.
    LongNote = 3,
    /// The clerk refused the certificate: it cannot be read, or its signature is wrong.
    BadCertificate = 4,
    /// The certificate is for another web address.
    OtherSite = 5,
    /// The certificate is too old, or of the kind that lives too long. It takes one made just now.
    Stale = 6,
    /// Nobody has claimed this address yet, or the last proof is too old.
    Unclaimed = 7,
    /// The owner is changing. Everything waits until that is settled.
    Moving = 8,
    /// Nobody has asked for a change of owner.
    Nothing = 9,
    /// The waiting time is not over.
    TooEarly = 10,
    /// A sender can promise at most a year.
    TooLong = 11,
    /// The authority that signed the certificate is new here. Teach it to the clerk first.
    NewAuthority = 12,
    /// A certificate as new as this one, or newer, has been shown for this address already.
    Used = 13,
    /// This token does not arrive in full, or does not arrive at all.
    BadToken = 14,
    /// The website cannot be kept by its own account, or by this contract.
    BadKeeper = 15,
    /// The keeper has objected to this change before.
    Objected = 16,
    /// The waiting time is over. Only new papers help the keeper now.
    Late = 17,
}

/// What is known about one web address, once somebody has claimed it.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Record {
    pub name: String,
    /// Who runs the website, and answers for its account.
    pub keeper: Address,
    /// When it was first claimed, in seconds since 1970.
    pub since: u64,
    /// When the keeper last proved the address. Zero after the keeper gave it back.
    pub proved: u64,
    /// When the last certificate shown for this address was made. The next one has to be newer, so each works once.
    pub paper: u64,
    /// Somebody else has proved the address at `asked`, and takes over at `at` unless the keeper proves it again.
    pub next: Option<Address>,
    pub asked: u64,
    pub at: u64,
}

impl Record {
    /// Whether it is certain who runs the website: nobody contests it, and the proof is not too old.
    fn settled(&self, now: u64) -> bool {
        self.next.is_none() && now <= self.proved.saturating_add(GOOD)
    }
}

/// One letter of a list.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    pub name: String,
    pub amount: i128,
    /// A few words for the owner. Public.
    pub note: String,
    /// Until when the sender promises not to recall it, in seconds since 1970. Zero is no promise.
    pub firm: u64,
    /// Any number that this sender has not used for this website before. The number of the letter is made from it, so the
    /// sender knows that number before the letter is posted.
    pub mark: u64,
}

#[contracttype]
enum Key {
    Clerk,
    /// The code of an account of a website.
    Pobox,
    /// How long a change of owner waits, in seconds.
    Wait,
    Record(BytesN<32>),
}

/// Money came in for a website. Without a number it belongs to the owner already. With one the sender can recall it.
#[contractevent]
pub struct Posted {
    #[topic]
    pub site: BytesN<32>,
    #[topic]
    pub from: Address,
    pub name: String,
    pub number: Option<u64>,
    pub token: Address,
    pub amount: i128,
    pub note: String,
    pub firm: u64,
}

/// Somebody proved a website and keeps its account now.
#[contractevent]
pub struct Claimed {
    #[topic]
    pub site: BytesN<32>,
    #[topic]
    pub keeper: Address,
    pub name: String,
}

/// Somebody else proved the website, or the keeper objected to that. The keeper has until `at` to prove it again.
#[contractevent]
pub struct Contested {
    #[topic]
    pub site: BytesN<32>,
    #[topic]
    pub keeper: Address,
    pub name: String,
    pub next: Address,
    pub at: u64,
}

/// The website has another keeper, because the old one handed it on or did not object in time.
#[contractevent]
pub struct Moved {
    #[topic]
    pub site: BytesN<32>,
    #[topic]
    pub keeper: Address,
    pub name: String,
}

/// The keeper gave the website back.
#[contractevent]
pub struct Released {
    #[topic]
    pub site: BytesN<32>,
    #[topic]
    pub keeper: Address,
    pub name: String,
}

#[contract]
pub struct Counter;

#[contractimpl]
impl Counter {
    /// `clerk` checks certificates, `pobox` is the code of a website's account, and `wait` is how many seconds an owner
    /// has to answer when somebody else proves the website.
    pub fn __constructor(env: Env, clerk: Address, pobox: BytesN<32>, wait: u64) {
        if wait > LONGEST_WAIT {
            panic_with_error!(&env, Error::TooLong);
        }
        let store = env.storage().instance();
        store.set(&Key::Clerk, &clerk);
        store.set(&Key::Pobox, &pobox);
        store.set(&Key::Wait, &wait);
    }

    /// The account of a website, whether anybody has claimed it or not. It can be paid like any other.
    pub fn address(env: Env, name: String) -> Result<Address, Error> {
        Ok(pobox(&env, &site(&env, &name)?))
    }

    /// Puts money into the account of a website. Returns the number of the letter, by which `from` can recall it, or
    /// nothing if the website has a keeper and the money is theirs already.
    pub fn post(env: Env, from: Address, token: Address, item: Item) -> Result<Option<u64>, Error> {
        from.require_auth();
        stay(&env);
        put(&env, &from, &token, item)
    }

    /// The same for a list, with one signature. It is posted whole or not at all.
    pub fn post_all(env: Env, from: Address, token: Address, list: Vec<Item>) -> Result<Vec<Option<u64>>, Error> {
        from.require_auth();
        stay(&env);
        let mut done = Vec::new(&env);
        for item in list {
            done.push_back(put(&env, &from, &token, item)?);
        }
        Ok(done)
    }

    /// Claims a website for `keeper`.
    ///
    /// `sig` is a signature over `message` by the key in the certificate. The first claim counts at once. If the website
    /// has another keeper, that one gets time to prove it again. Anybody may send a claim: it only ever helps the one it
    /// names.
    pub fn claim(
        env: Env,
        name: String,
        cert: Bytes,
        by: BytesN<32>,
        w: BytesN<48>,
        keeper: Address,
        sig: BytesN<64>,
    ) -> Result<Record, Error> {
        let site = site(&env, &name)?;
        let store = env.storage().instance();
        let clerk = ClerkClient::new(&env, &store.get(&Key::Clerk).unwrap());
        let paper = match clerk.try_check(&name, &cert, &by, &w) {
            Ok(Ok(paper)) => paper,
            Err(Ok(Refusal::OtherSite)) => return Err(Error::OtherSite),
            Err(Ok(Refusal::OutOfDate)) => return Err(Error::Stale),
            Err(Ok(Refusal::UnknownAuthority)) => return Err(Error::NewAuthority),
            _ => return Err(Error::BadCertificate),
        };
        let now = env.ledger().timestamp();
        if now > paper.from.saturating_add(FRESH) || paper.until - paper.from > SHORT {
            return Err(Error::Stale);
        }
        let known = record(&env, &site);
        if known.as_ref().is_some_and(|r| paper.from <= r.paper) {
            return Err(Error::Used);
        }
        if keeper == env.current_contract_address() || keeper == pobox(&env, &site) {
            return Err(Error::BadKeeper);
        }
        let text = Self::message(env.clone(), name.clone(), keeper.clone(), env.crypto().sha256(&cert).into());
        env.crypto().secp256r1_verify(&paper.key, &env.crypto().sha256(&text), &low(&env, &sig));

        let mine = Record {
            name,
            keeper: keeper.clone(),
            since: now,
            proved: now,
            paper: paper.from,
            next: None,
            asked: 0,
            at: 0,
        };
        let next = match known {
            None => mine,
            // The same keeper once more, or the last one gave it back and nobody is left to ask.
            Some(r) if r.keeper == keeper || r.proved == 0 => Record { since: r.since, ..mine },
            // Proving it twice does not make anybody wait longer.
            Some(r) if r.next.as_ref() == Some(&keeper) => Record { paper: paper.from, ..r },
            Some(r) => {
                let wait: u64 = store.get(&Key::Wait).unwrap();
                // A date that was given to the keeper never comes earlier, whoever else asks.
                Record { paper: paper.from, next: Some(keeper), asked: now, at: r.at.max(now + wait), ..r }
            }
        };
        save(&env, &site, &next);
        let Record { name, keeper, next: other, at, .. } = next.clone();
        match other {
            None => Claimed { site, keeper, name }.publish(&env),
            Some(next) => Contested { site, keeper, name, next, at }.publish(&env),
        }
        Ok(next)
    }

    /// The text that the certificate's key signs to make `keeper` the keeper of `name`. `cert` is the SHA-256 of the
    /// certificate. Work it out yourself and only compare: whoever tells you this text could name another keeper.
    pub fn message(env: Env, name: String, keeper: Address, cert: BytesN<32>) -> Bytes {
        let mut b = Bytes::from_slice(&env, b"restante claim v2\n");
        b.append(&env.ledger().network_id().into());
        b.append(&env.current_contract_address().to_xdr(&env));
        b.append(&name.to_xdr(&env));
        b.append(&keeper.to_xdr(&env));
        b.append(&cert.into());
        b
    }

    /// Within the waiting time, the keeper says that the new papers are not theirs, for example because somebody broke into the website. This makes
    /// the waiting time four times as long, which should be enough to get the website back. It works once for a change,
    /// so a former owner cannot keep a website for ever.
    pub fn object(env: Env, name: String) -> Result<u64, Error> {
        let site = site(&env, &name)?;
        let mut r = record(&env, &site).ok_or(Error::Unclaimed)?;
        r.keeper.require_auth();
        let wait: u64 = env.storage().instance().get(&Key::Wait).unwrap();
        let next = r.next.clone().ok_or(Error::Nothing)?;
        if env.ledger().timestamp() >= r.at {
            return Err(Error::Late);
        }
        if r.at != r.asked + wait {
            return Err(Error::Objected);
        }
        r.at = r.asked + 4 * wait;
        save(&env, &site, &r);
        Contested { site, keeper: r.keeper, name, next, at: r.at }.publish(&env);
        Ok(r.at)
    }

    /// Finishes a change of owner after its waiting time. Anyone may call this.
    pub fn settle(env: Env, name: String) -> Result<(), Error> {
        let site = site(&env, &name)?;
        let mut r = record(&env, &site).ok_or(Error::Unclaimed)?;
        let keeper = r.next.take().ok_or(Error::Nothing)?;
        if env.ledger().timestamp() < r.at {
            return Err(Error::TooEarly);
        }
        (r.proved, r.asked, r.at) = (r.asked, 0, 0);
        r.keeper = keeper.clone();
        save(&env, &site, &r);
        Moved { site, keeper, name }.publish(&env);
        Ok(())
    }

    /// The keeper hands the website and its account to another account.
    pub fn move_to(env: Env, name: String, keeper: Address) -> Result<(), Error> {
        let site = site(&env, &name)?;
        let mut r = record(&env, &site).filter(|r| r.proved != 0).ok_or(Error::Unclaimed)?;
        r.keeper.require_auth();
        if r.next.is_some() {
            return Err(Error::Moving);
        }
        if keeper == env.current_contract_address() || keeper == pobox(&env, &site) {
            return Err(Error::BadKeeper);
        }
        r.keeper = keeper.clone();
        save(&env, &site, &r);
        Moved { site, keeper, name }.publish(&env);
        Ok(())
    }

    /// The keeper gives the website back. New money can be recalled again, and its account is locked until the next claim.
    pub fn release(env: Env, name: String) -> Result<(), Error> {
        let site = site(&env, &name)?;
        let mut r = record(&env, &site).filter(|r| r.proved != 0).ok_or(Error::Unclaimed)?;
        r.keeper.require_auth();
        // The record stays, so that an old certificate never works again.
        (r.proved, r.next, r.asked, r.at) = (0, None, 0, 0);
        save(&env, &site, &r);
        Released { site, keeper: r.keeper, name }.publish(&env);
        Ok(())
    }

    /// Who runs a website, if that is certain today: they proved it lately, and nobody contests it.
    pub fn resolve(env: Env, name: String) -> Option<Address> {
        record(&env, &site(&env, &name).ok()?).filter(|r| r.settled(env.ledger().timestamp())).map(|r| r.keeper)
    }

    /// Everything known about a website that was claimed at least once.
    pub fn record(env: Env, name: String) -> Option<Record> {
        record(&env, &site(&env, &name).ok()?)
    }
}

fn put(env: &Env, from: &Address, token: &Address, item: Item) -> Result<Option<u64>, Error> {
    let Item { name, amount, note, firm, mark } = item;
    let site = site(env, &name)?;
    if amount <= 0 {
        return Err(Error::BadAmount);
    }
    if note.len() > NOTE {
        return Err(Error::LongNote);
    }
    if firm > env.ledger().timestamp().saturating_add(FIRM) {
        return Err(Error::TooLong);
    }
    let to = build(env, &site, &name);
    let money = TokenClient::new(env, token);
    let before = money.balance(&to);
    money.transfer(from, &to, &amount);
    // What is written down is what came in. A token that keeps a part, or only says that it moved, is not post.
    if money.balance(&to) != before + amount {
        return Err(Error::BadToken);
    }
    let number = PoboxClient::new(env, &to).note(from, token, &amount, &note, &firm, &mark);
    Posted { site, from: from.clone(), name, number, token: token.clone(), amount, note, firm }.publish(env);
    Ok(number)
}

/// Where the account of a website is, or will be.
fn pobox(env: &Env, site: &BytesN<32>) -> Address {
    env.deployer().with_current_contract(site.clone()).deployed_address()
}

/// Puts the account of a website in its place, if it is not there yet.
fn build(env: &Env, site: &BytesN<32>, name: &String) -> Address {
    let at = pobox(env, site);
    if !at.exists() {
        let code: BytesN<32> = env.storage().instance().get(&Key::Pobox).unwrap();
        let args = (env.current_contract_address(), name.clone());
        env.deployer().with_current_contract(site.clone()).deploy_contract(ContractExecutable::Wasm(code), args);
    }
    at
}

fn record(env: &Env, site: &BytesN<32>) -> Option<Record> {
    env.storage().persistent().get(&Key::Record(site.clone()))
}

/// Writes down who runs a website, and gives them its account. While that is in doubt the account is locked.
fn save(env: &Env, site: &BytesN<32>, r: &Record) {
    let slot = Key::Record(site.clone());
    env.storage().persistent().set(&slot, r);
    env.storage().persistent().extend_ttl_with_limits(&slot, KEEP, DAY, KEEP);
    stay(env);
    let account = PoboxClient::new(env, &build(env, site, &r.name));
    if r.next.is_none() && r.proved != 0 {
        account.give(&r.keeper, &r.proved.saturating_add(GOOD));
    } else {
        account.lock();
    }
}

/// Checks a web address and gives it an id of fixed size. One address has one spelling, so it is one site.
fn site(env: &Env, name: &String) -> Result<BytesN<32>, Error> {
    let n = name.len() as usize;
    if n > LONGEST {
        return Err(Error::BadName);
    }
    let mut room = [0u8; LONGEST];
    let b = &mut room[..n];
    name.copy_into_slice(b);
    if !is_web_address(b) {
        return Err(Error::BadName);
    }
    Ok(env.crypto().sha256(&Bytes::from_slice(env, b)).into())
}

/// The network takes only the smaller of the two valid forms of a P-256 signature. Browsers give either.
fn low(env: &Env, sig: &BytesN<64>) -> BytesN<64> {
    /// The order of the curve.
    const N: [u8; 32] = [
        0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xbc, 0xe6, 0xfa, 0xad,
        0xa7, 0x17, 0x9e, 0x84, 0xf3, 0xb9, 0xca, 0xc2, 0xfc, 0x63, 0x25, 0x51,
    ];
    let mut g = sig.to_array();
    let mut t = [0u8; 32];
    let mut borrow = 0i32;
    for i in (0..32).rev() {
        let d = N[i] as i32 - g[32 + i] as i32 - borrow;
        borrow = (d < 0) as i32;
        t[i] = d as u8;
    }
    if borrow == 0 && t[..] < g[32..] {
        g[32..].copy_from_slice(&t);
    }
    BytesN::from_array(env, &g)
}
