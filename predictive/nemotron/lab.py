"""Experimental synthetic-only Nemotron adapter. No production files or identifiers."""
import argparse
import http.client
import json
import time

MODEL = "nemotron-4b-lab"
HOST, PORT = "127.0.0.1", 8091
MAX_RESPONSE = 65536
CATALOG = {
    "CHECK_MEASUREMENTS": ("Validate fuel and activity measurements", "Conferir litros, km/horas e consistência dos registros."),
    "CHECK_TARGET": ("Verify historical target", "Conferir a meta histórica aplicável."),
    "CHECK_CONTEXT": ("Verify comparable route, category and load", "Verificar mudanças de rota, categoria e carga."),
    "CHECK_MAINTENANCE": ("Review maintenance records and inspect if warranted", "Consultar histórico de manutenção e avaliar necessidade de inspeção."),
    "CHECK_DRIVING": ("Review telemetry and operating conditions without assigning blame", "Conferir telemetria e condições de condução, sem atribuir culpa."),
}
CASES = {
    "SYN-01": {"recent_efficiency_pct": 82, "previous_efficiency_pct": 96, "limit_pct": 90, "observations": 7, "maintenance_evidence": False, "context_changed": False, "measurement_anomaly": False},
    "SYN-02": {"recent_efficiency_pct": 71, "previous_efficiency_pct": 94, "limit_pct": 95, "observations": 2, "maintenance_evidence": False, "context_changed": True, "measurement_anomaly": True},
    "SYN-03": {"recent_efficiency_pct": 91, "previous_efficiency_pct": 94, "limit_pct": 93, "observations": 6, "maintenance_evidence": True, "context_changed": False, "measurement_anomaly": False},
}
def allowed_actions(case):
    actions = ["CHECK_MEASUREMENTS", "CHECK_TARGET", "CHECK_CONTEXT"]
    if case["observations"] >= 5 and not case["context_changed"] and not case["measurement_anomaly"]:
        actions.append("CHECK_DRIVING")
        if case["maintenance_evidence"]:
            actions.append("CHECK_MAINTENANCE")
    return actions

def validate(case, raw):
    if not isinstance(raw, str) or len(raw) > 4096:
        raise ValueError("Invalid response size/type")
    result = json.loads(raw)
    if type(result) is not dict or set(result) != {"actions"}:
        raise ValueError("Unexpected response keys")
    actions = result["actions"]
    if type(actions) is not list or not 1 <= len(actions) <= 3:
        raise ValueError("Expected one to three action codes")
    if any(type(a) is not str or a not in allowed_actions(case) for a in actions):
        raise ValueError("Unsupported investigation")
    if len(set(actions)) != len(actions):
        raise ValueError("Duplicate actions")
    if (case["measurement_anomaly"] or case["observations"] < 5) and actions[0] != "CHECK_MEASUREMENTS":
        raise ValueError("Measurement checks must come first")
    if case["context_changed"] and "CHECK_CONTEXT" not in actions:
        raise ValueError("Changed context must be checked")
    return [{"code": a, "tratativa": CATALOG[a][1], "status": "hipotese_a_verificar"} for a in actions]

def request_for(case):
    allowed = allowed_actions(case)
    schema = {"type": "object", "properties": {"actions": {"type": "array", "items": {"type": "string", "enum": allowed}, "minItems": 1, "maxItems": 3}}, "required": ["actions"], "additionalProperties": False}
    prompt = ("Prioritize 1 to 3 distinct investigation actions for a synthetic fleet case. "
              "Do not diagnose causes. If measurements are anomalous or observations below five, put CHECK_MEASUREMENTS first. "
              "If context changed include CHECK_CONTEXT. Return JSON only with actions array. "
              + json.dumps({"evidence": case, "allowed_actions": {a: CATALOG[a][0] for a in allowed}}))
    return {"model": MODEL, "messages": [{"role": "user", "content": prompt}], "temperature": 0.2, "max_tokens": 160, "stream": False, "response_format": {"type": "json_schema", "json_schema": {"name": "investigations", "schema": schema}}}

def local_model(payload):
    # Direct loopback socket, no proxy, DNS hostname, redirects or configurable remote endpoint.
    conn = http.client.HTTPConnection(HOST, PORT, timeout=180)
    try:
        conn.request("POST", "/v1/chat/completions", body=json.dumps(payload), headers={"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("Local inference rejected")
        raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            raise ValueError("Oversized response")
        data = json.loads(raw)
        choice = data["choices"][0]
        if choice.get("finish_reason") != "stop":
            raise ValueError("Incomplete generation")
        return choice["message"]["content"]
    finally:
        conn.close()

def evaluate(infer):
    results = []
    for name, case in CASES.items():
        started = time.monotonic()
        try:
            output = validate(case, infer(request_for(case)))
            results.append({"case": name, "accepted": True, "investigations": output, "seconds": round(time.monotonic()-started, 2)})
        except (ValueError, KeyError, TypeError, IndexError, OSError, http.client.HTTPException):
            results.append({"case": name, "accepted": False, "seconds": round(time.monotonic()-started, 2)})
    return {"mode": "synthetic_only", "operational_approval": False, "results": results}

def main():
    parser = argparse.ArgumentParser(description="IGNIS Nemotron synthetic-only pilot")
    parser.add_argument("--synthetic", action="store_true", required=True)
    args = parser.parse_args()
    if input("Ambiente corporativo autorizado e isolado da rede? Digite SIM: ").strip() != "SIM":
        return 1
    result = evaluate(local_model)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if all(r["accepted"] for r in result["results"]) else 1

if __name__ == "__main__":
    raise SystemExit(main())
