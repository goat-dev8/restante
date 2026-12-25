#!/usr/bin/env python3
"""Breaks the contracts on purpose, one rule at a time, and checks that the tests notice.

    python tools/mutants.py [part of a name]

Each line below takes one rule away. A test suite that stays green then does not guard that rule."""
import concurrent.futures as cf
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent.parent
C, B, K, I, W, D = "counter/src/lib.rs", "pobox/src/lib.rs", "clerk/src/lib.rs", "invoice/src/lib.rs", "webcert/src/lib.rs", "webcert/src/der.rs"
P, A, R = "webcert/src/p384.rs", "common/src/name.rs", "card/src/lib.rs"
O = "porter/src/lib.rs"
MUTANTS = [
    # (what is broken, file, before, after, which one of several)
    ("the porter asks nobody", O, "from.require_auth();", "", 0),
    ("the porter says that all are back", O, "matches!(it, Ok(Ok(())))", "it.is_ok() || true", 0),
    ("post asks nobody", C, "from.require_auth();", "", 0),
    ("post_all asks nobody", C, "from.require_auth();", "", 1),
    ("move_to asks nobody", C, "r.keeper.require_auth();", "", 1),
    ("release asks nobody", C, "r.keeper.require_auth();", "", 2),
    ("claim checks no signature", C, "env.crypto().secp256r1_verify(&paper.key, &env.crypto().sha256(&text), &low(&env, &sig));", "let _ = (&text, low(&env, &sig));", 0),
    ("message leaves out the network", C, "b.append(&env.ledger().network_id().into());", "", 0),
    ("message leaves out the contract", C, "b.append(&env.current_contract_address().to_xdr(&env));", "", 0),
    ("message leaves out the name", C, "b.append(&name.to_xdr(&env));", "let _ = &name;", 0),
    ("message leaves out the keeper", C, "b.append(&keeper.to_xdr(&env));", "let _ = &keeper;", 0),
    ("message leaves out the certificate", C, "b.append(&cert.into());", "let _ = &cert;", 0),
    ("an old certificate counts", C, "now > paper.from.saturating_add(FRESH) || ", "", 0),
    ("a long certificate counts", C, " || paper.until - paper.from > SHORT", "", 0),
    ("a certificate works twice", C, "paper.from <= r.paper", "paper.from < r.paper", 0),
    ("a used certificate is no matter", C, "paper.from <= r.paper", "false", 0),
    ("a website keeps itself", C, " || keeper == pobox(&env, &site)", "", 0),
    ("moved to itself", C, " || keeper == pobox(&env, &site)", "", 1),
    ("a new owner does not wait", C, "at: r.at.max(now + wait)", "at: now", 0),
    ("anybody takes a site at once", C, "r.keeper == keeper || r.proved == 0", "true", 0),
    ("a released site still waits", C, " || r.proved == 0", "", 0),
    ("proving twice starts the wait again", C, "Some(r) if r.next.as_ref() == Some(&keeper) => Record { paper: paper.from, ..r },", "", 0),
    ("first seen is forgotten", C, "Record { since: r.since, ..mine }", "mine", 0),
    ("settled too early", C, "if env.ledger().timestamp() < r.at {", "if false {", 0),
    ("settling counts as proving", C, "(r.asked, 0, 0)", "(env.ledger().timestamp(), 0, 0)", 0),
    ("anybody objects", C, "r.keeper.require_auth();", "", 0),
    ("objected for ever", C, "if r.at != r.asked + wait {", "if false {", 0),
    ("moved while contested", C, "if r.next.is_some() {", "if false {", 0),
    ("released twice", C, ".filter(|r| r.proved != 0)", "", 1),
    ("moved after release", C, ".filter(|r| r.proved != 0)", "", 0),
    ("a proof lasts for ever", C, "&& now <= self.proved.saturating_add(GOOD)", "", 0),
    ("contested and still resolved", C, "self.next.is_none() && ", "", 0),
    ("the account is given while contested", C, "if r.next.is_none() && r.proved != 0 {", "if r.proved != 0 {", 0),
    ("the account is given after release", C, "if r.next.is_none() && r.proved != 0 {", "if r.next.is_none() {", 0),
    ("nothing is posted", C, "if amount <= 0 {", "if amount < 0 {", 0),
    ("less than nothing is posted", C, "if amount <= 0 {", "if false {", 0),
    ("long notes", C, "if note.len() > NOTE {", "if false {", 0),
    ("a promise for ever", C, "if firm > env.ledger().timestamp().saturating_add(FIRM) {", "if false {", 0),
    ("a token that keeps a part", C, "if money.balance(&to) != before + amount {", "if false {", 0),
    ("any name goes", C, "if !is_web_address(b) {", "if false {", 0),
    ("large signatures are not turned", C, "if borrow == 0 && t[..] < g[32..] {", "if false {", 0),
    ("a wait without end", C, "if wait > LONGEST_WAIT {", "if false {", 0),
    ("months of rent on one letter", "common/src/lib.rs", "rent.extend_ttl_for_code_with_limits(me, AHEAD, STEP / 4, STEP);", "rent.extend_ttl_for_code(me, KEEP, KEEP);", 0),
    ("a website is paid for a week only", "common/src/lib.rs", "rent.extend_ttl_for_contract_instance_with_limits(me.clone(), KEEP, DAY, KEEP);", "", 0),
    ("every refusal looks the same", C, "Err(Ok(Refusal::UnknownAuthority)) => return Err(Error::NewAuthority),", "", 0),
    ("anybody gives the account away", B, "env.storage().instance().get::<_, Address>(&Key::Counter).unwrap().require_auth();", "", 0),
    ("anybody recalls a letter", B, "l.from.require_auth();", "", 0),
    ("a letter is recalled after the claim", B, "if l.round < count(&env, Key::Round) {", "if false {", 0),
    ("a firm letter is recalled", B, "if env.ledger().timestamp() < l.firm {", "if false {", 0),
    ("a keeper gives an allowance", B, "if contexts.iter().any(", "if false && contexts.iter().any(", 0),
    ("the last keeper takes open letters", B, "if now > last.until { held(", "if false { held(", 0),
    ("an old proof ends the letters", B, "if env.ledger().timestamp() <= until {", "if true {", 0),
    ("open letters are not counted", B, "own.set(&open, &(held(&env, &open) + amount));", "", 0),
    ("recalled letters stay counted", B, "&(held(&env, &open) - l.amount)", "&held(&env, &open)", 0),
    ("the last keeper signs for nothing", B, "last.account.require_auth();", "", 0),
    ("a second thief wins time", C, "at: r.at.max(now + wait)", "at: now + wait", 0),
    ("an objection comes too late", C, "if env.ledger().timestamp() >= r.at {", "if false {", 0),
    ("an invoice nobody can collect", I, "owner(&env, &site)?;\n", "\n", 0),
    ("a weaker certificate counts", K, "Some(a) if until > a.until => Authority { until, below, ..a },", "Some(a) => Authority { until: a.until.max(until), below, ..a },", 0),
    ("nobody hears of the roots", K, "Learned { id: id.clone(), by: id, until }.publish(&env);", "let _ = (id, until);", 0),
    ("the last keeper never leaves", B, "if now > last.until.saturating_add(GRACE) {", "if false {", 0),
    ("a fee comes out of the letters", B, "if open > 0 && money.balance(&me) < open {", "if false {", 0),
    ("a letter is recalled twice", B, "back: true", "back: false", 0),
    ("a recalled letter does not count as one", B, ".filter(|l: &Letter| !l.back)", "", 0),
    ("a letter takes the place of another", B, "if own.has(&slot) {", "if false {", 0),
    ("the number is the same for everybody", B, "let mut text = from.to_xdr(&env);", "let _ = &from; let mut text = soroban_sdk::Bytes::new(&env);", 0),
    ("the number forgets the mark", B, "text.extend_from_array(&mark.to_be_bytes());", "let _ = mark; text.push_back(0);", 0),
    ("the chain of letters is broken", B, "shared.set(&Key::Last, &n);", "", 0),
    ("the list never ends early", B, ".filter(|_| list.len() < most)", "", 0),
    ("letters are noted under a keeper", B, "if keeper(&env).is_ok() {", "if false {", 0),
    ("giving forgets to end the letters", B, "store.set(&Key::Round, &(count(&env, Key::Round) + 1));", "", 0),
    ("a lock that does not lock", B, "env.storage().instance().remove(&Key::Keeper);", "", 0),
    ("any delegate is fine", B, "if env.custom_account().get_delegated_signers() != vec![&env, to.clone()] {", "if false {", 0),
    ("the keeper is not asked", B, "env.custom_account().delegate_auth(&to);", "", 0),
    ("an old proof still opens", B, "if env.ledger().timestamp() > k.until {", "if false {", 0),
    ("an authority of any kind", K, "Some(0) => return Err(Refusal::NotAnAuthority),", "Some(0) => Some(0),", 0),
    ("limits do not add up", K, "(Some(a), Some(b)) => Some(a.min(b)),", "(Some(_), Some(b)) => Some(b),", 0),
    ("an authority outlives its parent", K, "c.until.min(parent.until)", "c.until", 0),
    ("a renewal is ignored", K, "Some(a) if until > a.until => Authority { until, below, ..a },", "", 0),
    ("a renewal can shorten", K, "Some(a) if until > a.until =>", "Some(a) if until > 0 =>", 0),
    ("not yet valid", K, "now < c.from || ", "", 0),
    ("not valid any more", K, "now > c.until || ", "", 0),
    ("the authority has ended", K, " || now > a.until", "", 0),
    ("no signature is checked", K, "if !c.signed_by(&table, &w.to_array()) {", "if false {", 0),
    ("the clerk takes any name", K, ".filter(|n| is_web_address(n))", "", 0),
    ("anybody registers an invoice", I, "owner(&env, &site)?.require_auth();", "owner(&env, &site)?;", 0),
    ("anybody withdraws an invoice", I, "owner(&env, &site)?.require_auth();", "owner(&env, &site)?;", 1),
    ("pay asks nobody", I, "from.require_auth();", "", 0),
    ("paid twice", I, "State::Paid(..) => Err(Error::Paid),", "State::Paid(..) => Ok(it),", 0),
    ("withdrawn and paid", I, "State::Withdrawn(_) => Err(Error::Withdrawn),", "State::Withdrawn(_) => Ok(it),", 0),
    ("registered twice", I, "if store.has(&key) {", "if false {", 0),
    ("a list without end", I, "if sites.len() >= SAME {", "if false {", 0),
    ("invoices over nothing", I, "if amount <= 0 {", "if false {", 0),
    ("a certificate of two algorithms", W, "if t.tag(0x30)? != ECDSA_SHA384 {", "if t.tag(0x30)?.is_empty() {", 0),
    ("an authority passes as a website", W, "if self.authority || !self.may_sign", "if !self.may_sign", 0),
    ("a key that may not sign", W, " || !self.may_sign || self.server", " || self.server", 0),
    ("a certificate for clients", W, " || self.server != Some(true)", "", 0),
    ("any kind of name", W, "tag == 0x82 && n == name", "n == name", 0),
    ("part of a name", W, "n == name", "n.ends_with(name)", 0),
    ("an unknown rule is skipped", W, "_ if critical => return None,", "", 0),
    ("a rule said twice", W, "seen & bit != 0 || ", "", 0),
    ("an authority without the right", W, "if !self.authority || !self.may_sign_certs", "if !self.authority", 0),
    ("a website as an authority", W, "if !self.authority || !self.may_sign_certs", "if !self.may_sign_certs", 0),
    ("an authority for e-mail", W, " || self.server == Some(false)", "", 0),
    ("yes in any spelling", D, "(self.tag(1)? == [0xff]).then_some(true)", "Some(self.tag(1)? != [0])", 0),
    ("negative numbers", D, "if v.first()? & 0x80 != 0 {", "if false {", 0),
    ("zeros in front", D, "if v.first()? & 0x80 == 0 {", "if false {", 0),
    ("31 February", D, "2 => 28 + leap as u64,", "2 => 31,", 0),
    ("no leap years", D, "2 => 28 + leap as u64,", "2 => 28,", 0),
    ("long lengths", D, ".filter(|n| *n > 127)?", "?", 0),
    ("r above the order", P, "!less(r, &N) || ", "", 0),
    ("s above the order", P, "!less(s, &N) || ", "", 0),
    # Without the check for r = 0 nothing changes that anybody could show: it would take a point of the curve whose x is
    # a multiple of the order, and nobody knows how to reach one. The rule stays because the standard has it.
    ("any hint", P, " || mul_n(s, w) != ONE", "", 0),
    ("r plus n is forgotten", P, "!carry && less(&rn, &P) && mul(&rn, &zz) == p.x", "{ let _ = (carry, rn, less(&rn, &P)); false }", 0),
    ("anybody uses the card", R, "env.crypto().ed25519_verify(&holder, &payload.into(), &sig);", "let _ = (&holder, &payload, &sig);", 0),
    ("the card pays in any token", R, "c.contract != token(env).address || ", "", 0),
    ("the card does anything", R, ' || c.fn_name != symbol_short!("transfer")', "", 0),
    ("the card pays without limit", R, "if amount > left {", "if false {", 0),
    ("the card forgets what it spent", R, "store.set(&Key::Spent(to.clone()), &now);", "let _ = &now;", 0),
    ("the card pays the unproved", R, "if rule.proved && ", "if false && ", 0),
    ("the card pays less than nothing", R, ".filter(|n| *n > 0)", "", 0),
    ("the period never ends", R, "if last.since == 0 || now >= last.since.saturating_add(rule.every) {", "if false {", 0),
    ("anybody allows a website", R, "owner(&env).require_auth();", "", 0),
    ("anybody forbids a website", R, "owner(&env).require_auth();", "", 1),
    ("anybody hands the card on", R, "owner(&env).require_auth();", "", 2),
    ("anybody takes the money", R, "owner.require_auth();", "", 0),
    ("a rule for nothing", R, "rule.limit <= 0 || ", "", 0),
    ("a rule for no time", R, " || rule.every == 0", "", 0),
    ("a card without end", R, "if all.len() >= MOST {", "if false {", 0),
    ("forbidden and still paid", R, "store.remove(&Key::Rule(to));", "let _ = to;", 0),
    ("numbers as names", A, " && !last.iter().all(|c| c.is_ascii_digit())", "", 0),
    ("one part is enough", A, "labels > 1", "labels > 0", 0),
    ("a hyphen at the edge", A, "|c| *c != b'-'", "|_| true", 0),
    ("long parts", A, "l.len() > 63 || ", "", 0),
]
SKIP = shutil.ignore_patterns("target", "test_snapshots")


def nth(text, part, n):
    at = -1
    for _ in range(n + 1):
        at = text.index(part, at + 1)
    return at


def run(worker, jobs):
    """One copy of the contracts, and one mutant after the other in it."""
    out = []
    for name, file, before, after, n in jobs:
        path = worker / file
        good = path.read_text(encoding="utf8")
        try:
            at = nth(good, before, n)
        except ValueError:
            out.append((name, "NOT FOUND"))
            continue
        path.write_text(good[:at] + after + good[at + len(before) :], encoding="utf8", newline="\n")
        r = subprocess.run(["cargo", "test", "--quiet"], cwd=worker, capture_output=True, text=True, errors="replace")
        text = r.stdout + r.stderr
        said = "missed" if r.returncode == 0 else "does not compile" if "could not compile" in text else "caught"
        path.write_text(good, encoding="utf8", newline="\n")
        out.append((name, said))
        print(f"{said:17} {name}", flush=True)
    return out


if __name__ == "__main__":
    want = [m for m in MUTANTS if all(a in m[0] for a in sys.argv[1:])]
    workers = min(4, len(want))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as room, cf.ThreadPoolExecutor(workers) as pool:
        homes = []
        for i in range(workers):
            home = pathlib.Path(room) / str(i)
            shutil.copytree(HERE, home, ignore=SKIP)
            homes.append(home)
        done = [x for part in pool.map(lambda i: run(homes[i], want[i::workers]), range(workers)) for x in part]
    bad = [(n, s) for n, s in done if s != "caught"]
    print(f"\n{len(done) - len(bad)} of {len(done)} caught")
    for n, s in bad:
        print(f"  {s}: {n}")
    sys.exit(bool(bad))
