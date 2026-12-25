extern crate std;

use crate::{Porter, PorterClient};
use counter::{Counter, CounterClient, Item};
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, IntoVal, String, Vec,
};

const POBOX: &[u8] = include_bytes!("../../fixtures/pobox.wasm");

struct Round {
    env: Env,
    desk: CounterClient<'static>,
    porter: PorterClient<'static>,
    money: TokenClient<'static>,
    sender: Address,
}

fn round() -> Round {
    let env = Env::default();
    env.ledger().set_timestamp(1_000_000);
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let desk = env.register(Counter, (Address::generate(&env), env.deployer().upload_contract_wasm(POBOX), 100u64));
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let sender = Address::generate(&env);
    StellarAssetClient::new(&env, &asset).mint(&sender, &1_000);
    Round {
        porter: PorterClient::new(&env, &env.register(Porter, (desk.clone(),))),
        desk: CounterClient::new(&env, &desk),
        money: TokenClient::new(&env, &asset),
        sender,
        env,
    }
}

impl Round {
    fn s(&self, x: &str) -> String {
        String::from_str(&self.env, x)
    }
    fn post(&self, from: &Address, name: &str, amount: i128, firm: u64) -> (String, u64) {
        let item = Item { name: self.s(name), amount, note: self.s(""), firm, mark: amount as u64 };
        (self.s(name), self.desk.post(from, &self.money.address, &item).unwrap())
    }
    fn held(&self, name: &str) -> i128 {
        self.money.balance(&self.desk.address(&self.s(name)))
    }
}

#[test]
fn a_whole_round_comes_back_with_one_call() {
    let r = round();
    let mut letters = Vec::new(&r.env);
    for i in 0..20 {
        letters.push_back(r.post(&r.sender, &std::format!("s{i}.example"), 10 + i, 0));
    }
    assert_eq!(r.money.balance(&r.sender), 1_000 - 390);
    let back = r.porter.fetch(&r.sender, &letters);
    assert_eq!(back.len(), 20);
    assert!(back.iter().all(|b| b));
    assert_eq!(r.money.balance(&r.sender), 1_000);
    // A second time there is nothing to bring.
    assert!(r.porter.fetch(&r.sender, &letters).iter().all(|b| !b));
    assert_eq!(r.money.balance(&r.sender), 1_000);
}

#[test]
fn what_cannot_come_back_does_not_hold_up_the_rest() {
    let r = round();
    let other = Address::generate(&r.env);
    StellarAssetClient::new(&r.env, &r.money.address).mint(&other, &100);
    let list = vec![
        &r.env,
        r.post(&r.sender, "promised.example", 5, 2_000_000),
        r.post(&other, "of-another.example", 6, 0),
        (r.s("promised.example"), 77),
        (r.s("never-seen.example"), 1),
        r.post(&r.sender, "good.example", 7, 0),
    ];
    // Whoever sent it gets it. The porter asks for the approval of the one who calls, and the account for that of the sender,
    // so only the last one comes back when nobody else signs.
    let fetch = MockAuthInvoke {
        contract: &r.porter.address,
        fn_name: "fetch",
        args: (r.sender.clone(), list.clone()).into_val(&r.env),
        sub_invokes: &[MockAuthInvoke {
            contract: &r.desk.address(&r.s("good.example")),
            fn_name: "recall",
            args: (list.get(4).unwrap().1,).into_val(&r.env),
            sub_invokes: &[],
        }],
    };
    r.env.set_auths(&[]);
    let back = r.porter.mock_auths(&[MockAuth { address: &r.sender, invoke: &fetch }]).fetch(&r.sender, &list);
    assert_eq!(back, vec![&r.env, false, false, false, false, true]);
    assert_eq!((r.held("promised.example"), r.held("of-another.example"), r.held("good.example")), (5, 6, 0));
    assert_eq!(r.money.balance(&r.sender), 995);
}

#[test]
#[should_panic]
fn nobody_sends_the_porter_for_somebody_else() {
    let r = round();
    let letter = r.post(&r.sender, "good.example", 7, 0);
    r.env.set_auths(&[]);
    r.porter.fetch(&r.sender, &vec![&r.env, letter]);
}
