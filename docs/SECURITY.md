# What it relies on, and what it does not

Nobody outside this project has audited the contracts. They have no administrator, no pause and no upgrade, so a fault cannot be repaired, only replaced.

## Who is trusted with what

|                                                          | Can                                                                                                                 | Cannot                                                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Let's Encrypt**                                        | give a certificate for a website to somebody who does not run it, and with it the website's account, after the wait | touch a letter that its sender has recalled, or move anything without a claim that everybody can see                                     |
| **Whoever controls the website now**                     | claim its account                                                                                                   | take it from a keeper in less than seven days, or in less than 28 if the keeper objects                                                  |
| **The keeper**                                           | pay and sign as the website for 90 days after a proof. For another 90 days, take out what is there                  | give anybody an allowance, or touch a letter that its sender can still recall                                                            |
| **The sender**                                           | recall a letter until somebody claims the website                                                                   | recall it after that, or before a date they promised                                                                                     |
| **This page**                                            | show you something wrong                                                                                            | take anything: it holds no money and has no server. What a certificate signs is put together in your browser and names one account       |
| **The server that the page asks** (a public Stellar RPC) | be silent, or show you wrong balances and names                                                                     | get a signature for something you did not ask for: the page reads every approval before it is signed, and works out all addresses itself |
| **Us**                                                   | nothing                                                                                                             | anything                                                                                                                                 |

## Decisions that you should know about

- **An unclaimed website belongs to whoever controls it first.** Somebody who breaks into a site that nobody has claimed can collect what is there. A site that has claimed its account once is protected by the wait.
- **A certificate is taken for two hours** after it was made, once, and only with a signature by its own key. A copy of it, which anybody can download, is worth nothing.
- **Let's Encrypt only, and only this kind of signature.** The clerk knows two of its roots by their keys, until 2040, and learns the authorities below them from certificates that anybody can show. One day certificates will be signed in another way, because of quantum computers. Then no new proof is possible with these contracts. Nothing is locked in by that: senders recall what nobody has claimed, and the last keeper of a website has 90 days more to take out what is theirs. What would stay are plain transfers to a website that nobody keeps. New contracts could learn the new way, but every website would have another address with them.
- **No allowances.** A token keeps an allowance by itself, so a former owner could use one against the next. The account of a website refuses to give any. Apps that need one do not work with it.
- **A website is worth what is in its account.** Whoever holds a website for seven days, or 28 after an objection, gets the account with everything in it. Move money out that does not have to be there, and let `npm run watch` tell you when somebody else shows papers.
- **A card's limit is for a period that begins with a payment.** Around the end of one, up to twice the limit can go in a short time.
- **Only a letter is safe while nobody keeps a website.** A plain transfer from another app does not say who may recall it. For 90 days after a proof has run out it goes to the last keeper, who may have sold the site, and after that to whoever proves it next. The page posts letters. A card pays with plain transfers, so it asks for a proof unless its owner says otherwise.
- **A name on GitHub can change hands.** If a package names no website, the page takes that of the account where its code is. Packages go on naming accounts that were renamed or given up, and somebody else can take such a name. So GitHub is asked whose the code is today, and the thanks go there. When it does not answer, the line is left out until the sender says otherwise. A letter to an account that later changes hands can be collected by the new one, and until then its sender can take it back.
- **The porter brings back many letters with one signature.** It holds no money. It takes web addresses and works out the accounts by itself, so nobody can send it to a contract that only looks like one. Each account still asks for the approval of the sender and pays only the sender.
- **Notes are public.** So are amounts and names.
- **It proves who runs a website, not who they are.** `example-payments.com` may be anybody.
- **Tokens decide for themselves.** The issuer of a dollar can freeze an account here like any other.
- **A wrong address is a right address of somebody else.** If you type a wrong address, the right owner of the wrong site gets the money. The page warns of names that look like a well-known one and of sites registered lately.

## How it was tested

- Reviews by AI agents that had no part in writing it, which is not an audit. The second one found a way for a former owner to take money with an allowance, and a way to make letters final without a proof. Both are closed, and each has a test.
- The P-384 check runs against the 504 vectors of Project Wycheproof and against random numbers from another library.
- Every byte of a real certificate is changed, one after the other. None passes.
- 1,500 random calls by three people on three websites: no money appears or disappears, and whatever can be recalled can be paid.
- `python contracts/tools/mutants.py` takes 134 rules away, one at a time, and checks that a test notices each.
- The real certificates of the 328 best-known websites that use Let's Encrypt were shown to the live clerk. It read the 139 of the kind it knows, each for its own names and none for another. It refused the rest, which have other kinds of keys, except one that it was never shown because the network was busy. The list is in [survey.csv](survey.csv).
- The page is tested in a browser on the live test network: the line is cut after the money has left, the page is closed on the way, two tabs share one wallet.

## Found something?

Open an issue without the details and ask for a private way to send them.
