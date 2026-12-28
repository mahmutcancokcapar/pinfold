pub fn normalize_turkish(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_space = true;

    for ch in input.chars() {
        let mapped = match ch {
            'İ' | 'I' | 'ı' | 'i' => 'i',
            'Ğ' | 'ğ' => 'g',
            'Ü' | 'ü' => 'u',
            'Ş' | 'ş' => 's',
            'Ö' | 'ö' => 'o',
            'Ç' | 'ç' => 'c',
            'Â' | 'â' => 'a',
            'Î' | 'î' => 'i',
            'Û' | 'û' => 'u',
            c if c.is_alphanumeric() => c.to_ascii_lowercase(),
            _ => ' ',
        };

        if mapped == ' ' {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(mapped);
            prev_space = false;
        }
    }

    if out.ends_with(' ') {
        out.pop();
    }

    out
}

pub fn build_fts_query(raw: &str) -> Option<String> {
    let normalized = normalize_turkish(raw);
    let tokens: Vec<String> = normalized
        .split_whitespace()
        .filter(|token| !token.is_empty())
        .map(|token| format!("\"{}\"*", token))
        .collect();

    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" AND "))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_turkish_case_and_diacritics() {
        assert_eq!(normalize_turkish("İstanbul IĞDIR ığdır"), "istanbul igdir igdir");
        assert_eq!(normalize_turkish("Çağrı & Şükran — Özgür!"), "cagri sukran ozgur");
    }

    #[test]
    fn builds_prefix_fts_query() {
        assert_eq!(
            build_fts_query("  İstanbul   notu "),
            Some("\"istanbul\"* AND \"notu\"*".to_string())
        );
        assert_eq!(build_fts_query("   ---   "), None);
    }
}
