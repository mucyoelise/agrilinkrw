"""Rwanda's 5 provinces and 30 districts (administrative structure in force since 2006).

Only these two levels are seeded because they are stable and well known. Lower levels (416
sectors, ~2,148 cells, ~14,837 villages) must be imported from an authoritative dataset rather
than typed from memory. ``official_code`` is intentionally left empty here.
"""

PROVINCES_AND_DISTRICTS: dict[str, list[str]] = {
    "Kigali City": ["Gasabo", "Kicukiro", "Nyarugenge"],
    "Eastern Province": [
        "Bugesera",
        "Gatsibo",
        "Kayonza",
        "Kirehe",
        "Ngoma",
        "Nyagatare",
        "Rwamagana",
    ],
    "Northern Province": ["Burera", "Gakenke", "Gicumbi", "Musanze", "Rulindo"],
    "Southern Province": [
        "Gisagara",
        "Huye",
        "Kamonyi",
        "Muhanga",
        "Nyamagabe",
        "Nyanza",
        "Nyaruguru",
        "Ruhango",
    ],
    "Western Province": [
        "Karongi",
        "Ngororero",
        "Nyabihu",
        "Nyamasheke",
        "Rubavu",
        "Rusizi",
        "Rutsiro",
    ],
}
