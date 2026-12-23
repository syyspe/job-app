"""What each agent has to return: JSON schemas for --json-schema."""


def report(**properties):
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


DONE_OR_BLOCKED = report(
    status={"enum": ["done", "blocked"]},
    reason={"type": "string", "description": "Why it is blocked; empty when done"},
)
DOCS = {
    **DONE_OR_BLOCKED["properties"],
    "summary": {"type": "string", "description": "For the PR; empty when blocked"},
}
FINDINGS = {"type": "array", "items": {"type": "string"}}
FOUND = {**FINDINGS, "description": "Problems this stream didn't cause; most often empty"}
SCHEMAS = {
    "autopilot-plan": DONE_OR_BLOCKED,
    "autopilot-build": DONE_OR_BLOCKED,
    "autopilot-docs": report(**DOCS),
    "autopilot-plan-check": report(
        verdict={"enum": ["PASS", "FAIL"]},
        findings=FINDINGS,
        found=FOUND,
    ),
    "verifier": report(
        verdict={"enum": ["PASS", "PASS WITH CONCERNS", "FAIL"]},
        findings=FINDINGS,
        found=FOUND,
    ),
    "autopilot-review": report(important=FINDINGS, nits=FINDINGS, found=FOUND),
}
