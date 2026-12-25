//! The one spelling of a web address that counts.

/// Longest web address there is.
pub const LONGEST: usize = 253;

/// Small letters, digits and hyphens in at least two parts. The last part of a name is never a number, so `10.0.0.1` is
/// not one. Everything else is refused, not corrected: one website must have one name here.
pub fn is_web_address(b: &[u8]) -> bool {
    let mut labels = 0;
    let mut last: &[u8] = &[];
    for l in b.split(|c| *c == b'.') {
        let edge = |c: Option<&u8>| c.is_some_and(|c| *c != b'-');
        if l.len() > 63 || !edge(l.first()) || !edge(l.last()) {
            return false;
        }
        if !l.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-') {
            return false;
        }
        labels += 1;
        last = l;
    }
    b.len() <= LONGEST && labels > 1 && !last.iter().all(|c| c.is_ascii_digit())
}

#[cfg(test)]
mod test {
    use super::is_web_address;

    #[test]
    fn one_website_has_one_spelling() {
        for good in
            ["example.com", "a.b.c.example.co.uk", "xn--bcher-kva.example", "1and1.com", "a-b.io", "3.14.pi.net"]
        {
            assert!(is_web_address(good.as_bytes()), "{good}");
        }
        for bad in [
            "",
            "com",
            ".com",
            "example.",
            "example..com",
            "Example.com",
            "exa mple.com",
            "-a.com",
            "a-.com",
            "10.0.0.1",
            "a.b.7",
            "*.example.com",
            "example.com\0",
            "bücher.example",
            "a_b.com",
            "http://a.com",
            "a.com:80",
        ] {
            assert!(!is_web_address(bad.as_bytes()), "{bad}");
        }
        let long = [b'a'; 64];
        assert!(!is_web_address(&[&long[..], b".com"].concat()));
        assert!(is_web_address(&[&long[..63], b".com"].concat()));
    }

    #[test]
    fn a_name_of_254_letters_is_too_long() {
        let mut name = std::vec::Vec::new();
        for _ in 0..4 {
            name.extend_from_slice(&[b'a'; 62]);
            name.push(b'.');
        }
        name.push(b'c');
        assert_eq!(name.len(), 253);
        assert!(is_web_address(&name));
        name.push(b'c');
        assert!(!is_web_address(&name));
    }

    extern crate std;
}
