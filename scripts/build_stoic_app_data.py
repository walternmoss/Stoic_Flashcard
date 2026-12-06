import json
import re
import unicodedata
from pathlib import Path

# Key Stoic philosophical concepts to auto-tag across lemmas, translations, and notes
STOIC_CONCEPT_RULES: list[tuple[str, str, list[str]]] = [
    ("dichotomy_of_control", "Dichotomy of Control", [r"ἐφʼ ἡμῖν", r"ἐπὶ σοί", r"ἐπʼ ἐμοί", r"up to us", r"within our power", r"outside our control", r"dichotomy of control"]),
    ("nature_logos", "Nature & Logos", [r"φύσ", r"λόγ", r"κόσμ", r"ὅλ", r"according to nature", r"contrary to nature", r"universal reason", r"logos"]),
    ("ruling_faculty", "Ruling Faculty (Hegemonikon)", [r"ἡγεμονικ", r"προαίρεσ", r"νοῦ", r"διάνοι", r"ψυχ", r"ruling faculty", r"reasoned choice"]),
    ("impressions_assent", "Impressions & Assent", [r"φαντασ", r"ὑπόληψ", r"δόγμ", r"συγκατάθεσ", r"impression", r"opinion", r"assent", r"judgment"]),
    ("desire_impulse", "Desire, Aversion & Impulse", [r"ὄρεξ", r"ἔκκλισ", r"ὁρμ", r"ὑπεξαίρεσ", r"desire", r"aversion", r"impulse", r"reservation"]),
    ("virtue_indifferents", "Virtue & Indifferents", [r"ἀρετ", r"ἀγαθ", r"κακ", r"καλ", r"ἀδιάφορ", r"καθῆκ", r"virtue", r"indifferent", r"duty", r"appropriate"]),
    ("fate_providence", "Fate & Providence", [r"εἱμαρμέν", r"πρόνοι", r"θε", r"μοῖρ", r"fate", r"providence", r"divine"]),
    ("mortality_flux", "Mortality & Flux", [r"θάνατ", r"ἀποθνῄσκ", r"μεταβολ", r"αἰών", r"memento mori", r"flux", r"ephemeral", r"death"]),
]


def detect_stoic_tags(headword: str, lemma: str | None, translation: str, notes: str | None) -> list[str]:
    haystack = " ".join(
        part for part in [headword, lemma or "", translation, notes or ""] if part
    ).lower()
    matched: list[str] = []
    for tag_id, _label, patterns in STOIC_CONCEPT_RULES:
        for pat in patterns:
            if re.search(pat, haystack):
                matched.append(tag_id)
                break
    return matched


def frequency_tier_tag(total_count: int) -> str:
    if total_count >= 20:
        return "freq_core_20plus"
    if total_count >= 10:
        return "freq_high_10_19"
    if total_count >= 3:
        return "freq_mid_3_9"
    return "freq_rare_1_2"


def corpus_presence_tag(med_cnt: int, ench_cnt: int) -> str:
    if med_cnt > 0 and ench_cnt > 0:
        return "corpus_both"
    if med_cnt > 0:
        return "corpus_meditations"
    return "corpus_enchiridion"


def build_unified_dataset(
    words_path: Path,
    phrases_path: Path,
    out_lexicon_path: Path,
    out_config_path: Path,
) -> None:
    words = json.loads(words_path.read_text(encoding="utf-8"))
    phrases = json.loads(phrases_path.read_text(encoding="utf-8")) if phrases_path.exists() else []

    unified: list[dict] = []

    for idx, row in enumerate(words, start=1):
        headword = unicodedata.normalize("NFC", row["word"].strip())
        lemma = row.get("lemma")
        med_cnt = int(row.get("meditations_count") or 0)
        ench_cnt = int(row.get("enchiridion_count") or 0)
        total_cnt = med_cnt + ench_cnt
        pos = row.get("pos") or "other"
        morphology = row.get("morphology")
        gender = row.get("gender")
        number = row.get("number")
        case = row.get("case")
        declension = row.get("declension")
        translation = (row.get("translation") or "").strip()
        notes = row.get("notes")

        tags: list[str] = [
            "type_word",
            f"pos_{pos}",
            frequency_tier_tag(total_cnt),
            corpus_presence_tag(med_cnt, ench_cnt),
        ]
        if case:
            tags.append(f"case_{case}")
        if number:
            tags.append(f"num_{number}")
        if gender:
            tags.append(f"gen_{gender}")
        if declension:
            decl_slug = declension.replace("/", "_")
            tags.append(f"decl_{decl_slug}")
        if morphology and "elided" in morphology.lower():
            tags.append("morph_elided")
        if morphology and "participle" in morphology.lower():
            tags.append("morph_participle")
        if morphology and "infinitive" in morphology.lower():
            tags.append("morph_infinitive")
        if morphology and "imperative" in morphology.lower():
            tags.append("morph_imperative")

        tags.extend(detect_stoic_tags(headword, lemma, translation, notes))

        unified.append(
            {
                "id": f"w_{idx:04d}",
                "entry_type": "word",
                "headword": headword,
                "lemma": lemma,
                "meditations_count": med_cnt,
                "enchiridion_count": ench_cnt,
                "total_count": total_cnt,
                "pos": pos,
                "morphology": morphology,
                "gender": gender,
                "number": number,
                "case": case,
                "declension": declension,
                "translation": translation,
                "notes": notes,
                "tags": sorted(set(tags)),
            }
        )

    for idx, row in enumerate(phrases, start=1):
        headword = unicodedata.normalize("NFC", row["phrase"].strip())
        med_cnt = int(row.get("meditations_count") or 0)
        ench_cnt = int(row.get("enchiridion_count") or 0)
        total_cnt = med_cnt + ench_cnt
        grammar_pattern = row.get("grammar_pattern")
        translation = (row.get("translation") or "").strip()
        notes = row.get("notes")
        is_elided = bool(row.get("is_elided_collocation"))

        tags = [
            "type_phrase",
            "pos_phrase",
            frequency_tier_tag(total_cnt),
            corpus_presence_tag(med_cnt, ench_cnt),
        ]
        if is_elided:
            tags.append("morph_elided")
        tags.extend(detect_stoic_tags(headword, None, translation, notes))

        unified.append(
            {
                "id": f"p_{idx:03d}",
                "entry_type": "phrase",
                "headword": headword,
                "lemma": headword,
                "meditations_count": med_cnt,
                "enchiridion_count": ench_cnt,
                "total_count": total_cnt,
                "pos": "phrase",
                "morphology": grammar_pattern,
                "gender": None,
                "number": None,
                "case": None,
                "declension": None,
                "translation": translation,
                "notes": notes,
                "tags": sorted(set(tags)),
            }
        )

    # Sort globally by descending total_count, then Greek NFD order
    unified.sort(
        key=lambda item: (
            -item["total_count"],
            unicodedata.normalize("NFD", item["headword"]),
        )
    )

    out_lexicon_path.parent.mkdir(parents=True, exist_ok=True)
    out_lexicon_path.write_text(
        json.dumps(unified, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    config = {
        "app_title": "Stoic Greek Lexicon & Practice Studio",
        "app_subtitle": "Inflected forms & idiomatic phrases from Marcus Aurelius and Epictetus",
        "modes": [
            {"id": "flashcards", "label": "3D Flashcards"},
            {"id": "multiple_choice", "label": "Multiple Choice"},
            {"id": "morphology_drill", "label": "Parsing Drill"},
            {"id": "browse_table", "label": "Lexicon Table"},
        ],
        "tag_groups": [
            {
                "id": "entry_type",
                "label": "Entry Type",
                "tags": [
                    {"id": "type_word", "label": "Inflected Words"},
                    {"id": "type_phrase", "label": "Stoic Phrases & Collocations"},
                ],
            },
            {
                "id": "frequency",
                "label": "Frequency Tier",
                "tags": [
                    {"id": "freq_core_20plus", "label": "Core (20+ uses)"},
                    {"id": "freq_high_10_19", "label": "High (10–19 uses)"},
                    {"id": "freq_mid_3_9", "label": "Recurring (3–9 uses)"},
                    {"id": "freq_rare_1_2", "label": "Rare (1–2 uses)"},
                ],
            },
            {
                "id": "corpus",
                "label": "Source Text",
                "tags": [
                    {"id": "corpus_both", "label": "Shared (Both Texts)"},
                    {"id": "corpus_meditations", "label": "Meditations Only"},
                    {"id": "corpus_enchiridion", "label": "Enchiridion Only"},
                ],
            },
            {
                "id": "stoic_themes",
                "label": "Stoic Concepts",
                "tags": [
                    {"id": "dichotomy_of_control", "label": "Dichotomy of Control"},
                    {"id": "nature_logos", "label": "Nature & Logos"},
                    {"id": "ruling_faculty", "label": "Ruling Faculty (Hegemonikon)"},
                    {"id": "impressions_assent", "label": "Impressions & Assent"},
                    {"id": "desire_impulse", "label": "Desire, Aversion & Impulse"},
                    {"id": "virtue_indifferents", "label": "Virtue & Indifferents"},
                    {"id": "fate_providence", "label": "Fate & Providence"},
                    {"id": "mortality_flux", "label": "Mortality & Flux"},
                ],
            },
            {
                "id": "pos",
                "label": "Part of Speech",
                "tags": [
                    {"id": "pos_noun", "label": "Noun"},
                    {"id": "pos_verb", "label": "Verb"},
                    {"id": "pos_adj", "label": "Adjective / Participle"},
                    {"id": "pos_pron", "label": "Pronoun"},
                    {"id": "pos_art", "label": "Article"},
                    {"id": "pos_prep", "label": "Preposition"},
                    {"id": "pos_adv", "label": "Adverb"},
                    {"id": "pos_conj", "label": "Conjunction"},
                    {"id": "pos_part", "label": "Particle"},
                    {"id": "pos_interj", "label": "Interjection"},
                    {"id": "pos_phrase", "label": "Phrase"},
                ],
            },
            {
                "id": "grammar_case",
                "label": "Case",
                "tags": [
                    {"id": "case_nominative", "label": "Nominative"},
                    {"id": "case_genitive", "label": "Genitive"},
                    {"id": "case_dative", "label": "Dative"},
                    {"id": "case_accusative", "label": "Accusative"},
                    {"id": "case_vocative", "label": "Vocative"},
                ],
            },
            {
                "id": "grammar_num_gen",
                "label": "Number & Gender",
                "tags": [
                    {"id": "num_singular", "label": "Singular"},
                    {"id": "num_plural", "label": "Plural"},
                    {"id": "gen_masculine", "label": "Masculine"},
                    {"id": "gen_feminine", "label": "Feminine"},
                    {"id": "gen_neuter", "label": "Neuter"},
                ],
            },
            {
                "id": "grammar_forms",
                "label": "Special Forms & Declension",
                "tags": [
                    {"id": "morph_participle", "label": "Participle"},
                    {"id": "morph_infinitive", "label": "Infinitive"},
                    {"id": "morph_imperative", "label": "Imperative"},
                    {"id": "morph_elided", "label": "Elided Form"},
                    {"id": "decl_1st", "label": "1st Declension"},
                    {"id": "decl_2nd", "label": "2nd Declension"},
                    {"id": "decl_3rd", "label": "3rd Declension"},
                    {"id": "decl_pronoun_article", "label": "Pronoun / Article"},
                ],
            },
        ],
    }

    out_config_path.write_text(
        json.dumps(config, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Wrote {len(unified)} unified Stoic entries to {out_lexicon_path} and config to {out_config_path}")


if __name__ == "__main__":
    build_unified_dataset(
        words_path=Path("stoic_greek_forms_enriched.json"),
        phrases_path=Path("stoic_greek_phrases_enriched.json"),
        out_lexicon_path=Path("data/stoic_lexicon.json"),
        out_config_path=Path("data/config.json"),
    )
