//! A small strict reader for DER. It never follows a length past the end and never recurses on what it reads.

pub type Read<T> = Option<T>;

#[derive(Clone, Copy)]
pub struct Der<'a>(pub &'a [u8]);

impl<'a> Der<'a> {
    /// The next element: its tag, its content, and the element with its header.
    pub fn any(&mut self) -> Read<(u8, &'a [u8], &'a [u8])> {
        let b = self.0;
        let tag = *b.first()?;
        let first = *b.get(1)? as usize;
        let (head, len) = match first {
            0..=127 => (2, first),
            // DER wants the shortest form, so a long form that could be shorter is refused.
            0x81 => (3, Some(*b.get(2)? as usize).filter(|n| *n > 127)?),
            0x82 => (4, Some((*b.get(2)? as usize) << 8 | *b.get(3)? as usize).filter(|n| *n > 255)?),
            _ => return None,
        };
        let all = b.get(..head + len)?;
        self.0 = &b[head + len..];
        Some((tag, &all[head..], all))
    }

    /// The content of the next element, which must have this tag.
    pub fn tag(&mut self, want: u8) -> Read<&'a [u8]> {
        let (t, c, _) = self.any()?;
        (t == want).then_some(c)
    }

    /// A yes that may be missing. DER writes yes in one way, and never writes no.
    pub fn yes(&mut self) -> Read<bool> {
        if self.0.first() != Some(&1) {
            return Some(false);
        }
        (self.tag(1)? == [0xff]).then_some(true)
    }

    pub fn end(&self) -> bool {
        self.0.is_empty()
    }
}

/// An ECDSA signature SEQUENCE { r, s } as two numbers of 48 bytes.
pub fn ecdsa(b: &[u8]) -> Read<([u8; 48], [u8; 48])> {
    let mut outer = Der(b);
    let mut d = Der(outer.tag(0x30)?);
    let mut one = || {
        let mut v = d.tag(2)?;
        if v.first()? & 0x80 != 0 {
            return None; // negative
        }
        if v[0] == 0 {
            // A zero in front only keeps a number from looking negative. Anywhere else it is a second spelling.
            v = &v[1..];
            if v.first()? & 0x80 == 0 {
                return None;
            }
        }
        let mut o = [0u8; 48];
        o[48usize.checked_sub(v.len())?..].copy_from_slice(v);
        Some(o)
    };
    let pair = (one()?, one()?);
    (d.end() && outer.end()).then_some(pair)
}

/// Seconds since 1970 from "YYYYMMDDhhmmssZ" or "YYMMDDhhmmssZ".
pub fn time(tag: u8, b: &[u8]) -> Read<u64> {
    let (year, t) = match (tag, b.len()) {
        (0x18, 15) => (num(&b[..4])?, &b[4..]),
        // Two digits: 50 to 99 mean the last century, which no certificate here comes from.
        (0x17, 13) => (2000 + num(&b[..2]).filter(|y| *y < 50)?, &b[2..]),
        _ => return None,
    };
    let (m, d) = (num(&t[..2])?, num(&t[2..4])?);
    let (h, i, s) = (num(&t[4..6])?, num(&t[6..8])?, num(&t[8..10])?);
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let longest = match m {
        2 => 28 + leap as u64,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    if t[10] != b'Z' || !(1970..2200).contains(&year) || !(1..=12).contains(&m) || !(1..=longest).contains(&d) {
        return None;
    }
    if h > 23 || i > 59 || s > 59 {
        return None;
    }
    // Days in the civil calendar, counting years from March.
    let (y, m) = if m > 2 { (year, m - 3) } else { (year - 1, m + 9) };
    let days = 365 * y + y / 4 - y / 100 + y / 400 + (153 * m + 2) / 5 + d - 1 - 719_468;
    Some(days * 86_400 + h * 3600 + i * 60 + s)
}

fn num(b: &[u8]) -> Read<u64> {
    b.iter().try_fold(0u64, |n, c| c.is_ascii_digit().then(|| n * 10 + (c - b'0') as u64))
}
