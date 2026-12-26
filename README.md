<p align="center">
  <a href="https://restante-post.vercel.app"><img src="docs/readme/banner.svg" alt="Restante. Send money to a website. It waits in a Stellar account of its own until the owner shows the site's own certificate." width="100%"></a>
</p>

<p align="center">
  <a href="https://restante-post.vercel.app"><img src="https://img.shields.io/badge/Live-restante--post.vercel.app-a92708?style=for-the-badge&labelColor=241026" alt="Live page"></a>
  <a href="https://stellar.expert/explorer/testnet/contract/CDO5AACONKIY5373HVB5XYP2P5JWCPELGLJKMQF7HQG5NLOOI6UXPVCE"><img src="https://img.shields.io/badge/Stellar-test_network-4a1d50?style=for-the-badge&labelColor=241026" alt="Runs on the Stellar test network"></a>
  <a href="https://github.com/goat-dev8/restante/actions/workflows/check.yml"><img src="https://img.shields.io/github/actions/workflow/status/goat-dev8/restante/check.yml?branch=main&style=for-the-badge&labelColor=241026&label=tests" alt="State of the tests"></a>
  <a href="https://github.com/goat-dev8/restante/actions/workflows/sandbox.yml"><img src="https://img.shields.io/github/actions/workflow/status/goat-dev8/restante/sandbox.yml?branch=main&style=for-the-badge&labelColor=241026&label=clean+room" alt="State of the clean room check"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0b5f51?style=for-the-badge&labelColor=241026" alt="MIT license"></a>
</p>

<h3 align="center">Send dollars to a website or a GitHub account that has never heard of you.<br>Whoever runs it opens them with the site's own certificate. If nobody comes, you take them back.</h3>

<p align="center">
  <a href="https://restante-post.vercel.app"><b>Send $5 now</b></a> &nbsp;·&nbsp;
  <a href="https://youtu.be/npb5_IsZZI8"><b>Watch the film</b></a> &nbsp;·&nbsp;
  <a href="https://restante-post.vercel.app/practice/"><b>Both sides in a minute</b></a> &nbsp;·&nbsp;
  <a href="https://restante-post.vercel.app/#cheat"><b>Try to steal</b></a> &nbsp;·&nbsp;
  <a href="#check-everything-yourself"><b>Check everything yourself</b></a>
</p>

<p align="center">
  <img src="docs/readme/hero-live.gif" alt="Somebody writes github.com/paper-fonts on an envelope, posts five test dollars, and the postmark lands on the stamp." width="92%"><br>
  <sub>The live page, sped up a little. <a href="https://stellar.expert/explorer/testnet/tx/58e8a815ac4c944c4df9927446ec44949ca129d864f05aa0a324a5d1040ddb4e">This is that transaction</a>, and <a href="#it-has-happened">this is how it went on</a>.</sub>
</p>

> [!IMPORTANT]
> The dollars are test dollars and worth nothing. Nobody outside this project has audited the contracts. They have no administrator, no pause and no upgrade, so we cannot touch what is in them, and we cannot repair them either.

> [!TIP]
> One command asks the Stellar network whether this page tells the truth. It needs no key and no account, and takes about a minute.
>
> ```bash
> git clone https://github.com/goat-dev8/restante && cd restante && ./judge.sh quick
> ```

**See it** &nbsp; [Why](#why) · [How it works](#how-it-works) · [A tour](#a-tour) · [It has happened](#it-has-happened)<br>
**Trust it** &nbsp; [What stops a thief](#what-stops-a-thief) · [Real and not real](#what-is-real-and-what-is-not) · [Check everything yourself](#check-everything-yourself)<br>
**Use it** &nbsp; [In your own code](#in-your-own-code) · [Inside](#inside) · [For judges](#for-judges)

## Why

You use the work of people you have never met. You know their website or their GitHub page. You do not know their name, their bank or their country, and they have no wallet. So you cannot pay them, and most of them never hear from you.

For a hundred years the post had an answer to this. You wrote a name and two words, _poste restante_, and the office held the letter until somebody came with their papers. Restante is that counter for money. The name is a web address. The papers are the certificate behind the padlock in your browser, which Let's Encrypt gives only to whoever controls the site. The counter is a contract that reads the certificate by itself.

## How it works

```mermaid
%%{init: {'theme':'base','themeVariables':{'background':'#e9ece8','primaryColor':'#fbfcfa','primaryTextColor':'#241026','primaryBorderColor':'#4a1d50','lineColor':'#4a1d50','actorBkg':'#4a1d50','actorBorder':'#241026','actorTextColor':'#fbfcfa','actorLineColor':'#8b7a8d','signalColor':'#a92708','signalTextColor':'#241026','noteBkgColor':'#e2401b','noteTextColor':'#ffffff','noteBorderColor':'#a92708','sequenceNumberColor':'#ffffff','labelBoxBkgColor':'#fbfcfa'}}}%%
sequenceDiagram
    autonumber
    participant S as Sender
    participant A as Account of the website
    participant O as Owner's browser
    participant L as Let's Encrypt
    participant C as Contracts on Stellar
    rect rgb(233, 236, 232)
    S->>A: post $5, and a note. The sender can recall it
    O->>L: a certificate for my site, please
    L->>O: prove it: put this file on the site
    L->>O: the certificate, made just now
    O->>C: claim: the certificate, signed with its own key
    Note over C: checks the chain to a root of Let's Encrypt by itself
    C->>A: give: this is your keeper now
    O->>A: send, sign, log in, in the name of the website
    end
```

<p align="center"><sub>The address of a website's account follows from its name. So it can be paid before anybody has claimed it, and before its contract even exists.</sub></p>

## A tour

Every picture is the live page on 25 December 2026, 1440 pixels wide or 390 on a phone.

### 1 · Write a web address, stick money on it, post it

<table>
<tr>
<td width="74%"><img src="docs/readme/posted-1440.webp" alt="An envelope to github.com/octocat with a $5 stamp and a postmark that says Held."></td>
<td width="26%" valign="top"><img src="docs/readme/letter-390.webp" alt="The page of the letter on a phone: $5 for whoever runs octocat.github.io."><br><sub>What the owner opens, 390 px</sub></td>
</tr>
</table>

`github.com/somebody` is enough, and so is any web address. You need no wallet to try: the page makes one with test dollars, which takes about 20 seconds the first time. The page looks before you pay: whether the site exists, whether its owner could ever collect, whether it only looks like a name you know, and how old it is. [Post one](https://restante-post.vercel.app).

### 2 · The owner opens it with the site's own certificate

<table>
<tr>
<td width="60%"><img src="docs/readme/collected.webp" alt="$5 is yours. mr-ben-dev.github.io has an account of its own on Stellar. Beside it the certificate, stamped Accepted."></td>
<td width="40%" valign="top">

**Open a link. Commit one file. That is all.**

For a page on GitHub the file is filled in already, and the page sees by itself when it has arrived. The browser asks Let's Encrypt for a certificate, and the certificate goes straight to the contract. No password, no form, no server of ours.

This is a screenshot by [Mr-Ben-dev](https://github.com/Mr-Ben-dev), who had no GitHub page before. From the commit to the money it took [58 seconds](#it-has-happened).

</td>
</tr>
</table>

Try it with your own account: `https://restante-post.vercel.app/collect?for=YOUR-NAME.github.io`. If you have no page there yet, the first button makes one.

### 3 · Thank everybody behind a project

<table>
<tr>
<td width="50%" valign="top"><img src="docs/readme/many-1440.webp" alt="A package.json leads to 14 websites, and ten dollars reach ten of them."></td>
<td width="50%" valign="top"><img src="docs/readme/round-1440.webp" alt="$10 is waiting for the people behind these pages, with one line for each and a link that says: it is mine."></td>
</tr>
</table>

Give it a `package.json`. It finds the people behind the packages, follows code that has moved to another account, and shares a sum between them. One signature posts up to twenty letters. One link tells all of them, for a README or a release note. What nobody collects comes back the same way, twenty with one signature. This is the round for the packages of this very page. [Do yours](https://restante-post.vercel.app/many).

### 4 · A website can do more than wait

<table>
<tr>
<td width="55%" valign="top"><img src="docs/readme/invoice-changed-1440.webp" alt="An invoice with a changed account number, stamped Not registered."></td>
<td width="45%" valign="top"><img src="docs/readme/card-1440.webp" alt="A card with $20 for two websites. A payment to a third one is stamped Refused."></td>
</tr>
<tr>
<td valign="top"><b>Invoices.</b> A website registers the invoices it sends. Whoever gets one drops the file and sees whether it is one of them. One changed digit, and it is not. <a href="https://restante-post.vercel.app/invoice">Check one</a>.</td>
<td valign="top"><b>A card for a program.</b> It pays the websites you name, up to a limit a day, and nobody else. It works with x402, <a href="https://stellar.expert/explorer/testnet/tx/8e76744cef1ed85f65dc282258f76184d5e7a370be9e1b9d349a62d686f610ab">through the public facilitator</a>. <a href="https://restante-post.vercel.app/card">Try to misuse one</a>.</td>
</tr>
</table>

The website can also log in at a cash desk in its own name and pay out to a bank (SEP-45, SEP-24), sign for other contracts, and be sold together with its account.

## It has happened

| 25 December, UTC | What | Transaction |
| --- | --- | --- |
| 04:38 | We post $5 to [goat-dev8.github.io](https://goat-dev8.github.io), a page of ours, from a wallet that is not the owner's | [`ef934de1`](https://stellar.expert/explorer/testnet/tx/ef934de12e2a39d838337996152bd282e5778496866898540fe951781d5bd84c) |
| 04:39 | It shows its certificate from Let's Encrypt and gets its account | [`81b2c8db`](https://stellar.expert/explorer/testnet/tx/81b2c8db435a1ebc7e3a00153ccdc1c08b6d5e6ed56bdbc579ad2898ec79b370) |
| 04:40 | It registers an invoice for $2 | [`d0efa91a`](https://stellar.expert/explorer/testnet/tx/d0efa91a3b5358694177dcb47fcfeb74da24884390c588627b84f84da1b0a011) |
| 04:40 | We pay that invoice, as a customer would | [`1b82b8e6`](https://stellar.expert/explorer/testnet/tx/1b82b8e6832254b5570dc4764134a927d31767165e8ffc8c8655c2d28dc88f6c) |
| 04:40 | We post $3 more. It is the owner's at once | [`41340a41`](https://stellar.expert/explorer/testnet/tx/41340a41d8feb0a98a09336b290fdc6a7e988bd0ed231f9344a7f0c39a6c6e9e) |
| 18:13 | It pays $1 out of that account, to its owner's wallet | [`8441ad75`](https://stellar.expert/explorer/testnet/tx/8441ad75eeb323aafeb4708496425b5d7ec706b4a5299e1c61e33319eaf3b1e4) |
| 20:03 | We post $5 to `mr-ben-dev.github.io`. There is no page at that address yet | [`d2a8ef0f`](https://stellar.expert/explorer/testnet/tx/d2a8ef0f8c86143fa75db26f66f226452fe2e69ddabc24198454e6d14726c21e) |
| 20:05:16 | [Mr-Ben-dev](https://github.com/Mr-Ben-dev) has made the page and commits the file | [on GitHub](https://github.com/Mr-Ben-dev/Mr-Ben-dev.github.io/commits) |
| 20:06:14 | The contract accepts the certificate. The $5 are collected | [`4ed38c2b`](https://stellar.expert/explorer/testnet/tx/4ed38c2be2854c5f3c35e22cae17fe3074f741f1bca38d566b4375289b0abb34) |
| 21:05 | We post $5 to [paper-fonts.github.io](https://paper-fonts.github.io), a new demo page of ours | [`58e8a815`](https://stellar.expert/explorer/testnet/tx/58e8a815ac4c944c4df9927446ec44949ca129d864f05aa0a324a5d1040ddb4e) |
| 21:07:47 | Its owner commits the file | [on GitHub](https://github.com/paper-fonts/paper-fonts.github.io/commits) |
| 21:08:49 | The contract accepts the certificate, and the $5 are the page's | [`14b12826`](https://stellar.expert/explorer/testnet/tx/14b1282676435b0b80e6644e9d578044c6d4a7aff2b17badb05bedf58522e327) |
| 21:09:14 | One website pays another by name: paper-fonts.github.io sends $2 to mr-ben-dev.github.io | [`5d731851`](https://stellar.expert/explorer/testnet/tx/5d731851e170320b38fbf51b411f132dd77f79a7aa5c2e2a7f59903a3f895ff9) |

## What stops a thief

<img src="docs/readme/refused.svg" alt="Three attacks with real certificates. Another website's: wrong name. A copy: too old. One letter changed: forged." width="100%">

Do it yourself: [three buttons on the first page](https://restante-post.vercel.app/#cheat) take a real public certificate to the live contract. We have also sent all three as transactions, and the network has kept the refusals: [wrong name](https://stellar.expert/explorer/testnet/tx/76874960d7385f6056af0d5b7ed060c52aaaf455430370a2d32a5f299ea6b775), [too old](https://stellar.expert/explorer/testnet/tx/3144b7fc9bf337a8cfb4655199874b8382d7d5239da9a4804cd005ca2676c09a), [forged](https://stellar.expert/explorer/testnet/tx/bfd83b049a29aa4b8a08a5a1e440667a91f87667bdc1a9b778f807f7edb78064).

| What holds | What it does not do |
| --- | --- |
| A certificate counts for two hours after it was made, once, and only with a signature by its own key | It proves who runs a website, not that the website belongs to the company you have in mind |
| Whoever takes over a site that has an owner here waits seven days, 28 if the owner objects. Fresh papers of the owner end it | An unclaimed site belongs to whoever controls it first, and that may be a thief |
| A letter can be recalled until somebody claims the site | A plain transfer from another app cannot be recalled |
| The page reads every approval before it is signed, so a lying server gets nothing | Let's Encrypt is trusted. If it gave a certificate to the wrong person, that person could claim after the wait |

<details>
<summary><b>More about trust, and what is not covered</b></summary>
<br>

- Papers count for 90 days. After that new letters can be recalled until fresh ones are shown.
- 205 of the 2,000 best-known websites do not let Let's Encrypt make certificates for them, so their owners could not collect. The page looks first and does not let you post to them. [The list](docs/survey.csv), and `npm run survey -- 100` in `site` checks it.
- A name on GitHub can change hands. The page asks GitHub whose the code is today, and leaves a line out when GitHub does not say.
- [docs/SECURITY.md](docs/SECURITY.md) says who is trusted with what, which decisions we took, and how it was tested.

</details>

## What is real, and what is not

| Real | Not real, or not done |
| --- | --- |
| Certificates of Let's Encrypt, read by a contract | The dollars. They are test USDC, from Circle's issuer on the test network |
| Every transaction on this page, on the public Stellar test network | The main network. [docs/MAINNET.md](docs/MAINNET.md) has the steps and the measured costs |
| The page has no server. It talks to Stellar and Let's Encrypt. About a name you type it asks the public name service, the register, the site itself, npm and GitHub | An audit |
| The check of 328 real certificates of well-known sites, 139 of the kind the clerk reads | In the [practice office](https://restante-post.vercel.app/practice/) the page plays the certificate authority. The contracts are the same, and it says so at the bottom |

**Not proved yet:** the last step of a payout, where a person fills in the form of the test bank. Everything before it is tested.

## Check everything yourself

| You have | Do this | You see |
| --- | --- | --- |
| **1 minute, a browser** | Open the [practice office](https://restante-post.vercel.app/practice/). **Give me a name**, **Post it**, **Now be the owner**, **Show practice papers** | Both sides of the counter, with real contracts |
| **1 minute, a terminal** | `./judge.sh quick` &nbsp; (Node 22) | The network confirms every address, refusal and transaction on this page |
| **3 minutes, a GitHub account** | Open `https://restante-post.vercel.app/collect?for=YOUR-NAME.github.io` | Your own page gets a Stellar account from a real certificate |
| **10 minutes, Docker** | `docker build -t restante . && docker run --rm -it -p 4300:4300 restante` | A clean room: 112 contract tests, the build compared byte for byte with what runs, 62 page tests, the network, then the page on `localhost:4300` |
| **Nothing installed** | [Open it in Codespaces](https://codespaces.new/goat-dev8/restante), then `./judge.sh` | The same clean room in your browser |

<details>
<summary><b>What <code>./judge.sh quick</code> asks the network, and what it answered</b></summary>
<br>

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

It downloads the code of each contract from the network and compares it with the hash in [`deployments.json`](site/src/deployments.json). It looks into that code for the one host function that could replace it, and finds none. It takes the list of transactions from this very file, so a wrong link here is a failed check. The source is [`site/tools/verify.mjs`](site/tools/verify.mjs).

</details>

<details>
<summary><b>Each check on its own</b></summary>
<br>

```bash
cd site && npm ci
npm run dev                             # the page, http://localhost:4300. No keys, no settings
npm test                                # 62 tests: addresses, tables, certificates, a network that lies or falls silent
npm run verify                          # the network, as above
npx playwright install chromium
npm run test:pages                      # 24 tests press the real buttons and move test dollars, about three minutes
cd ../contracts && cargo test           # 112 tests
stellar contract build                  # then compare sha256sum target/wasm32v1-none/release/*.wasm with deployments.json
python tools/mutants.py                 # takes 134 rules away, one at a time, and sees that a test notices each
```

All of it runs in public too: [tests](https://github.com/goat-dev8/restante/actions/workflows/check.yml), [the browser](https://github.com/goat-dev8/restante/actions/workflows/pages.yml), [the clean room](https://github.com/goat-dev8/restante/actions/workflows/sandbox.yml).

</details>

## In your own code

Any wallet can pay a website with one question to one contract. There is no key and no server of ours.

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

| In `site` | What it does |
| --- | --- |
| `npm run claim` | Proves a website from its own server, as a hook of certbot. The key never leaves the machine |
| `npm run watch -- testnet example.com` | Tells you when somebody else shows papers for your site, or when yours run out |
| `npm run pay -- https://…` | Pays for a page with a card (x402). `npm run paid-page` is a page to try it on |
| `npm run deploy`, `npm run keep` | Puts the contracts on a network, and pays their storage |

## Inside

```mermaid
%%{init: {'theme':'base','themeVariables':{'background':'#e9ece8','primaryColor':'#fbfcfa','primaryTextColor':'#241026','primaryBorderColor':'#4a1d50','lineColor':'#e2401b','clusterBkg':'#e9ece8','clusterBorder':'#8b7a8d','titleColor':'#241026','edgeLabelBackground':'#e9ece8'}}}%%
flowchart LR
    subgraph people["People"]
        S["Sender"]
        O["Owner"]
        P["Program with a card"]
    end
    subgraph web["The page, no server"]
        W["site"]
    end
    LE["Let's Encrypt"]
    subgraph chain["Contracts on Stellar"]
        C["counter"]
        K["clerk and webcert"]
        B["pobox, one for each website"]
        I["invoice"]
        R["porter"]
        D["card"]
    end
    S --> W
    O --> W
    W -->|"post, claim"| C
    C -->|"reads the certificate"| K
    C -->|"gives it to its keeper"| B
    W -->|"twenty back at once"| R
    R --> B
    W --> I
    I --> C
    P --> D
    D --> B
    W -->|"asks for a certificate"| LE
```

| Contract | What it does |
| --- | --- |
| [`webcert`](contracts/webcert) | Reads a certificate and checks its P-384 signature. The network has no built-in check for that curve, so this one is written for it, and tested with 504 vectors of Project Wycheproof |
| [`clerk`](contracts/clerk) | Knows two roots of Let's Encrypt from its first day and learns the authorities below them from anybody who shows their certificate |
| [`counter`](contracts/counter) | Takes letters and claims, and knows who runs which website |
| [`pobox`](contracts/pobox) | The account of one website. It has no key: it passes every question on to its keeper |
| [`invoice`](contracts/invoice), [`card`](contracts/card), [`porter`](contracts/porter) | Which site sent which file. An account that pays only the sites on its list. Twenty letters back with one signature |

**What it uses of Stellar:** accounts that are contracts and delegate their signature (CAP-71, protocol 27), addresses that exist before their contract does, `secp256r1` for the certificate's key, storage that pays its own rent in small parts (protocol 26), USDC, muxed addresses for cash desks, SEP-45 and SEP-24 for payouts, x402 for programs.

<details>
<summary><b>Addresses on the test network</b></summary>
<br>

| | Real office | Practice office |
| --- | --- | --- |
| counter | [`CDO5AACO…`](https://stellar.expert/explorer/testnet/contract/CDO5AACONKIY5373HVB5XYP2P5JWCPELGLJKMQF7HQG5NLOOI6UXPVCE) | [`CB2RXMYN…`](https://stellar.expert/explorer/testnet/contract/CB2RXMYNCL7OFQWDNMOOQMAFDIBX6K76I37W5D6NRC3IIKGJ6G2KEFEQ) |
| clerk | [`CB46NMQ5…`](https://stellar.expert/explorer/testnet/contract/CB46NMQ57TTAVMHBY54JFJH5PGVYRIAOHKC5CGYNLLLQFO754GOPW6CY) | [`CBYVYRVF…`](https://stellar.expert/explorer/testnet/contract/CBYVYRVFN5WQ432JVM3BUSE2IOQSI7RUP5SPJBJH7EMESRHWCNJT2NBZ) |
| invoice | [`CDGED4DA…`](https://stellar.expert/explorer/testnet/contract/CDGED4DA7JRGVASDAH3625KX6VJTYASJHPB5RPQHLUOJIDJ4DALLWJ53) | [`CC7MW6LJ…`](https://stellar.expert/explorer/testnet/contract/CC7MW6LJ6B5U2ENEKCTR5SKLO6QQ3RANRDST6YEUMJSX6NCPL32MPU2Y) |
| porter | [`CA3WFS4A…`](https://stellar.expert/explorer/testnet/contract/CA3WFS4ASARO2LWXR2RCAIPDKFYIP65R36RDEPZAN46TYUGQSP7H4GVZ) | [`CDXCNDDF…`](https://stellar.expert/explorer/testnet/contract/CDXCNDDFOYYNMLSMLTNXNXL7WQCVTATZK2DNA2TAJVIQMSF4WNZPJXRF) |

</details>

## For judges

| Criterion | Where to look |
| --- | --- |
| **Working product** | [Send $5](https://restante-post.vercel.app), then [collect with your own GitHub account](#check-everything-yourself). [It has happened](#it-has-happened) has the transactions |
| **Innovation** | A contract that reads a web certificate: [`webcert`](contracts/webcert), [`clerk`](contracts/clerk). Accounts that exist before their owner does: [`pobox`](contracts/pobox). [Try to break it](#what-stops-a-thief) |
| **Market fit** | [Why](#why). [A `package.json` in, one link out](https://restante-post.vercel.app/many). Nine of ten well-known sites can collect today: [the survey](docs/survey.csv) |
| **Code quality** | [`./judge.sh`](judge.sh), [public checks](https://github.com/goat-dev8/restante/actions), [how it was tested](docs/SECURITY.md#how-it-was-tested), [what each payment remembers](site/src/lib/open.ts) |

## Next

An outside audit. Then the main network, with small sums. After that other registries than npm, and a button for the README of a project that says who has been thanked.

Code: [MIT](LICENSE). Every push is searched for keys before it leaves.

<p align="center"><sub>Restante has no connection with Let's Encrypt, GitHub or the Stellar Development Foundation.</sub></p>
