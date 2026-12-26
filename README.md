# Restante

A post office for money. You address the letter to a website.

Write `github.com/somebody` on an envelope, put five dollars in and post it. That person does not know you, has no wallet and never signed up for anything. The five dollars lie in a Stellar account that belongs to their web address. Whoever runs the site can open it with the certificate behind its own padlock, and a contract reads that certificate without asking anybody. If nobody comes, you take your letter back.

It is open now: **[post a letter](https://restante-post.vercel.app)**, or stand on both sides of the counter for a minute in the **[practice office](https://restante-post.vercel.app/practice/)**. You need no wallet for either. The dollars are test dollars on Stellar's test network, so nothing here costs anything, and nothing here is worth anything.

Or sit back for two and a half minutes: **[the film](https://youtu.be/YaVM7_sTuLQ)** follows one letter from the envelope to the owner's hands.

![The way of one letter to mr-ben-dev.github.io on 25 December 2026. 20:03 posted. 20:05 file on the site. 20:06 certificate accepted. 21:09 two dollars from another website.](docs/letters/journey.webp)

Only a few minutes? Read [what happened to that letter](#one-letter-minute-by-minute), [who would use this](#whom-would-you-write-to), [how to rob it](#how-to-rob-this-post-office) and [how to check all of it](#do-not-take-this-pages-word-for-it). The part that is new is [a contract that reads a web certificate](contracts/webcert).

## One letter, minute by minute

This is a real letter from Christmas Day. The times are UTC, and every one of them leads to the place where you can look it up.

### 20:03, five dollars leave for an address that has no page

[`d2a8ef0f`](https://stellar.expert/explorer/testnet/tx/d2a8ef0f8c86143fa75db26f66f226452fe2e69ddabc24198454e6d14726c21e) puts $5 into the account of `mr-ben-dev.github.io`. There is no such page yet.

That works because the account's address follows from the name alone. Anybody can work it out for any website, today, and money can arrive before the owner has heard of it. The sender adds a line of thanks and can call the letter back for as long as nobody has opened it.

![Somebody writes github.com/paper-fonts on an envelope, posts five test dollars, and the postmark lands on the stamp.](docs/letters/posting.gif)

*Another letter of the same evening, to `github.com/paper-fonts`, a little faster than it was. [Its transaction](https://stellar.expert/explorer/testnet/tx/58e8a815ac4c944c4df9927446ec44949ca129d864f05aa0a324a5d1040ddb4e).*

### 20:05:16, one file

<img align="right" width="196" src="docs/letters/what-the-owner-opens.webp" alt="The page of a letter on a phone: five dollars for whoever runs octocat.github.io.">

[Mr-Ben-dev](https://github.com/Mr-Ben-dev) opens the link to the letter, makes the page and [commits one file](https://github.com/Mr-Ben-dev/Mr-Ben-dev.github.io/commits). GitHub opens with the file filled in, so there is nothing to type.

The file is an answer to Let's Encrypt, the office that hands out the certificates behind most padlocks. The browser has asked it for a certificate for this one site. Let's Encrypt has said: *if you run it, put this there.* It looks, finds the file, and hands the certificate to the browser.

Restante has no server in this. There is no password to choose, no form, and nobody in the middle who could say yes to the wrong person.

<br clear="right">

### 20:06:14, a contract reads the certificate

58 seconds after the commit, [`4ed38c2b`](https://stellar.expert/explorer/testnet/tx/4ed38c2be2854c5f3c35e22cae17fe3074f741f1bca38d566b4375289b0abb34) carries the certificate to a contract on Stellar. In that one transaction the contract

1. checks the signature of Let's Encrypt, up to a root that it has known since its first day,
2. reads the name of the website out of the certificate,
3. sees that it was made less than two hours ago and that nobody has shown it before,
4. checks that the certificate's own key has signed for exactly this Stellar account,
5. and hands the website's account to its new keeper.

![Five dollars is yours. mr-ben-dev.github.io has an account of its own on Stellar. Beside it lies the certificate, stamped Accepted.](docs/letters/accepted.webp)

*Mr-Ben-dev's own screenshot.*

### 21:09, a website pays a website

`paper-fonts.github.io` has collected its letter too. It now [sends $2 to `mr-ben-dev.github.io`](https://stellar.expert/explorer/testnet/tx/5d731851e170320b38fbf51b411f132dd77f79a7aa5c2e2a7f59903a3f895ff9). It needs no Stellar address for that, only the name.

<details>
<summary>The other letters of that day, with every transaction</summary>

`goat-dev8.github.io` and `paper-fonts.github.io` are pages of ours, made to try it.

- **04:38** We [post $5 to goat-dev8.github.io](https://stellar.expert/explorer/testnet/tx/ef934de12e2a39d838337996152bd282e5778496866898540fe951781d5bd84c), from a wallet that is not its owner's.
- **04:39** It [shows its certificate](https://stellar.expert/explorer/testnet/tx/81b2c8db435a1ebc7e3a00153ccdc1c08b6d5e6ed56bdbc579ad2898ec79b370) and gets its account.
- **04:40** It [registers an invoice for $2](https://stellar.expert/explorer/testnet/tx/d0efa91a3b5358694177dcb47fcfeb74da24884390c588627b84f84da1b0a011). We [pay that invoice](https://stellar.expert/explorer/testnet/tx/1b82b8e6832254b5570dc4764134a927d31767165e8ffc8c8655c2d28dc88f6c) as a customer would, and [post $3 more](https://stellar.expert/explorer/testnet/tx/41340a41d8feb0a98a09336b290fdc6a7e988bd0ed231f9344a7f0c39a6c6e9e), which is the owner's at once.
- **18:13** It [pays $1 out](https://stellar.expert/explorer/testnet/tx/8441ad75eeb323aafeb4708496425b5d7ec706b4a5299e1c61e33319eaf3b1e4) to its owner's wallet.
- **20:22** The owner of goat-dev8.github.io [gives the account back](https://stellar.expert/explorer/testnet/tx/d39c0980255465c63aacca1b18a0ac87da3c73d0f485c440da0b2671fb6be3fa). A letter of $5 waits for it until the next day, 26 December. At **11:01** the contract [accepts a new certificate](https://stellar.expert/explorer/testnet/tx/b6bead65b16c44696b040afe240cdc9d483d39e410336ad63a3056b27c1efb6f), and the account is theirs again.
- **21:07:47** The owner of paper-fonts.github.io [commits the file](https://github.com/paper-fonts/paper-fonts.github.io/commits), and at **21:08:49** the contract [accepts the certificate](https://stellar.expert/explorer/testnet/tx/14b1282676435b0b80e6644e9d578044c6d4a7aff2b17badb05bedf58522e327).

</details>

## Whom would you write to?

Think of the last thing you used that somebody gave away: a font, a package, a page that explained something at two in the morning. You know its web address. You know nothing else, and so its maker has never had a cent or a word from you.

The post had an answer to this. You wrote a name and two words, *poste restante*, and the office kept the letter until somebody came with their papers. You needed no address of theirs, and they did not have to know you. That is where the name comes from.

Today most of the web has papers. Of the 2,000 best-known websites, nine in ten allow Let's Encrypt to make a certificate for them, and that is all an owner needs to collect. [The survey](docs/survey.csv) has them one by one.

If you owe thanks to many at once, hand over a [`package.json`](https://restante-post.vercel.app/many). It finds the people behind the packages, follows code that has moved house, and shares a sum between them. One signature posts up to twenty letters, and one link shows them all, for a README or a release note:

![Ten dollars are waiting for the people behind these pages: one line for each page, what it is for, and a link that says it is mine.](docs/letters/one-link.webp)

## How to rob this post office

Please try. The first three have [a button each](https://restante-post.vercel.app/#cheat), with real certificates and the live contract. We have also sent them as transactions, so that the network keeps the refusals.

**Bring the certificate of another website.** It is real, only not for this name. [Refused](https://stellar.expert/explorer/testnet/tx/76874960d7385f6056af0d5b7ed060c52aaaf455430370a2d32a5f299ea6b775).

**Bring a copy of the right one.** Certificates are public, and anybody can download them. That is why one counts for two hours only, once, and with a signature by its own key. [Refused](https://stellar.expert/explorer/testnet/tx/3144b7fc9bf337a8cfb4655199874b8382d7d5239da9a4804cd005ca2676c09a).

**Change one letter in it.** Then the signature of Let's Encrypt does not fit any more. [Refused](https://stellar.expert/explorer/testnet/tx/bfd83b049a29aa4b8a08a5a1e440667a91f87667bdc1a9b778f807f7edb78064).

![Three attacks with real certificates. Another website's: wrong name. A copy: too old. One letter changed: forged.](docs/letters/refused.svg)

**Break into a website that has an owner here.** Now you have real papers. You wait seven days, 28 if the owner objects, and everybody can see you waiting. Fresh papers from the owner end it.

**Break into a website that nobody has claimed.** *This one works.* An unclaimed site belongs to whoever controls it first. Until that moment its senders can call their letters back.

**Talk Let's Encrypt into a certificate for a site you do not run.** *This one works too*, after the wait if the site has an owner here. The whole office stands on Let's Encrypt doing its job.

**Bribe the staff.** There is none. The contracts have no administrator, no pause and no upgrade. We cannot open a letter, and we cannot repair a fault either.

Everything else that was considered, and who is trusted with what: [docs/SECURITY.md](docs/SECURITY.md).

## What else the counter does

Once a website has its account, it can do more than wait for letters.

**It can stand behind its invoices.** A thief who changes the account number on an invoice in your inbox changes the file, and then it is no longer one that the website has registered. [Drop one in](https://restante-post.vercel.app/invoice).

![An invoice with a changed account number, stamped Not registered.](docs/letters/changed-invoice.webp)

**It can be on a list.** A spending card is an account that pays the websites you name, up to a limit a day, and nobody else. You can give one to a colleague, a script or an AI agent. It speaks x402 and has [paid through the public facilitator](https://stellar.expert/explorer/testnet/tx/8e76744cef1ed85f65dc282258f76184d5e7a370be9e1b9d349a62d686f610ab). [Try to misuse one](https://restante-post.vercel.app/card).

![A card with twenty dollars for two websites. A payment to a third one is stamped Refused.](docs/letters/card.webp)

**It can sign its own name.** The website logs in at a cash desk to pay out to a bank (SEP-45 and SEP-24), signs for other contracts, and goes along when the site is sold.

## House rules

1. A letter can be called back until somebody claims the website. A plain transfer from another app cannot.
2. Papers count for 90 days. After that, new letters can be called back until fresh ones are shown.
3. The office proves who runs a website. It does not know whether that is the company you have in mind.
4. Amounts, names and notes are public.
5. The page reads every approval before you sign it. A server that lies to it gets nothing.
6. 205 of the 2,000 best-known websites do not let Let's Encrypt make certificates for them. The page looks first and does not let you post to one.
7. A name on GitHub can change hands. The page asks GitHub whose the code is today, and leaves a line out when it gets no answer.

## Do not take this page's word for it

Every transaction above is read out of this file and looked up on the network by one command. A wrong link here is a failed check.

```bash
git clone https://github.com/goat-dev8/restante && cd restante
./judge.sh quick
```

That needs Node 22 and about a minute. No key, no account, no settings.

With **three minutes and a GitHub account** you can be the owner yourself. Open `https://restante-post.vercel.app/collect?for=YOUR-NAME.github.io`. If you have no page there yet, the first button makes one. You end up with a Stellar account that belongs to your page, from a certificate as real as any on the web.

With **ten minutes and Docker** you get an empty room with everything in it: 112 contract tests, the build compared byte for byte with what runs, 62 tests of the page, the questions to the network, and then the page itself on `localhost:4300`.

```bash
docker build -t restante . && docker run --rm -it -p 4300:4300 restante
```

With **nothing installed**, [open it in Codespaces](https://codespaces.new/goat-dev8/restante) and run `./judge.sh` there. And if you would rather watch, GitHub does all of it in public: [the tests](https://github.com/goat-dev8/restante/actions/workflows/check.yml), [a browser that presses the real buttons](https://github.com/goat-dev8/restante/actions/workflows/pages.yml), [the empty room](https://github.com/goat-dev8/restante/actions/workflows/sandbox.yml).

<details>
<summary>What the network answered</summary>

```text
1. The code that runs is the code in this folder
  ok   counter CDO5AA… runs d4cc48387e7c…. Its code cannot be replaced
  ok   clerk CB46NM… runs 7e847c1f6356…. Its code cannot be replaced
  …
2. The address of a website follows from its name, whether anybody has claimed it or not
  ok   example.com is CDL3BCC5TZ64GI27FKZW6DFLHXW67YWBN3HMAGWK7N6LLF46PTX7MV33
3. The contract reads real certificates by itself, and refuses the ones of a thief
  ok   the certificate of eff.org from Let's Encrypt is good until 2027-03-01
  ok   the certificate of another website: refused with error 5
  ok   a copy of the right certificate, which anybody can download: refused with error 6
  ok   a certificate with one letter changed: refused with error 4
4. Every transaction in the README is on the network, and ended the way the README says
  ok   4ed38c2be285… 2026-12-25 20:06 arrived
  ok   76874960d738… 2026-12-25 18:12 was refused by the contract
  …
5. The websites that were claimed
  ok   mr-ben-dev.github.io was proved on 2026-12-25 20:06 UTC and is kept by GAMLAP47…

Everything is as the README says.
```

It downloads the code of each contract from the network and compares it with the hash in [`deployments.json`](site/src/deployments.json). Then it looks into that code for the one host function that could replace it, and finds none. The source is [`site/tools/verify.mjs`](site/tools/verify.mjs).

</details>

<details>
<summary>Each check on its own</summary>

```bash
cd site && npm ci
npm run dev                      # the page, http://localhost:4300
npm test                         # 62 tests: addresses, certificates, a network that lies or falls silent
npm run verify                   # the network, as above
npx playwright install chromium
npm run test:pages               # 24 tests press the real buttons and move test dollars, about three minutes

cd ../contracts
cargo test                       # 112 tests
stellar contract build           # compare sha256sum target/wasm32v1-none/release/*.wasm with deployments.json
python tools/mutants.py          # takes 134 rules away, one at a time, and sees that a test notices each
```

</details>

## Behind the counter

```text
contracts/
  webcert    reads a certificate and checks its P-384 signature
  clerk      knows two roots of Let's Encrypt and learns the offices below them
  counter    takes letters and claims, and knows who runs which website
  pobox      the account of one website. It has no key and asks its keeper
  invoice    which website sent which file
  card       an account that pays only the websites on its list
  porter     brings twenty letters back with one signature
site/        the page. It has no server and talks to Stellar and Let's Encrypt itself
  tools/     proofs from a web server, payments with a card, deploying, checking
docs/        what it relies on, what the main network costs, the survey
```

Stellar has no built-in check for the curve that Let's Encrypt signs with, so [`webcert`](contracts/webcert) brings its own. It was tested with the 504 vectors of Project Wycheproof. The finished office was shown the real certificates of 328 well-known sites and read the 139 that are of the kind it knows.

What it needed from Stellar: accounts that are contracts and pass a signature on to somebody else (CAP-71, protocol 27), addresses that exist before their contract does, `secp256r1` for the certificate's own key, storage that pays its rent in small parts (protocol 26), USDC, muxed addresses, SEP-45 and SEP-24 for cash desks, x402 for programs.

<details>
<summary>Addresses on the test network</summary>

The office:
[counter](https://stellar.expert/explorer/testnet/contract/CDO5AACONKIY5373HVB5XYP2P5JWCPELGLJKMQF7HQG5NLOOI6UXPVCE),
[clerk](https://stellar.expert/explorer/testnet/contract/CB46NMQ57TTAVMHBY54JFJH5PGVYRIAOHKC5CGYNLLLQFO754GOPW6CY),
[invoice](https://stellar.expert/explorer/testnet/contract/CDGED4DA7JRGVASDAH3625KX6VJTYASJHPB5RPQHLUOJIDJ4DALLWJ53),
[porter](https://stellar.expert/explorer/testnet/contract/CA3WFS4ASARO2LWXR2RCAIPDKFYIP65R36RDEPZAN46TYUGQSP7H4GVZ).

The practice office, where the page plays the certificate authority and says so:
[counter](https://stellar.expert/explorer/testnet/contract/CB2RXMYNCL7OFQWDNMOOQMAFDIBX6K76I37W5D6NRC3IIKGJ6G2KEFEQ),
[clerk](https://stellar.expert/explorer/testnet/contract/CBYVYRVFN5WQ432JVM3BUSE2IOQSI7RUP5SPJBJH7EMESRHWCNJT2NBZ),
[invoice](https://stellar.expert/explorer/testnet/contract/CC7MW6LJ6B5U2ENEKCTR5SKLO6QQ3RANRDST6YEUMJSX6NCPL32MPU2Y),
[porter](https://stellar.expert/explorer/testnet/contract/CDXCNDDFOYYNMLSMLTNXNXL7WQCVTATZK2DNA2TAJVIQMSF4WNZPJXRF).

</details>

## Paying a website from your own program

One question to one contract. There is no key to ask for, and no server of ours in between.

```js
import { contract } from '@stellar/stellar-sdk';

const counter = await contract.Client.from({
  contractId: 'CDO5AACONKIY5373HVB5XYP2P5JWCPELGLJKMQF7HQG5NLOOI6UXPVCE',
  networkPassphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
});
const account = (await counter.address({ name: 'example.com' })).result.unwrap(); // can be paid today
const keeper = (await counter.resolve({ name: 'example.com' })).result; // who runs it, once they have proved it
```

If you run a website, `npm run claim` proves it from your own server as a hook of certbot, and the key never leaves the machine. `npm run watch -- testnet example.com` tells you when somebody else shows papers for it, or when yours run out. If you write a program that pays, `npm run pay -- https://…` buys a page with a card. All three live in `site`.

## Still missing

- **An audit.** Nobody outside this project has checked the contracts.
- **The main network.** The steps and the measured costs are written down in [docs/MAINNET.md](docs/MAINNET.md): about 131 XLM to put the code there.
- **The last step of a payout,** where a person fills in the form of the test bank. Everything before it is tested.
- **Other registries than npm,** and a badge for projects that have thanked theirs.

---

[MIT](LICENSE). Restante has no connection with Let's Encrypt, GitHub or the Stellar Development Foundation.
