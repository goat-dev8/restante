# Restante

Send money to a website, even one that has never heard of you.

You use the work of people you have never met. You know their website or their GitHub page. You do not know their name, their bank or their country, and they have no wallet. Restante lets you send them dollars anyway. The money waits in a Stellar account that belongs to the website. Whoever runs the website opens that account with the website's own certificate, which a contract checks by itself. If nobody comes, you take the money back.

For a hundred years the post did this for letters. You wrote a name and two words, _poste restante_, and the office held the letter until somebody came with their papers.

**Live on the test network: <https://restante-post.vercel.app>**

## See it work

No keys, no accounts, no settings. Node 22 or newer.

```bash
cd site && npm ci && npm run dev        # http://localhost:4300
```

**Both sides, in a minute.** Open the [practice office](https://restante-post.vercel.app/practice/), press **Give me a name**, post $5, press **Now be the owner**. There, the page plays the certificate authority, so anybody can be the owner of anything. The contracts are the same as the real ones.

**The real office.**

1. Give your `package.json` to [Many at once](https://restante-post.vercel.app/many). It finds the websites of the people behind your packages, or the GitHub page of the account where the code is today, and shares a sum between those it reaches with a dollar or more. One signature posts up to twenty letters, and one link tells all of them. Or write one address on the envelope, such as `github.com/somebody`, and press **Post it**. The page makes a test wallet for you, which takes about 20 seconds the first time.
2. Under **Sent**, take back what nobody has collected, one by one or twenty with one signature.
3. Be the owner of a real website. A free GitHub page is enough: open `https://restante-post.vercel.app/collect?for=YOUR-NAME.github.io`, press **Get my papers**, and commit the file that opens on GitHub. If you have no page there yet, the first button makes one. The rest goes by itself, in about two minutes. The certificate comes from Let's Encrypt and goes from your browser to the contract. Nothing of ours is in between.
4. Scroll down to **Try to cheat the clerk**. Three buttons take a real public certificate to the live contract, and it refuses each for its own reason. We have also sent the three as transactions, linked below.

**Our own first letter.** [goat-dev8.github.io](https://goat-dev8.github.io) is a page of ours, so that we could try both sides with a real certificate from Let's Encrypt. We sent the money and we collected it.

| UTC                |                                                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 25 December, 04:38 | [We post $5 to it, from a wallet that is not the owner’s](https://stellar.expert/explorer/testnet/tx/ef934de12e2a39d838337996152bd282e5778496866898540fe951781d5bd84c) |
| 25 December, 04:39 | [It shows its certificate and gets its account](https://stellar.expert/explorer/testnet/tx/81b2c8db435a1ebc7e3a00153ccdc1c08b6d5e6ed56bdbc579ad2898ec79b370)           |
| 25 December, 04:40 | [It registers an invoice for $2](https://stellar.expert/explorer/testnet/tx/d0efa91a3b5358694177dcb47fcfeb74da24884390c588627b84f84da1b0a011)                          |
| 25 December, 04:40 | [We pay that invoice, as a customer would](https://stellar.expert/explorer/testnet/tx/1b82b8e6832254b5570dc4764134a927d31767165e8ffc8c8655c2d28dc88f6c)                |
| 25 December, 04:40 | [We post $3 more. It is the owner’s at once](https://stellar.expert/explorer/testnet/tx/41340a41d8feb0a98a09336b290fdc6a7e988bd0ed231f9344a7f0c39a6c6e9e)              |
| 25 December, 18:13 | [It pays $1 out of that account, to its owner’s wallet](https://stellar.expert/explorer/testnet/tx/8441ad75eeb323aafeb4708496425b5d7ec706b4a5299e1c61e33319eaf3b1e4)   |

**Tried by [Mr-Ben-dev](https://github.com/Mr-Ben-dev).** On 25 December we posted [$5 in test dollars](https://stellar.expert/explorer/testnet/tx/d2a8ef0f8c86143fa75db26f66f226452fe2e69ddabc24198454e6d14726c21e) to `mr-ben-dev.github.io`. There was no page at that address yet. The page was made on the way, the file was committed at 20:05:16 UTC, and the contract [accepted the certificate](https://stellar.expert/explorer/testnet/tx/4ed38c2be2854c5f3c35e22cae17fe3074f741f1bca38d566b4375289b0abb34) at 20:06:14, 58 seconds later.

## What else the account of a website is good for

- **Invoices.** A website can register the invoices it sends. Whoever gets one [drops the file](https://restante-post.vercel.app/invoice), sees whether it is one of them, and pays it without typing an account number. It helps against a changed account number only where the sender takes part.
- **A card for a program.** An account that pays the websites you name, up to a limit a day, and nobody else. It works with x402 as it is, [through the public facilitator](https://stellar.expert/explorer/testnet/tx/8e76744cef1ed85f65dc282258f76184d5e7a370be9e1b9d349a62d686f610ab): `npm run paid-page` and `npm run pay` in `site` are both ends of that.
- **A name on Stellar.** The website can pay, sign for contracts, and log in at a cash desk to pay out to a bank, in its own name. When the site is sold, the account goes with it.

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

| Contract                       | What it does                                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| [`webcert`](contracts/webcert) | Reads a certificate and checks its P-384 signature. The network has no built-in check for that curve, so this one is written for it |
| [`clerk`](contracts/clerk)     | Knows two roots of Let's Encrypt from its first day and learns the authorities below them from anybody who shows their certificate  |
| [`counter`](contracts/counter) | Takes letters and claims, and knows who runs which website                                                                          |
| [`pobox`](contracts/pobox)     | The account of one website. Its address follows from the name. It has no key: it passes every question on to its keeper             |
| [`invoice`](contracts/invoice) | Which website sent which file                                                                                                       |
| [`card`](contracts/card)       | An account that pays only the websites on its list                                                                                  |
| [`porter`](contracts/porter)   | Brings up to twenty letters back to their sender with one signature                                                                 |

What it uses of Stellar: contract accounts whose signature is [delegated](contracts/pobox/src/lib.rs) to another account (CAP-71, protocol 27), addresses that exist before their contract does, `secp256r1` for the certificate's key, storage that pays its own rent in small parts (protocol 26), USDC, muxed addresses for exchanges, SEP-45 and SEP-24 for payouts, x402 for agents. The [page](site) has no server. It talks to Stellar and to Let's Encrypt. About a name that you type it asks the public name service, the register of its ending, and the website itself. For a `package.json` it asks npm, and for a page on GitHub it asks GitHub.

## What stops a thief

| They try                                                    | What happens                                                                                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The certificate of another website                          | [refused](https://stellar.expert/explorer/testnet/tx/76874960d7385f6056af0d5b7ed060c52aaaf455430370a2d32a5f299ea6b775): the name is not the one asked for                                    |
| A copy of the right certificate, which anybody can download | [refused](https://stellar.expert/explorer/testnet/tx/3144b7fc9bf337a8cfb4655199874b8382d7d5239da9a4804cd005ca2676c09a): not made in the last two hours, and there is no signature by its key |
| A certificate with one letter changed                       | [refused](https://stellar.expert/explorer/testnet/tx/bfd83b049a29aa4b8a08a5a1e440667a91f87667bdc1a9b778f807f7edb78064): the signature does not fit                                           |
| An owner's signature for another account                    | refused: the account is part of what was signed                                                                                                                                              |
| Breaking into a website that has an owner here              | seven days of waiting, 28 if the owner objects, and fresh papers of the owner end it                                                                                                         |

[docs/SECURITY.md](docs/SECURITY.md) says who is trusted with what, what cannot be repaired, and how it was tested.

## What it cannot do

- It proves who runs a website. It does not prove that the website belongs to the company you have in mind.
- Nobody outside this project has audited it. It runs on the test network. [docs/MAINNET.md](docs/MAINNET.md) has the steps and the costs for the main one.
- A plain transfer from another app cannot be recalled. A letter posted here can.
- Papers count for 90 days. After that new letters can be recalled until fresh ones are shown.
- 205 of the 2,000 best-known websites do not let Let's Encrypt make certificates for them, so their owners could not collect ([the list](docs/survey.csv), and `npm run survey -- 100` to check it). The page looks first and does not let you post to them.

## Check it

```bash
cd site && npm test                     # addresses, tables, certificates, the list of letters
npx playwright install chromium
npm run test:pages                      # presses the real buttons and moves test dollars, about two minutes
cd ../contracts && cargo test           # 112 tests
python tools/mutants.py                 # takes 134 rules away, one at a time, and sees that a test notices each
```

To build the contracts, get [stellar-cli 30 or newer](https://github.com/stellar/stellar-cli/releases) and run `stellar contract build`. What comes out has the same hashes as what runs: `sha256sum target/wasm32v1-none/release/*.wasm` and [`site/src/deployments.json`](site/src/deployments.json).

On the Stellar test network: [counter](https://stellar.expert/explorer/testnet/contract/CDO5AACONKIY5373HVB5XYP2P5JWCPELGLJKMQF7HQG5NLOOI6UXPVCE), [clerk](https://stellar.expert/explorer/testnet/contract/CB46NMQ57TTAVMHBY54JFJH5PGVYRIAOHKC5CGYNLLLQFO754GOPW6CY), [invoice](https://stellar.expert/explorer/testnet/contract/CDGED4DA7JRGVASDAH3625KX6VJTYASJHPB5RPQHLUOJIDJ4DALLWJ53), [porter](https://stellar.expert/explorer/testnet/contract/CA3WFS4ASARO2LWXR2RCAIPDKFYIP65R36RDEPZAN46TYUGQSP7H4GVZ). The practice office has [its own](https://stellar.expert/explorer/testnet/contract/CB2RXMYNCL7OFQWDNMOOQMAFDIBX6K76I37W5D6NRC3IIKGJ6G2KEFEQ), with the same code.

Restante has no connection with Let's Encrypt, GitHub or the Stellar Development Foundation. Code: MIT.
