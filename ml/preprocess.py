"""Reproducible text preprocessing and PII redaction for civic grievances.

Implements Section 2.4 of the project specification:
- Unicode normalization
- Direct identifier redaction (phone numbers, emails, 12-digit ID numbers)
- Whitespace and case normalization
- Domain-aware tokenization preserving civic negation/short-complaint terms
"""

from __future__ import annotations

import re
import unicodedata

# Preserve critical negation and civic symptom words that generic stopword lists strip.
PRESERVED_CIVIC_TERMS = {
    "no",
    "not",
    "never",
    "none",
    "off",
    "out",
    "over",
    "down",
    "up",
    "since",
    "days",
    "near",
    "water",
    "light",
    "power",
    "road",
    "drain",
    "waste",
    "health",
}

GENERIC_STOPWORDS = {
    "a",
    "an",
    "the",
    "is",
    "am",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "have",
    "has",
    "had",
    "do",
    "does",
    "did",
    "will",
    "would",
    "shall",
    "should",
    "can",
    "could",
    "may",
    "might",
    "must",
    "i",
    "we",
    "you",
    "they",
    "he",
    "she",
    "it",
    "my",
    "our",
    "your",
    "their",
    "this",
    "that",
    "these",
    "those",
    "to",
    "from",
    "in",
    "on",
    "at",
    "by",
    "for",
    "with",
    "of",
    "and",
    "or",
    "but",
    "so",
    "if",
    "as",
    "please",
    "kindly",
    "sir",
    "madam",
    "hello",
    "hi",
    "dear",
    "regarding",
} - PRESERVED_CIVIC_TERMS

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4}\b")
_AADHAAR_LIKE_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_MULTISPACE_RE = re.compile(r"\s+")
_NON_ALNUM_RE = re.compile(r"[^a-z0-9\s]")


def redact_pii(text: str) -> tuple[str, list[str]]:
    """Redact direct personal identifiers before storage/training/inference.

    Returns (redacted_text, list_of_redaction_types_applied).
    """
    applied: list[str] = []
    cleaned = text

    if _EMAIL_RE.search(cleaned):
        cleaned = _EMAIL_RE.sub(" [EMAIL] ", cleaned)
        applied.append("email")
    if _AADHAAR_LIKE_RE.search(cleaned):
        cleaned = _AADHAAR_LIKE_RE.sub(" [ID_NUMBER] ", cleaned)
        applied.append("id_number")
    if _PHONE_RE.search(cleaned):
        cleaned = _PHONE_RE.sub(" [PHONE] ", cleaned)
        applied.append("phone")

    cleaned = _MULTISPACE_RE.sub(" ", cleaned).strip()
    return cleaned, applied


def preprocess_text(text: str, remove_stopwords: bool = True) -> str:
    """Normalize and clean complaint text identically for training and inference."""
    if not isinstance(text, str):
        return ""

    # 1. Unicode normalization (NFKC)
    normalized = unicodedata.normalize("NFKC", text)

    # 2. Direct PII redaction
    redacted, _ = redact_pii(normalized)

    # 3. Lowercase and remove punctuation except alphanumerics/spaces
    lowered = redacted.lower()
    alnum_only = _NON_ALNUM_RE.sub(" ", lowered)
    tokens = [tok for tok in alnum_only.split() if len(tok) > 1]

    if remove_stopwords:
        tokens = [tok for tok in tokens if tok not in GENERIC_STOPWORDS]

    return " ".join(tokens)


def validate_complaint_text(text: str | None, min_chars: int = 8, max_chars: int = 2000) -> tuple[bool, str | None]:
    """Validate incoming citizen complaint text per FR-02 / TC-03."""
    if text is None or not isinstance(text, str):
        return False, "Complaint description is required."
    stripped = text.strip()
    if not stripped:
        return False, "Complaint description cannot be blank."
    if len(stripped) < min_chars:
        return False, f"Complaint description must be at least {min_chars} characters long."
    if len(stripped) > max_chars:
        return False, f"Complaint description cannot exceed {max_chars} characters."
    if not any(ch.isalpha() for ch in stripped):
        return False, "Complaint description must contain descriptive words, not only numbers or symbols."
    return True, None
