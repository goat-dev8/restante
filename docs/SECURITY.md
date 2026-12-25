# What it relies on, and what it does not

Nobody outside this project has audited the contracts. They have no administrator, no pause and no upgrade, so a fault cannot be repaired, only replaced.

## Who is trusted with what

| | Can | Cannot |
|---|---|---|
| **Let's Encrypt** | give a certificate for a website to somebody who does not run it, and with it the website's account, after the wait | touch a letter that its sender has recalled, or move anything without a claim that everybody can see |
| **Whoever controls the website now** | claim its account | take it from a keeper in less than seven days, or in less than 28 if the keeper objects |
| **The keeper** | pay and sign as the website for 90 days after a proof | keep it for ever without a new proof |
| **The sender** | recall a letter until somebody claims the website | recall it after that, or before a date they promised |
| **This page** | show you something wrong | take anything: it holds no money and has no server. What a certificate signs is put together in your browser and names one account |
| **Us** | nothing | anything |

## Decisions that you should know about

- **An unclaimed website belongs to whoever controls it first.** Somebody who breaks into a site that nobody has claimed can collect what is there. A site that has claimed its account once is protected by the wait.
- **A certificate is taken for two hours** after it was made, once, and only with a signature by its own key. A copy of it, which anybody can download, is worth nothing.
- **Let's Encrypt only.** The clerk knows two of its roots by their keys, until 2040, and learns the authorities below them from certificates that anybody can show. If Let's Encrypt ended, nobody could claim any more. Senders could still recall what was not claimed, and keepers could pay until their proof ran out.
- **A plain transfer cannot be recalled.** It does not say who may do that. The page posts letters, which can.
- **Notes are public.** So are amounts and names.
- **It proves who runs a website, not who they are.** `example-payments.com` may be anybody.
- **Tokens decide for themselves.** The issuer of a dollar can freeze an account here like any other.
- **The first page of the web is not checked for you.** If you type a wrong address, the right owner of the wrong site gets the money. The page warns of names that look like a well-known one and of sites registered lately.

## How it was tested

- The P-384 check runs against the 504 vectors of Project Wycheproof and against random numbers from another library.
- Every byte of a real certificate is changed, one after the other. None passes.
- 1,500 random calls by three people on three websites: no money appears or disappears, and whatever can be recalled can be paid.
- `python contracts/tools/mutants.py` takes MUTANTS rules away, one at a time, and checks that a test notices each.
- The real certificates of 328 of the 2,000 best-known websites were shown to the live clerk. It accepted none with a wrong name and trapped on none.
- The page is tested in a browser on the live test network: the line is cut after the money has left, the page is closed on the way, two tabs share one wallet.

## Found something?

Open an issue without the details and ask for a private way to send them.
