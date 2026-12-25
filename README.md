# Restante

Send money to a website, even one that has never heard of you.

For a hundred years you could write to somebody without knowing where they lived. You wrote their name and two words, *poste restante*, and the post office held the letter until they came with their papers. Restante is that counter, for dollars on Stellar. The name on the envelope is a web address, and the papers are the website's own certificate.

**Live on the test network: <https://restante-post.vercel.app>**

## See it work

No keys, no accounts, no settings. Node 22 or newer.

```bash
cd site && npm ci && npm run dev        # http://localhost:4300
```

**In one minute, both sides.** Open the [practice office](https://restante-post.vercel.app/practice), post $5 to any name, press **Now be the owner**. There, the page plays the certificate authority, so anybody can be the owner of anything. The contracts are the same as the real ones.

**The real thing.**

1. **Write** a web address, choose a stamp, press **Post it**. The page makes a test wallet for you. The first time takes about 20 seconds, then about 7. **Return to sender** brings the money back.
2. Scroll down to **Try to cheat the clerk**. Three buttons take a real public certificate to the live contract, and it refuses each for its own reason.
3. Be the owner of a real website. A free GitHub page is enough: open **Collect**, write `your-name.github.io`, press **Get my papers**, commit the file that opens, press **It is there**. The certificate comes from Let's Encrypt and goes from your browser to the contract. Nothing of ours is in between.

REAL_CLAIM

## What it is good for

- **An invoice with a new account number.** Changing one digit in an emailed invoice is an old and expensive trick. [Drop the file](https://restante-post.vercel.app/invoice): either the website in it registered exactly this file, or nobody ever sent it. The money goes to the account of the website.
- **Many at once.** A table of suppliers, or the `package.json` of a project, to thank the websites behind its packages. One signature.
- **A card for a program.** It pays the websites you name, up to a limit a day, and nobody else. The rule is an address that a person can read, and the account itself says no.
- **An account for every website.** After the claim, a website can be paid, pay, sign for contracts, and log in at a cash desk to pay out to a bank, all in its own name. When the site is sold, the account goes with it.

## How it works

```mermaid
sequenceDiagram
    participant S as Sender
    participant A as Account of example.com
    participant O as Owner's browser
    participant L as Let's Encrypt
    participant C as Contracts
    S->>A: $5, and a note. The sender can recall it
    O->>L: a certificate for example.com, please
    L->>O: prove it (a file, or a name record)
    L->>O: certificate, made just now
    O->>C: certificate, signed by its own key
    Note over C: checks the chain by itself
    C->>A: this is your keeper now
    O->>A: pay, sign, collect
```

| Contract | What it does |
|---|---|
| [`webcert`](contracts/webcert) | Reads a certificate and checks its P-384 signature. The network has no built-in check for that curve, so this one is written for it |
| [`clerk`](contracts/clerk) | Knows two roots of Let's Encrypt from its first day and learns the authorities below them from anybody who shows their certificate |
| [`counter`](contracts/counter) | Takes letters and claims, and knows who runs which website |
| [`pobox`](contracts/pobox) | The account of one website. Its address follows from the name. It has no key: it passes every question on to its keeper |
| [`invoice`](contracts/invoice) | Which website sent which file |
| [`card`](contracts/card) | An account that pays only the websites on its list |

What it uses of Stellar: contract accounts whose signature is [delegated](contracts/pobox/src/lib.rs) to another account (CAP-71, protocol 27), addresses that exist before their contract does, `secp256r1` for the certificate's key, storage that pays its own rent in small parts (protocol 26), USDC, muxed addresses for exchanges, SEP-45 and SEP-24 for payouts. The [page](site) has no server. It talks to Stellar, to Let's Encrypt and to the public name service.

## What stops a thief

| They try | What happens |
|---|---|
| The certificate of another website | refused: the name is not the one asked for |
| A copy of the right certificate, which anybody can download | refused: not made in the last two hours, and there is no signature by its key |
| A certificate with one letter changed | refused: the signature does not fit |
| An owner's signature for another account | refused: the account is part of what was signed |
| Breaking into a website that has an owner here | seven days of waiting, 28 if the owner objects, and fresh papers of the owner end it |

[docs/SECURITY.md](docs/SECURITY.md) says who is trusted with what, what cannot be repaired, and how it was tested.

## What it cannot do

- It proves who runs a website. It does not prove that the website belongs to the company you have in mind.
- Nobody outside this project has audited it. It runs on the test network. [docs/MAINNET.md](docs/MAINNET.md) has the steps and the costs for the main one.
- A plain transfer from another app cannot be recalled. A letter posted here can.
- Papers count for 90 days. After that new letters can be recalled until fresh ones are shown.
- 10% of the 2,000 best-known websites do not let Let's Encrypt make certificates for them, so their owners could not collect. The page looks first and does not let you post to them.

## Check it

```bash
cd site && npm test                     # addresses, tables, certificates, the list of letters
npx playwright install chromium
npm run test:pages                      # presses the real buttons and moves test dollars, about two minutes
cd ../contracts && cargo test           # TESTS tests
python tools/mutants.py                 # takes MUTANTS rules away, one at a time, and sees that a test notices each
```

To build the contracts, get [stellar-cli 30 or newer](https://github.com/stellar/stellar-cli/releases) and run `stellar contract build`. What comes out has the same hashes as what runs: `sha256sum target/wasm32v1-none/release/*.wasm` and [`site/src/deployments.json`](site/src/deployments.json).

ADDRESSES

Restante has no connection with Let's Encrypt, GitHub or the Stellar Development Foundation. Code: MIT.
