# On the main network

Everything is ready for it, and nothing is there yet. This is what it takes.

## What it costs

Counted by the main network itself on 25 December 2026, without sending anything (`npm run deploy -- mainnet`):

| Once                          | XLM       |
| ----------------------------- | --------- |
| Upload the code of the clerk  | 65.9      |
| … of the counter              | 21.0      |
| … of the account of a website | 19.1      |
| … of the invoice desk         | 11.2      |
| … of a spending card          | 13.6      |
| **Together**                  | **130.8** |

That includes storage for the first 120 days. Creating the contracts and teaching the clerk three authorities adds a few XLM.

| Every year                                     | XLM       |
| ---------------------------------------------- | --------- |
| Keep all of that code in storage               | about 400 |
| Keep the account and the record of one website | about 0.5 |

The code is the dear part, and it costs the same for ten websites as for a million. `npm run keep -- mainnet` shows what is due and pays it with `--spend`. Once the code has less than two months left, each call pays for up to a day of it. If hardly anybody calls and nobody runs `keep`, the network puts the code away. Nothing is lost then, but the next caller has to pay for four months at once. The page refuses to do that to a visitor and says why.

| Each time (measured on the test network)                            | XLM   |
| ------------------------------------------------------------------- | ----- |
| Post the first letter to a website, which puts its account in place | 0.15  |
| Post to a website that has an owner here                            | 0.001 |
| Claim a website                                                     | 0.09  |
| Pay from the account of a website                                   | 0.01  |
| Register an invoice                                                 | 0.10  |

## Before the first real dollar

1. **Read [SECURITY.md](SECURITY.md).** Nobody outside this project has audited the contracts. Until somebody has, keep the amounts small.
2. **Build and compare.** `cd contracts && stellar contract build && cargo test`. The page and the tools know the contracts by the hash of their code, so what you have built is what will run.
3. **Decide the waiting time.** Seven days is the default. `WAIT` changes it, and it cannot be changed later: the contracts have no administrator.

## Do it

```bash
cd site && npm ci
SECRET=S… npm run deploy -- mainnet            # says what it would cost, and stops
SECRET=S… npm run deploy -- mainnet --spend    # does it, reads everything back, writes src/deployments.json
VITE_NETWORK=mainnet npm run build             # the page for the main network
```

On the main network the page asks for a wallet of your own (Varial, which was called Freighter, or Albedo) and never makes one. Test money, sample invoices and the word "test" are gone.

To offer payouts to a bank, build with `VITE_ANCHOR=` and the domain of a cash desk that lets contracts log in (SEP-45). Without one the page does not show that button.

## Every month

```bash
SECRET=S… npm run keep -- mainnet                        # what is due
SECRET=S… npm run keep -- mainnet example.com --spend    # pays it, and for one website too
```

## On the server of a website

The proof of a website lasts 90 days. A server can show each new certificate by itself. The contract takes only the kind that lives 45 days, so ask for that kind once (certbot 4 or newer). Every renewal is of the same kind then:

```bash
certbot certonly --key-type ecdsa --preferred-profile tlsserver -d example.com
```

And let every renewal be shown:

```bash
certbot renew --deploy-hook 'cd /opt/restante/site && SECRET=S… npm run claim -- mainnet G…'
```

`G…` keeps the website. `SECRET` only pays the fee, so it can belong to a wallet with a few XLM and nothing else. The key of the certificate stays on the server.

If somebody else ever shows papers for your website, you have seven days, or 28 if you object. This tells you, and also when the papers run out or money is waiting. It needs no key:

```bash
0 9 * * * cd /opt/restante/site && O=$(npm run --silent watch -- mainnet example.com 2>&1) || echo "$O" | mail -s Restante you@example.com
```
