# Restante

Send money to a website, even one that has never heard of you.

For a hundred years you could write to somebody without knowing where they lived. You wrote their name and two words, *poste restante*, and the post office held the letter until they came with their papers. Restante is that counter, for dollars on Stellar. The name on the envelope is a web address, and the papers are the website's own certificate.

**Live on the test network: <https://restante-post.vercel.app>**

## See it work

Open the live page, or run it yourself with Node 22 or newer. No keys, no accounts, no settings.

```bash
cd site
npm ci
npm run dev        # http://localhost:4300
```

1. **Write** a web address on the envelope, choose a stamp, press **Post it**. The page makes a test wallet for you. The first time takes about 20 seconds, then about 7.
2. **Return to sender** brings the money back, for as long as nobody has called for it.
3. Scroll down to **Try to cheat the clerk**. Three buttons take a real public certificate to the live contract, and it refuses each one for its own reason.

## Be the owner

You need a website. A free GitHub page is enough: `your-name.github.io`.

1. Post $5 to it, then open **Collect** and write its address.
2. Press **Get my papers**. Your browser asks Let's Encrypt for a certificate directly.
3. Press **Add the file on GitHub**. It opens filled in. Commit it, wait a minute, press **It is there**.

The contract reads the certificate, and the money is yours. After that, new money for the address goes straight to you.

## How it works

```mermaid
sequenceDiagram
    participant S as Sender
    participant C as Counter contract
    participant O as Owner's browser
    participant L as Let's Encrypt
    S->>C: post $5 to example.com
    Note over C: held, and the sender can recall it
    O->>L: a certificate for example.com, please
    L->>O: prove it (a file, or a name record)
    L->>O: certificate, made just now
    O->>C: claim (certificate, signature by its key)
    Note over C: the Clerk checks the chain by itself
    C->>O: hand over $5
```

| Part | What it does |
|---|---|
| [`contracts/webcert`](contracts/webcert) | Reads a certificate and checks its P-384 signature. The network has no built-in check for that curve, so this one is written for it |
| [`contracts/clerk`](contracts/clerk) | Knows the root key of Let's Encrypt from its first day and learns the authorities below it |
| [`contracts/counter`](contracts/counter) | Holds the money, takes claims, hands it over |
| [`contracts/pobox`](contracts/pobox) | The box of one web address. Its Stellar address follows from the name, so any wallet can pay it before the owner knows |
| [`site`](site) | The page. It has no server: it talks to Stellar, to Let's Encrypt and to the public name service |

A claim used 41.9 million of the 400 million instructions that the network allows in one transaction, and cost 0.11 XLM. The very first claim after new code is uploaded also pays to store that code for 120 days, about 19 XLM.

## What stops a thief

| They try | The contract says |
|---|---|
| The certificate of another website | `5` the name is not the one asked for |
| A copy of the right certificate, which anybody can download | `6` it was not made in the last two hours |
| A certificate with one letter changed | `4` the signature does not fit |
| A fresh certificate without its key | the network refuses the signature |
| Sending an owner's signature to another account | the account is part of what was signed |
| Taking over a website that has an owner here | a seven-day wait, which the owner ends by showing papers again |

## What it cannot do

- It proves who runs a website. It does not prove that the website belongs to the company you have in mind.
- A site can forbid Let's Encrypt in its name records. The page looks first, and does not let you post to such a site.
- Money that another wallet sends straight to a box has no way back. Money posted through the page has.
- Papers count for one year. After that, new money is held until somebody shows new ones.
- It runs on the Stellar test network with test dollars, and nobody has audited it.

## Check it

```bash
cd site && npm test && npm run build
cd contracts && stellar contract build && cargo test     # stellar-cli 30 or newer
```

The contract tests change every byte of a real certificate, one after the other, and see that none passes. They also call everything in random order and see that no money is made or lost.

On the Stellar test network: [counter](https://stellar.expert/explorer/testnet/contract/CALKFYY5HFQJ5VQ2WNPCEBPA6TKKLDSZ4UQFSP4S4HMEW44WYB2YK4PD), [clerk](https://stellar.expert/explorer/testnet/contract/CCQHWYQ6MBI47KM7QQQ7AQGFIG2OB4TB7CWB5FSG5V4C3UCHPPP3NNSD).

Restante has no connection with Let's Encrypt or GitHub. Code: MIT.
